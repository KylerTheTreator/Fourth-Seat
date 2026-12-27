/**
 * Playing like a person: a plan that lasts, obvious tiles first, rules of thumb for calls and danger. Mistakes come from
 * what a bot looks at, knows and is set on, never from a roll of the dice. Same input, same answer.
 */
import { handsMatchingExposures } from '../../card';
import type { ExposedGroup } from '../../card/types';
import { isJoker } from '../../core';
import type { LegalAction, SeatAction, SeatView } from '../../engine/types';
import type { BotContext, BotDecision } from '../types';
import { chooseCourtesy, choosePass, chooseVote } from './charleston';
import { chooseClaim } from './claim';
import { openMind } from './plan';
import type { Mind } from './plan';
import { chooseTurn } from './turn';
import type { Choice } from './turn';

export function decideHuman(ctx: BotContext): BotDecision {
  const { view } = ctx;
  if (offered(view, 'draw')) return { action: { type: 'draw', seat: view.seat }, memory: ctx.memory ?? null, effort: 1 };
  const mind = openMind(ctx);
  const { action, effort } = choose(mind);
  const waiting = view.phase.type === 'callWindow';
  return { action, memory: mind.memory, effort: waiting ? 1 : effort ** mind.level.openFace * mind.persona.pace };
}

const offered = <T extends LegalAction['type']>(view: SeatView, type: T) =>
  view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);

function choose(mind: Mind): Choice {
  const { view } = mind;
  const pass = offered(view, 'pass');
  if (pass) {
    const first = view.phase.type === 'charleston' && view.phase.round === 1 && view.phase.direction === 'right';
    return { action: choosePass(mind, pass), effort: first ? 1.8 : 1.1 };
  }
  if (offered(view, 'charlestonVote')) return { action: chooseVote(mind), effort: 1 };
  const courtesy = offered(view, 'courtesy');
  if (courtesy) return { action: chooseCourtesy(mind, courtesy), effort: 1 };
  const challenge = offered(view, 'challenge');
  const accusation = challenge && accuse(mind, challenge);
  if (accusation) return { action: accusation, effort: 1 };
  const claim = offered(view, 'claim');
  if (claim) return { action: chooseClaim(mind, claim), effort: 1 };
  if (offered(view, 'discard')) return chooseTurn(mind);
  throw new Error(`Seat ${view.seat} has nothing to do in phase ${view.phase.type}`);
}

/** Manual dead hands: groups that fit no hand together. Noticed or not, once per group shown, and said only once. */
function accuse({ view, card, memory, persona, level }: Mind, legal: Extract<LegalAction, { type: 'challenge' }>): SeatAction | undefined {
  for (const target of legal.targets) {
    const { exposures } = view.seats[target];
    const key = `${target}:${exposures.length}`;
    if (exposures.length === 0 || memory.accused.includes(key) || persona.fixed(`dead:${key}`) >= level.vigilance) continue;
    const groups = exposures.map((e): ExposedGroup => ({ kind: e.kind, size: e.tiles.length as ExposedGroup['size'], jokers: e.tiles.filter(isJoker).length }));
    if (handsMatchingExposures(card, groups).length > 0) continue;
    memory.accused.push(key);
    return { type: 'challenge', seat: view.seat, target };
  }
  return undefined;
}
