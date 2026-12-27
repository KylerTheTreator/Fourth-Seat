/** BOT CONTRACTS.  Owner: Bots team. */
import type { Card } from '../card/types';
import type { Rng } from '../core';
import type { SeatAction, SeatView } from '../engine/types';

import type { BotMemory } from './human/memory';

export type BotDifficulty = 'beginner' | 'intermediate' | 'expert';

/**
 * human: a person's way of playing, with a plan and rules of thumb (src/bots/human).
 * classic: every decision from scratch, over the whole card. Kept for comparisons; not offered in the app.
 */
export type BotStyle = 'classic' | 'human';

/** All a bot may use. It must not import GameState or touch the engine's hidden data. */
export interface BotContext {
  view: SeatView;
  /** The card in play (view.cardId === card.id). */
  card: Card;
  difficulty: BotDifficulty;
  /** Seeded by the session. The only allowed source of randomness, so games can be replayed. */
  rng: Rng;
  /**
   * Any text that stays the same for this bot during one game and differs between games, for example
   * `${seed}:${gameNumber}:bot:${player}`. It fixes which hands the bot happens to like. Never show it to a player.
   * Without it a bot changes its mind once, at the first discard, and likes the same hands in every Charleston.
   */
  temper?: string;
  /** Default 'human'. */
  style?: BotStyle;
  /**
   * What the same bot's last decision of this game returned. Missing or from another game: the bot makes its plan anew
   * from what is on its rack. Only the human style uses it.
   */
  memory?: BotMemory | null;
}

export interface BotDecision {
  action: SeatAction;
  /** Plain data, to be passed in with the bot's next decision once this one has been played. Never shown to a player. */
  memory: BotMemory | null;
  /**
   * How hard the choice was, for the length of the pause: 1 = normal, 0.5 = no choice at all, about 2.5 = a turning
   * point. Always 1 in a call window, where a longer pause would tell the table who holds the tile.
   */
  effort: number;
}

/**
 * Synchronous and without state of its own: same view + card + memory + rng state = same answer.
 * Called only when the game is waiting for this seat; must return an action allowed by view.legal, with seat = view.seat.
 * Budget: about 50 ms on a mid-range phone. Pacing ("thinking" time) is the session's job, not the bot's.
 */
export type Decide = (ctx: BotContext) => BotDecision;
