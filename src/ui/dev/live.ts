/** Live gallery mode: a real session with real bots. Dev only. */
import { BUNDLED_CARDS } from '../../card';
import { DEFAULT_RULES } from '../../engine';
import type { HouseRules } from '../../engine/types';
import { CALL_TIME_MS, createSession } from '../../session';
import type { CallTime, GameSession, PlayerSetup } from '../../session';

export interface LiveOptions {
  /** People on this device: 1 = against bots, 2 to 4 = pass-and-play. */
  people: number;
  /** Time to call. */
  time: CallTime;
  seed: string;
  rules?: Partial<HouseRules>;
}

export function createLiveClient({ people, time, seed, rules }: LiveOptions): GameSession {
  const humans = people > 1 ? ['Dana', 'Lou', 'Sam', 'Kim'] : ['You'];
  const setup = (i: number): PlayerSetup =>
    i < people
      ? { kind: 'human', name: humans[i] }
      : { kind: 'bot', name: ['Ada', 'Ruth', 'Marv', 'Bea'][i], difficulty: 'intermediate' };
  return createSession(
    {
      players: [setup(0), setup(1), setup(2), setup(3)],
      card: BUNDLED_CARDS[0],
      rules: { ...DEFAULT_RULES, ...rules },
      callTimerMs: CALL_TIME_MS[time],
      autoDraw: true,
      firstDealer: 0,
      seed,
    },
    { persist: false },
  );
}
