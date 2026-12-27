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
  /** Versions of a hand (suits, numbers) weaker than this share of the best one do not come to mind. */
  faint: number;
  /** While passing, a hand must seem this much closer to replace the favourite. */
  attached: number;
  /** Every 25 points of value make a hand seem this much closer. */
  greed: number;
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
  /** How much closer (in feel) a call must bring it to be worth giving up the favourite. */
  callGain: number;
  /** A call must be worth this much more than waiting: early in the game and later. null = does not weigh it, just calls. */
  callEdge: readonly [number, number] | null;
  /** Sees every joker that can be swapped; otherwise mostly those for the tile just drawn. */
  seesSwaps: boolean;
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
  /** Chance of noticing that a hand on the table is dead. */
  vigilance: number;
  /** 1 = the pause shows how hard the choice was, 0 = the same rhythm whatever happens. */
  openFace: number;
}

export const LEVELS: Record<BotDifficulty, Level> = {
  beginner: {
    sense: { ...PROFILES.beginner, focus: 3, passFocus: 3, taste: 0 },
    hands: { explore: 2, lean: 2, committed: 1 }, watches: false, weighsShape: 0,
    faint: 0.7, attached: 2, greed: 1.1, seesCalls: 0.6, unfamiliar: 3,
    margin: 4, stalledMargin: 3, patience: 10, denial: 3, callsFrom: 0, callGain: 0, callEdge: null, seesSwaps: false, fears: Infinity, care: 0, guesses: 0,
    blindAt: 0.5, stopAt: 0.6, courtesyAt: 0.3, vigilance: 0.2, openFace: 1,
  },
  intermediate: {
    sense: { ...PROFILES.intermediate, taste: 0 },
    hands: { explore: 6, lean: 3, committed: 2 }, watches: true, weighsShape: 0.35,
    faint: 0.15, attached: 0.4, greed: 0.35, seesCalls: 1, unfamiliar: 0,
    margin: 2.5, stalledMargin: 1.4, patience: 7, denial: 0, callsFrom: 8, callGain: 0.4, callEdge: null, seesSwaps: true, fears: 2, care: 0.35, guesses: 1,
    blindAt: 0.3, stopAt: 0.5, courtesyAt: 0.2, vigilance: 0.7, openFace: 1,
  },
  expert: {
    sense: PROFILES.expert,
    hands: { explore: 6, lean: 3, committed: 2 }, watches: true, weighsShape: 1,
    faint: 0.02, attached: 0.2, greed: 0.35, seesCalls: 1, unfamiliar: 0,
    margin: 0.8, stalledMargin: 0.4, patience: 5, denial: 0, callsFrom: 0, callGain: 0.4, callEdge: [1, 0.95], seesSwaps: true, fears: 1, care: 1.4, guesses: 3,
    blindAt: 0.25, stopAt: 0.4, courtesyAt: 0.15, vigilance: 0.9, openFace: 0.5,
  },
};

/** One particular player: small lasting differences, all drawn from the temper, so they hold for a whole game. */
export interface Persona {
  /** In tiles: how much closer hands of a section seem (positive = likes them). Breaks near-ties only. */
  likes(section: string): number;
  /** Does it know its way around this section? */
  knows(section: string): boolean;
  /** Only matters for new players: thinks jokers may stand in anywhere. */
  jokersInPairs: boolean;
  /** Added to the margin a new plan needs. */
  stubborn: number;
  /** Tiles fewer (positive) or more it wants in place before it calls. */
  appetite: number;
  /** 0..1: how soon it reacts to what others show. */
  alert: number;
  /** Factor on every pause. */
  pace: number;
  /** A fixed answer in [0, 1) for a question: the same all through the game. */
  fixed(question: string): number;
}

export function personaOf(temper: string): Persona {
  const fixed = (question: string): number => createRng(`${temper}:${question}`).next();
  const spread = (question: string, by: number): number => by * (2 * fixed(question) - 1);
  return {
    likes: (section) => spread(`likes:${section}`, 0.3),
    knows: (section) => fixed(`knows:${section}`) < 0.3,
    jokersInPairs: fixed('jokers') < 0.7,
    stubborn: spread('stubborn', 0.4),
    appetite: Math.round(spread('appetite', 1.49)),
    alert: fixed('alert'),
    pace: 1 + spread('pace', 0.2),
    fixed,
  };
}
