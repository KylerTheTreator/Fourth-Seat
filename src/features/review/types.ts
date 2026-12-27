/** What a review holds. Plain data: the screen only draws it. */
import type { TileId } from '../../core';
import type { GameResult, SeatAction, SeatView } from '../../engine';
import type { Target } from '../tutorial/coach/advice';

/** fine = it made no real difference. */
export type Rating = 'best' | 'good' | 'fine' | 'inaccuracy' | 'mistake' | 'blunder' | 'missedCall' | 'missedWin';
export const RATINGS: readonly Rating[] = ['best', 'good', 'fine', 'inaccuracy', 'mistake', 'blunder', 'missedCall', 'missedWin'];

/** The part of the game a decision belongs to; each gets its own score in the summary. */
export type Part = 'charleston' | 'discards' | 'calls';

export type MoveKind = 'pass' | 'vote' | 'courtesy' | 'discard' | 'call' | 'letGo' | 'swap' | 'blank' | 'mahjong';

export interface ReviewMove {
  kind: MoveKind;
  part: Part;
  rating: Rating;
  /** Share of the position given away, 0..1. */
  loss: number;
  /** The view the player had. Holds nothing they could not see. */
  view: SeatView;
  action: SeatAction;
  timedOut: boolean;
  /** 'Charleston, pass right', 'Turn 7', 'Call for 5 Bam'. */
  moment: string;
  /** 'You discarded 5 Bam'. */
  did: string;
  /** 'Discard North'; null when there was nothing better. */
  better: string | null;
  /** One or two sentences. */
  why: string;
  /** What came of it, when that is worth knowing: 'Ada won with it.' Not part of the rating. */
  outcome: string | null;
  /** Rack tiles to mark: the ones the move used, and the ones of the better move. */
  mine: TileId[];
  best: TileId[];
  /** Tiles away from the closest hand after the move, and after the best one. null = not a matter of tiles. */
  away: { mine: number; best: number } | null;
  /** The closest hand before the move. */
  target: Target | null;
}

export interface KeyMoment {
  /** Index into `moves`. */
  move: number;
  /** false = a moment that went well. */
  bad: boolean;
}

export interface Review {
  id: string;
  /** 0..100. */
  accuracy: number;
  parts: Record<Part, number | null>;
  counts: Record<Rating, number>;
  moves: ReviewMove[];
  /** Up to three, in the order they happened. */
  key: KeyMoment[];
  tips: string[];
  result: GameResult;
  /** 'You won', 'Ada won', 'Wall game'. */
  headline: string;
  won: boolean;
  /** The winning hand, or the hand they ended closest to. null = none could be made any more. */
  closest: Target | null;
  /** By seat, from the player's side of the table: 'You', 'Ada', ... */
  names: [string, string, string, string];
}
