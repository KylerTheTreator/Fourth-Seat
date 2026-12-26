import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent, SeatView } from '../engine/types';
import type { HostMessage } from './types';
import { LoopbackNetwork } from './loopback';
import { addGuest, advance, clientsOf, openRoom, playRound, playToEnd, startOptions, startedTable } from './testing/kit';

vi.mock('../bots', () => import('./testing/fakeBots'));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('lobby', () => {
  it('seats guests, keeps names apart, and refuses a fifth player', async () => {
    const { network, room } = await openRoom();
    const first = await addGuest(network, 'Hana', 1);
    const second = await addGuest(network, '  Bo\u202e\u0007 ', 2);
    const third = await addGuest(network, '', 3);
    expect(room.getLobby().players.map((p) => p.name)).toEqual(['Hana', 'Hana 2', 'Bo', 'Guest']);
    expect(first.getState()).toMatchObject({ phase: 'lobby', player: 1 });
    expect(third.getState().lobby?.players[0]).toMatchObject({ kind: 'human', name: 'Hana' });

    const extra = await addGuest(network, 'Late', 4);
    expect(extra.getState()).toMatchObject({ phase: 'ended', endReason: 'full' });
    expect(second.getState().phase).toBe('lobby');
  });

  it('lets people change chairs, leave and be removed', async () => {
    const { network, room } = await openRoom();
    const guest = await addGuest(network, 'Ann', 1);
    guest.chooseSeat(3);
    await advance();
    expect(guest.getState().player).toBe(3);
    room.moveHost(2);
    expect(room.getLobby().players.map((p) => p.kind)).toEqual(['open', 'open', 'human', 'remote']);
    guest.chooseSeat(2);
    await advance();
    expect(guest.getState().player).toBe(3);

    room.remove(3);
    await advance();
    expect(guest.getState()).toMatchObject({ phase: 'ended', endReason: 'removed' });

    const other = await addGuest(network, 'Cam', 2);
    other.leave();
    await advance();
    expect(room.getLobby().players.filter((p) => p.kind === 'remote')).toHaveLength(0);
  });

  it('refuses newcomers once the game has started', async () => {
    const { network } = await startedTable(1);
    const late = await addGuest(network, 'Late', 9);
    expect(late.getState()).toMatchObject({ phase: 'ended', endReason: 'started' });
  });

  it('fills empty chairs with bots', async () => {
    const { table } = await startedTable(1, {});
    expect(table.getSnapshot().players.map((p) => p.kind)).toEqual(['human', 'remote', 'bot', 'bot']);
  });

  it('reports a code that leads nowhere', async () => {
    await expect(new LoopbackNetwork().join('BCDFG')).rejects.toMatchObject({ code: 'no-room' });
  });
});

describe('a full game', { timeout: 60_000 }, () => {
  it('runs to the end with one host and three guests, and deals the next one', async () => {
    const { table, guests } = await startedTable(3);
    const clients = clientsOf(table, guests);
    await playToEnd(table, clients);
    for (const client of clients) {
      expect(client.getSnapshot().table.phase.type).toBe('gameOver');
      expect(client.getSnapshot().history).toHaveLength(1);
    }
    expect(clients.map((c) => c.getSnapshot().canStartNextGame)).toEqual([true, false, false, false]);

    table.nextGame();
    await advance();
    for (const client of clients) {
      expect(client.getSnapshot().gameNumber).toBe(2);
      expect(client.getSnapshot().card.hands.length).toBeGreaterThan(0);
    }
    expect(await playRound(clients)).toBe(4);
  });

  it('never sends a guest anyone else’s tiles', async () => {
    const { network, table, guests } = await startedTable(3);
    // Which chair each connection has (dealer is chair 0, so seat = chair).
    const seatOf = new Map(network.joined.map((peer, i) => [peer, i + 1]));
    await playToEnd(table, clientsOf(table, guests));

    let updates = 0;
    for (const { to, data } of network.traffic) {
      const seat = seatOf.get(to);
      if (seat === undefined) continue;
      expect(data).not.toContain('"seed"');
      expect(data).not.toContain('"wall":[');
      expect(data).not.toContain('net-test');
      const message = JSON.parse(data) as HostMessage;
      if (message.type !== 'update') continue;
      updates++;
      const { view, table: shown } = message.update.snapshot;
      expect((view as SeatView).seat).toBe(seat);
      for (const other of shown.seats) expect(other).not.toHaveProperty('rack');
      const phase = (view as SeatView).phase;
      if (phase.type !== 'gameOver') {
        expect(shown.phase).not.toHaveProperty('submitted');
        if (shown.phase.type === 'charleston') expect(shown.phase.mine).toBeNull();
        if (phase.type === 'turn' && phase.seat !== seat) expect(phase.drawn).toBeNull();
      }
      for (const event of message.update.events) assertRedacted(event, seat);
    }
    expect(updates).toBeGreaterThan(100);
  });

  it('keeps the card out of all but the first update', async () => {
    const { network, table, guests } = await startedTable(1);
    await playRound(clientsOf(table, guests));
    const updates = network.traffic.filter((t) => t.data.startsWith('{"type":"update"'));
    expect(updates.length).toBeGreaterThan(1);
    expect(updates.filter((t) => t.data.includes('"sections"'))).toHaveLength(1);
    expect(guests[0].client!.getSnapshot().card.hands.length).toBeGreaterThan(0);
  });

  it('asks again for everything when an update goes missing', async () => {
    const { network, table, guests } = await startedTable(1);
    let dropped = false;
    network.drop = (message) => {
      if (dropped || message.type !== 'update') return false;
      return (dropped = true);
    };
    for (let i = 0; i < 4; i++) await playRound(clientsOf(table, guests));
    expect(dropped).toBe(true);
    expect(network.traffic.some((t) => t.data === '{"type":"resync"}')).toBe(true);
    expect(guests[0].client!.getSnapshot().table).toEqual(table.getSnapshot().table);
  });

  it('starts alone with three bots', async () => {
    const { room } = await openRoom();
    const table = room.start(startOptions());
    table.start();
    await advance();
    await playToEnd(table, [table]);
    expect(table.getSnapshot().table.phase.type).toBe('gameOver');
  });
});

function assertRedacted(event: GameEvent, seat: number): void {
  if (event.type === 'drew' && event.seat !== seat) expect(event.tile).toBeNull();
  if (event.type === 'dealt') event.racks.forEach((rack, s) => s !== seat && expect(rack).toBeNull());
  if (event.type === 'charlestonPassed' || event.type === 'courtesyPassed') {
    for (const list of [event.sent, event.received]) list.forEach((t, s) => s !== seat && expect(t).toBeNull());
  }
}
