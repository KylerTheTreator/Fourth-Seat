/** Stand-in for src/bots until it lands: the dullest legal move. */
import type { BotContext } from '../../bots/types';
import type { SeatAction, SeatView } from '../../engine/types';
import { dullestAction } from './moves';

export const fallbackAction = (view: SeatView): SeatAction => dullestAction(view)!;
export const chooseBotAction = (ctx: BotContext): SeatAction => dullestAction(ctx.view)!;
