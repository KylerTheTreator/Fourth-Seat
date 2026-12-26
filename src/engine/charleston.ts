/** The Charleston, its vote, and the courtesy pass (docs/RULES.md section 4). */
import { EAST, SEATS, acrossFrom, createRng, isJoker, passTarget, perSeat, sortTiles } from '../core';
import type { PassDirection, PerSeat, Seat, TileId } from '../core';
import { changeRack, emit, expectPhase, reject, requireInRack } from './state';
import type { GameState, PassSelection } from './types';

const DIRECTIONS: Record<1 | 2, readonly PassDirection[]> = {
  1: ['right', 'across', 'left'],
  2: ['left', 'across', 'right'],
};

function startPass(draft: GameState, round: 1 | 2, index: number): void {
  draft.phase = {
    type: 'charleston',
    round,
    direction: DIRECTIONS[round][index],
    blindAllowed: index === 2 && draft.options.rules.blindPass,
    mustPassOwn: null,
    submitted: perSeat(() => null),
  };
}

function startCourtesy(draft: GameState): void {
  if (draft.options.rules.courtesyPass) draft.phase = { type: 'courtesy', offers: perSeat(() => null) };
  else startPlay(draft);
}

const startPlay = (draft: GameState): void => {
  draft.phase = { type: 'turn', seat: EAST, after: 'deal', drawn: null };
};

function requirePassable(draft: GameState, seat: Seat, tiles: readonly TileId[]): void {
  requireInRack(draft, seat, tiles);
  if (tiles.some(isJoker)) reject('illegal-tile', 'Jokers can never be passed.');
}

export function submitPass(draft: GameState, seat: Seat, tiles: readonly TileId[], blind: PassSelection['blind']): void {
  const phase = expectPhase(draft, 'charleston');
  if (phase.submitted[seat]) reject('already-submitted', 'You have already passed.');
  if (blind > 0 && !phase.blindAllowed) reject('illegal-tile', 'Blind passing is only allowed on the last pass.');
  if (blind > 0 && phase.mustPassOwn === seat) reject('illegal-tile', 'Everyone passed blind, so you must choose 3 of your own tiles.');
  if (tiles.length + blind !== 3) reject('illegal-tile', 'Pass exactly 3 tiles.');
  requirePassable(draft, seat, tiles);

  phase.submitted[seat] = { tiles: [...tiles], blind };
  emit(draft, { type: 'submitted', seat, what: 'pass' });
  if (phase.submitted.some((s) => s === null)) return;

  const picks = phase.submitted as PerSeat<PassSelection>;
  if (picks.every((p) => p.blind > 0)) {
    // R4.8: nothing can move. The smallest blind (first in seat order) must choose again.
    const refused = SEATS.reduce((best, s) => (picks[s].blind < picks[best].blind ? s : best));
    phase.submitted[refused] = null;
    phase.mustPassOwn = refused;
    emit(draft, { type: 'blindRefused', seat: refused });
    return;
  }

  const received = movePackets(picks, phase.direction, `${draft.seed}:${draft.log.length}`);
  for (const s of SEATS) changeRack(draft, s, picks[s].tiles, received[s]);
  emit(draft, {
    type: 'charlestonPassed',
    round: phase.round,
    direction: phase.direction,
    sent: perSeat((s) => picks[s].tiles),
    received,
    blind: perSeat((s) => picks[s].blind),
  });

  const index = DIRECTIONS[phase.round].indexOf(phase.direction);
  if (index < 2) startPass(draft, phase.round, index + 1);
  else if (phase.round === 1 && draft.options.rules.secondCharleston) {
    draft.phase = { type: 'charlestonVote', stop: perSeat(() => null) };
  } else startCourtesy(draft);
}

/**
 * What each seat keeps after a pass (R4.2, R4.7). Starting at a seat with a complete packet and going round in pass
 * direction, each blind passer forwards random tiles of the packet coming to it. At least one seat must have blind 0.
 * Results are sorted, so their order does not show which tiles had been forwarded.
 */
export function movePackets(picks: PerSeat<PassSelection>, direction: PassDirection, rngSeed: string): PerSeat<TileId[]> {
  const kept = perSeat<TileId[]>(() => []);
  if (picks.every((p) => p.blind === 0)) {
    for (const s of SEATS) kept[passTarget(s, direction)] = sortTiles(picks[s].tiles);
    return kept;
  }
  // Blind passes only happen to the right or left, which visits all four seats.
  const rng = createRng(rngSeed);
  const start = SEATS.find((s) => picks[s].blind === 0)!;
  let packet = picks[start].tiles;
  let seat = start;
  do {
    seat = passTarget(seat, direction);
    const forwarded = rng.shuffle(packet).slice(0, picks[seat].blind);
    kept[seat] = sortTiles(packet.filter((t) => !forwarded.includes(t)));
    packet = [...picks[seat].tiles, ...forwarded];
  } while (seat !== start);
  return kept;
}

export function submitVote(draft: GameState, seat: Seat, stop: boolean): void {
  const phase = expectPhase(draft, 'charlestonVote');
  if (phase.stop[seat] !== null) reject('already-submitted', 'You have already voted.');
  phase.stop[seat] = stop;
  emit(draft, { type: 'submitted', seat, what: 'charlestonVote' });
  if (phase.stop.some((v) => v === null)) return;
  const by = SEATS.filter((s) => phase.stop[s]);
  if (by.length > 0) {
    emit(draft, { type: 'charlestonStopped', by });
    startCourtesy(draft);
  } else {
    emit(draft, { type: 'charlestonContinued' });
    startPass(draft, 2, 0);
  }
}

export function submitCourtesy(draft: GameState, seat: Seat, tiles: readonly TileId[]): void {
  const phase = expectPhase(draft, 'courtesy');
  if (phase.offers[seat]) reject('already-submitted', 'You have already answered.');
  if (tiles.length > 3) reject('illegal-tile', 'Offer at most 3 tiles.');
  requirePassable(draft, seat, tiles);
  phase.offers[seat] = [...tiles];
  emit(draft, { type: 'submitted', seat, what: 'courtesy' });
  if (phase.offers.some((o) => o === null)) return;

  const offers = phase.offers as PerSeat<TileId[]>;
  const counts = perSeat((s) => Math.min(offers[s].length, offers[acrossFrom(s)].length));
  const sent = perSeat((s) => offers[s].slice(0, counts[s]));
  const received = perSeat((s) => sortTiles(sent[acrossFrom(s)]));
  for (const s of SEATS) changeRack(draft, s, sent[s], received[s]);
  emit(draft, { type: 'courtesyPassed', counts, sent, received });
  startPlay(draft);
}
