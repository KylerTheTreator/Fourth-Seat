/** Whole games between bots, as records: the material for calibrating the review. */
import { BUNDLED_CARDS } from '../../../card';
import type { Card } from '../../../card';
import { chooseBotAction } from '../../../bots';
import type { BotDifficulty } from '../../../bots';
import { SEATS, createRng } from '../../../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../../../engine';
import type { Action, HouseRules } from '../../../engine';
import type { GameReplay } from '../../../session';

/** Play one game; chair = seat, so player 0 is East. */
export function botGame(seed: string, levels: readonly BotDifficulty[], card: Card = BUNDLED_CARDS[0], rules: HouseRules = DEFAULT_RULES): GameReplay {
  let state = createGame({ card, rules }, seed);
  const rngs = SEATS.map((s) => createRng(`${seed}:bot${s}`));
  const actions: Action[] = [];
  while (state.phase.type !== 'gameOver') {
    const seat = pendingSeats(state)[0];
    let action: Action;
    if (seat === undefined) {
      if (state.phase.type !== 'callWindow') throw new Error('Nobody to act.');
      action = { type: 'closeCallWindow', tile: state.phase.tile };
    } else {
      action = chooseBotAction({ view: viewFor(state, seat), card, difficulty: levels[seat], rng: rngs[seat], temper: `${seed}:bot${seat}` });
    }
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
    actions.push(action);
  }
  return {
    version: 1, id: seed, gameNumber: 1, dealer: 0, card, rules, actions, finishedAt: 0,
    players: SEATS.map((s) => ({ kind: 'bot', name: `Bot ${s + 1}`, difficulty: levels[s] })) as GameReplay['players'],
  };
}
