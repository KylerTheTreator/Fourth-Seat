/** Home offers the game left behind, first and in words that say which one it is. Real session and engine. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../session';
import { writeSavedSession } from '../session/persistence';
import { PARTY, advance, config, play, useMemoryStorage } from '../session/testing/helpers';
import type { GameSession, SessionConfig } from '../session/types';
import { GameGoing } from './components/GameGoing';
import * as game from './game';
import { Home } from './screens/Home';

let session: GameSession;
/** A game left in storage, as closing the app leaves it. */
async function leave(patch: Partial<SessionConfig> = {}, untilPlay = false): Promise<void> {
  session = createSession(config({ speed: 'instant', ...patch }), { persist: false });
  session.start();
  for (let i = 0; untilPlay && i < 12 && session.getSnapshot().table.phase.type !== 'turn'; i++) {
    await play(session);
    await advance(20_000);
  }
  writeSavedSession(session.save());
  session.dispose();
}
const home = () => renderToStaticMarkup(<Home />);
const line = () => game.resumeSummary()?.line;

beforeEach(() => {
  vi.useFakeTimers();
  useMemoryStorage();
});
afterEach(() => {
  game.endGame();
  vi.useRealTimers();
});

describe('the game left behind, on Home', () => {
  it('is not offered when there is none', () => {
    expect(home()).not.toContain('Continue game');
    expect(line()).toBeUndefined();
  });

  it('comes before everything else, saying which game it is', async () => {
    await leave();
    const html = home();
    expect(html).toContain('Continue game');
    expect(html).toContain('vs 3 bots · in the Charleston');
    expect(html.indexOf('Continue game')).toBeLessThan(html.indexOf('Play vs Bots'));
  });

  it('says whose turn it is and how much of the wall is left, once play has begun', async () => {
    await leave({}, true); // East, who is the player, is to discard
    expect(line()).toMatch(/^vs 3 bots · your turn · \d+ tiles left$/);
  });

  it('names the people of a pass-and-play game', async () => {
    await leave({ players: PARTY });
    expect(line()).toBe('Pass & Play: Ann, Bea · in the Charleston');
  });

  it('is also offered when the game is still in memory', async () => {
    expect(game.startGame(config({ seed: 'live' }) as SessionConfig & { seed: string }).ok).toBe(true);
    game.getActiveGame()!.start();
    expect(line()).toBe('vs 3 bots · in the Charleston');
    expect(game.continueGame()).toEqual({ ok: true });
  });
});

describe('the warning before a new game', () => {
  it('offers to continue, to start afresh or to cancel', () => {
    const html = renderToStaticMarkup(<GameGoing line="vs 3 bots · your turn" onChoose={() => {}} />);
    for (const text of ['vs 3 bots · your turn', 'Continue that game', 'Start a new one', 'Cancel']) {
      expect(html).toContain(text);
    }
  });
});
