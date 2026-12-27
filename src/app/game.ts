/**
 * THE ONLY FILE that creates, restores and disposes game sessions. If the session contract changes, fix it here.
 *
 * The active game lives here, outside React, so leaving the table (back button) keeps it alive: it is paused, and
 * Home offers to resume it. It also records finished games into the stats.
 */
import { useSyncExternalStore } from 'react';
import { handNotation } from '../card';
import type { Card } from '../card/types';
import { saveReplay } from '../features/review/records';
import { clearSavedSession, createSession, loadSavedSession, replayOf, restoreSession, savedTable } from '../session';
import type { GameSession, SavedSession, SessionConfig, TableClient } from '../session/types';
import { STORAGE_KEYS, getSettings, hasItem, saveResult, subscribeSettings } from '../shared';
import type { Settings } from '../shared';
import { toast } from '../ui/kit';
import { describeGame } from './gameSummary';
import { timingFor } from './newGame';
import { createGameHints, loadGameHints } from './hints';
import type { GameHints } from './hints';

export interface ActiveGame {
  client: TableClient;
  /** Who has used hints in the game being played. */
  hints: GameHints;
  /** The record of one of its games, for the review; null online, where no records are kept. */
  replayId(gameNumber: number): string | null;
  /** Deal or continue. Call after the table has mounted; later calls do nothing. */
  start(): void;
  /** Pause while the table is not on screen. */
  suspend(): void;
  /** Undo suspend(), leaving a pause the player chose alone. */
  unsuspend(): void;
  /** Settings changed: speed and call time apply to this game at once. */
  retime(settings: Settings): void;
}

export type StartResult = { ok: true } | { ok: false; message: string };

export const SAVE_DISCARDED =
  'Your saved game could not be read (it may be from an older version of the app), so it was removed. Sorry about that.';

export const SAVE_FAILED = 'This game cannot be saved on this device. If the app closes, it is lost.';

const sessionDeps = { onSaveFailed: () => toast(SAVE_FAILED, { tone: 'warn', durationMs: 10_000 }) };

let active: ActiveGame | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getActiveGame = (): ActiveGame | null => active;
export const useActiveGame = (): ActiveGame | null => useSyncExternalStore(subscribe, getActiveGame, getActiveGame);

// One listener for every settings change, wherever it is made: the settings screen, new game, or the table's menu.
subscribeSettings(() => active?.retime(getSettings()));

function setActive(next: ActiveGame | null): void {
  active = next;
  for (const listener of [...listeners]) listener();
}

/** Something the player should be told on the home screen, e.g. that a saved game was thrown away. */
let notice: string | null = null;
export const getNotice = (): string | null => notice;
export function clearNotice(): void {
  notice = null;
}

export const newSeed = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('');

function handLabel(card: Card, handId: string): string | null {
  const hand = card.hands.find((h) => h.id === handId);
  if (!hand) return null;
  try {
    return handNotation(hand)
      .map((token, i) => (i > 0 && !token.joined ? ' ' : '') + token.text)
      .join('');
  } catch {
    return null; // A label is a nicety; never break the game over it.
  }
}

/** Record each game that finishes from now on. `recorded` = games already counted. */
function trackStats(client: TableClient, sessionId: string, recorded: number, hints: GameHints, session?: GameSession): void {
  client.subscribe(() => {
    const { history, players, card } = client.getSnapshot();
    if (history.length <= recorded) return;
    for (const record of history.slice(recorded)) {
      saveResult({
        sessionId,
        record,
        players: players.map((p) => ({
          name: p.name,
          human: p.kind !== 'bot',
          ...(p.difficulty && { difficulty: p.difficulty }),
        })),
        assisted: hints.assisted(record.gameNumber),
        cardName: card.name,
        handLabel: record.handId === null ? null : handLabel(card, record.handId),
        at: Date.now(),
      });
    }
    recorded = history.length;
    const replay = session && replayOf(session.save());
    if (replay) saveReplay(replay);
  });
}

function makeActive(
  client: TableClient,
  hints: GameHints,
  begin: () => void,
  retime: ActiveGame['retime'],
  seed: string | null = null,
): ActiveGame {
  let started = false;
  let suspended = false;
  return {
    client,
    hints,
    retime,
    replayId: (gameNumber) => seed && `${seed}:${gameNumber}`,
    start() {
      if (started) return;
      begin();
      started = true;
    },
    suspend() {
      if (suspended || client.getSnapshot().paused) return;
      client.setPaused(true);
      suspended = true;
    },
    unsuspend() {
      if (!suspended) return;
      suspended = false;
      client.setPaused(false);
    },
  };
}

function attempt(build: () => ActiveGame): StartResult {
  try {
    const next = build();
    clearNotice();
    active?.client.dispose();
    setActive(next);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, message: 'The table could not be set up. Please try again, or update the app.' };
  }
}

/** A game on this device follows Settings. (Both calls do nothing when nothing changed.) */
const followSettings = (session: GameSession): ActiveGame['retime'] => (settings) => {
  const { speed, callTimerMs } = timingFor(session.getSnapshot().players, settings);
  session.setSpeed(speed);
  session.setCallTimer(callTimerMs);
};

/** A new local game. It replaces the saved one once it starts. `withHints`: agreed to on the new-game screen. */
export function startGame(config: SessionConfig & { seed: string }, withHints = false): StartResult {
  return attempt(() => {
    const session = createSession(config, sessionDeps);
    const humans = ([0, 1, 2, 3] as const).filter((p) => config.players[p].kind === 'human');
    const hints = createGameHints(config.seed, { on: withHints ? humans : [] });
    trackStats(session, config.seed, 0, hints, session);
    const begin = () => {
      clearSavedSession();
      hints.save();
      session.start();
    };
    return makeActive(session, hints, begin, followSettings(session), config.seed);
  });
}

/** Continue the game in storage (after the app was closed or reloaded). */
export function resumeGame(): StartResult {
  const saved = readSaved();
  if (!saved) return { ok: false, message: notice ?? 'There is no saved game to resume.' };
  let session: GameSession;
  try {
    // Settings may have changed since this was saved; the game takes the new ones.
    const config = { ...saved.config, ...timingFor(saved.config.players, getSettings()) };
    session = restoreSession({ ...saved, config }, sessionDeps);
  } catch (error) {
    console.error(error);
    dropSaved();
    return { ok: false, message: SAVE_DISCARDED };
  }
  return attempt(() => {
    const hints = loadGameHints(saved.seed, saved.gameNumber);
    trackStats(session, saved.seed, saved.history.length, hints, session);
    const begin = () => {
      hints.save();
      session.start();
    };
    return makeActive(session, hints, begin, followSettings(session), saved.seed);
  });
}

/** Back to the game in progress, whether it is still in memory or only in storage. */
export function continueGame(): StartResult {
  return active ? { ok: true } : resumeGame();
}

/** An already-connected client, e.g. from the online lobby (which starts it itself). */
export function adoptClient(client: TableClient): StartResult {
  return attempt(() => {
    const { history, gameNumber } = client.getSnapshot();
    const id = newSeed();
    // Not saved: an online game cannot be resumed from this device's storage.
    const hints = createGameHints(id, { since: gameNumber });
    trackStats(client, id, history.length, hints);
    // Online, the lobby chose speed and call time; only a later change of speed is passed on (a guest's does nothing).
    let speed = getSettings().botSpeed;
    const retime = (settings: Settings) => {
      if (settings.botSpeed !== speed) client.setSpeed((speed = settings.botSpeed));
    };
    return makeActive(client, hints, () => {}, retime);
  });
}

/** Leave the table. The saved copy stays, so it can be resumed. */
export function endGame(): void {
  active?.client.dispose();
  setActive(null);
}

/** Delete the stored game because it is unusable, and say so. */
function dropSaved(): void {
  notice = SAVE_DISCARDED;
  try {
    clearSavedSession();
  } catch (error) {
    console.error(error);
  }
}

/** The stored game if it can be played; anything else found there is removed. Never throws. */
function readSaved(): SavedSession | null {
  const stored = hasItem(STORAGE_KEYS.resumableGame);
  let saved: SavedSession | null = null;
  try {
    saved = loadSavedSession();
  } catch (error) {
    console.error(error);
    saved = null;
  }
  if (stored && !saved) dropSaved();
  return saved;
}

/** The game that can be continued, in one line; null = there is none. */
export function resumeSummary(): { line: string } | null {
  if (active) {
    const { players, table, gameNumber } = active.client.getSnapshot();
    return { line: describeGame({ players, table, gameNumber }) };
  }
  const saved = readSaved();
  if (!saved) return null;
  const { table, seats } = savedTable(saved);
  const players = saved.config.players.map((p, i) => ({ name: p.name, kind: p.kind, seat: seats[i]! }));
  return { line: describeGame({ players, table, gameNumber: saved.gameNumber }) };
}

/** Throw away the game in progress, in memory and in storage. */
export function discardGame(): void {
  endGame();
  try {
    clearSavedSession();
  } catch (error) {
    console.error(error);
  }
}
