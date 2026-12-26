import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestRoom } from './guestRoom';
import { LoopbackNetwork } from './loopback';
import { NetError } from './types';
import {
  CODE, addGuest, advance, clientsOf, openRoom, playRound, playToEnd, startedTable, token,
} from './testing/kit';

vi.mock('../bots', () => import('./testing/fakeBots'));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const COVER = 5_000;

describe('a guest drops', () => {
  it('shows as reconnecting, is covered by a bot, and gets the same chair back', async () => {
    const { network, table, guests } = await startedTable(3, {}, COVER);
    const [ann] = guests;
    network.failWith = new NetError('signalling', 'offline');
    network.mute(network.joined[0]);
    await advance(15_000);
    // Silent long enough to be noticed; no bot yet.
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: false, kind: 'remote' });
    expect(guests[1].client!.getSnapshot().players[1].connected).toBe(false);
    expect(ann.getState().phase).toBe('reconnecting');

    // The guest's own retries get them back.
    network.failWith = null;
    await advance(3_000);
    expect(ann.getState()).toMatchObject({ phase: 'playing', player: 1 });
    expect(table.getSnapshot().players[1].connected).toBe(true);
    expect(guests[1].client!.getSnapshot().players[1].connected).toBe(true);
    await playToEnd(table, clientsOf(table, guests));
    expect(ann.client!.getSnapshot().table.phase.type).toBe('gameOver');
  });

  it('hands the chair to a bot after the timeout, and back to the guest who returns', async () => {
    const { network, table, guests } = await startedTable(1, {}, COVER);
    // The phone is off: no retry gets through for a while.
    network.failWith = new NetError('signalling', 'offline');
    network.mute(network.joined[0]);
    await advance(14_000 + COVER + 2_000);
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: false, kind: 'bot' });

    // The bot moves for them: the Charleston goes on.
    const before = table.getSnapshot().table.eventCount;
    await playRound([table]);
    await advance(5_000);
    expect(table.getSnapshot().table.eventCount).toBeGreaterThan(before);

    network.failWith = null;
    await advance(10_000);
    expect(guests[0].getState()).toMatchObject({ phase: 'playing', player: 1 });
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: true, kind: 'remote' });
    const client = guests[0].client!;
    expect(client.getSnapshot().view?.seat).toBe(1);
    expect(client.getSnapshot().table).toEqual(table.getSnapshot().table);
    await playToEnd(table, clientsOf(table, guests));
    expect(client.getSnapshot().table.phase.type).toBe('gameOver');
  });

  it('lets a reloaded app rejoin with its token, and retires the old connection', async () => {
    const { network, table, guests } = await startedTable(1);
    const again = new GuestRoom(network, { roomCode: CODE, name: 'Someone else', token: token(1) });
    await again.connect();
    await advance();
    expect(again.getState()).toMatchObject({ phase: 'playing', player: 1 });
    expect(guests[0].getState()).toMatchObject({ phase: 'ended', endReason: 'replaced' });
    expect(table.getSnapshot().players[1]).toMatchObject({ name: 'Guest 1', connected: true });
    expect(await playRound(clientsOf(table, [again]))).toBe(2);
  });

  it('covers at once a guest who leaves on purpose', async () => {
    const { table, guests } = await startedTable(1);
    guests[0].client!.dispose();
    await advance();
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: false, kind: 'bot' });
  });

  it('frees a lobby chair only after a while', async () => {
    const { network, room } = await openRoom(new LoopbackNetwork(), COVER);
    await addGuest(network, 'Ann', 1);
    network.failWith = new NetError('signalling', 'offline');
    network.mute(network.joined[0]);
    await advance(15_000);
    expect(room.getLobby().players[1]).toMatchObject({ name: 'Ann', connected: false });
    // Longer than the in-game cover: people lock their phones while waiting.
    await advance(60_000);
    expect(room.getLobby().players[1].kind).toBe('remote');
    await advance(70_000);
    expect(room.getLobby().players[1].kind).toBe('open');
  });

  it('is judged kindly after the host device was asleep', async () => {
    const { table, guests } = await startedTable(1);
    // A minute passes with no timers running, as on a locked phone.
    vi.setSystemTime(Date.now() + 60_000);
    await advance(3_000);
    expect(table.getSnapshot().players[1].connected).toBe(true);
    expect(guests[0].getState().phase).toBe('playing');
  });
});

describe('the host goes', () => {
  it('tells guests when the host closes the room', async () => {
    const { table, guests } = await startedTable(2);
    table.dispose();
    await advance();
    for (const guest of guests) expect(guest.getState()).toMatchObject({ phase: 'ended', endReason: 'host-closed' });
    expect(await guests[0].client!.submit({ type: 'mahjong', seat: 1 })).toMatchObject({ ok: false });
  });

  it('gives up on a host that has vanished', async () => {
    const { network, guests } = await startedTable(1);
    network.failWith = new NetError('no-room', 'gone');
    network.mute(network.joined[0]);
    await advance(15_000);
    expect(guests[0].getState().phase).toBe('reconnecting');
    expect(await guests[0].client!.submit({ type: 'mahjong', seat: 1 })).toMatchObject({ ok: false });
    await advance(80_000);
    expect(guests[0].getState()).toMatchObject({ phase: 'ended', endReason: 'host-lost' });
  });

  it('pauses for everyone when the host pauses', async () => {
    const { table, guests } = await startedTable(1);
    table.setPaused(true);
    await advance();
    const client = guests[0].client!;
    expect(client.getSnapshot().paused).toBe(true);
    const view = client.getSnapshot().view!;
    const answer = client.submit({ type: 'pass', seat: view.seat, tiles: view.rack.slice(0, 3), blind: 0 });
    await advance();
    expect(await answer).toMatchObject({ ok: false, message: expect.stringContaining('paused') });
  });
});

describe('call window timers', () => {
  it('gives a guest the time remaining on their own clock', async () => {
    const { table, guests } = await startedTable(3, { callTimerMs: 10_000 });
    const clients = clientsOf(table, guests);
    let timed = 0;
    for (let round = 0; round < 40 && timed === 0; round++) {
      for (const client of clients) {
        const { view, timer } = client.getSnapshot();
        if (view?.phase.type !== 'callWindow' || !timer) continue;
        expect(timer.durationMs).toBe(10_000);
        expect(timer.endsAt - Date.now()).toBeGreaterThan(9_000);
        timed++;
      }
      if (timed === 0 && (await playRound(clients)) === 0) await advance(1_000);
    }
    await advance(60_000);
    expect(table.getSnapshot().table.phase.type).not.toBe('callWindow');
  });
});
