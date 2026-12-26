/** Live gallery mode: a real session against real or stand-in bots. Dev only. */
import { EXAMPLE_CARD } from '../../card/fixtures';
import { DEFAULT_RULES } from '../../engine';
import type { SeatAction, SeatView } from '../../engine/types';
import { createSession } from '../../session';
import type { GameSession, GameSpeed, SeatController } from '../../session';

/** The simplest legal answer, for as long as the real bots are not in: enough to see the table move. */
function simpleAnswer(view: SeatView): SeatAction {
  const { seat } = view;
  for (const legal of view.legal) {
    switch (legal.type) {
      case 'mahjong':
        if (legal.matches.length) return { type: 'mahjong', seat };
        break;
      case 'pass':
        return { type: 'pass', seat, tiles: legal.tiles.slice(0, 3), blind: 0 };
      case 'charlestonVote':
        return { type: 'charlestonVote', seat, stop: false };
      case 'courtesy':
        return { type: 'courtesy', seat, tiles: legal.tiles.slice(0, 2) };
      case 'draw':
        return { type: 'draw', seat };
      case 'claim': {
        const good = legal.exposures.find((option) => option.fitsCard);
        if (legal.mahjong?.length) return { type: 'claim', seat, claim: { type: 'mahjong' } };
        return { type: 'claim', seat, claim: good ? { type: 'expose', tiles: good.tiles } : { type: 'pass' } };
      }
    }
  }
  const discard = view.legal.find((legal) => legal.type === 'discard');
  if (!discard) throw new Error('Nothing to answer');
  return { type: 'discard', seat, tile: discard.tiles[(view.eventCount * 7) % Math.max(1, discard.tiles.length)] };
}

const simpleBot = (delayMs: number): SeatController => ({
  kind: 'bot',
  requestAction: ({ view }, signal) =>
    new Promise((resolve, reject) => {
      const id = setTimeout(() => resolve(simpleAnswer(view)), delayMs);
      signal.addEventListener('abort', () => {
        clearTimeout(id);
        reject(new Error('aborted'));
      });
    }),
});

export interface LiveOptions {
  /** People on this device: 1 = against bots, 2 to 4 = pass-and-play. */
  people: number;
  speed: GameSpeed;
  seed: string;
  /** Use the real bots of src/bots instead of the stand-ins. */
  realBots: boolean;
}

export function createLiveClient({ people, speed, seed, realBots }: LiveOptions): GameSession {
  const names = ['You', 'Ruth', 'Marv', 'Bea'];
  const setup = (i: number) =>
    i < people
      ? ({ kind: 'human', name: people > 1 ? ['Dana', 'Lou', 'Sam', 'Kim'][i] : names[0] } as const)
      : ({ kind: 'bot', name: names[i], difficulty: 'intermediate' } as const);
  const delay = { slow: 1500, normal: 700, fast: 250, instant: 0 }[speed];
  const session = createSession(
    {
      players: [setup(0), setup(1), setup(2), setup(3)],
      card: EXAMPLE_CARD,
      rules: { ...DEFAULT_RULES },
      speed,
      callTimerMs: 10000,
      autoDraw: true,
      firstDealer: 0,
      seed,
    },
    {
      persist: false,
      controllers: realBots
        ? undefined
        : Object.fromEntries([1, 2, 3].filter((i) => i >= people).map((i) => [i, simpleBot(delay)])),
    },
  );
  return session;
}
