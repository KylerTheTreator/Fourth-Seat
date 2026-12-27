/** Whole bot games through the real engine, with every decision open to inspection. For measurements, not for the app. */
import { BUNDLED_CARDS } from '../../card';
import type { Card } from '../../card';
import { SEATS, createRng } from '../../core';
import type { Seat } from '../../core';
import { DEFAULT_RULES, applyAction, createGame, pendingSeats, viewFor } from '../../engine';
import type { Action, GameState, HouseRules, SeatAction, SeatView } from '../../engine';
import { decideBot } from '../index';
import type { BotDecision, BotDifficulty, BotStyle } from '../types';
import type { BotMemory } from '../human/memory';
import { isOffered } from './views';

export interface Chair {
  difficulty: BotDifficulty;
  style: BotStyle;
}

export interface Decided {
  seat: Seat;
  view: SeatView;
  action: SeatAction;
  decision: BotDecision;
  /** Time taken. */
  ms: number;
}

export interface Played {
  state: GameState;
  actions: Action[];
}

/** Plays one game. `observe` sees every decision but the forced draws, before it is carried out. */
export function playGame(
  seed: string, chairs: readonly Chair[], observe: (d: Decided) => void = () => {},
  rules: HouseRules = { ...DEFAULT_RULES }, card: Card = BUNDLED_CARDS[0],
): Played {
  let state = createGame({ card, rules }, seed);
  const rngs = SEATS.map((s) => createRng(`${seed}:bot${s}`));
  const memories: (BotMemory | null)[] = [null, null, null, null];
  const actions: Action[] = [];
  while (state.phase.type !== 'gameOver') {
    if (actions.length > 3000) throw new Error(`${seed}: does not end`);
    const seat = pendingSeats(state)[0];
    let action: Action;
    if (seat === undefined) {
      if (state.phase.type !== 'callWindow') throw new Error(`${seed}: nobody to act in ${state.phase.type}`);
      action = { type: 'closeCallWindow', tile: state.phase.tile };
    } else {
      const view = viewFor(state, seat);
      const start = performance.now();
      const decision = decideBot({ view, card, ...chairs[seat], rng: rngs[seat], temper: `${seed}:bot${seat}`, memory: memories[seat] });
      const ms = performance.now() - start;
      if (!isOffered(view, decision.action)) throw new Error(`${seed}: not offered ${JSON.stringify(decision.action)}`);
      if (decision.action.type !== 'draw') observe({ seat, view, action: decision.action, decision, ms });
      memories[seat] = decision.memory;
      action = decision.action;
    }
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`${seed}: ${JSON.stringify(action)} -> ${result.error.message}`);
    state = result.state;
    actions.push(action);
  }
  return { state, actions };
}
