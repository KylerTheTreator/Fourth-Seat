/** Stand-in for src/bots: the dullest legal move. Tests override `choose` to make bots claim. */
import type { Card } from '../../card/types';
import type { BotContext, BotDecision } from '../../bots/types';
import type { SeatAction, SeatView } from '../../engine/types';

export function fallbackAction(view: SeatView): SeatAction {
  const { seat } = view;
  const legal = view.legal[0];
  switch (legal?.type) {
    case 'pass':
      return { type: 'pass', seat, tiles: view.rack.slice(0, 3), blind: 0 };
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: true };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: [] };
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return { type: 'discard', seat, tile: view.rack[view.rack.length - 1] };
    default:
      return { type: 'claim', seat, claim: { type: 'pass' } };
  }
}

export const bots = { choose: (ctx: BotContext): SeatAction => fallbackAction(ctx.view) };
export const chooseBotAction = (ctx: BotContext): SeatAction => bots.choose(ctx);
export const decideBot = (ctx: BotContext): BotDecision => ({ action: bots.choose(ctx), memory: null, effort: 1 });

/** Cards the bots are getting ready for; a cancelled one is taken off again. */
export const preparing: Card[] = [];
export function prepareBots(card: Card): () => void {
  preparing.push(card);
  return () => void preparing.splice(preparing.indexOf(card), 1);
}
