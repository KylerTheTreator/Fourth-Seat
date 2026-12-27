import { describe, expect, it, vi } from 'vitest';
import source from './sw.template.js?raw';

const SCOPE = 'https://someone.github.io/mahjong/';

/** Run the worker against fake globals and return what it registered. */
function load(cacheNames: string[] = [], page = '<script src="./assets/a.js"></script>', ok = true) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const cache = {
    addAll: vi.fn(async (_requests: Request[]) => {}),
    put: vi.fn(async (_key: string, _response: unknown) => {}),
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
  const shell = { ok, clone: () => ({ text: async () => page }) };
  const network = vi.fn(async (request: { url: string; cache?: string }) =>
    request.url === SCOPE && request.cache === 'reload' ? shell : 'network',
  );
  new Function('self', 'caches', 'fetch', code)(self, caches, network);

  const run = async (type: string, extra: object = {}) => {
    let result: Promise<unknown> | undefined;
    const set = (p: Promise<unknown>) => (result = p);
    // For a fetch the answer counts, not what is stored on the side.
    handlers[type]!({ waitUntil: type === 'fetch' ? () => {} : set, respondWith: set, ...extra });
    return result;
  };
  const get = (url: string, mode = 'cors', method = 'GET') => run('fetch', { request: { url, mode, method } });
  return { cache, caches, self, shell, network, run, get };
}

describe('service worker', () => {
  it('precaches relative to its scope, bypassing the HTTP cache', async () => {
    const sw = load();
    await sw.run('install');
    expect(sw.caches.open).toHaveBeenCalledWith(`amj:${SCOPE}:v2`);
    const requests = sw.cache.addAll.mock.calls[0]![0];
    expect(requests.map((r) => r.url)).toEqual([`${SCOPE}assets/a.js`]);
    expect(requests[0]!.cache).toBe('reload');
    expect(sw.cache.put).toHaveBeenCalledWith(SCOPE, sw.shell);
  });
  it('does not install a page that belongs to another version', async () => {
    for (const sw of [
      load([], '<script src="./assets/old.js"></script>'),
      load([], '<p>Sign in to the Wi-Fi</p>'),
      load([], '<script src="./assets/a.js"></script>', false),
    ]) {
      await expect(sw.run('install')).rejects.toThrow();
      expect(sw.cache.put).not.toHaveBeenCalled();
    }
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
  it('keeps the music from its first use on, and nothing else', async () => {
    const sw = load();
    const copy = {};
    const response = { status: 200, clone: () => copy };
    sw.network.mockResolvedValue(response as never);
    expect(await sw.get(`${SCOPE}assets/music-abc123.mp3`)).toBe(response);
    expect(sw.cache.put).toHaveBeenCalledTimes(1);
    expect(sw.cache.put.mock.calls[0]![1]).toBe(copy);
    await sw.get(`${SCOPE}notes.txt`);
    expect(sw.cache.put).toHaveBeenCalledTimes(1);
  });
  it('waits to be told before taking over', async () => {
    const sw = load();
    await sw.run('message', { data: null });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    await sw.run('message', { data: { type: 'SKIP_WAITING' } });
    expect(sw.self.skipWaiting).toHaveBeenCalled();
  });
});
