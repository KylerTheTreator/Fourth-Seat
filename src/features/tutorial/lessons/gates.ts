/** The learner's actions, as gates that check them and know the solution. */
import { countKinds, isJoker, kindName, kindOf } from '../../../core';
import type { Seat, TileId, TileKind } from '../../../core';
import type { SeatAction, SeatView } from '../../../engine';
import { LEARNER, kinds } from '../rig';
import type { ActionGate } from './types';

export const sameKinds = (tiles: readonly TileId[], wanted: string): boolean => {
  const have = countKinds(tiles.map(kindOf));
  const want = countKinds(kinds(wanted));
  return have.every((n, i) => n === want[i]);
};

/** Rack tiles of these kinds. Throws if the learner does not hold them: the lesson is broken then. */
export function rackTiles(view: SeatView, text: string): TileId[] {
  const left = [...view.rack];
  return kinds(text).map((k) => {
    const at = left.findIndex((t) => kindOf(t) === k);
    if (at < 0) throw new Error(`The learner has no ${k}`);
    return left.splice(at, 1)[0];
  });
}

/** Pass these tiles in the Charleston. */
export const pass = (tiles: string, blind: 0 | 1 | 2 | 3 = 0): ActionGate => ({
  type: 'action',
  touch: tiles,
  buttons: blind ? ['pass', 'blind'] : ['pass'],
  accept: (a) => a.type === 'pass' && a.blind === blind && sameKinds(a.tiles, tiles) ? true : null,
  solution: (view) => ({ type: 'pass', seat: LEARNER, tiles: rackTiles(view, tiles), blind }),
});

/** Throw one of these kinds; the first is the solution. */
export const discard = (tiles: string, wrong: (kind: TileKind) => string | null): ActionGate => ({
  type: 'action',
  touch: tiles,
  buttons: ['discard', 'discards'],
  wrong,
  accept: (a) => (a.type === 'discard' ? kinds(tiles).includes(kindOf(a.tile)) || wrong(kindOf(a.tile)) : null),
  solution: (view) => ({ type: 'discard', seat: LEARNER, tile: rackTiles(view, tiles.split(' ')[0])[0] }),
});

/** Call the discard with exactly these rack tiles. */
export const call = (tiles: string, wrong: string): ActionGate => ({
  type: 'action',
  touch: tiles,
  buttons: ['call-confirm', 'call-options'],
  accept: (a) =>
    a.type === 'claim' && a.claim.type === 'expose' ? sameKinds(a.claim.tiles, tiles) || wrong
    : a.type === 'claim' && a.claim.type === 'pass' ? 'Not this time: you want this tile!'
    : null,
  solution: (view) => ({ type: 'claim', seat: LEARNER, claim: { type: 'expose', tiles: rackTiles(view, tiles) } }),
});

/** Swap a rack tile for the joker in `owner`'s exposure. */
export const exchange = (kind: TileKind, owner: Seat): ActionGate => ({
  type: 'action',
  touch: kind,
  buttons: [`exposures-${owner}`, `seat-${owner}`, 'swap'],
  wrong: (k) => (k === kind ? null : `Only the real ${kindName(kind)} can take that Joker’s place.`),
  accept: (a) =>
    a.type === 'exchangeJoker' && a.owner === owner && kindOf(a.tile) === kind ? true
    : a.type === 'discard' ? 'Don’t discard it. Tap the group with the Joker instead.'
    : null,
  solution: (view) => {
    const exposure = view.seats[owner].exposures.find((e) => e.kind === kind && e.tiles.some(isJoker))!;
    return { type: 'exchangeJoker', seat: LEARNER, tile: rackTiles(view, kind)[0], owner, exposureId: exposure.id };
  },
});

/** Any single fixed action, such as a vote. */
export const act = (
  buttons: ActionGate['buttons'],
  action: SeatAction,
  accept: (a: SeatAction) => true | string | null = (a) => (JSON.stringify(a) === JSON.stringify(action) ? true : null),
): ActionGate => ({ type: 'action', buttons, accept, solution: () => action });

