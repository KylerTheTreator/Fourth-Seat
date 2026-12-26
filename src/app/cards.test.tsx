/** A damaged card library must never stop the app from starting. */
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRACTICE_CARD } from '../card/practiceCard';
import { href } from '../shared';
import type { Route } from '../shared';

const store = new Map<string, string>();
const location = { hash: '' };

beforeEach(() => {
  // The library caches what it loaded: start each case with fresh modules.
  vi.resetModules();
  store.clear();
  vi.stubGlobal('location', location);
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), addEventListener: () => {} });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  vi.stubGlobal('__APP_VERSION__', 'test');
});

const hand = PRACTICE_CARD.hands[0]!;
const card = (patch: object) => ({
  schemaVersion: 1,
  id: 'user:a',
  name: 'Mine',
  sections: PRACTICE_CARD.sections,
  hands: [hand],
  ...patch,
});
const library = (...cards: unknown[]) => JSON.stringify({ v: 1, defaultCardId: 'user:a', cards });

/** The app with its screens already fetched: a server render cannot wait for them. */
async function loadApp() {
  const { preloadScreens } = await import('./components/lazy');
  await preloadScreens();
  return (await import('./App')).App;
}

// The first test loads the whole app, which alone can pass the default 5 s on a busy machine.
describe('damaged card library', { timeout: 30_000 }, () => {
  it.each([
    ['not JSON', '{'],
    ['a number', '7'],
    ['a future version', '{"v":9}'],
    ['junk entries', library(null, 3, 'x', [], {})],
    ['a card without hands', library(card({ hands: null }))],
    ['a card with broken hands', library(card({ hands: [{ ...hand, groups: [{ size: 99 }] }] }))],
  ])('%s: home and new game still render, with the practice card', async (_name, raw) => {
    store.set('amj.cards.v1', raw);
    const App = await loadApp();
    const render = (route: Route) => {
      location.hash = href(route);
      return renderToStaticMarkup(<App />);
    };
    expect(render({ name: 'home' })).toContain('Play vs Bots');
    expect(render({ name: 'newGame' })).toContain(PRACTICE_CARD.name);
  });

  it('preselects the library default', async () => {
    store.set('amj.cards.v1', library(card({})));
    const App = await loadApp();
    location.hash = href({ name: 'newGame' });
    expect(renderToStaticMarkup(<App />)).toContain('<option value="user:a" selected="">Mine</option>');
  });
});
