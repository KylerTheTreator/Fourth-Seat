import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadIdentity, recentRoom, saveName, tokenFor } from '../identity';
import { inviteLink } from './invite';
import { Lobby } from './Lobby';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
});

describe('lobby', () => {
  it('offers to create or join, and fills in an invitation code', () => {
    saveName('Ann');
    const html = renderToStaticMarkup(<Lobby onPlay={() => {}} room="kt-rmn" />);
    expect(html).toContain('You are invited');
    expect(html).toContain('value="KTRMN"');
    expect(html).toContain('value="Ann"');
    expect(html).toContain('Create a room');
  });

  it('builds an invitation link the router understands', () => {
    expect(inviteLink('KTRMN', 'https://example.test/app/')).toMatch(
      /^https:\/\/example\.test\/app\/#\/(join|online)\/KTRMN$/,
    );
  });

  it('keeps one token per room, under amj.net.v1', () => {
    const first = tokenFor('KTRMN');
    expect(tokenFor('BCDFG')).not.toBe(first);
    expect(tokenFor('KTRMN')).toBe(first);
    expect(recentRoom()).toBe('KTRMN');
    expect(store.has('amj.net.v1')).toBe(true);
    store.set('amj.net.v1', '{"name":5,"rooms":[{"code":"nope"}]}');
    expect(loadIdentity()).toEqual({ name: '', rooms: [] });
  });
});
