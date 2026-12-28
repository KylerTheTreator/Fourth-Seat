/** The resumable game in storage (amj.game.v1). Stored data is untrusted: anything doubtful is discarded. */
import { validateCard } from '../card';
import { SEATS } from '../core';
import type { Seat } from '../core';
import { pendingSeats, tableViewFor, viewFor } from '../engine';
import type { HouseRules, TableView } from '../engine/types';
import { STORAGE_KEYS, loadJson, removeKey, saveJson } from '../shared';
import { isGame } from './gameCheck';
import { PLAYERS, seatOfPlayer } from './match';
import type { SavedSession } from './types';

export const SAVE_VERSION = 1;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const four = (v: unknown, each: (item: unknown) => boolean): v is unknown[] =>
  Array.isArray(v) && v.length === 4 && v.every(each);
const oneOf = (v: unknown, options: readonly unknown[]): boolean => options.includes(v);

export function isPlayer(v: unknown): boolean {
  if (!isObj(v) || typeof v.name !== 'string') return false;
  if (v.avatar !== undefined && typeof v.avatar !== 'string') return false;
  if (v.kind === 'human') return true;
  return v.kind === 'bot' && oneOf(v.difficulty, ['beginner', 'intermediate', 'expert']);
}

export function isRules(v: unknown): boolean {
  if (!isObj(v)) return false;
  const flags = [
    'secondCharleston', 'blindPass', 'courtesyPass', 'deadHandJokersExchangeable', 'dealerStaysOnWallGame',
    'hotWall', 'atomic',
  ];
  return (
    flags.every((key) => typeof v[key] === 'boolean') &&
    oneOf(v.deadHandMode, ['auto', 'manual']) &&
    oneOf(v.mahjongMode, ['guarded', 'strict']) &&
    oneOf(v.blanks, [0, 4])
  );
}

function isConfig(v: unknown): boolean {
  return (
    isObj(v) &&
    four(v.players, isPlayer) &&
    isRules(v.rules) &&
    (v.beatMs === undefined || (isNum(v.beatMs) && (v.beatMs as number) >= 0)) &&
    (v.callTimerMs === null || (isNum(v.callTimerMs) && (v.callTimerMs as number) >= 0)) &&
    typeof v.autoDraw === 'boolean' &&
    validateCard(v.card).ok
  );
}

function isRecord(v: unknown): boolean {
  return (
    isObj(v) &&
    isInt(v.gameNumber, 1, Number.MAX_SAFE_INTEGER) &&
    (v.winner === null || isInt(v.winner, 0, 3)) &&
    (v.handId === null || typeof v.handId === 'string') &&
    isNum(v.value) &&
    four(v.deltas, isNum)
  );
}

/** The card is stored once, in the config; the game gets it back. Saves that hold both copies still load. */
function withCard(game: unknown, card: unknown): unknown {
  if (!isObj(game) || !isObj(game.options) || game.options.card !== undefined) return game;
  return { ...game, options: { ...game.options, card } };
}

/** The value as a SavedSession, or null if it is not a current, intact one. */
export function parseSavedSession(value: unknown): SavedSession | null {
  try {
    if (!isObj(value) || value.version !== SAVE_VERSION) return null;
    const ok =
      isConfig(value.config) &&
      typeof value.seed === 'string' &&
      isInt(value.gameNumber, 1, Number.MAX_SAFE_INTEGER) &&
      isInt(value.dealer, 0, 3) &&
      four(value.scores, isNum) &&
      Array.isArray(value.history) &&
      value.history.every(isRecord) &&
      isNum(value.savedAt);
    if (!ok) return null;
    const config = value.config as Obj;
    const game = withCard(value.game, config.card);
    if (!isGame(game, config.rules as HouseRules, config.card)) return null;
    const saved = { ...value, game } as unknown as SavedSession;
    // Only the review needs them, so a save without them (or with nonsense) is still a good save.
    if (!Array.isArray(value.actions)) delete saved.actions;
    // The engine must be able to read it; a throw lands in the catch below.
    pendingSeats(saved.game);
    tableViewFor(saved.game);
    SEATS.forEach((seat: Seat) => viewFor(saved.game, seat));
    return saved;
  } catch {
    return null;
  }
}

/** The saved local game, or null if there is none or it is unreadable or outdated (then it is removed). */
export function loadSavedSession(): SavedSession | null {
  const stored = loadJson(STORAGE_KEYS.resumableGame);
  if (stored === null) return null;
  const saved = parseSavedSession(stored);
  if (!saved) clearSavedSession();
  return saved;
}

/** What may be told about a saved game without opening it: the public table, and each chair's seat at it. */
export function savedTable(saved: SavedSession): { table: TableView; seats: Seat[] } {
  return { table: tableViewFor(saved.game), seats: PLAYERS.map((p) => seatOfPlayer(p, saved.dealer)) };
}

/** false = the device would not take it (storage full or blocked). */
export function writeSavedSession(saved: SavedSession): boolean {
  const { card: _, ...options } = saved.game.options;
  return saveJson(STORAGE_KEYS.resumableGame, { ...saved, game: { ...saved.game, options } });
}

export function clearSavedSession(): void {
  removeKey(STORAGE_KEYS.resumableGame);
}
