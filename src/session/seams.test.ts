/**
 * Across the seams: whole games through the session with the real engine and bots, odd cards, every house rule and a
 * human who does anything legal. After every change the stored game must be readable, and no screen may stand still.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, CardHand, HandGroup } from '../card';
import { BUNDLED_CARDS, validateCard } from '../card';
import { createRng } from '../core';
import type { Rng } from '../core';
import { DEFAULT_RULES } from '../engine';
import type { HouseRules, SeatAction, SeatView } from '../engine/types';
import { createSession, restoreSession } from './index';
import type { GameSession, SessionConfig, TableSnapshot } from './index';
import { parseSavedSession, writeSavedSession } from './persistence';
import { advance, bot, config, human, store, useMemoryStorage } from './testing/helpers';

const KEY = 'amj.game.v1';
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

const num = (size: HandGroup['size'], suit: 'a' | 'b' | 'c', plus: number): HandGroup => ({ size, tile: { t: 'number', suit, n: { v: 'x', plus } } });
const flowers = (size: HandGroup['size']): HandGroup => ({ size, tile: { t: 'flower' } });
const wind = (size: HandGroup['size'], w: 'N' | 'E' | 'W' | 'S'): HandGroup => ({ size, tile: { t: 'wind', wind: w } });
const makeCard = (id: string, hands: Omit<CardHand, 'id' | 'section'>[]): Card => {
  const card: Card = {
    schemaVersion: 1, id, name: id, sections: [{ id: 's', name: 'S' }],
    hands: hands.map((h, i) => ({ id: `h${i}`, section: 's', ...h })),
  };
  expect(validateCard(card).issues.filter((i) => i.severity === 'error')).toEqual([]);
  return card;
};

const oddCards = (): Card[] => [
  makeCard('one hand', [{ value: 25, concealed: false, groups: [flowers(2), num(4, 'a', 0), num(4, 'a', 1), num(4, 'a', 2)] }]),
  makeCard('all concealed', [
    { value: 30, concealed: true, groups: [flowers(2), num(3, 'a', 0), num(3, 'a', 1), num(3, 'b', 2), num(3, 'b', 3)] },
  ]),
  makeCard('singles and pairs', [
    { value: 50, concealed: true, groups: [num(2, 'a', 0), num(2, 'a', 1), num(2, 'a', 2), num(2, 'b', 0), num(2, 'b', 1), num(2, 'b', 2), flowers(2)] },
    { value: 50, concealed: false, groups: [wind(1, 'N'), wind(1, 'E'), wind(1, 'W'), wind(1, 'S'), num(2, 'a', 0), num(2, 'a', 1), num(2, 'b', 0), num(2, 'b', 1), flowers(2)] },
  ]),
  makeCard('sextets', [
    { value: 999, concealed: false, groups: [flowers(6), num(6, 'a', 0), num(2, 'a', 1)] },
    { value: 1, concealed: false, groups: [num(5, 'a', 0), num(5, 'b', 0), num(4, 'c', 0)] },
    { value: 1, concealed: false, groups: [flowers(1), flowers(1), flowers(1), flowers(1), flowers(4), num(6, 'a', 0)] },
  ]),
  makeCard('same kind twice', [
    { value: 25, concealed: false, groups: [num(3, 'a', 0), num(1, 'a', 0), num(3, 'b', 0), num(1, 'b', 0), num(3, 'c', 0), num(1, 'c', 0), flowers(2)] },
    { value: 25, concealed: false, groups: [num(3, 'a', 0), num(3, 'a', 0), num(4, 'b', 1), num(4, 'b', 2)] },
  ]),
];

const RULES: Partial<HouseRules>[] = [
  {},
  { mahjongMode: 'strict', deadHandMode: 'manual', blanks: 4, atomic: true, hotWall: true },
  { deadHandMode: 'manual', deadHandJokersExchangeable: false },
  { secondCharleston: false, courtesyPass: false, blindPass: false, dealerStaysOnWallGame: true, blanks: 4 },
  { mahjongMode: 'strict', atomic: true, hotWall: true },
];

/** Any legal action, wins and calls more often than not. */
function anything(view: SeatView, rng: Rng): SeatAction | null {
  if (view.legal.length === 0) return null;
  const { seat } = view;
  const legal = view.legal[rng.int(view.legal.length)];
  const pick = <T>(list: readonly T[]): T => list[rng.int(list.length)];
  switch (legal.type) {
    case 'pass': {
      const blind = (legal.maxBlind ? rng.int(4) : 0) as 0 | 1 | 2 | 3;
      return { type: 'pass', seat, tiles: rng.shuffle(legal.tiles).slice(0, 3 - blind), blind };
    }
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: rng.int(4) === 0 };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: rng.shuffle(legal.tiles).slice(0, rng.int(4)) };
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return { type: 'discard', seat, tile: pick(legal.tiles) };
    case 'exchangeJoker':
      return { type: 'exchangeJoker', seat, ...pick(legal.options) };
    case 'exchangeBlank':
      return { type: 'exchangeBlank', seat, blank: pick(legal.blanks), discard: pick(legal.discards) };
    case 'mahjong':
      // A false call only now and then, or strict games end before they begin.
      return legal.matches.length || rng.int(20) === 0 ? { type: 'mahjong', seat } : null;
    case 'claim': {
      if (legal.mahjong && (legal.mahjong.length || rng.int(30) === 0)) return { type: 'claim', seat, claim: { type: 'mahjong' } };
      const options = legal.exposures.filter((o) => o.fitsCard || rng.int(6) === 0);
      return { type: 'claim', seat, claim: options.length && rng.int(3) ? { type: 'expose', tiles: pick(options).tiles } : { type: 'pass' } };
    }
    case 'challenge':
      return rng.int(4) ? null : { type: 'challenge', seat, target: pick(legal.targets) };
  }
}

const count = (s: TableSnapshot) =>
  s.table.seats.reduce((n, seat) => n + seat.rackCount + seat.exposures.reduce((m, e) => m + e.tiles.length, 0), 0);

async function playOut(first: SessionConfig, rng: Rng, games: number): Promise<void> {
  const watch = (session: GameSession) =>
    session.subscribe(() => {
      writeSavedSession(session.save()); // every position, not only those the session gets round to writing
      const raw = JSON.parse(store.get(KEY)!);
      if (!parseSavedSession(raw)) throw new Error(`Unreadable save in ${JSON.stringify(raw.game.phase)}`);
    });
  let session = createSession(first);
  watch(session);
  session.start();
  let idle = 0;
  for (let step = 0; step < 4000 * games; step++) {
    const before = session.getSnapshot();
    if (before.table.phase.type === 'gameOver') {
      expect(before.players.reduce((n, p) => n + p.score, 0)).toBe(0);
      expect(before.history).toHaveLength(before.gameNumber);
      if (before.gameNumber >= games) break;
      session.nextGame();
      continue;
    }
    expect(count(before)).toBeGreaterThanOrEqual(52);
    if (rng.int(40) === 0) {
      session.dispose();
      session = restoreSession(parseSavedSession(JSON.parse(store.get(KEY)!))!);
      watch(session);
      session.start();
      continue;
    }
    if (rng.int(30) === 0) {
      session.setPaused(true);
      await advance(3000);
      session.setPaused(false);
    }
    if (rng.int(10) === 0) session.startCall();
    if (rng.int(10) === 0) session.cancelCall();
    if (before.handoff) session.confirmHandoff();
    else if (before.claimPrompt) {
      const { players } = before.claimPrompt;
      if (rng.int(3) === 0) session.closeClaims();
      else session.requestClaim(players[rng.int(players.length)]);
    } else if (before.view) {
      const action = anything(before.view, rng);
      if (action) expect(await session.submit(action), JSON.stringify(action)).toEqual({ ok: true });
      else if (rng.int(5) === 0) session.hideRack();
    }
    await advance(rng.int(4) ? 0 : 900);
    const after = session.getSnapshot();
    idle = after === before ? idle + 1 : 0;
    if (idle > 5) await advance(20_000);
    if (idle > 60) throw new Error(`Stuck: ${JSON.stringify(after.table.phase)} view ${JSON.stringify(after.view?.legal)}`);
  }
  expect(session.getSnapshot().table.phase.type).toBe('gameOver');
  session.dispose();
  expect(vi.getTimerCount()).toBe(0);
}

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
  errors = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  expect(errors.mock.calls).toEqual([]);
  errors.mockRestore();
  vi.useRealTimers();
});

const TABLES: Record<string, SessionConfig['players']> = {
  solo: [human('Ann'), bot('Bo'), { kind: 'bot', name: 'Cy', difficulty: 'expert' }, { kind: 'bot', name: 'Di', difficulty: 'intermediate' }],
  party: [human('Ann'), bot('Bo'), human('Cy'), { kind: 'bot', name: 'Di', difficulty: 'expert' }],
  four: [human('Ann'), human('Bo'), human('Cy'), human('Di')],
};

describe.each(Object.keys(TABLES))('%s', (table) => {
  it.each([...oddCards(), BUNDLED_CARDS[0]].map((card, i) => [card.name, card, i] as const))('plays "%s"', async (_name, card, i) => {
    for (let r = 0; r < RULES.length; r++) {
      // Two rule sets per card and table keep this short; SEAM_ALL=1 plays every combination.
      if (!env.SEAM_ALL && (r + i) % RULES.length > 1) continue;
      const seed = `${table}:${i}:${r}`;
      await playOut(
        config({
          card, players: TABLES[table], rules: { ...DEFAULT_RULES, ...RULES[r] }, seed, firstDealer: undefined,
          beatMs: r % 2 ? 0 : undefined, callTimerMs: r % 3 ? 5000 : null,
        }),
        createRng(seed),
        env.SEAM_ALL ? 3 : 1,
      );
    }
  }, env.SEAM_ALL ? 600_000 : 120_000);
});
