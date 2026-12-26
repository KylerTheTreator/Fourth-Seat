import { describe, expect, it } from 'vitest';
import { BUNDLED_CARDS, analyzeCard } from '../../../card';
import { SEATS, SEAT_WINDS, WIND_NAMES, createRng, isJoker, kindOf } from '../../../core';
import type { Seat } from '../../../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../../../engine';
import type { Action, GameState } from '../../../engine';
import type { TableSnapshot } from '../../../session';
import { T1, TUTORIAL_CARD } from '../card';
import { LEARNER, NORTH, SOUTH, WEST, kinds, rigGame } from '../rig';
import type { Rig } from '../rig';
import { ScriptedTable, closeWindow, courtesy, draw, passTiles, toss, vote } from '../scriptedTable';
import { advise } from './advice';
import { CoachMemory } from './memory';

const CARD = BUNDLED_CARDS[0];
const nameOf = (s: Seat): string => WIND_NAMES[SEAT_WINDS[s]];
const step = (state: GameState, action: Action): GameState => {
  const r = applyAction(state, action);
  if (!r.ok) throw new Error(`${JSON.stringify(action)}: ${r.error.message}`);
  return r.state;
};
const snapshotOf = (state: GameState, seat: Seat, table: ScriptedTable): TableSnapshot => ({
  ...table.getSnapshot(), card: state.options.card, view: viewFor(state, seat),
});

/** Whole games in which every player does what the coach says. */
function coachedGame(seed: string): { state: GameState; hints: Set<string>; slowest: number } {
  let state = createGame({ card: CARD, rules: { ...DEFAULT_RULES } }, seed);
  const shell = new ScriptedTable(rigGame({ start: 'charleston', racks: {} }, 'shell'));
  const memories = SEATS.map(() => new CoachMemory());
  const hints = new Set<string>();
  let slowest = 0;
  for (let i = 0; i < 600 && state.phase.type !== 'gameOver'; i++) {
    for (const s of SEATS) {
      const snapshot = snapshotOf(state, s, shell);
      const start = performance.now();
      const { hint, action, tiles, targets } = memories[s].advise(snapshot);
      slowest = Math.max(slowest, performance.now() - start);
      hints.add(hint.id);
      expect(memories[s].advise(snapshot).hint).toBe(hint); // the same position never changes its mind
      for (const text of [hint.text, hint.why]) expect(text).not.toMatch(/undefined|NaN|Infinity|null|\s\s|\.\.|, ?\.|: \.| [1-9][BCD]\b/);
      expect(hint.text.length, hint.text).toBeLessThan(150);
      expect(targets.length).toBeLessThanOrEqual(3);
      for (const t of tiles) expect(state.seats[s].rack).toContain(t);
      if (snapshot.view!.legal.length === 0) expect(action).toBeNull();
      else expect(action, hint.text).not.toBeNull();
    }
    const [seat] = pendingSeats(state);
    if (seat === undefined) {
      state = step(state, closeWindow(state)!);
      continue;
    }
    const { action } = advise(viewFor(state, seat), CARD, nameOf);
    if (action?.type === 'discard' && isJoker(action.tile)) expect(state.seats[seat].rack.every(isJoker)).toBe(true);
    if (action?.type === 'claim' && action.claim.type === 'expose') hints.add('called');
    state = step(state, action!); // throws if the advice was not legal
  }
  return { state, hints, slowest };
}

describe('coach in real games', () => {
  it('always gives legal advice, and following it finishes the game', () => {
    const seen = new Set<string>();
    let wins = 0;
    let deaths = 0;
    const slow: number[] = [];
    for (let n = 0; n < 10; n++) {
      const { state, hints, slowest } = coachedGame(`coach-${n}`);
      expect(state.phase.type).toBe('gameOver');
      if (state.phase.type === 'gameOver' && state.phase.result.type === 'mahjong') wins++;
      deaths += state.seats.filter((s) => s.dead?.reason === 'exposures').length;
      hints.forEach((h) => seen.add(h));
      slow.push(slowest);
    }
    expect(deaths).toBe(0);
    expect(wins).toBeGreaterThan(3);
    for (const id of ['CH1', 'D1', 'H1', 'H3', 'H4', 'K1', 'K2', 'called']) expect([...seen]).toContain(id);
    console.info(`coach: ${wins}/10 wins; hints ${[...seen].sort().join(' ')}; slowest advice ${slow.sort((x, y) => x - y)[5].toFixed(1)} ms (median game)`);
  }, 60_000);
});

// ───────────────────────────── Single positions, on the tutorial card

const table = (rig: Rig) => new ScriptedTable(rigGame(rig, 'coach'));
const coach = (t: ScriptedTable) => {
  const { action, hint, tiles } = advise(t.view, TUTORIAL_CARD, nameOf);
  return { id: hint.id, text: hint.text, why: hint.why, action, tiles: tiles.map(kindOf) };
};
const noop = () => {};

describe('advice', () => {
  it('Charleston: passes junk, never jokers, blind when tiles are short', () => {
    const t = table({
      start: 'charleston',
      racks: { 0: 'F 4B 8B 9C 1D 3D RD S S', [SOUTH]: 'F 2B 2B 4B 8B 8B 5D N 7C 1C 9D E J', [WEST]: '7B 9B 2C 3B 1C 4C 7D 9C F', [NORTH]: 'W W 9D 6B 3C 1D 2D 4D GD' },
    });
    const first = coach(t);
    expect(first).toMatchObject({ id: 'CH1', action: { type: 'pass', blind: 0 } });
    expect(first.text).toBe('Pass these: 1 Crak, 7 Crak and 5 Dot. They help your best hands the least.');
    t.play([passTiles(0, 'F 4B 8B'), passTiles(WEST, '7B 9B 2C'), passTiles(NORTH, 'W W 9D'), passTiles(LEARNER, '1C 9D E')], noop);
    t.play([passTiles(0, '9C 1D 3D'), passTiles(WEST, '3B 1C 4C'), passTiles(NORTH, '6B 3C 1D'), passTiles(LEARNER, '5D N 7C')], noop);
    expect(coach(t)).toMatchObject({ id: 'CH6', action: { blind: 1 }, tiles: ['3C', '1D'], text: 'Only 2 spare tiles: 3 Crak and 1 Dot? Pass 1 blind.' });
    t.play([passTiles(0, 'RD S S'), passTiles(WEST, '7D 9C F'), passTiles(NORTH, '2D 4D GD'), passTiles(LEARNER, '3C 1D F')], noop);
    expect(coach(t)).toMatchObject({ id: 'CH7', action: { type: 'charlestonVote', stop: true } });
    t.play([vote(0, false), vote(WEST, false), vote(NORTH, false), vote(LEARNER, true)], noop);
    expect(coach(t).id).toBe('CH9');
    t.play([courtesy(0, ''), courtesy(WEST, ''), courtesy(NORTH, ''), courtesy(LEARNER, '')], noop);
    expect(coach(t).action).toBeNull();
  });

  it('own turn: throws what no hand needs, and waits by naming the tiles', () => {
    const t = table({ start: { draw: SOUTH }, racks: { [SOUTH]: 'F F F 2B 2B 4B 4B 6B 8B 8B 8B J S' }, wall: 'W' });
    t.play([draw(LEARNER)], noop);
    expect(coach(t)).toMatchObject({ id: 'D1', action: { type: 'discard' } });
    expect(['S', 'W']).toContain(coach(t).tiles[0]);
    const waiting = table({
      start: { draw: WEST }, racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B J' }, exposures: { [SOUTH]: ['8B 8B 8B 8B'] },
    });
    expect(coach(waiting)).toMatchObject({ id: 'H4', text: 'One away! Watch for a 4 Bam or a Flower.' });
  });

  it('calls: helps, saves jokers, refuses dead groups and concealed plans', () => {
    const call = (rack: string, tile: string, exposures?: string[]) => {
      const t = table({ start: { draw: WEST }, racks: { [SOUTH]: rack }, exposures: exposures && { [SOUTH]: exposures }, wall: tile });
      t.play([draw(WEST), toss(WEST, tile)], noop);
      return coach(t);
    };
    expect(call('F F F 2B 2B 4B 4B 6B 8B 8B 8B J S', '8B')).toMatchObject({ tiles: ['8B', '8B', '8B'], action: { claim: { type: 'expose' } } });
    expect(call('F F 2B 2B 4B 4B 6B 6B J', 'F', ['8B 8B 8B 8B'])).toMatchObject({ id: 'K1', action: { claim: { type: 'mahjong' } } });
    expect(call('F F F 2B 2B 4B 4B 6B 8B 8B 9C 9C J', '9C')).toMatchObject({ id: 'K4', action: { claim: { type: 'pass' } } });
    expect(call('N N S S 2B 2B 4B 4B 6B F F 9C J', 'F').id).toMatch(/K[03]/);
  });

  it('joker swaps: for the win, or because a joker is better', () => {
    const t = table({
      start: { turn: SOUTH, after: 'draw' },
      racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B 5C W' }, exposures: { [SOUTH]: ['8B 8B 8B 8B'], [NORTH]: ['5C 5C J'] },
    });
    expect(coach(t)).toMatchObject({ id: 'J1', tiles: ['5C'], text: 'Don’t discard your 5 Crak: swap it for North’s Joker. Tap the Joker button.' });
    const win = table({
      start: { turn: SOUTH, after: 'draw' },
      racks: { [SOUTH]: 'F F 2B 2B 4B 4B 4B 6B 6B 5C' }, exposures: { [SOUTH]: ['8B 8B 8B 8B'], [NORTH]: ['5C 5C J'] },
    });
    expect(coach(win)).toMatchObject({ id: 'J2', action: { type: 'exchangeJoker', owner: NORTH } });
  });

  it('defends: throws nothing a two-group player can use', () => {
    const t = table({
      start: { turn: SOUTH, after: 'draw' },
      racks: { [SOUTH]: '4D S E W 1C 3C 5C 7B 9B 3B 9D 7D 6C 8C' }, exposures: { [NORTH]: ['N N N', 'RD RD RD RD'] },
      wallCount: 18, notDiscarded: 'E S W',
    });
    const { id, tiles, text } = coach(t);
    expect(id).toBe('D6');
    expect(['S', 'E', 'W']).not.toContain(tiles[0]);
    expect(text).toMatch(/Play safe/);
  });
});

describe('naming hands', () => {
  const onCard = (hand: string, rig: Rig) => {
    const card = { ...CARD, hands: CARD.hands.filter((h) => h.id === hand) };
    const t = table(rig);
    return advise(t.view, card, nameOf);
  };

  it('names an "any number" hand with the numbers being collected, not the lowest that fit', () => {
    const { targets, hint } = onCard('run-barrel', { start: { turn: SOUTH, after: 'draw' }, racks: { [SOUTH]: '5B 5B 5B 6B 6B 6B 6B 7B 7B 7B 8B 8B N S' } });
    expect(targets[0].name).toBe('555 6666 7777 888');
    expect(hint.why).toContain('555 6666 7777 888');
  });

  it('names an "any wind" hand with the winds being collected', () => {
    const { targets } = onCard('wind-duet', { start: { turn: SOUTH, after: 'draw' }, racks: { [SOUTH]: 'W W W W S S S S RD RD GD GD 1B 2C' } });
    expect(targets[0].name.split(' ').slice(0, 2).sort()).toEqual(['SSSS', 'WWWW']);
  });

  it('says one away with a quint on the table', () => {
    const { hint } = onCard('quint-gap', { start: { draw: WEST }, racks: { [SOUTH]: 'F F 6C 6C 7B 7B 7B J' }, exposures: { [SOUTH]: ['5B 5B 5B 5B J'] } });
    expect(hint).toMatchObject({ id: 'H4' });
    expect(hint.text).toContain('7 Bam');
  });
});

describe('memory', () => {
  const pick = (t: ScriptedTable, text: string) => {
    const rack = [...t.view.rack];
    return kinds(text).map((k) => rack.splice(rack.findIndex((x) => kindOf(x) === k), 1)[0]);
  };

  it('warns about lifted tiles, and only then', () => {
    const memory = new CoachMemory();
    const t = table({
      start: { turn: SOUTH, after: 'draw' },
      racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 8B 8B 8B S W 9C J' }, exposures: { [NORTH]: ['N N N', 'RD RD RD RD'] },
    });
    const say = (text: string) => memory.advise(t.getSnapshot(), { tiles: pick(t, text), blind: 0 }).hint;
    expect(say('').id).toBe('D1');
    expect(say('J').id).toBe('D5');
    expect(say('S')).toMatchObject({ id: 'D2', text: 'That discard is risky: North may need South (their Norths and Red Dragons suggest it).' });
    expect(say('6B').id).toBe('D4');
    expect(say('9C').id).toBe('D1');
  });

  it('warns about Charleston choices', () => {
    const memory = new CoachMemory();
    const t = table({ start: 'charleston', racks: { [SOUTH]: 'F F 2B 2B 4B 4B 8B 8B 5D 5D N 7C J' } });
    const say = (text: string) => memory.advise(t.getSnapshot(), { tiles: pick(t, text), blind: 0 }).hint.id;
    expect(say('J')).toBe('CH5');
    expect(say('2B')).toBe('CH2');
    expect(say('F')).toBe('CH4');
    expect(say('5D 5D')).toBe('CH3');
    expect(say('N 7C')).toBe('CH1');
  });

  it('never warns against its own suggestion', () => {
    for (const rig of [
      { start: 'charleston', racks: { [SOUTH]: 'F F 2B 2B 4B 4B 8B 8B 6B 6B 7C J J' } },
      { start: { turn: SOUTH, after: 'draw' }, racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B 8B 8B 8B E W S' }, exposures: { [NORTH]: ['N N N', 'RD RD RD RD'] } },
    ] satisfies Rig[]) {
      const memory = new CoachMemory();
      const snapshot = table(rig).getSnapshot();
      const { hint, tiles } = memory.advise(snapshot);
      expect(tiles.length).toBeGreaterThan(0);
      for (let n = 1; n <= tiles.length; n++) expect(memory.advise(snapshot, { tiles: tiles.slice(0, n), blind: 0 }).hint).toBe(hint);
    }
  });

  it('reports the result', () => {
    const memory = new CoachMemory();
    const t = table({ start: { draw: 0 }, racks: { [SOUTH]: 'F F 2B 2B 4B 4B 6B 6B J' }, exposures: { [SOUTH]: ['8B 8B 8B 8B'] }, wall: 'F' });
    memory.advise(t.getSnapshot());
    t.play([draw(0), toss(0, 'F')], noop);
    expect(memory.advise(t.getSnapshot()).hint.id).toBe('K1');
    t.trySubmit({ type: 'claim', seat: LEARNER, claim: { type: 'mahjong' } });
    expect(memory.advise(t.getSnapshot()).hint).toMatchObject({ id: 'E5', text: 'Mahjong! FFF 22 444 66 8888: you earned 100 points.' });
  });

  it('starts afresh in a new game', () => {
    const memory = new CoachMemory();
    const t = table({ start: 'charleston', racks: {} });
    memory.advise(t.getSnapshot());
    const again = memory.advise({ ...t.getSnapshot(), gameNumber: 2 });
    expect(again.hint.id).toMatch(/^CH/);
  });

  it('agrees with the analyzer about the closest hand', () => {
    const rng = createRng('racks');
    for (let i = 0; i < 20; i++) {
      const state = createGame({ card: CARD, rules: { ...DEFAULT_RULES } }, `r${rng.int(1e6)}`);
      const view = viewFor(state, 1);
      const { targets } = advise(view, CARD, nameOf);
      expect(targets[0].handId).toBe(analyzeCard(CARD, view.rack.map(kindOf), [])[0].handId);
    }
    expect(TUTORIAL_CARD.hands[0].id).toBe(T1);
  });
});
