/**
 * THE ONLY FILE that creates, restores and disposes game sessions. If the session contract changes, fix it here.
 *
 * The active game lives here, outside React, so leaving the table (back button) keeps it alive: it is paused, and
 * Home offers to resume it. It also records finished games into the stats.
 */
import { useSyncExternalStore } from 'react';
import { handNotation } from '../card';
import type { Card } from '../card/types';
import { clearSavedSession, createSession, loadSavedSession, restoreSession } from '../session';
import type { SavedSession, SessionConfig, TableClient } from '../session/types';
import { STORAGE_KEYS, loadJson, saveJson } from '../shared';
import { parseStats, recordResult } from './stats';

export interface ActiveGame {
  client: TableClient;
  /** Show coach hints at this table. */
  coach: boolean;
  /** Deal or continue. Call after the table has mounted; later calls do nothing. */
  start(): void;
  /** Pause while the table is not on screen. */
  suspend(): void;
  /** Undo suspend(), leaving a pause the player chose alone. */
  unsuspend(): void;
}

export type StartResult = { ok: true } | { ok: false; message: string };

let active: ActiveGame | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const getActiveGame = (): ActiveGame | null => active;
export const useActiveGame = (): ActiveGame | null => useSyncExternalStore(subscribe, getActiveGame, getActiveGame);

function setActive(next: ActiveGame | null): void {
  active = next;
  for (const listener of [...listeners]) listener();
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
function trackStats(client: TableClient, sessionId: string, recorded: number): void {
  client.subscribe(() => {
    const { history, players, card } = client.getSnapshot();
    if (history.length <= recorded) return;
    let stats = parseStats(loadJson(STORAGE_KEYS.stats));
    for (const record of history.slice(recorded)) {
      stats = recordResult(stats, {
        sessionId,
        record,
        players: players.map((p) => ({ name: p.name, human: p.kind !== 'bot' })),
        cardName: card.name,
        handLabel: record.handId === null ? null : handLabel(card, record.handId),
        at: Date.now(),
      });
    }
    recorded = history.length;
    saveJson(STORAGE_KEYS.stats, stats);
  });
}

function makeActive(client: TableClient, coach: boolean, begin: () => void): ActiveGame {
  let started = false;
  let suspended = false;
  return {
    client,
    coach,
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
    active?.client.dispose();
    setActive(next);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return { ok: false, message: 'The table could not be set up. Please try again, or update the app.' };
  }
}

/** A new local game. It replaces the saved one once it starts. */
export function startGame(config: SessionConfig & { seed: string }, coach: boolean): StartResult {
  return attempt(() => {
    const session = createSession(config);
    trackStats(session, config.seed, 0);
    return makeActive(session, coach, () => {
      clearSavedSession();
      session.start();
    });
  });
}

/** Continue the game in storage (after the app was closed or reloaded). */
export function resumeGame(coach: boolean): StartResult {
  const saved = readSaved();
  if (!saved) return { ok: false, message: 'There is no saved game to resume.' };
  return attempt(() => {
    const session = restoreSession(saved);
    trackStats(session, saved.seed, saved.history.length);
    return makeActive(session, coach, () => session.start());
  });
}

/** An already-connected client, e.g. from the online lobby (which starts it itself). */
export function adoptClient(client: TableClient, coach: boolean): StartResult {
  return attempt(() => {
    trackStats(client, newSeed(), client.getSnapshot().history.length);
    return makeActive(client, coach, () => {});
  });
}

/** Leave the table. The saved copy stays, so it can be resumed. */
export function endGame(): void {
  active?.client.dispose();
  setActive(null);
}

function readSaved(): SavedSession | null {
  try {
    return loadSavedSession();
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** For the Resume button; null = nothing to resume. */
export function resumeSummary(): { names: string[]; gameNumber: number } | null {
  if (active) {
    const { players, gameNumber } = active.client.getSnapshot();
    return { names: players.map((p) => p.name), gameNumber };
  }
  const saved = readSaved();
  return saved && { names: saved.config.players.map((p) => p.name), gameNumber: saved.gameNumber };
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
