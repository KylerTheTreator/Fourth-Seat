import { describe, expect, it, vi } from 'vitest';
import source from './sw.template.js?raw';

const SCOPE = 'https://someone.github.io/mahjong/';

/** Run the worker against fake globals and return what it registered. */
function load(cacheNames: string[] = []) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const cache = {
    addAll: vi.fn(async (_requests: Request[]) => {}),
    match: vi.fn(async (request: Request | string) =>
      (typeof request === 'string' ? request : request.url).endsWith('/') ? 'shell' : undefined,
    ),
  };
  const caches = { open: vi.fn(async (_name: string) => cache), keys: async () => cacheNames, delete: vi.fn(async () => true) };
  const self = {
    registration: { scope: SCOPE },
    clients: { claim: vi.fn() },
    skipWaiting: vi.fn(),
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
  };
  const code = source.replace("'__VERSION__'", '"v2"').replace('__PRECACHE__', '["./","./assets/a.js"]');
  const network = vi.fn(async () => 'network');
  new Function('self', 'caches', 'fetch', code)(self, caches, network);

  const run = async (type: string, extra: object = {}) => {
    let result: Promise<unknown> | undefined;
    const set = (p: Promise<unknown>) => (result = p);
    handlers[type]!({ waitUntil: set, respondWith: set, ...extra });
    return result;
  };
  const get = (url: string, mode = 'cors', method = 'GET') => run('fetch', { request: { url, mode, method } });
  return { cache, caches, self, network, run, get };
}

describe('service worker', () => {
  it('precaches relative to its scope, bypassing the HTTP cache', async () => {
    const sw = load();
    await sw.run('install');
    expect(sw.caches.open).toHaveBeenCalledWith(`amj:${SCOPE}:v2`);
    const requests = sw.cache.addAll.mock.calls[0]![0];
    expect(requests.map((r) => r.url)).toEqual([SCOPE, `${SCOPE}assets/a.js`]);
    expect(requests[0]!.cache).toBe('reload');
  });
  it('deletes only its own old caches', async () => {
    const sw = load([`amj:${SCOPE}:v1`, `amj:${SCOPE}:v2`, 'amj:https://someone.github.io/other/:v1', 'unrelated']);
    await sw.run('activate');
    expect(sw.caches.delete.mock.calls).toEqual([[`amj:${SCOPE}:v1`]]);
  });
  it('serves the shell for app navigations and leaves other requests alone', async () => {
    const sw = load();
    expect(await sw.get(`${SCOPE}?from=share`, 'navigate')).toBe('shell');
    expect(await sw.get(`${SCOPE}index.html`, 'navigate')).toBe('shell');
    expect(await sw.get(`${SCOPE}notes.txt`, 'navigate')).toBe('network');
    expect(await sw.get('https://elsewhere.test/x')).toBeUndefined();
    expect(await sw.get(SCOPE, 'cors', 'POST')).toBeUndefined();
  });
  it('waits to be told before taking over', async () => {
    const sw = load();
    await sw.run('message', { data: null });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    await sw.run('message', { data: { type: 'SKIP_WAITING' } });
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });
});
