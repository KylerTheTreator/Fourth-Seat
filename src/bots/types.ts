/** BOT CONTRACTS.  Owner: Bots team. */
import type { Card } from '../card/types';
import type { Rng } from '../core';
import type { SeatAction, SeatView } from '../engine/types';

export type BotDifficulty = 'beginner' | 'intermediate' | 'expert';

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
}

/**
 * Synchronous and stateless: same view + card + rng state = same action.
 * Called only when the game is waiting for this seat; must return an action allowed by view.legal, with seat = view.seat.
 * Budget: about 50 ms on a mid-range phone. Pacing ("thinking" time) is the session's job, not the bot's.
 */
export type ChooseAction = (ctx: BotContext) => SeatAction;
