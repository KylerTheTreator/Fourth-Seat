/** A guest is untrusted: whatever it sends, the game only moves by its own legal actions. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_CARD } from '../card/fixtures';
import { SEATS } from '../core';
import { parseAction, parseGuestMessage, parseHostMessage, parseRoomCode, makeRoomCode } from './protocol';
import { PROTOCOL_VERSION } from './types';
import type { NetMessage, Transport } from './types';
import { CODE, addGuest, advance, openRoom, startOptions, startedTable, token } from './testing/kit';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A guest that says whatever it likes. */
async function rogueTable() {
  const { network, room } = await openRoom();
  const link: Transport = await network.join(CODE);
  const heard: any[] = [];
  link.onMessage((message) => heard.push(message));
  const say = async (message: unknown) => {
    link.send(message as NetMessage);
    await advance();
  };
  await say({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Mallory', token: token(1) });
  const table = room.start(startOptions());
  table.start();
  await advance();
  const view = () => heard.filter((m) => m.type === 'update').at(-1).update.snapshot.view;
  const results = () => heard.filter((m) => m.type === 'actionResult');
  return { network, table, link, heard, say, view, results };
}

describe('a malicious guest', () => {
  it('cannot act for another seat, close windows or send nonsense', async () => {
    const { table, say, view, results } = await rogueTable();
    const events = table.getSnapshot().table.eventCount;
    const ready = () => (table.getSnapshot().table.phase as { ready: boolean[] }).ready;
    const theirs = view();
    const hostTiles = table.getSnapshot().view!.rack.slice(0, 3);

    let requestId = 0;
    const attempt = (action: unknown) => say({ type: 'action', requestId: ++requestId, action });
    for (const seat of SEATS) {
      if (seat !== theirs.seat) await attempt({ type: 'pass', seat, tiles: hostTiles, blind: 0 });
    }
    // Their own seat, somebody else's tiles; too few; a move from another phase.
    await attempt({ type: 'pass', seat: theirs.seat, tiles: hostTiles, blind: 0 });
    await attempt({ type: 'pass', seat: theirs.seat, tiles: [theirs.rack[0]], blind: 0 });
    await attempt({ type: 'discard', seat: theirs.seat, tile: theirs.rack[0] });
    await attempt({ type: 'mahjong', seat: theirs.seat });
    expect(results()).toHaveLength(7);
    expect(results().every((r) => !r.result.ok)).toBe(true);

    for (const junk of [
      null, 1, 'hi', [], {}, { type: 'nope' }, { type: 'action' },
      { type: 'action', requestId: 99, action: { type: 'closeCallWindow', tile: 1 } },
      { type: 'action', requestId: 'x', action: { type: 'draw', seat: theirs.seat } },
      { type: 'welcome', protocol: 1, player: 0 },
      { type: 'seat', player: 9 },
    ]) {
      await say(junk);
    }
    expect(table.getSnapshot().table.eventCount).toBe(events);
    expect(ready()[theirs.seat]).toBe(false);
  });

  it('cannot replay an action, and keeps its turn after refused ones', async () => {
    const { table, say, view, results } = await rogueTable();
    const theirs = view();
    const action = { type: 'pass', seat: theirs.seat, tiles: theirs.rack.filter((t: number) => t < 144).slice(0, 3), blind: 0 };
    for (let i = 0; i < 5; i++) await say({ type: 'action', requestId: i + 1, action: { ...action, tiles: [] } });
    await say({ type: 'action', requestId: 9, action: { ...action, extra: 'ignored' } });
    expect(results().at(-1)).toMatchObject({ requestId: 9, result: { ok: true } });
    const count = results().length;
    await say({ type: 'action', requestId: 9, action });
    expect(results()).toHaveLength(count);
    expect((table.getSnapshot().table.phase as { ready: boolean[] }).ready[theirs.seat]).toBe(true);
  });

  it('is rate limited, and cut off for persistent junk', async () => {
    const { table, say, heard, link } = await rogueTable();
    let left = false;
    link.onPeer((e) => (left ||= e.type === 'left'));
    const before = heard.length;
    for (let i = 0; i < 500; i++) link.send({ type: 'ping' });
    await advance();
    expect(heard.filter((m, i) => i >= before && m.type === 'pong').length).toBeLessThanOrEqual(40);
    await advance(5_000);
    for (let i = 0; i < 30; i++) await say({ type: 'garbage' });
    expect(left).toBe(true);
    expect(table.getSnapshot().players[1].connected).toBe(false);
  });

  it('is turned away with the wrong protocol version', async () => {
    const { network } = await openRoom();
    const link = await network.join(CODE);
    const heard: unknown[] = [];
    link.onMessage((m) => heard.push(m));
    link.send({ type: 'hello', protocol: 99, name: 'Old', token: token(2) });
    await advance();
    expect(heard).toContainEqual({ type: 'rejected', reason: 'version' });
  });
});

describe('parsing', () => {
  it('drops extra fields and refuses bad shapes', () => {
    expect(parseAction({ type: 'discard', seat: 1, tile: 5, evil: true })).toEqual({ type: 'discard', seat: 1, tile: 5 });
    expect(parseAction({ type: 'discard', seat: 4, tile: 5 })).toBeNull();
    expect(parseAction({ type: 'discard', seat: 1, tile: 500 })).toBeNull();
    expect(parseAction({ type: 'pass', seat: 1, tiles: [1, 1, 2], blind: 0 })).toBeNull();
    expect(parseAction({ type: 'closeCallWindow', seat: 1, tile: 1 })).toBeNull();
    expect(parseGuestMessage({ type: 'hello', protocol: 1, name: 'A', token: 'short' })).toBeNull();
    expect(parseHostMessage({ type: 'update', seq: 1, full: true, update: { events: [], snapshot: {} } })).toBeNull();
    expect(parseHostMessage({ type: 'rejected', reason: 'because' })).toBeNull();
  });

  it('refuses a table that would swamp the guest, and tidies names', async () => {
    const { table } = await startedTable(1);
    const snapshot = JSON.parse(JSON.stringify(table.getSnapshot()));
    const parse = (change: (s: any) => void) => {
      const s = structuredClone(snapshot);
      change(s);
      return parseHostMessage({ type: 'update', seq: 1, full: true, timerRemainingMs: null, update: { seat: 0, recap: false, events: [], snapshot: s } });
    };
    expect(parse(() => {})).not.toBeNull();
    expect(parse((s) => (s.table.seats[2].rackCount = 100_000_000))).toBeNull();
    expect(parse((s) => (s.view.seats[2].rackCount = 100_000_000))).toBeNull();
    expect(parse((s) => delete s.table.phase)).toBeNull();
    expect(parse((s) => (s.table.seats[1] = null))).toBeNull();
    expect(parse((s) => (s.table.seats[1].exposures = [{}]))).toBeNull();
    expect(parse((s) => (s.history = Array(5_000).fill({ deltas: [0, 0, 0, 0] })))).toBeNull();
    expect(parse((s) => (s.history = [null]))).toBeNull();
    const named = parse((s) => (s.players[2].name = `\u202E${'x'.repeat(5_000)}`));
    expect(named?.type === 'update' && named.update.snapshot.players[2].name).toMatch(/^x{1,40}$/);
  });

  it('reads room codes the way people type them', () => {
    const code = makeRoomCode();
    expect(parseRoomCode(` ${code.toLowerCase().slice(0, 2)}-${code.slice(2)} `)).toBe(code);
    expect(parseRoomCode('ABC')).toBeNull();
    expect(parseRoomCode('AAAAA')).toBeNull();
  });
});

describe('hostile rooms', () => {
  it('keeps out somebody the host removed', async () => {
    const { network, room } = await openRoom();
    await addGuest(network, 'Pest', 1);
    room.remove(1);
    await advance();
    const back = await addGuest(network, 'Pest', 1);
    expect(back.getState()).toMatchObject({ phase: 'ended', endReason: 'removed' });
    expect(room.getLobby().players[1].kind).toBe('open');
  });

  it('cannot be locked up by idle connections', async () => {
    const { network } = await openRoom();
    for (let i = 0; i < 30; i++) await network.join(CODE);
    await advance();
    const friend = await addGuest(network, 'Friend', 1);
    expect(friend.getState()).toMatchObject({ phase: 'lobby', player: 1 });
  });

  it('cuts off a flood', async () => {
    const { network, room } = await openRoom();
    const link = await network.join(CODE);
    let left = false;
    link.onPeer((e) => (left ||= e.type === 'left'));
    link.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Spam', token: token(3) });
    await advance();
    for (let i = 0; i < 2_000; i++) link.send({ type: 'resync' });
    await advance();
    expect(left).toBe(true);
    expect(room.getLobby().players[1].connected).toBe(false);
  });

  it('answers only one request for a full update per second', async () => {
    const { say, heard } = await rogueTable();
    const updates = () => heard.filter((m) => m.type === 'update').length;
    const before = updates();
    for (let i = 0; i < 20; i++) await say({ type: 'resync' });
    expect(updates()).toBe(before + 1);
  });

  it('shrugs off hostile shapes', async () => {
    const { table, say } = await rogueTable();
    const events = table.getSnapshot().table.eventCount;
    await say(JSON.parse('{"type":"action","requestId":1,"action":{"__proto__":{"seat":1},"type":"draw"}}'));
    await say({ type: 'action', requestId: 2, action: { type: 'courtesy', seat: 1, tiles: new Array(1_500).fill(1) } });
    await say({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'x'.repeat(5_000), token: token(9) });
    await say({ type: 'constructor' });
    expect(table.getSnapshot().table.eventCount).toBe(events);
    expect(table.getSnapshot().players[1].name).toBe('Mallory');
  });

  it('refuses to start with, or accept, a card that fails validation', async () => {
    const { room } = await openRoom();
    const sections = Array.from({ length: 41 }, (_, i) => ({ id: `s${i}`, name: `Section ${i}` }));
    const card = { ...EXAMPLE_CARD, sections: [...EXAMPLE_CARD.sections, ...sections] };
    expect(() => room.start(startOptions({ card }))).toThrow('cannot be used online');

    const table = room.start(startOptions());
    table.start();
    await advance();
    const update = { snapshot: { ...table.getSnapshot(), view: null }, events: [] };
    const send = (sent: unknown) => ({
      type: 'update', seq: 1, full: true, timerRemainingMs: null,
      update: { ...update, snapshot: { ...update.snapshot, card: sent } },
    });
    expect(parseHostMessage(send(EXAMPLE_CARD))).not.toBeNull();
    expect(parseHostMessage(send(card))).toBeNull();
    expect(parseHostMessage(send({ ...EXAMPLE_CARD, hands: 'all of them' }))).toBeNull();
  });

  it('cleans names without splitting characters', async () => {
    const { network, room } = await openRoom();
    await addGuest(network, `${'a'.repeat(15)}\u{1F600}\u{1F600}\uD800`, 1);
    expect(room.getLobby().players[1].name).toBe(`${'a'.repeat(15)}\u{1F600}`);
  });
});
