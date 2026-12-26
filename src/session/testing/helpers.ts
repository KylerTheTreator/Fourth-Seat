/** Shared test setup: fake timers, an in-memory localStorage and configs. */
import { vi } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import { DEFAULT_RULES } from '../../engine';
import type { SeatAction } from '../../engine/types';
import type { PlayerSetup, SessionConfig, TableClient } from '../types';

export const store = new Map<string, string>();
export function useMemoryStorage(): void {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
}

export const human = (name: string): PlayerSetup => ({ kind: 'human', name });
export const bot = (name: string): PlayerSetup => ({ kind: 'bot', name, difficulty: 'beginner' });

export const SOLO: SessionConfig['players'] = [human('Ann'), bot('Bo'), bot('Cy'), bot('Di')];
export const PARTY: SessionConfig['players'] = [human('Ann'), human('Bea'), bot('Cy'), bot('Di')];

export const config = (patch: Partial<SessionConfig> = {}): SessionConfig => ({
  players: SOLO,
  card: EXAMPLE_CARD,
  rules: { ...DEFAULT_RULES },
  speed: 'normal',
  callTimerMs: 5000,
  autoDraw: true,
  firstDealer: 0,
  seed: 'test',
  ...patch,
});

/** Let timers and promise chains run. */
export const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** The dullest legal action for whoever is looking at the screen. */
export function viewerAction(client: TableClient): SeatAction | null {
  const view = client.getSnapshot().view;
  const legal = view?.legal[0];
  if (!view || !legal) return null;
  const { seat } = view;
  switch (legal.type) {
    case 'pass':
      return { type: 'pass', seat, tiles: legal.tiles.slice(0, 3), blind: 0 };
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: true };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: [] };
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return { type: 'discard', seat, tile: legal.tiles[legal.tiles.length - 1] };
    case 'claim':
      return { type: 'claim', seat, claim: { type: 'pass' } };
    default:
      return null;
  }
}

/** Submit the dullest action and let the table react. Throws if it was refused. */
export async function play(client: TableClient, action = viewerAction(client)): Promise<void> {
  if (!action) throw new Error('Nothing to do on this screen.');
  const result = await client.submit(action);
  if (!result.ok) throw new Error(result.message);
  await advance(0);
}
