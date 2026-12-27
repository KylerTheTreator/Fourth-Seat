/** What separates the three kinds of player, and what makes two players of one kind differ. All values are tuned guesses. */
import { createRng } from '../../core';
import { PROFILES } from '../profiles';
import type { Profile } from '../profiles';
import type { BotDifficulty } from '../types';

export interface Level {
  /** How it weighs the versions of the few hands it is thinking about. */
  sense: Profile;
  /** Hands in mind: during the Charleston, in play, and once committed. */
  hands: { explore: number; lean: number; committed: number };
  /** Looks at what lies on the table when it counts what it can still get. */
  watches: boolean;
  /** Knows that pairs and concealed hands are harder than the number of missing tiles says: 0 = no idea, 1 = fully. */
  weighsShape: number;
  /** How much further away (in tiles) hands seem that allow no calls, and those of singles and pairs on top of that. */
  shy: { concealed: number; pairs: number };
  /** Versions of a hand (suits, numbers) weaker than this share of the best one do not come to mind. */
  faint: number;
  /** While passing, a hand must seem this much closer to replace the favourite. */
  attached: number;
  /** Every 25 points of value make a hand seem this much closer. */
  greed: number;
  /** How much the player's own likings weigh, in tiles: for a section of the card, and for a single hand. */
  taste: number;
  whim: number;
  /** Chance of knowing, for a given tile, that it can be called: the same all game. */
  seesCalls: number;
  /** How much further away (in tiles) a hand from a section it does not know well seems. */
  unfamiliar: number;
  /** A new plan must be this many tiles closer than the old one; and this many after `patience` turns without progress. */
  margin: number;
  stalledMargin: number;
  patience: number;
  /** Own turns until it sees that its hand has become impossible. */
  denial: number;
  /** Calls once this many tiles are in place. */
  callsFrom: number;
  /** Until the wall is down to `until`, a call that puts a joker on the table must leave the hand at most this many tiles away. */
  jokers: { away: number; until: number };
  /** Calls even if that leaves it this many tiles further from winning than before. */
  callLoss: number;
  /** How much closer (in feel) a call must bring it to be worth giving up the favourite. */
  callGain: number;
  /** A call must be worth this much more than waiting: early in the game and later. null = does not weigh it, just calls. */
  callEdge: readonly [number, number] | null;
  /** Chance of seeing a joker that can be swapped, for the tile just drawn and for one held longer: the same all game. */
  seesSwaps: readonly [number, number];
  /** Fears players from this many exposures on; Infinity = never thinks about it. */
  fears: number;
  /** Weight of dealing somebody the winning tile, against losing the own hand (= 1). */
  care: number;
  /** Hands it guesses an exposed player may be making. */
  guesses: number;
  /** Own tiles it can part with: share of the hand's worth lost for passing on, for the vote, for the courtesy pass. */
  blindAt: number;
  stopAt: number;
  courtesyAt: number;
  /** Wants no second round once its hand is this many tiles away. */
  settledAt: number;
  /** Chance of noticing that a hand on the table is dead. */
  vigilance: number;
  /** 1 = the pause shows how hard the choice was, 0 = the same rhythm whatever happens. */
  openFace: number;
}

export const LEVELS: Record<BotDifficulty, Level> = {
  beginner: {
    sense: { ...PROFILES.beginner, focus: 3, passFocus: 3, taste: 0 },
    hands: { explore: 1, lean: 1, committed: 1 }, watches: false, weighsShape: 0, shy: { concealed: 2.2, pairs: 1.5 },
    faint: 0.7, attached: 3, greed: 1.4, taste: 0.6, whim: 0.3, seesCalls: 0.65, unfamiliar: 4,
    margin: 4, stalledMargin: 2, patience: 7, denial: 3, callsFrom: 0, jokers: { away: 14, until: 99 }, callLoss: 2, callGain: 0, callEdge: null, seesSwaps: [0.5, 0.1], fears: Infinity, care: 0, guesses: 0,
    blindAt: 0.5, stopAt: 0.6, courtesyAt: 0.3, settledAt: 3, vigilance: 0.2, openFace: 1,
  },
  intermediate: {
    sense: { ...PROFILES.intermediate, taste: 0 },
    hands: { explore: 6, lean: 3, committed: 2 }, watches: true, weighsShape: 0.35, shy: { concealed: 0.8, pairs: 1 },
    faint: 0.15, attached: 0.4, greed: 0.6, taste: 0.3, whim: 0, seesCalls: 1, unfamiliar: 0,
    margin: 2.5, stalledMargin: 1.4, patience: 7, denial: 0, callsFrom: 8, jokers: { away: 2, until: 70 }, callLoss: 0, callGain: 0.4, callEdge: null, seesSwaps: [1, 0.6], fears: 2, care: 0.35, guesses: 1,
    blindAt: 0.2, stopAt: 0.45, courtesyAt: 0.1, settledAt: 3, vigilance: 0.7, openFace: 1,
  },
  expert: {
    sense: PROFILES.expert,
    hands: { explore: 6, lean: 3, committed: 2 }, watches: true, weighsShape: 1, shy: { concealed: 0.9, pairs: 0.4 },
    faint: 0.02, attached: 0.2, greed: 0.35, taste: 0.3, whim: 0, seesCalls: 1, unfamiliar: 0,
    margin: 0.8, stalledMargin: 0.4, patience: 5, denial: 0, callsFrom: 8, jokers: { away: 1, until: 60 }, callLoss: 0, callGain: 0.4, callEdge: [1.05, 0.95], seesSwaps: [1, 1], fears: 1, care: 1.4, guesses: 3,
    blindAt: 0.25, stopAt: 0.45, courtesyAt: 0.12, settledAt: 3, vigilance: 0.9, openFace: 0.5,
  },
};

/** One particular player: small lasting differences, all drawn from the temper, so they hold for a whole game. */
export interface Persona {
  /** -1..1: how much it likes this section or this hand. See Level.taste. */
  likes(what: string): number;
  /** Does it know its way around this section? */
  knows(section: string): boolean;
  /** Factor on the pull of valuable hands, for players with whims. */
  greed: number;
  /** Added to the margin a new plan needs. */
  stubborn: number;
  /** Tiles fewer (positive) or more it wants in place before it calls. */
  appetite: number;
  /** Added to Level.settledAt: some like to pass on, some are content sooner. */
  content: number;
  /** Factor on every pause. */
  pace: number;
  /** A fixed answer in [0, 1) for a question: the same all through the game. */
  fixed(question: string): number;
}

export function personaOf(temper: string): Persona {
  const fixed = (question: string): number => createRng(`${temper}:${question}`).next();
  const spread = (question: string, by: number): number => by * (2 * fixed(question) - 1);
  return {
    likes: (what) => spread(`likes:${what}`, 1),
    knows: (section) => fixed(`knows:${section}`) < 0.3,
    greed: 0.3 + 1.4 * fixed('greed'),
    stubborn: spread('stubborn', 0.4),
    appetite: Math.round(spread('appetite', 1.49)),
    content: [-1, -1, 0, 0, 0, 1][Math.floor(6 * fixed('content'))],
    pace: 1 + spread('pace', 0.2),
    fixed,
  };
}
