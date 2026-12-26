/** Rejoining, and phones that are locked or backgrounded. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRng } from '../core';
import { GuestRoom } from './guestRoom';
import { LoopbackNetwork } from './loopback';
import { NetError } from './types';
import {
  CODE, addGuest, advance, clientsOf, isOver, openRoom, playRound, playToEnd, startOptions, startedTable, token,
} from './testing/kit';

vi.mock('../bots', () => import('./testing/fakeBots'));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const offline = () => new NetError('signalling', 'offline');
/** Time passes with no timers running, as on a locked phone. */
const sleep = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('rejoining', { timeout: 60_000 }, () => {
  it('works after the next game was dealt while away', async () => {
    const { network, table, guests } = await startedTable(1, {}, 5_000);
    await playToEnd(table, clientsOf(table, guests));
    network.failWith = offline();
    network.mute(network.joined[0]);
    await advance(30_000);
    table.nextGame();
    await advance(1_000);
    network.failWith = null;
    await advance(10_000);
    const client = guests[0].client!;
    expect(client.getSnapshot().gameNumber).toBe(2);
    expect(client.getSnapshot().players[1]).toMatchObject({ connected: true, kind: 'remote' });
    expect(client.getSnapshot().table).toEqual(table.getSnapshot().table);
  });

  it('gives a chair to a guest who was away when the game started', async () => {
    const { network, room } = await openRoom(new LoopbackNetwork(), 5_000);
    const ann = await addGuest(network, 'Ann', 1);
    network.failWith = offline();
    network.mute(network.joined[0]);
    await advance(16_000);
    const table = room.start(startOptions());
    table.start();
    await advance(1_000);
    expect(table.getSnapshot().players[1].connected).toBe(false);
    await advance(8_000);
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: false, kind: 'bot' });
    network.failWith = null;
    await advance(10_000);
    expect(ann.getState()).toMatchObject({ phase: 'playing', player: 1 });
    expect(ann.client!.getSnapshot().table).toEqual(table.getSnapshot().table);
  });

  it('survives guests dropping and returning all through a game', async () => {
    const { network, table, guests } = await startedTable(3, {}, 4_000);
    const rng = createRng('chaos');
    const clients = clientsOf(table, guests);
    let drops = 0;
    for (let round = 0; round < 600 && !isOver(table); round++) {
      if (round % 7 === 3 && drops < 8) {
        network.mute(rng.pick(network.joined));
        drops++;
      }
      // Moves refused because someone is mid-reconnect are expected here.
      const moved = await playRound(clients).catch(() => 0);
      await advance(moved ? 2_000 : 5_000);
    }
    await advance(60_000);
    expect(drops).toBeGreaterThan(3);
    for (const [i, guest] of guests.entries()) {
      expect(guest.getState()).toMatchObject({ phase: 'playing', player: i + 1 });
      expect(table.getSnapshot().players[i + 1]).toMatchObject({ connected: true, kind: 'remote' });
      expect(guest.client!.getSnapshot().table).toEqual(table.getSnapshot().table);
      expect(guest.client!.getSnapshot().view?.seat).toBe(i + 1);
    }
  });
});

describe('a locked or backgrounded phone', () => {
  it('tries again on waking, however long it slept after noticing the drop', async () => {
    const { network, table, guests } = await startedTable(1);
    network.failWith = offline();
    network.mute(network.joined[0]);
    await advance(15_000);
    expect(guests[0].getState().phase).toBe('reconnecting');
    sleep(10 * 60_000);
    network.failWith = null;
    await advance(12_000);
    expect(guests[0].getState().phase).toBe('playing');
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: true, kind: 'remote' });
  });

  it('checks the link on waking and reconnects if it is dead', async () => {
    const { network, guests } = await startedTable(1);
    network.mute(network.joined[0]);
    sleep(60_000);
    await advance(6_000);
    expect(network.joined.length).toBeGreaterThan(1);
    expect(guests[0].getState().phase).toBe('playing');
  });

  it('keeps a live link and refreshes after waking', async () => {
    const { network, table, guests } = await startedTable(1);
    sleep(60_000);
    guests[0].wake();
    await advance(6_000);
    expect(network.joined).toHaveLength(1);
    expect(guests[0].getState().phase).toBe('playing');
    expect(guests[0].client!.getSnapshot().table).toEqual(table.getSnapshot().table);
    expect(await playRound(clientsOf(table, guests))).toBe(2);
  });

  it('asks again if the full update it needs is lost too', async () => {
    const { network, table, guests } = await startedTable(1);
    let lose = 2;
    network.drop = (message) => message.type === 'update' && lose-- > 0;
    await playRound(clientsOf(table, guests));
    await playRound(clientsOf(table, guests));
    await advance(12_000);
    expect(guests[0].client!.getSnapshot().table).toEqual(table.getSnapshot().table);
  });

  it('can come back by the room code after the game gave up on the host', async () => {
    const { network, table, guests } = await startedTable(1, {}, 5_000);
    network.failWith = offline();
    network.mute(network.joined[0]);
    await advance(100_000);
    expect(guests[0].getState()).toMatchObject({ phase: 'ended', endReason: 'host-lost' });
    network.failWith = null;
    const again = new GuestRoom(network, { roomCode: CODE, name: 'Guest 1', token: token(1) });
    await again.connect();
    await advance(1_000);
    expect(again.getState()).toMatchObject({ phase: 'playing', player: 1 });
    expect(table.getSnapshot().players[1]).toMatchObject({ connected: true, kind: 'remote' });
  });
});
