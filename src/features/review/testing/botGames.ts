/** Whole games between bots, as records: the material for calibrating the review. */
import { BUNDLED_CARDS } from '../../../card';
import type { Card } from '../../../card';
import { decideBot } from '../../../bots';
import type { BotContext, BotDifficulty, BotMemory } from '../../../bots';
import { SEATS, createRng } from '../../../core';
import type { Rng } from '../../../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../../../engine';
import type { Action, HouseRules, LegalAction, SeatAction, SeatView } from '../../../engine';
import type { GameReplay } from '../../../session';

/** The bots, and somebody who taps at random. */
export type Level = BotDifficulty | 'random';

/** Any legal move, all as likely: which tiles to pass, what to discard, whether to call and with what. */
export function randomAction(view: SeatView, rng: Rng): SeatAction {
  const { seat } = view;
  const find = <T extends LegalAction['type']>(type: T) => view.legal.find((l): l is Extract<LegalAction, { type: T }> => l.type === type);
  if (find('draw')) return { type: 'draw', seat };
  const pass = find('pass');
  if (pass) {
    const blind = (pass.maxBlind > 0 ? rng.int(4) : 0) as 0 | 1 | 2 | 3;
    return { type: 'pass', seat, tiles: rng.shuffle(pass.tiles).slice(0, 3 - blind), blind };
  }
  if (find('charlestonVote')) return { type: 'charlestonVote', seat, stop: rng.int(2) === 0 };
  const courtesy = find('courtesy');
  if (courtesy) return { type: 'courtesy', seat, tiles: rng.shuffle(courtesy.tiles).slice(0, rng.int(4)) };
  const claim = find('claim');
  if (claim) {
    const calls: SeatAction[] = claim.exposures.map((o) => ({ type: 'claim', seat, claim: { type: 'expose', tiles: o.tiles } }));
    if (claim.mahjong && claim.mahjong.length > 0) calls.push({ type: 'claim', seat, claim: { type: 'mahjong' } });
    return rng.pick([{ type: 'claim', seat, claim: { type: 'pass' } }, ...calls]);
  }
  if (find('mahjong')?.matches.length && rng.int(2) === 0) return { type: 'mahjong', seat };
  const swap = find('exchangeJoker');
  if (swap && rng.int(2) === 0) return { type: 'exchangeJoker', seat, ...rng.pick(swap.options) };
  return { type: 'discard', seat, tile: rng.pick(find('discard')!.tiles) };
}

/** Play one game; chair = seat, so player 0 is East. The bots keep their memory from move to move, as they do at the table. */
export function botGame(
  seed: string, levels: readonly Level[], card: Card = BUNDLED_CARDS[0], rules: HouseRules = DEFAULT_RULES, style: BotContext['style'] = 'human',
): GameReplay {
  let state = createGame({ card, rules }, seed);
  const rngs = SEATS.map((s) => createRng(`${seed}:bot${s}`));
  const memories: (BotMemory | null)[] = SEATS.map(() => null);
  const actions: Action[] = [];
  while (state.phase.type !== 'gameOver') {
    const seat = pendingSeats(state)[0];
    let action: Action;
    if (seat === undefined) {
      if (state.phase.type !== 'callWindow') throw new Error('Nobody to act.');
      action = { type: 'closeCallWindow', tile: state.phase.tile };
    } else {
      const view = viewFor(state, seat);
      const level = levels[seat];
      if (level === 'random') {
        action = randomAction(view, rngs[seat]);
      } else {
        const decision = decideBot({ view, card, difficulty: level, rng: rngs[seat], temper: `${seed}:bot${seat}`, style, memory: memories[seat] });
        action = decision.action;
        memories[seat] = decision.memory;
      }
    }
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
    actions.push(action);
  }
  return {
    version: 1, id: seed, gameNumber: 1, dealer: 0, card, rules, actions, finishedAt: 0,
    players: SEATS.map((s) => ({ kind: 'bot', name: `Bot ${s + 1}`, difficulty: levels[s] === 'random' ? 'beginner' : levels[s] })) as GameReplay['players'],
  };
}
