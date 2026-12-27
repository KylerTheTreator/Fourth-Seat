/** Public API of the bots.  Owner: Bots team. */
import { isJoker } from '../core';
import type { LegalAction, SeatAction, SeatView } from '../engine/types';
import { chooseCourtesy, choosePass, chooseVote } from './charleston';
import { chooseChallenge } from './challenge';
import { chooseClaim } from './claim';
import { decideHuman } from './human';
import { openMind } from './mind';
import { chooseTurn } from './turn';
import type { BotContext, BotDecision } from './types';

export * from './types';
export { prepareBots } from './prepare';
export { judgeAction } from './judge';
export type { Verdict } from './judge';
export type { BotMemory } from './human/memory';

const offered = <T extends LegalAction['type']>(view: SeatView, type: T) =>
  view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);

/** Decide for a seat at the given difficulty: the move, what to remember, and how hard it was. */
export function decideBot(ctx: BotContext): BotDecision {
  return ctx.style === 'classic' ? { action: chooseClassic(ctx), memory: null, effort: 1 } : decideHuman(ctx);
}

/** The move alone, for a single decision: without `ctx.memory` the bot looks at its rack with fresh eyes. */
export const chooseBotAction = (ctx: BotContext): SeatAction => decideBot(ctx).action;

function chooseClassic(ctx: BotContext): SeatAction {
  const { view } = ctx;
  if (offered(view, 'draw')) return { type: 'draw', seat: view.seat };
  const mind = openMind(ctx);

  const pass = offered(view, 'pass');
  if (pass) return choosePass(mind, pass);
  if (offered(view, 'charlestonVote')) return chooseVote(mind);
  const courtesy = offered(view, 'courtesy');
  if (courtesy) return chooseCourtesy(mind, courtesy);

  const challenge = offered(view, 'challenge');
  const accusation = challenge && chooseChallenge(mind, challenge);
  if (accusation) return accusation;
  const claim = offered(view, 'claim');
  if (claim) return chooseClaim(mind, claim);
  if (offered(view, 'discard')) return chooseTurn(mind);
  return fallbackAction(view);
}

/**
 * Cheapest safe legal action, no card needed: pass on claims, stop the Charleston, offer no courtesy tiles, draw,
 * discard the drawn tile, pass the first legal tiles. Used when a human times out or disconnects.
 */
export function fallbackAction(view: SeatView): SeatAction {
  const { seat, phase } = view;
  if (offered(view, 'draw')) return { type: 'draw', seat };
  if (offered(view, 'claim')) return { type: 'claim', seat, claim: { type: 'pass' } };
  if (offered(view, 'charlestonVote')) return { type: 'charlestonVote', seat, stop: true };
  if (offered(view, 'courtesy')) return { type: 'courtesy', seat, tiles: [] };
  const pass = offered(view, 'pass');
  if (pass) return { type: 'pass', seat, tiles: pass.tiles.slice(0, 3), blind: 0 };
  const discard = offered(view, 'discard');
  if (discard) {
    const drawn = phase.type === 'turn' ? phase.drawn : null;
    // Right after a call or the deal there is no drawn tile: give up the last one that is not a joker.
    const tile = drawn !== null && discard.tiles.includes(drawn) ? drawn : discard.tiles.findLast((t) => !isJoker(t));
    return { type: 'discard', seat, tile: tile ?? discard.tiles[0] };
  }
  throw new Error(`Seat ${seat} has nothing to do in phase ${phase.type}`);
}
