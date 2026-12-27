/** Where a hand stands, for the explanations: distances and hands come from the card analyzer, as in the coach. */
import { analyzeCard } from '../../card';
import type { Card, HandAnalysis } from '../../card';
import { copiesOf, kindOf } from '../../core';
import type { TileId, TileKind } from '../../core';
import type { SeatView } from '../../engine';
import { asGroup, read } from '../tutorial/coach/read';
import type { Reading } from '../tutorial/coach/read';

/** Out of reach of every hand. */
export const NEVER = 14;

export interface Outlook {
  /** Hands that can still be made, closest first. */
  hands: HandAnalysis[];
  away: number;
}

export interface Position {
  view: SeatView;
  card: Card;
  reading: Reading;
  now: Outlook;
}

const outlookOf = (card: Card, tiles: TileKind[], exposures: Reading['exposures'], dead: TileKind[]): Outlook => {
  const hands = analyzeCard(card, tiles, exposures, dead, { possibleOnly: true });
  return { hands, away: hands[0]?.distance ?? NEVER };
};

export function position(view: SeatView, card: Card): Position {
  const reading = read(view, card);
  return { view, card, reading, now: outlookOf(card, reading.tiles, reading.exposures, reading.dead) };
}

/** The hand without these tiles. */
export function without(p: Position, tiles: readonly TileId[]): Outlook {
  const { reading, card, view } = p;
  return outlookOf(card, view.rack.filter((t) => !tiles.includes(t)).map(kindOf), reading.exposures, reading.dead);
}

/** The hand after calling `called` with these rack tiles; the discard that follows does not change the distance. */
export function afterCall(p: Position, called: TileId, tiles: readonly TileId[]): Outlook {
  const { reading, card, view } = p;
  const group = asGroup({ kind: kindOf(called), tiles: [called, ...tiles] });
  return outlookOf(card, view.rack.filter((t) => !tiles.includes(t)).map(kindOf), [...reading.exposures, group], reading.dead);
}

/** The hand after trading one tile for a joker. */
export function afterSwap(p: Position, tile: TileId): Outlook {
  const { reading, card, view } = p;
  return outlookOf(card, [...view.rack.filter((t) => t !== tile).map(kindOf), 'J'], reading.exposures, reading.dead);
}

/** Close enough to the best hand to be worth thinking about. */
const NEAR = 1;
export const nearHands = (o: Outlook): HandAnalysis[] => o.hands.filter((h) => h.distance <= o.away + NEAR);

/** The close hands that would miss this tile if one copy went. */
export function usersOf(p: Position, kind: TileKind, among = nearHands(p.now)): HandAnalysis[] {
  const have = p.view.rack.filter((t) => kindOf(t) === kind).length;
  return among.filter((h) => h.keep.filter((k) => k === kind).length >= have);
}

/** Copies of a kind the player could not see anywhere: still to be had. */
export function unseen(view: SeatView, kind: TileKind): number {
  const same = (t: TileId): boolean => kindOf(t) === kind;
  const onTable = view.discards.filter((d) => d.claimedBy === null && d.swappedForBlank === null && same(d.tile)).length;
  const shown = view.seats.reduce((n, s) => n + s.exposures.reduce((m, e) => m + e.tiles.filter(same).length, 0), 0);
  return copiesOf(kind) - view.rack.filter(same).length - onTable - shown;
}
