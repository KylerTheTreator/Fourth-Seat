/**
 * Hands a player pinned to the top of the in-game card. Pins belong to one player in one game and stay on this device:
 * they survive closing the sheet and a reload, a new deal starts without any, and nobody else's pins are ever returned.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { HandAnalysis } from '../../card';
import type { TableSnapshot } from '../../session/types';
import { STORAGE_KEYS, loadJson, saveJson } from '../../shared';

/** An online game and a saved local one can be under way together; older games drop off the end. */
const KEEP_GAMES = 6;
/** The tip about pinning is shown this many times, or until the first pin. */
export const TIP_SHOWINGS = 3;

interface GamePins {
  game: string;
  /** Hand ids in the order pinned, by PlayerIndex. */
  players: Record<string, string[]>;
}

export interface PinStore {
  version: 1;
  /** Most recently changed first. */
  games: GamePins[];
  /** Times the tip has been shown. */
  tips: number;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const NONE: readonly string[] = [];

/** Stored data is untrusted: whatever does not look like pins is dropped. */
export function parsePins(value: unknown): PinStore {
  const source = isObj(value) && value.version === 1 ? value : {};
  const games: GamePins[] = [];
  for (const entry of Array.isArray(source.games) ? source.games : []) {
    if (!isObj(entry) || typeof entry.game !== 'string' || !isObj(entry.players)) continue;
    const players: Record<string, string[]> = {};
    for (const player of ['0', '1', '2', '3']) {
      const ids = entry.players[player];
      if (Array.isArray(ids)) players[player] = [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
    }
    games.push({ game: entry.game, players });
  }
  const { tips } = source;
  return { version: 1, games: games.slice(0, KEEP_GAMES), tips: typeof tips === 'number' && tips >= 0 ? tips : 0 };
}

let current: PinStore | null = null;
/** Lessons, which have no gameId: kept only while the app is open. */
const unsaved = new Map<string, readonly string[]>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const store = (): PinStore => (current ??= parsePins(loadJson(STORAGE_KEYS.pins)));

function save(next: PinStore): void {
  current = next;
  saveJson(STORAGE_KEYS.pins, next);
}

/** Forget what was read, as a reload does. For tests. */
export function reloadPins(): void {
  current = null;
  unsaved.clear();
}

/** Whose pins: null while no single player is looking (the public and handoff screens of pass-and-play). */
export type PinOwner = { game: string; player: number; saved: boolean } | null;

export function pinOwner({ viewer, view, gameId, gameNumber }: TableSnapshot): PinOwner {
  if (viewer === null || view === null) return null;
  // Online, the id comes from another device.
  const saved = typeof gameId === 'string' && gameId.length > 0 && gameId.length <= 40;
  return { game: saved ? gameId : `lesson ${gameNumber}`, player: viewer, saved };
}

export function getPins(owner: PinOwner): readonly string[] {
  if (!owner) return NONE;
  if (!owner.saved) return unsaved.get(`${owner.game}:${owner.player}`) ?? NONE;
  return store().games.find((g) => g.game === owner.game)?.players[owner.player] ?? NONE;
}

export function setPins(owner: PinOwner, ids: readonly string[]): void {
  if (!owner) return;
  if (!owner.saved) {
    unsaved.set(`${owner.game}:${owner.player}`, [...ids]);
  } else {
    const { games, tips } = store();
    const players = { ...games.find((g) => g.game === owner.game)?.players, [owner.player]: [...ids] };
    save({
      version: 1,
      games: [{ game: owner.game, players }, ...games.filter((g) => g.game !== owner.game)].slice(0, KEEP_GAMES),
      // Whoever has pinned a hand knows how.
      tips: ids.length ? TIP_SHOWINGS : tips,
    });
  }
  for (const listener of [...listeners]) listener();
}

/** Pin or unpin one hand. */
export const togglePin = (ids: readonly string[], id: string): string[] =>
  ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];

/** Should the tip be shown now? Asking does not count; `countTip` does. */
export const wantsTip = (): boolean => store().tips < TIP_SHOWINGS;
export const countTip = (): void => save({ ...store(), tips: store().tips + 1 });

/** This player's pins in this game, and a stable function to replace them. */
export function usePins(owner: PinOwner): [ids: readonly string[], set: (ids: readonly string[]) => void] {
  const read = () => getPins(owner);
  const ids = useSyncExternalStore(subscribe, read, read);
  const { game, player, saved } = owner ?? {};
  const set = useCallback(
    (next: readonly string[]) => {
      if (game !== undefined && player !== undefined) setPins({ game, player, saved: !!saved }, next);
    },
    [game, player, saved],
  );
  return [ids, set];
}

/**
 * The hands to pin for a player who asks: the three closest, and up to two more that are just as close.
 * `analysis` as `analyzeCard` returns it, best first.
 */
export function closestHands(analysis: readonly HandAnalysis[]): string[] {
  const possible = analysis.filter((hand) => hand.possible);
  const limit = possible[2]?.distance ?? Infinity;
  return possible.filter((hand, i) => i < 3 || (i < 5 && hand.distance === limit)).map((hand) => hand.handId);
}
