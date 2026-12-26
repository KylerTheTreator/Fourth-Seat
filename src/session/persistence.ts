/** The resumable game in storage (amj.game.v1). Stored data is untrusted: anything doubtful is discarded. */
import { validateCard } from '../card';
import { SEATS, TILE_COUNT } from '../core';
import type { Seat } from '../core';
import { pendingSeats, tableViewFor, viewFor } from '../engine';
import type { GameState } from '../engine/types';
import { STORAGE_KEYS, loadJson, removeKey, saveJson } from '../shared';
import type { SavedSession } from './types';

export const SAVE_VERSION = 1;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isNum = (v: unknown): boolean => typeof v === 'number' && Number.isFinite(v);
const four = (v: unknown, each: (item: unknown) => boolean): v is unknown[] =>
  Array.isArray(v) && v.length === 4 && v.every(each);
const tiles = (v: unknown): v is number[] => Array.isArray(v) && v.every((t) => isInt(t, 0, 159));
const oneOf = (v: unknown, options: readonly unknown[]): boolean => options.includes(v);

function isPlayer(v: unknown): boolean {
  if (!isObj(v) || typeof v.name !== 'string') return false;
  if (v.avatar !== undefined && typeof v.avatar !== 'string') return false;
  if (v.kind === 'human') return true;
  return v.kind === 'bot' && oneOf(v.difficulty, ['beginner', 'intermediate', 'expert']);
}

function isRules(v: unknown): boolean {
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
    oneOf(v.speed, ['slow', 'normal', 'fast', 'instant']) &&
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

function isExposure(v: unknown): boolean {
  return isObj(v) && isInt(v.id, 0, 999) && typeof v.kind === 'string' && tiles(v.tiles) && isInt(v.from, 0, 3);
}

function isSeatState(v: unknown): boolean {
  return (
    isObj(v) &&
    tiles(v.rack) &&
    Array.isArray(v.exposures) &&
    v.exposures.every(isExposure) &&
    (v.dead === null || isObj(v.dead))
  );
}

function isDiscard(v: unknown): boolean {
  return (
    isObj(v) &&
    isInt(v.tile, 0, 159) &&
    isInt(v.by, 0, 3) &&
    (v.claimedBy === null || isInt(v.claimedBy, 0, 3)) &&
    (v.swappedForBlank === null || isInt(v.swappedForBlank, 0, 159))
  );
}

function isPhase(v: unknown): boolean {
  if (!isObj(v)) return false;
  const any = () => true;
  switch (v.type) {
    case 'charleston':
      return four(v.submitted, any) && oneOf(v.direction, ['right', 'across', 'left']) && oneOf(v.round, [1, 2]);
    case 'charlestonVote':
      return four(v.stop, any);
    case 'courtesy':
      return four(v.offers, any);
    case 'draw':
    case 'turn':
      return isInt(v.seat, 0, 3);
    case 'callWindow':
      return isInt(v.tile, 0, 159) && isInt(v.discarder, 0, 3) && Array.isArray(v.eligible) && four(v.responses, any);
    case 'gameOver':
      return isObj(v.result) && oneOf(v.result.type, ['mahjong', 'wall']);
    default:
      return false;
  }
}

/** Every tile of the set is in exactly one place: the wall, a rack, an exposure or the discard area. */
function tilesAddUp(game: GameState): boolean {
  const all = [...game.wall];
  for (const seat of game.seats) all.push(...seat.rack, ...seat.exposures.flatMap((e) => e.tiles));
  for (const d of game.discards) if (d.claimedBy === null) all.push(d.swappedForBlank ?? d.tile);
  return all.length === TILE_COUNT + game.options.rules.blanks && new Set(all).size === all.length;
}

function isGame(v: unknown): v is GameState {
  if (!isObj(v) || v.version !== 1 || typeof v.seed !== 'string') return false;
  if (!isObj(v.options) || !isRules(v.options.rules) || !isObj(v.options.card)) return false;
  if (!tiles(v.wall) || !four(v.seats, isSeatState) || !isPhase(v.phase)) return false;
  if (!Array.isArray(v.discards) || !v.discards.every(isDiscard)) return false;
  if (!Array.isArray(v.log) || !v.log.every((e, i) => isObj(e) && e.seq === i && typeof e.type === 'string')) return false;
  const game = v as unknown as GameState;
  return tilesAddUp(game);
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
      isNum(value.savedAt) &&
      isGame(value.game);
    if (!ok) return null;
    const saved = value as unknown as SavedSession;
    if (saved.game.options.card.id !== saved.config.card.id) return null;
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

export function writeSavedSession(saved: SavedSession): void {
  saveJson(STORAGE_KEYS.resumableGame, saved);
}

export function clearSavedSession(): void {
  removeKey(STORAGE_KEYS.resumableGame);
}
