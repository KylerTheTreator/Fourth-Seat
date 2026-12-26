import { beforeAll, describe, expect, it, vi } from 'vitest';
import { goBack, initRouter, replaceRoute } from './router';

// A minimal browser history: entries with state, and hashchange on navigation.
const entries: { hash: string; state: unknown }[] = [{ hash: '', state: null }];
let at = 0;
const events = new EventTarget();
const changed = () => events.dispatchEvent(new Event('hashchange'));

beforeAll(() => {
  vi.stubGlobal('HashChangeEvent', Event);
  vi.stubGlobal('window', events);
  vi.stubGlobal('location', {
    get hash() {
      return entries[at]!.hash;
    },
    set hash(value: string) {
      entries.splice(++at, entries.length, { hash: value, state: null });
      changed();
    },
  });
  vi.stubGlobal('history', {
    get state() {
      return entries[at]!.state;
    },
    replaceState(state: unknown, _title: string, url?: string) {
      entries[at] = { hash: url ?? entries[at]!.hash, state };
    },
    back() {
      at -= 1;
      changed();
    },
  });
  initRouter();
});

describe('router', () => {
  it('goes back through app history, and home from a deep link', () => {
    location.hash = '#/new';
    replaceRoute({ name: 'table' }); // setup is replaced by the table
    expect(entries.map((e) => e.hash)).toEqual(['', '#/table']);
    goBack();
    expect(location.hash).toBe('');

    // At the first entry there is nothing to go back to inside the app.
    entries[at] = { hash: '#/import/abc', state: entries[at]!.state };
    goBack();
    expect(location.hash).toBe('#/');
    expect(at).toBe(0);
  });
});
