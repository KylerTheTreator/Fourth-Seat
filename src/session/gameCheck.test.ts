/** Saved games against the real engine: every state it can reach is accepted, and altered ones are refused. */
import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS } from '../card';
import { SEATS, createRng } from '../core';
import type { Seat, TileId } from '../core';
import { DEFAULT_RULES, applyAction, createGame, legalActions, pendingSeats } from '../engine';
import type { Action, GameState, HouseRules, PhaseType } from '../engine';
import { pickFrom, position } from '../engine/testing/kit';
import { parseSavedSession } from './persistence';

const card = BUNDLED_CARDS[0];
const bot = { kind: 'bot', name: 'Bo', difficulty: 'beginner' };
type Json = any; // eslint-disable-line -- tests reach into plain JSON to spoil it
const saveOf = (game: GameState): Json =>
  JSON.parse(JSON.stringify({
    version: 1, seed: 's', game, gameNumber: 1, dealer: 0, scores: [0, 0, 0, 0], history: [], savedAt: 1,
    config: { players: [{ kind: 'human', name: 'Ann' }, bot, bot, bot], rules: game.options.rules, speed: 'normal', callTimerMs: 5000, autoDraw: true, card },
  }));
const accepts = (save: Json): boolean => parseSavedSession(save) !== null;

/** Random play; `visit` sees every state and may stop the game by returning true. */
function playOut(rules: Partial<HouseRules>, seed: string, visit: (s: GameState) => boolean | void): void {
  const rng = createRng(seed);
  let s = createGame({ card, rules: { ...DEFAULT_RULES, ...rules } }, seed);
  while (!visit(s) && s.phase.type !== 'gameOver') {
    const waiting = pendingSeats(s);
    const free = SEATS.filter((x) => legalActions(s, x).length > 0);
    const seat = rng.pick<Seat | null>(free.length > 0 && rng.int(6) === 0 ? free : waiting.length > 0 ? waiting : [null]);
    const action: Action = seat === null ? { type: 'closeCallWindow', tile: (s.phase as { tile: TileId }).tile } : pickFrom(s, seat, rng);
    const r = applyAction(s, action);
    if (!r.ok) throw new Error(r.error.message);
    s = r.state;
  }
}
function stateIn(type: PhaseType, extra: (s: GameState) => boolean = () => true): GameState {
  for (let i = 0; i < 50; i++) {
    let found: GameState | undefined;
    playOut({}, `find-${type}-${i}`, (s) => {
      if (s.phase.type === type && extra(s)) found = s;
      return found !== undefined;
    });
    if (found) return found;
  }
  throw new Error(`no ${type}`);
}

it('accepts the states of real games', { timeout: 60_000 }, () => {
  const seen = new Set<string>();
  const variants: Partial<HouseRules>[] = [
    {}, { blanks: 4, atomic: true, hotWall: true }, { mahjongMode: 'strict', deadHandMode: 'manual' }, { mahjongMode: 'strict', blanks: 4 },
  ];
  variants.forEach((rules, i) => playOut(rules, `accept-${i}`, (s) => {
    seen.add(s.phase.type);
    for (const e of s.log) seen.add(e.type);
    // Always the short phases, and a sample of the long middle game.
    const sampled = !['turn', 'draw', 'callWindow'].includes(s.phase.type) || s.log.length % 5 === 0;
    if (sampled && !accepts(saveOf(s))) throw new Error(`refused: ${JSON.stringify(s.phase)} after ${JSON.stringify(s.log.at(-1))}`);
  }));
  for (const type of ['charleston', 'charlestonVote', 'courtesy', 'turn', 'callWindow', 'draw', 'gameOver', 'exposed', 'handDead']) {
    expect(seen).toContain(type);
  }
});

it('accepts a win', () => {
  const s = position({ card, racks: { 0: 'F F 2B 2B 4C 4C 4C 4C 6C 6C 6C 6C 8B 8B' } });
  const r = applyAction(s, { type: 'mahjong', seat: 0 });
  if (!r.ok) throw new Error(r.error.message);
  expect(accepts(saveOf(r.state))).toBe(true);
});

describe('refuses', () => {
  const charleston = stateIn('charleston', (s) => s.phase.type === 'charleston' && s.phase.submitted.some(Boolean));
  const courtesy = stateIn('courtesy', (s) => s.phase.type === 'courtesy' && s.phase.offers.some(Boolean));
  const vote = stateIn('charlestonVote');
  const over = stateIn('gameOver');
  const turn = position({ card, racks: { 0: '1D' }, exposures: { 1: ['2B 2B J'] } });
  const call = stateIn('callWindow', (s) => s.phase.type === 'callWindow' && s.phase.eligible.includes(1) && !s.phase.responses[1]);
  const joker = 144;
  const cases: [string, GameState, (game: Json) => void][] = [
    ['another card inside the game', turn, (g) => (g.options.card.hands[0].value = 999)],
    ['other rules inside the game', turn, (g) => (g.options.rules.hotWall = true)],
    ['racks of the wrong size', turn, (g) => g.seats[2].rack.push(g.seats[3].rack.pop())],
    ['an exposure of no known tile', turn, (g) => (g.seats[1].exposures[0].kind = 'ZZ')],
    ['an exposure of another tile', turn, (g) => (g.seats[1].exposures[0].kind = '3B')],
    ['a dead mark without a reason', turn, (g) => (g.seats[1].dead = {})],
    ['a dead player on turn', turn, (g) => (g.seats[0].dead = { reason: 'false-mahjong', exposureId: null })],
    ['a drawn tile that is elsewhere', turn, (g) => (g.phase.drawn = g.wall[0])],
    ['a draw from an empty wall', turn, (g) => {
      for (const t of g.wall.splice(0)) g.discards.push({ tile: t, by: 0, claimedBy: null, swappedForBlank: null });
      g.discards.push({ tile: g.seats[0].rack.pop(), by: 0, claimedBy: null, swappedForBlank: null });
      g.phase = { type: 'draw', seat: 1 };
    }],
    ['a junk event', turn, (g) => g.log.push({ seq: g.log.length, type: 'exposed', seat: 0 })],
    ['an event named like a built-in', turn, (g) => g.log.push({ seq: g.log.length, type: 'toString' })],
    ['junk passes', charleston, (g) => (g.phase.submitted = [null, 5, 5, 5])],
    ['passes from the wall', charleston, (g) => (g.phase.submitted = [null, { tiles: g.wall.slice(0, 3), blind: 0 }, null, null])],
    ['a blind pass when not allowed', charleston, (g) => (g.phase.submitted = [{ tiles: [], blind: 3 }, null, null, null])],
    ['a Charleston nobody is waited for in', vote, (g) => (g.phase.stop = [false, false, false, false])],
    ['junk votes', vote, (g) => (g.phase.stop = ['no', null, null, null])],
    ['junk offers', courtesy, (g) => (g.phase.offers = [{}, null, null, null])],
    ['an offer of a tile not held', courtesy, (g) => (g.phase.offers = [[g.wall.find((t: number) => t < joker)], null, null, null])],
    ['a window for another tile', call, (g) => (g.phase.tile = g.wall[0])],
    ['a window open to nobody at the table', call, (g) => (g.phase.eligible = [77])],
    ['junk claims', call, (g) => (g.phase.responses = [null, { type: 'expose' }, null, null])],
    ['a claim with tiles not held', call, (g) => (g.phase.responses = [null, { type: 'expose', tiles: g.wall.slice(0, 2) }, null, null])],
    ['a win without a score', over, (g) => (g.phase.result = { type: 'mahjong' })],
    ['a wall game without racks', over, (g) => (g.phase.result = { type: 'wall', reason: 'wall-empty' })],
  ];
  it.each(cases)('%s', (_name, state, spoil) => {
    const save = saveOf(state);
    expect(accepts(save)).toBe(true);
    spoil(save.game);
    expect(accepts(save)).toBe(false);
  });
});
