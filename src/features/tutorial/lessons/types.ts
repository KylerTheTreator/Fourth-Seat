/** Lessons are data: LessonRunner plays them, the lesson screen draws them. Copy follows docs/TUTORIAL_SCRIPT.md. */
import type { Seat, TileKind } from '../../../core';
import type { SeatAction, SeatView } from '../../../engine';
import type { Rig } from '../rig';
import type { Move } from '../scriptedTable';

/** Named parts of TableScreen, found through their `data-anchor` attribute (Spotlight.tsx has stand-ins for a few). */
export type Anchor =
  | 'rack' | 'sort' | 'discard' | 'pass' | 'blind' | 'vote-stop' | 'vote-continue' | 'courtesy' | 'claim-pass' | 'call' | 'call-confirm'
  | 'call-options' | 'draw' | 'swap' | 'winning-hand' | 'payments' | 'mahjong' | 'card' | 'wall' | 'discards' | 'last-discard' | `seat-${Seat}` | `exposures-${Seat}`;

/** What to spotlight. Tiles are named by kind and looked up in the current position. */
export interface Glow {
  /** Rack tiles (or tiles on the board, away from the table). */
  tiles?: string;
  /** Tiles that arrived in the last pass. */
  received?: boolean;
  /** Tiles inside a player's exposures. */
  exposed?: { seat: Seat; tiles: string };
  anchors?: Anchor[];
  /** Hand ids on the card. */
  hands?: string[];
}

/** Drawings beside the text. On the table they sit in the speech bubble, otherwise they fill the screen. */
export type Visual =
  /** Loose tiles; tappable when the step asks for one. */
  | { type: 'tiles'; tiles: string }
  /** Groups split by '|'. '6B?' is a tile still missing. */
  | { type: 'groups'; groups: string; caption?: string }
  /** The tutorial card (all or some hands). `rack` adds "N away". */
  | { type: 'card'; hands?: readonly string[]; rack?: string; none?: string }
  | { type: 'legend' }
  | { type: 'examples'; rows: { groups: string; ok: boolean; text: string }[] }
  /** The switch for in-game hints. */
  | { type: 'coach' }
  | { type: 'pay'; rows: { who: string; amount: string; note?: string }[]; caption?: string };

/** What the learner has to do. `wrong` explains a refused try; null or missing = the standard gentle message. */
export type Gate =
  | { type: 'next'; label?: string }
  /** Tap a tile of one of these kinds. `wrong` gets the kind that was tapped. */
  | { type: 'tile'; tiles: string; where?: 'rack' | 'board'; wrong?: (kind: TileKind) => string | null }
  /** Tap a button on the table. */
  | { type: 'anchor'; anchor: Anchor }
  /** Have exactly these rack tiles selected (and this many blind). `hint` answers any other tap. */
  | { type: 'select'; tiles: string; blind?: 0 | 1 | 2 | 3; buttons?: Anchor[]; hint?: string }
  /** Pick a hand on the card, or 'none'. */
  | { type: 'hand'; hand: string; wrong?: (hand: string) => string | null }
  | ActionGate;

export interface ActionGate {
  type: 'action';
  /** true = good. Otherwise a message for the learner (null = the standard one). */
  accept: (action: SeatAction, view: SeatView) => true | string | null;
  /** The taught action, for "Show me" and for tests. */
  solution: (view: SeatView) => SeatAction;
  /** Rack tiles that may be touched, and buttons that may be used. */
  touch?: string;
  buttons?: Anchor[];
  wrong?: (kind: TileKind) => string | null;
}

export interface Step {
  /** `**bold**` and `` `notation` `` are understood. */
  text: string;
  /** Set up a new position before this step. */
  scene?: Rig;
  /** Leave the table and use the plain board again. */
  board?: boolean;
  /** Scripted play when the step begins, and after it is done. */
  enter?: Move[];
  leave?: Move[];
  glow?: Glow;
  show?: Visual[];
  /** Default: the Next button. */
  gate?: Gate;
}

export interface Question {
  ask: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Shown after any answer. */
  why: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** One line for the lesson list. */
  goal: string;
  minutes: number;
  steps: Step[];
  check: Question[];
}
