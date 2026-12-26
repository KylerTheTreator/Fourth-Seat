/** Stand-in for src/bots: the dullest legal move. Tests override `choose` to make bots claim. */
import type { BotContext } from '../../bots/types';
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
