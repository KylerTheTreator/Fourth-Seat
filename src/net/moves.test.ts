/** Every kind of choice a guest can be offered gets through the host: many games of random legal moves. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../core';
import type { Rng, TileId } from '../core';
import type { SeatAction, SeatView } from '../engine/types';
import type { TableClient } from '../session/types';
import { advance, clientsOf, isOver, startedTable } from './testing/kit';

vi.mock('../bots', () => import('./testing/fakeBots'));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const some = (rng: Rng, tiles: TileId[], count: number) => rng.shuffle(tiles).slice(0, count);

/** A random legal action; calls and joker exchanges whenever they are offered. */
function randomAction(view: SeatView, rng: Rng): SeatAction | null {
  const { seat } = view;
  const exchange = view.legal.find((l) => l.type === 'exchangeJoker');
  const win = view.legal.find((l) => l.type === 'mahjong');
  if (win) return { type: 'mahjong', seat };
  if (exchange) return { type: 'exchangeJoker', seat, ...exchange.options[0] };
  const legal = view.legal[0];
  switch (legal?.type) {
    case 'pass': {
      const blind = legal.maxBlind ? (rng.int(3) as 0 | 1 | 2) : 0;
      return { type: 'pass', seat, tiles: some(rng, legal.tiles, 3 - blind), blind };
    }
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: rng.int(4) === 0 };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: some(rng, legal.tiles, rng.int(4)) };
    case 'discard':
      return { type: 'discard', seat, tile: rng.pick(legal.tiles) };
    case 'claim': {
      if (legal.mahjong) return { type: 'claim', seat, claim: { type: 'mahjong' } };
      const option = legal.exposures.find((o) => o.fitsCard);
      return { type: 'claim', seat, claim: option ? { type: 'expose', tiles: option.tiles } : { type: 'pass' } };
    }
    default:
      return null;
  }
}

describe('random games over the network', { timeout: 120_000 }, () => {
  it('accepts every offered move and keeps guests in step', async () => {
    const seen = new Set<string>();
    for (let game = 0; game < 6; game++) {
      const rng = createRng(`moves-${game}`);
      const { table, guests } = await startedTable(3, { seed: `moves-${game}` });
      const clients: TableClient[] = clientsOf(table, guests);
      for (let round = 0; round < 1500 && !isOver(table); round++) {
        let moves = 0;
        for (const client of clients) {
          const view = client.getSnapshot().view;
          const action = view && randomAction(view, rng);
          if (!action) continue;
          const answer = client.submit(action);
          await advance();
          const result = await answer;
          // A claim can be overtaken: a better one settled the window first.
          if (action.type !== 'claim') expect(result, `${action.type} by ${action.seat}`).toEqual({ ok: true });
          if (result.ok) seen.add(action.type === 'claim' ? `claim:${action.claim.type}` : action.type);
          moves++;
        }
        if (moves === 0) await advance(1_000);
      }
      await advance();
      expect(isOver(table)).toBe(true);
      for (const client of clients) {
        expect(client.getSnapshot().history).toEqual(table.getSnapshot().history);
      }
      table.dispose();
    }
    for (const kind of ['pass', 'charlestonVote', 'courtesy', 'discard', 'claim:pass', 'claim:expose']) {
      expect([...seen]).toContain(kind);
    }
  });
});
