/**
 * A tiny stand-in for src/engine, for unit tests of the session alone. It follows the engine contract's shapes but
 * not the rules: one Charleston pass, then courtesy, then turns. Tests steer call windows through `script`.
 */
import { createRng, fullSet, perSeat, seatsAfter } from '../../core';
import type { Seat } from '../../core';
import type {
  Action, ActionResult, Claim, GameEvent, GameEventBody, GameOptions, GameState, LegalAction, PhaseView, SeatView,
  TableView,
} from '../../engine/types';

export const script = {
  /** Seats that can use a discard by `by`. */
  eligible: (_by: Seat, _state: GameState): Seat[] => [],
  /** Tiles left in the wall after the deal. */
  wallSize: 8,
};
export const resetScript = () => {
  script.eligible = () => [];
  script.wallSize = 8;
};

export const DEFAULT_RULES = {
  secondCharleston: true, blindPass: true, courtesyPass: true, deadHandMode: 'auto' as const,
  deadHandJokersExchangeable: true, mahjongMode: 'guarded' as const, dealerStaysOnWallGame: false, hotWall: false,
  blanks: 0 as const, atomic: false,
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const emit = (s: GameState, body: GameEventBody) => void s.log.push({ seq: s.log.length, ...body } as GameEvent);

export function createGame(options: GameOptions, seed: string): GameState {
  const deck = createRng(seed).shuffle(fullSet());
  const seats = perSeat((seat) => ({
    rack: deck.splice(0, seat === 0 ? 14 : 13).sort((a, b) => a - b),
    exposures: [],
    dead: null,
  }));
  // Keep every tile somewhere: what the short wall leaves out is parked as old discards.
  const rest = deck.splice(script.wallSize);
  const state: GameState = {
    version: 1,
    seed,
    options: clone(options),
    wall: deck,
    seats,
    discards: rest.map((tile) => ({ tile, by: 0 as Seat, claimedBy: null, swappedForBlank: null })),
    phase: {
      type: 'charleston', round: 1, direction: 'right', blindAllowed: false, mustPassOwn: null,
      submitted: perSeat(() => null),
    },
    log: [],
  };
  emit(state, { type: 'dealt', racks: perSeat((s) => [...seats[s].rack]) });
  return state;
}

export function pendingSeats({ phase }: GameState): Seat[] {
  const all: Seat[] = [0, 1, 2, 3];
  switch (phase.type) {
    case 'charleston':
      return all.filter((s) => phase.submitted[s] === null);
    case 'charlestonVote':
      return all.filter((s) => phase.stop[s] === null);
    case 'courtesy':
      return all.filter((s) => phase.offers[s] === null);
    case 'draw':
    case 'turn':
      return [phase.seat];
    case 'callWindow':
      return phase.eligible.filter((s) => phase.responses[s] === null);
    case 'gameOver':
      return [];
  }
}

export function legalActions(state: GameState, seat: Seat): LegalAction[] {
  if (!pendingSeats(state).includes(seat)) return [];
  const { rack } = state.seats[seat];
  switch (state.phase.type) {
    case 'charleston':
      return [{ type: 'pass', tiles: rack, maxBlind: 0 }];
    case 'charlestonVote':
      return [{ type: 'charlestonVote' }];
    case 'courtesy':
      return [{ type: 'courtesy', tiles: rack, max: 3 }];
    case 'draw':
      return [{ type: 'draw' }];
    case 'turn':
      return [{ type: 'discard', tiles: rack }];
    case 'callWindow':
      return [{ type: 'claim', exposures: [], mahjong: [] }];
    case 'gameOver':
      return [];
  }
}

const fail = (message: string): ActionResult => ({ ok: false, error: { code: 'wrong-phase', message } });

export function applyAction(input: GameState, action: Action): ActionResult {
  const s = clone(input);
  const phase = s.phase;
  const done = (): ActionResult => ({ ok: true, state: s, events: s.log.slice(input.log.length) });

  if (action.type === 'closeCallWindow') {
    if (phase.type !== 'callWindow' || phase.tile !== action.tile) return fail('No such window.');
    resolve(s);
    return done();
  }
  const { seat } = action;
  if (!pendingSeats(s).includes(seat)) return fail('Not waiting for you.');
  const rack = s.seats[seat].rack;

  if (action.type === 'pass' && phase.type === 'charleston') {
    if (action.tiles.length !== 3 || !action.tiles.every((t) => rack.includes(t))) return fail('Pass 3 tiles.');
    phase.submitted[seat] = { tiles: action.tiles, blind: 0 };
    emit(s, { type: 'submitted', seat, what: 'pass' });
    if (phase.submitted.every(Boolean)) {
      const sent = perSeat((from) => phase.submitted[from]!.tiles);
      const received = perSeat((to) => sent[(to + 3) % 4]);
      for (const to of [0, 1, 2, 3] as const) {
        s.seats[to].rack = s.seats[to].rack.filter((t) => !sent[to].includes(t)).concat(received[to]).sort((a, b) => a - b);
      }
      emit(s, { type: 'charlestonPassed', round: 1, direction: 'right', sent, received, blind: [0, 0, 0, 0] });
      s.phase = { type: 'courtesy', offers: perSeat(() => null) };
    }
  } else if (action.type === 'courtesy' && phase.type === 'courtesy') {
    phase.offers[seat] = action.tiles;
    emit(s, { type: 'submitted', seat, what: 'courtesy' });
    if (phase.offers.every(Boolean)) s.phase = { type: 'turn', seat: 0, after: 'deal', drawn: null };
  } else if (action.type === 'draw' && phase.type === 'draw') {
    const tile = s.wall.shift()!;
    rack.push(tile);
    s.phase = { type: 'turn', seat, after: 'draw', drawn: tile };
    emit(s, { type: 'drew', seat, tile, wallCount: s.wall.length });
  } else if (action.type === 'discard' && phase.type === 'turn') {
    if (!rack.includes(action.tile)) return fail('Not in your rack.');
    s.seats[seat].rack = rack.filter((t) => t !== action.tile);
    s.discards.push({ tile: action.tile, by: seat, claimedBy: null, swappedForBlank: null });
    emit(s, { type: 'discarded', seat, tile: action.tile });
    s.phase = {
      type: 'callWindow', tile: action.tile, discarder: seat,
      eligible: script.eligible(seat, s).filter((e) => e !== seat), responses: perSeat(() => null),
    };
  } else if (action.type === 'claim' && phase.type === 'callWindow') {
    phase.responses[seat] = action.claim;
    if (pendingSeats(s).length === 0) resolve(s);
  } else {
    return fail('Not possible now.');
  }
  return done();
}

/** Mahjong beats exposure, then the nearest seat. A Mahjong claim always wins the game in this fake. */
function resolve(s: GameState): void {
  const phase = s.phase;
  if (phase.type !== 'callWindow') return;
  const { discarder, tile } = phase;
  const first = (type: Claim['type']) => seatsAfter(discarder).find((seat) => phase.responses[seat]?.type === type);
  const winner = first('mahjong');
  const caller = first('expose');
  if (winner !== undefined) {
    s.discards[s.discards.length - 1].claimedBy = winner;
    s.seats[winner].rack.push(tile);
    const deltas = perSeat((seat) => (seat === winner ? 100 : seat === discarder ? -50 : -25));
    const result = {
      type: 'mahjong' as const, winner, winningTile: tile, selfDrawn: false, discarder,
      match: { handId: 'evens-pungs' } as never,
      score: { base: 25, jokerless: false, payments: [], deltas },
      racks: perSeat((seat) => s.seats[seat].rack),
    };
    s.phase = { type: 'gameOver', result };
    emit(s, { type: 'gameOver', result });
  } else if (caller !== undefined) {
    const claim = phase.responses[caller] as Extract<Claim, { type: 'expose' }>;
    s.discards[s.discards.length - 1].claimedBy = caller;
    const exposure = { id: s.log.length, kind: '1B' as const, tiles: [tile, ...claim.tiles], claimed: tile, from: discarder };
    s.seats[caller].rack = s.seats[caller].rack.filter((t) => !claim.tiles.includes(t));
    s.seats[caller].exposures.push(exposure);
    s.phase = { type: 'turn', seat: caller, after: 'call', drawn: null };
    emit(s, { type: 'exposed', seat: caller, exposure });
  } else if (s.wall.length === 0) {
    const result = { type: 'wall' as const, reason: 'wall-empty' as const, racks: perSeat((seat) => s.seats[seat].rack) };
    s.phase = { type: 'gameOver', result };
    emit(s, { type: 'gameOver', result });
  } else {
    s.phase = { type: 'draw', seat: ((discarder + 1) % 4) as Seat };
  }
}

export function tableViewFor(state: GameState): TableView {
  return viewOf(state, null);
}

export function viewFor(state: GameState, seat: Seat): SeatView {
  return { ...viewOf(state, seat), seat, rack: [...state.seats[seat].rack], legal: legalActions(state, seat) };
}

function viewOf(state: GameState, seat: Seat | null): TableView {
  const p = state.phase;
  const mine = <T>(values: (T | null)[]) => (seat === null ? null : values[seat]);
  const ready = (values: unknown[]) => perSeat((s) => values[s] !== null);
  let phase: PhaseView;
  if (p.type === 'charleston') {
    const { submitted, ...rest } = p;
    phase = { ...rest, ready: ready(submitted), mine: mine(submitted) };
  } else if (p.type === 'charlestonVote') phase = { type: p.type, ready: ready(p.stop), mine: mine(p.stop) };
  else if (p.type === 'courtesy') phase = { type: p.type, ready: ready(p.offers), mine: mine(p.offers) };
  else if (p.type === 'turn') phase = { ...p, drawn: p.seat === seat ? p.drawn : null };
  else if (p.type === 'callWindow') phase = { type: p.type, tile: p.tile, discarder: p.discarder, mine: mine(p.responses) };
  else phase = p;
  return {
    cardId: state.options.card.id,
    rules: state.options.rules,
    phase,
    seats: perSeat((s) => ({ rackCount: state.seats[s].rack.length, exposures: state.seats[s].exposures, dead: null })),
    discards: state.discards,
    wallCount: state.wall.length,
    eventCount: state.log.length,
  };
}

export function redactEvent(event: GameEvent, seat: Seat | null): GameEvent {
  const own = <T>(values: [T, T, T, T]) => perSeat((s) => (s === seat ? values[s] : null)) as never;
  if (event.type === 'dealt') return { ...event, racks: own(event.racks) };
  if (event.type === 'charlestonPassed') return { ...event, sent: own(event.sent), received: own(event.received) };
  if (event.type === 'drew' && event.seat !== seat) return { ...event, tile: null };
  return event;
}
