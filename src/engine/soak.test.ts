/**
 * Seeded fuzz: random legal play to the end, with every invariant checked after every action.
 * The default run is a short sample (at most 3 s of games). The long soak plays 5000 games, or the number you give:
 *   SOAK=1 npx vitest run --pool=forks --maxWorkers=1 --reporter=verbose src/engine/soak.test.ts
 *   SOAK=20000 npx vitest run ...
 * The checks are what costs time here: the engine alone needs about 5 ms for a whole game.
 */
import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS, expandHand } from '../card';
import { EXAMPLE_CARD } from '../card/fixtures';
import { SEATS, createRng, perSeat, sortTiles } from '../core';
import type { Rng, Seat, TileId } from '../core';
import { DEFAULT_RULES, applyAction, createGame, legalActions, pendingSeats, redactEvent, tableViewFor, viewFor } from './index';
import type { Action, GameState, HouseRules } from './index';
import { burnWall, checkInvariants, isOffered, pickFrom, randomAction, rigRack, scrambleHidden, tilesInEvent } from './testing/kit';


const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const SOAK = Number(env.SOAK ?? 0);
const GAMES = SOAK === 0 ? 100 : SOAK === 1 ? 5000 : SOAK;
const BUDGET_MS = SOAK === 0 ? 3000 : Infinity;

function randomRules(rng: Rng): HouseRules {
  const flip = (): boolean => rng.int(2) === 0;
  return {
    ...DEFAULT_RULES,
    secondCharleston: flip(),
    blindPass: flip(),
    courtesyPass: flip(),
    deadHandMode: flip() ? 'auto' : 'manual',
    deadHandJokersExchangeable: flip(),
    mahjongMode: flip() ? 'guarded' : 'strict',
    hotWall: flip(),
    blanks: flip() ? 0 : 4,
    atomic: flip(),
  };
}

function deepFreeze(value: unknown): void {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
}

/** Nothing `viewer` sees may depend on hidden information. */
function checkSecrecy(state: GameState, viewer: Seat | null, rng: Rng): void {
  if (state.phase.type === 'gameOver') return; // everything is revealed
  const see = (s: GameState) => (viewer === null ? tableViewFor(s) : viewFor(s, viewer));
  expect(see(scrambleHidden(state, viewer, rng))).toEqual(see(state));
}

/** A redacted event may only name tiles the viewer holds or held, or that lie on the table. */
function checkEvents(state: GameState, viewer: Seat | null): void {
  const known = new Set<TileId>();
  for (const e of state.log) {
    if (e.type === 'gameOver') return;
    if (e.type === 'dealt' && viewer !== null) e.racks[viewer]!.forEach((t) => known.add(t));
    if ((e.type === 'charlestonPassed' || e.type === 'courtesyPassed') && viewer !== null) e.received[viewer]!.forEach((t) => known.add(t));
    if (e.type === 'drew' && e.seat === viewer) known.add(e.tile!);
    if (['discarded', 'exposed', 'jokerExchanged', 'blankExchanged'].includes(e.type)) tilesInEvent(e).forEach((t) => known.add(t));
    const leaked = tilesInEvent(redactEvent(e, viewer)).filter((t) => !known.has(t));
    if (leaked.length > 0) throw new Error(`${e.type} shows ${leaked} to ${viewer}`);
  }
}

const tally: Record<string, number> = {};
const count = (what: string): void => void (tally[what] = (tally[what] ?? 0) + 1);

function playGame(seed: string, standard: boolean): GameState {
  const rng = createRng(`play:${seed}`);
  const rules = standard ? { ...DEFAULT_RULES } : randomRules(rng);
  let state = createGame({ card: rng.pick([EXAMPLE_CARD, BUNDLED_CARDS[0]]), rules }, seed);
  const rigged = rng.int(3) > 0;
  let rigDone = !rigged;
  let steps = 0;
  let challenges = 0;

  while (state.phase.type !== 'gameOver') {
    if (++steps > 3000) throw new Error(`${seed}: does not end`);
    if (!rigDone && state.phase.type === 'turn') {
      // Random play hardly ever wins, so start two seats close to a winning hand. (Copy: `state` may be frozen.)
      state = { ...structuredClone(state), options: state.options };
      for (const s of rng.shuffle(SEATS).slice(0, 2)) {
        const { groups } = rng.pick(expandHand(rng.pick(state.options.card.hands)));
        const tiles = groups.flatMap((g) => Array.from({ length: g.size }, () => g.kind));
        rigRack(state, s, rng.shuffle(tiles).slice(0, 12));
      }
      burnWall(state, rng.int(70));
      rigDone = true;
      // Restart the log from these racks so that the event check below still adds up.
      for (const viewer of [null, ...SEATS]) checkEvents(state, viewer);
      state.log = [{ seq: 0, type: 'dealt', racks: perSeat((s) => [...state.seats[s].rack]) }];
    }

    const waiting = pendingSeats(state);
    if (waiting.some((s) => legalActions(state, s).length === 0)) throw new Error(`${seed}: a pending seat has no move`);
    let action: Action;
    if (waiting.length === 0 || (state.phase.type === 'callWindow' && rng.int(12) === 0)) {
      if (state.phase.type !== 'callWindow') throw new Error('nobody to act');
      action = { type: 'closeCallWindow', tile: state.phase.tile };
    } else {
      const seat = state.phase.type === 'callWindow' && rng.int(8) === 0 ? rng.pick(SEATS) : rng.pick(waiting);
      action = pickFrom(state, legalActions(state, seat).length > 0 ? seat : waiting[0], rng);
      if (action.type === 'challenge' && ++challenges > 50) continue;
    }

    if (steps % 5 === 0) {
      const probe = randomAction(state, rng);
      const { ok } = applyAction(state, probe);
      if (ok !== isOffered(state, probe)) throw new Error(`${seed}: legalActions and applyAction disagree on ${JSON.stringify(probe)}`);
      if (ok) count('legal probes');
    }
    if (!isOffered(state, action)) throw new Error(`${seed}: not offered ${JSON.stringify(action)}`);
    if (steps % 20 === 0) deepFreeze(state);
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`${seed}: ${JSON.stringify(action)} -> ${result.error.message}`);
    state = result.state;
    for (const e of result.events) count(e.type);
    checkInvariants(state);
    if (steps % 25 === 0) checkSecrecy(state, rng.pick([null, ...SEATS]), rng);
  }
  for (const viewer of [null, ...SEATS]) checkEvents(state, viewer);
  const { result } = state.phase;
  count(result.type === 'wall' ? result.reason : result.selfDrawn ? 'self-pick' : 'discard win');
  return state;
}

describe('fuzz soak', () => {
  it(`plays random games to the end`, { timeout: 60_000 + GAMES * 200 }, () => {
    const start = performance.now();
    let played = 0;
    while (played < GAMES && performance.now() - start < BUDGET_MS) {
      playGame(`soak-${played}`, played % 2 === 0);
      played++;
    }
    console.log(`${played} games in ${Math.round((performance.now() - start) / 1000)} s`, JSON.stringify(tally));
    if (played < 1000) return; // too few to expect every kind of event
    for (const what of ['wall-empty', 'all-dead', 'self-pick', 'discard win', 'exposed', 'jokerExchanged', 'blankExchanged', 'blindRefused', 'handDead', 'challenged']) {
      expect(tally[what], what).toBeGreaterThan(0);
    }
  });

  it('is deterministic and survives saving at any point', { timeout: 60_000 }, () => {
    const a = playGame('again', true);
    expect(playGame('again', true)).toEqual(a);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
    let state = createGame({ card: EXAMPLE_CARD, rules: { ...DEFAULT_RULES } }, 'json');
    const rng = createRng('json');
    for (let i = 0; i < 60 && state.phase.type !== 'gameOver'; i++) {
      const seat = pendingSeats(state)[0];
      const action: Action =
        seat === undefined ? { type: 'closeCallWindow', tile: (state.phase as { tile: TileId }).tile } : pickFrom(state, seat, rng);
      const saved = JSON.parse(JSON.stringify(state)) as GameState;
      expect(saved).toEqual(state);
      const next = applyAction(state, action);
      expect(applyAction(saved, action)).toEqual(next);
      if (!next.ok) throw new Error(next.error.message);
      state = next.state;
      expect(sortTiles(state.seats[0].rack)).toEqual(state.seats[0].rack);
    }
  });
});
