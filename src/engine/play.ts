/** Turns, the call window, dead hands and the end of the game (docs/RULES.md sections 5-12). */
import { isBlank, isJoker, kindOf, perSeat, seatsAfter, turnDistance } from '../core';
import type { Seat, TileId } from '../core';
import { canExpose, causeOfDeath, isHotDiscard, isOnTable, winningMatches } from './hands';
import { scoreWin } from './score';
import { changeRack, emit, expectPhase, isLive, kill, passTurn, reject, requireInRack } from './state';
import type { CallWindowPhase, Claim, Exposure, GameEvent, GameResult, GameState, TurnPhase } from './types';

type Expose = Extract<Claim, { type: 'expose' }>;

// ───────────────────────────── Turn

function expectOwnTurn(draft: GameState, seat: Seat): TurnPhase {
  const phase = expectPhase(draft, 'turn');
  if (phase.seat !== seat) reject('not-your-turn', 'It is not your turn.');
  return phase;
}

export function draw(draft: GameState, seat: Seat): void {
  if (expectPhase(draft, 'draw').seat !== seat) reject('not-your-turn', 'It is not your turn.');
  const tile = draft.wall.shift()!; // passTurn never starts a draw with an empty wall
  changeRack(draft, seat, [], [tile]);
  draft.phase = { type: 'turn', seat, after: 'draw', drawn: tile };
  emit(draft, { type: 'drew', seat, tile, wallCount: draft.wall.length });
}

export function discard(draft: GameState, seat: Seat, tile: TileId): void {
  expectOwnTurn(draft, seat);
  requireInRack(draft, seat, [tile]);
  changeRack(draft, seat, [tile], []);
  draft.discards.push({ tile, by: seat, claimedBy: null, swappedForBlank: null });
  emit(draft, { type: 'discarded', seat, tile });
  if (isJoker(tile) || isBlank(tile)) {
    closeUnclaimed(draft, seat); // R6.3: a dead tile opens no window
    return;
  }
  const strict = draft.options.rules.mahjongMode === 'strict';
  draft.phase = {
    type: 'callWindow',
    tile,
    discarder: seat,
    eligible: seatsAfter(seat).filter(
      (s) => isLive(draft, s) && (strict || canExpose(draft, s, tile) || winningMatches(draft, s, tile).length > 0),
    ),
    responses: perSeat(() => null),
  };
}

/** R7.10, R10.8: may live players take jokers from this exposure? */
export function jokersAvailable(state: GameState, owner: Seat, exposure: Exposure): boolean {
  const { dead } = state.seats[owner];
  if (!exposure.tiles.some(isJoker)) return false;
  if (!dead) return true;
  if (!state.options.rules.deadHandJokersExchangeable) return false;
  // Ids grow over time, so in manual mode this also covers groups exposed after the one that broke the hand.
  return dead.exposureId === null || exposure.id < dead.exposureId;
}

export function exchangeJoker(draft: GameState, seat: Seat, tile: TileId, owner: Seat, exposureId: number): void {
  const phase = expectOwnTurn(draft, seat);
  requireInRack(draft, seat, [tile]);
  const { exposures } = draft.seats[owner];
  const at = exposures.findIndex((e) => e.id === exposureId);
  if (at < 0) reject('illegal-exchange', 'That exposed group is not there.');
  const exposure = exposures[at];
  if (!jokersAvailable(draft, owner, exposure)) reject('illegal-exchange', 'No joker can be taken from that exposure.');
  if (kindOf(tile) !== exposure.kind) reject('illegal-exchange', 'The tile must match the exposure.');

  const joker = exposure.tiles.find(isJoker)!;
  exposures[at] = { ...exposure, tiles: exposure.tiles.map((t) => (t === joker ? tile : t)) };
  changeRack(draft, seat, [tile], [joker]);
  if (phase.drawn === tile) phase.drawn = null;
  emit(draft, { type: 'jokerExchanged', seat, owner, exposureId, tile, joker });
}

/** Discards that a blank can fetch (R14.2). */
export const retrievable = (state: GameState): TileId[] =>
  state.discards.filter((d) => isOnTable(d) && !isJoker(d.tile) && !isBlank(d.tile)).map((d) => d.tile);

export function exchangeBlank(draft: GameState, seat: Seat, blank: TileId, wanted: TileId): void {
  const phase = expectOwnTurn(draft, seat);
  requireInRack(draft, seat, [blank]);
  if (!isBlank(blank)) reject('illegal-exchange', 'Only a blank can be swapped for a discard.');
  if (!retrievable(draft).includes(wanted)) reject('illegal-exchange', 'That tile cannot be taken.');
  // A retrieved tile can be discarded again, so look for the record that is still on the table.
  const at = draft.discards.findIndex((d) => d.tile === wanted && isOnTable(d));
  draft.discards[at] = { ...draft.discards[at], swappedForBlank: blank };
  changeRack(draft, seat, [blank], [wanted]);
  if (phase.drawn === blank) phase.drawn = null;
  emit(draft, { type: 'blankExchanged', seat, blank, tile: wanted });
}

export function declareMahjong(draft: GameState, seat: Seat): void {
  const phase = expectOwnTurn(draft, seat);
  if (winningMatches(draft, seat).length === 0) {
    if (draft.options.rules.mahjongMode === 'guarded') reject('not-mahjong', 'This is not a winning hand.');
    kill(draft, seat, { reason: 'false-mahjong', exposureId: null });
    passTurn(draft, seat); // R11.5: no discard
    return;
  }
  if (phase.after === 'call' && completeBeforeExchanges(draft, seat)) {
    // The called discard completed the hand, so this is a win on that discard (R13.5).
    const { id, claimed, from } = draft.seats[seat].exposures[draft.seats[seat].exposures.length - 1];
    return win(draft, seat, claimed, from, isHotDiscard(draft, claimed, id));
  }
  const exchanged = exchangesThisTurn(draft).length > 0;
  win(draft, seat, phase.after === 'draw' && !exchanged ? phase.drawn : null, null, false);
}

type Exchange = Extract<GameEvent, { type: 'jokerExchanged' | 'blankExchanged' }>;

/** Exchanges made since the turn began, latest first. */
function exchangesThisTurn(state: GameState): Exchange[] {
  const found: Exchange[] = [];
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i];
    if (e.type === 'jokerExchanged' || e.type === 'blankExchanged') found.push(e);
    else if (e.type === 'drew' || e.type === 'exposed') break;
  }
  return found;
}

/**
 * R7.8: an exchange makes the win self-picked only if it completed the hand. Otherwise a needless swap after calling
 * the winning discard would make the other two players pay double.
 */
function completeBeforeExchanges(state: GameState, seat: Seat): boolean {
  let { rack, exposures } = state.seats[seat];
  const swap = (tiles: TileId[], out: TileId, back: TileId): TileId[] => tiles.map((t) => (t === out ? back : t));
  for (const e of exchangesThisTurn(state)) {
    if (e.type === 'blankExchanged') rack = swap(rack, e.tile, e.blank);
    else {
      rack = swap(rack, e.joker, e.tile);
      exposures = exposures.map((x) => (x.id === e.exposureId ? { ...x, tiles: swap(x.tiles, e.tile, e.joker) } : x));
    }
  }
  const seats = perSeat((s) => (s === seat ? { ...state.seats[s], rack, exposures } : state.seats[s]));
  return winningMatches({ ...state, seats }, seat).length > 0;
}

function win(draft: GameState, winner: Seat, winningTile: TileId | null, discarder: Seat | null, hotWall: boolean): void {
  const match = winningMatches(draft, winner)[0];
  const result: GameResult = {
    type: 'mahjong',
    winner,
    match,
    winningTile,
    selfDrawn: discarder === null,
    discarder,
    score: scoreWin({ match, winner, discarder, hotWall }),
    racks: perSeat((s) => [...draft.seats[s].rack]),
  };
  draft.phase = { type: 'gameOver', result };
  emit(draft, { type: 'gameOver', result });
}

// ───────────────────────────── Call window

export function claim(draft: GameState, seat: Seat, wanted: Claim): void {
  const phase = expectPhase(draft, 'callWindow');
  if (!phase.eligible.includes(seat)) reject('illegal-claim', 'You cannot use this discard.');
  if (phase.responses[seat]) reject('already-submitted', 'You have already answered.');
  if (wanted.type === 'expose') requireLegalExposure(draft, seat, phase.tile, wanted);
  if (wanted.type === 'mahjong' && !canClaimMahjong(draft, seat, phase.tile)) {
    reject('not-mahjong', 'That tile does not complete a winning hand.');
  }
  phase.responses[seat] = wanted.type === 'expose' ? { type: 'expose', tiles: [...wanted.tiles] } : { type: wanted.type };
  resolveWindow(draft, false);
}

const canClaimMahjong = (state: GameState, seat: Seat, tile: TileId): boolean =>
  state.options.rules.mahjongMode === 'strict' || winningMatches(state, seat, tile).length > 0;

function requireLegalExposure(draft: GameState, seat: Seat, discarded: TileId, { tiles }: Expose): void {
  requireInRack(draft, seat, tiles);
  if (tiles.length < 2 || tiles.length > 5) reject('illegal-claim', 'A group needs 3 to 6 tiles.');
  if (tiles.some((t) => !isJoker(t) && kindOf(t) !== kindOf(discarded))) {
    reject('illegal-claim', 'A group is made of identical tiles and jokers.');
  }
  if (tiles.length === draft.seats[seat].rack.length) reject('illegal-claim', 'You need a tile left to discard.');
}

/** Host timeout: missing answers count as passes. */
export function closeCallWindow(draft: GameState, tile: TileId): void {
  if (expectPhase(draft, 'callWindow').tile !== tile) reject('wrong-phase', 'Too late: that discard can no longer be called.');
  resolveWindow(draft, true);
}

/** Act on the best claim once no missing answer could beat it (R6.14-17). `closing` = nobody else will answer. */
function resolveWindow(draft: GameState, closing: boolean): void {
  const phase = draft.phase as CallWindowPhase;
  for (;;) {
    const waiting = closing ? [] : phase.eligible.filter((s) => phase.responses[s] === null);
    const best = bestClaimant(phase);
    if (best === null) {
      if (waiting.length === 0) closeUnclaimed(draft, phase.discarder);
      return;
    }
    if (waiting.some((s) => couldBeat(draft, phase, s, best))) return;
    const answer = phase.responses[best]!;
    if (answer.type === 'expose') return expose(draft, phase, best, answer);
    if (winningMatches(draft, best, phase.tile).length > 0) {
      const hot = isHotDiscard(draft, phase.tile);
      takeDiscard(draft, best);
      changeRack(draft, best, [], [phase.tile]);
      return win(draft, best, phase.tile, phase.discarder, hot);
    }
    // R11.4: a false call kills the hand and the other claims go on.
    phase.responses[best] = { type: 'pass' };
    kill(draft, best, { reason: 'false-mahjong', exposureId: null });
  }
}

/** Nearest seat claiming Mahjong, else nearest seat claiming an exposure, else null. */
function bestClaimant(phase: CallWindowPhase): Seat | null {
  const order = seatsAfter(phase.discarder);
  const first = (type: Claim['type']): Seat | undefined => order.find((s) => phase.responses[s]?.type === type);
  return first('mahjong') ?? first('expose') ?? null;
}

function couldBeat(state: GameState, phase: CallWindowPhase, seat: Seat, best: Seat): boolean {
  const nearer = turnDistance(phase.discarder, seat) < turnDistance(phase.discarder, best);
  if (phase.responses[best]!.type === 'expose') return nearer || canClaimMahjong(state, seat, phase.tile);
  return nearer && canClaimMahjong(state, seat, phase.tile);
}

function takeDiscard(draft: GameState, by: Seat): void {
  const last = draft.discards.length - 1;
  draft.discards[last] = { ...draft.discards[last], claimedBy: by };
}

function expose(draft: GameState, phase: CallWindowPhase, seat: Seat, { tiles }: Expose): void {
  const exposure: Exposure = {
    id: draft.seats.reduce((n, s) => n + s.exposures.length, 0), // exposures are never removed
    kind: kindOf(phase.tile),
    tiles: [phase.tile, ...tiles],
    claimed: phase.tile,
    from: phase.discarder,
  };
  takeDiscard(draft, seat);
  changeRack(draft, seat, tiles, []);
  draft.seats[seat].exposures.push(exposure);
  emit(draft, { type: 'exposed', seat, exposure });
  markDeadHands(draft, [seat, ...seatsAfter(seat)]);
  if (isLive(draft, seat)) draft.phase = { type: 'turn', seat, after: 'call', drawn: null };
  else passTurn(draft, seat); // R10.7
}

function closeUnclaimed(draft: GameState, discarder: Seat): void {
  markDeadHands(draft, [...seatsAfter(discarder), discarder]);
  passTurn(draft, discarder);
}

// ───────────────────────────── Dead hands

/** R10.4 auto mode: check every exposed player when a window closes. */
function markDeadHands(draft: GameState, order: readonly Seat[]): void {
  if (draft.options.rules.deadHandMode !== 'auto') return;
  for (const s of order) {
    const dead = isLive(draft, s) ? causeOfDeath(draft, s) : null;
    if (dead) kill(draft, s, dead);
  }
}

/** R10.4 manual mode: live players with exposures whom `seat` may challenge now. */
export function challengeable(state: GameState, seat: Seat): Seat[] {
  const { phase } = state;
  if (state.options.rules.deadHandMode !== 'manual' || !isLive(state, seat)) return [];
  if (phase.type !== 'callWindow' && !(phase.type === 'turn' && phase.seat === seat)) return [];
  return seatsAfter(seat).filter((s) => isLive(state, s) && state.seats[s].exposures.length > 0);
}

export function challenge(draft: GameState, seat: Seat, target: Seat): void {
  if (!challengeable(draft, seat).includes(target)) reject('illegal-claim', 'You cannot challenge that player now.');
  // The discard in an open window can still be claimed, so it is not gone yet.
  const dead = causeOfDeath(draft, target, draft.phase.type === 'callWindow' ? draft.phase.tile : null);
  emit(draft, { type: 'challenged', seat, target, upheld: dead !== null });
  if (!dead) return;
  kill(draft, target, dead);
  const { phase } = draft;
  if (phase.type === 'callWindow' && phase.eligible.includes(target)) {
    phase.responses[target] = { type: 'pass' };
    resolveWindow(draft, false);
  }
}
