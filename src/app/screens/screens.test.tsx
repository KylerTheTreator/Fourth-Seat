/** Server-renders each shell screen: catches render-time crashes without a browser. */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyStats, href, recordResult } from '../../shared';
import type { Route } from '../../shared';
import { App } from '../App';
import { preloadScreens } from '../components/lazy';

const store = new Map<string, string>();
const location = { hash: '' };

beforeAll(async () => {
  vi.stubGlobal('location', location);
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal('__APP_VERSION__', 'test');
  await preloadScreens();
});

const render = (route: Route): string => {
  location.hash = href(route);
  return renderToStaticMarkup(<App />);
};

describe('shell screens', () => {
  it.each<[Route, string]>([
    [{ name: 'home' }, 'Play vs Bots'],
    [{ name: 'newGame' }, 'Deal the tiles'],
    [{ name: 'newGame', mode: 'party' }, 'Player 2 name'],
    [{ name: 'settings' }, 'Time to call'],
    [{ name: 'stats' }, 'No finished games yet'],
    [{ name: 'rules' }, 'Charleston'],
    [{ name: 'online' }, 'Loading online play'],
  ])('renders %o', (route, text) => {
    expect(render(route)).toContain(text);
  });

  it('says in plain words what each time to call does', () => {
    const page = render({ name: 'settings' });
    for (const seconds of [2, 5, 10]) expect(page).toContain(`waits ${seconds} seconds`);
    expect(page).toContain('until you tap Pass or Call');
    expect(page).not.toContain('speed');
    expect(render({ name: 'newGame' })).toContain('waits 5 seconds');
    expect(render({ name: 'newGame', mode: 'party' })).toContain('waits 15 seconds');
  });

  it('renders filled stats', () => {
    const stats = recordResult(emptyStats(), {
      sessionId: 's',
      players: ['Ann', 'Rose', 'Walt', 'June'].map((name, i) => ({ name, human: i === 0 })),
      cardName: 'Practice',
      handLabel: 'FF 222 444',
      at: 0,
      record: { gameNumber: 1, winner: 0, handId: 'h', value: 25, deltas: [100, -50, -25, -25] },
    });
    store.set('amj.stats.v1', JSON.stringify(stats));
    const html = render({ name: 'stats' });
    expect(html).toContain('FF 222 444');
    expect(html).toContain('Rose (bot)');
  });
});
