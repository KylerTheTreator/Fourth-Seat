/** A connected guest who does nothing: one move at a time is made for them, and nothing else changes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as bots from '../bots';
import type { SeatView } from '../engine/types';
import { getToasts } from '../ui/kit/toastStore';
import type { GuestRoom } from './guestRoom';
import type { HostTable } from './hostRoom';
import { IDLE_MOVE_MS } from './protocol';
import { NetError, PROTOCOL_VERSION } from './types';
import { CODE, addGuest, advance, clientsOf, isOver, playRound, startedTable, token } from './testing/kit';
import { hostClient } from './ui/tables';

vi.mock('../bots', async (load) => {
  const real = await load<typeof import('../bots')>();
  return { ...real, chooseBotAction: vi.fn(real.chooseBotAction) };
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.mocked(bots.chooseBotAction).mockReset().mockImplementation(realChoice);
  vi.useRealTimers();
});
const realChoice = (await vi.importActual<typeof import('../bots')>('../bots')).chooseBotAction;

/** The host looks every 2 s. */
const LOOK = 2_100;

const viewOf = (guest: GuestRoom): SeatView => guest.client!.getSnapshot().view!;
const phaseOf = (table: HostTable) => table.getSnapshot().table.phase;
const isReady = (table: HostTable, seat: number) => {
  const phase = phaseOf(table);
  return phase.type === 'charleston' && phase.ready[seat];
};
/** Everyone tells everyone: collects what the host and each guest hear. */
function listen(table: HostTable, guests: GuestRoom[]) {
  const heard: string[] = [];
  table.onPlayedFor((p) => heard.push(`host:${p}`));
  guests.forEach((g, i) => g.onPlayedFor((p) => heard.push(`guest${i + 1}:${p}`)));
  return heard;
}
/** Play on, everybody awake, until it is this guest's own turn. */
async function untilTurnOf(table: HostTable, guests: GuestRoom[], guest: GuestRoom): Promise<void> {
  const mine = () => {
    const phase = phaseOf(table);
    return phase.type === 'turn' && phase.seat === viewOf(guest).seat;
  };
  for (let i = 0; i < 400 && !mine(); i++) {
    for (const client of clientsOf(table, guests)) {
      if (!mine()) await playRound([client]);
    }
    if (!mine()) await advance(200);
  }
  expect(mine()).toBe(true);
}

describe('an idle but connected guest', () => {
  it('has one Charleston pass made for them after a while, and plays on normally', async () => {
    const { table, guests } = await startedTable(1);
    const heard = listen(table, guests);
    await playRound([table]);
    await advance(IDLE_MOVE_MS - 5_000);
    expect(isReady(table, 1)).toBe(false);
    expect(heard).toEqual([]);

    await advance(5_000 + LOOK);
    expect(phaseOf(table)).toMatchObject({ type: 'charleston', direction: 'across' });
    expect(heard).toEqual(['host:1', 'guest1:1']);
    // Same chair, never shown as gone, and the next pass is theirs.
    expect(table.getSnapshot().players[1]).toMatchObject({ kind: 'remote', connected: true });
    expect(await playRound(guests.map((g) => g.client!))).toBe(1);
    expect(isReady(table, 1)).toBe(true);
    await advance(IDLE_MOVE_MS * 2);
    expect(heard).toHaveLength(2);
  });

  it('finishes a whole game that nobody but the host attends', async () => {
    const { table, guests } = await startedTable(3, { callTimerMs: null });
    const errors = vi.spyOn(console, 'error');
    for (let i = 0; i < 2_500 && !isOver(table); i++) {
      if ((await playRound([table])) === 0) await advance(IDLE_MOVE_MS / 9);
    }
    expect(isOver(table)).toBe(true);
    expect(errors).not.toHaveBeenCalled();
    for (const guest of guests) expect(guest.client!.getSnapshot().table).toEqual(table.getSnapshot().table);
    errors.mockRestore();
  }, 60_000);

  it('makes one discard, from the guest’s own view only', async () => {
    const { table, guests } = await startedTable(1);
    const [ann] = guests;
    await untilTurnOf(table, guests, ann);
    const before = viewOf(ann);
    await advance(IDLE_MOVE_MS + LOOK);
    const calls = vi.mocked(bots.chooseBotAction).mock.calls.filter(([c]) => c.view.seat === before.seat);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toMatchObject({ difficulty: 'intermediate', view: before });
    expect(viewOf(ann).rack).toHaveLength(before.rack.length - 1);
  });

  it('plays the rest of a turn in which the bot has already swapped for a joker', async () => {
    // A made-up first answer is enough: what counts is that the next request comes in the same turn.
    const { table, guests } = await startedTable(1);
    const [ann] = guests;
    await untilTurnOf(table, guests, ann);
    const heard = listen(table, guests);
    vi.mocked(bots.chooseBotAction).mockImplementationOnce(({ view }) => ({
      type: 'exchangeJoker', seat: view.seat, tile: view.rack[0], owner: view.seat, exposureId: 999,
    }));
    await advance(IDLE_MOVE_MS + LOOK);
    expect(phaseOf(table)).toMatchObject({ type: 'turn', seat: viewOf(ann).seat });
    await advance(LOOK);
    expect(phaseOf(table)).not.toMatchObject({ type: 'turn', seat: viewOf(ann).seat });
    expect(heard).toEqual(['host:1', 'guest1:1']);
  });

  it('answers a call that has no time limit', async () => {
    const { table, guests } = await startedTable(3, { callTimerMs: null, seed: 'idle-call' });
    const waiting = () => guests.findIndex((g) => viewOf(g).legal.some((l) => l.type === 'claim'));
    for (let i = 0; i < 400 && waiting() < 0 && !isOver(table); i++) {
      for (const client of clientsOf(table, guests)) if (waiting() < 0) await playRound([client]);
      if (waiting() < 0) await advance(200);
    }
    const at = waiting();
    expect(at).toBeGreaterThanOrEqual(0);
    const heard = listen(table, guests);
    await playRound([table, ...guests.filter((_, i) => i !== at).map((g) => g.client!)]);
    await advance(IDLE_MOVE_MS - 5_000);
    expect(phaseOf(table).type).toBe('callWindow');
    await advance(5_000 + LOOK);
    expect(phaseOf(table).type).not.toBe('callWindow');
    expect(heard).toContain(`host:${at + 1}`);
  });
});

describe('only a move ends the wait', () => {
  const across = { type: 'charleston', direction: 'across' };

  it('not refused actions or pressing Call', async () => {
    const { table, guests } = await startedTable(1);
    await playRound([table]);
    for (let waited = 0; waited < IDLE_MOVE_MS; waited += 10_000) {
      expect(phaseOf(table)).toMatchObject({ direction: 'right' });
      const answer = guests[0].client!.submit({ type: 'pass', seat: 1, tiles: [], blind: 0 });
      guests[0].client!.startCall();
      guests[0].client!.cancelCall();
      await advance(10_000);
      expect(await answer).toMatchObject({ ok: false });
    }
    await advance(LOOK);
    expect(phaseOf(table)).toMatchObject(across);
  });

  it('not leaving and coming back', async () => {
    // Slow bots: there is time to come back before the covering one has moved.
    const { network, table } = await startedTable(1, { beatMs: 3000 });
    await playRound([table]);
    for (let waited = 0; waited < IDLE_MOVE_MS - 10_000; waited += 10_000) {
      expect(phaseOf(table)).toMatchObject({ direction: 'right' });
      const link = await network.join(CODE);
      link.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: 'Guest 1', token: token(1) });
      await advance(9_900);
      link.send({ type: 'leave' });
      await advance(100);
    }
    await addGuest(network, 'Guest 1', 1);
    expect(phaseOf(table)).toMatchObject({ direction: 'right' });
    await advance(10_000 + LOOK);
    expect(phaseOf(table)).toMatchObject(across);
  });

  it('but a move made in time does', async () => {
    const { table, guests } = await startedTable(1);
    const heard = listen(table, guests);
    await playRound([table]);
    await advance(IDLE_MOVE_MS - 5_000);
    await playRound(clientsOf(table, guests).slice(1));
    expect(phaseOf(table)).toMatchObject(across);
    await playRound([table]);
    await advance(IDLE_MOVE_MS - 5_000);
    expect(phaseOf(table)).toMatchObject(across);
    expect(heard).toEqual([]);
  });
});

describe('the wait starts over', () => {
  it('when the host pauses, and does not run meanwhile', async () => {
    const { table } = await startedTable(1);
    await playRound([table]);
    await advance(IDLE_MOVE_MS - 10_000);
    table.setPaused(true);
    await advance(IDLE_MOVE_MS * 2);
    table.setPaused(false);
    await advance(IDLE_MOVE_MS - 5_000);
    expect(isReady(table, 1)).toBe(false);
    await advance(5_000 + LOOK);
    expect(phaseOf(table)).toMatchObject({ direction: 'across' });
  });

  it('after the host device was asleep', async () => {
    const { table } = await startedTable(1);
    await playRound([table]);
    vi.setSystemTime(Date.now() + IDLE_MOVE_MS * 2);
    await advance(IDLE_MOVE_MS - 5_000);
    expect(isReady(table, 1)).toBe(false);
  });
});

describe('together with a dropped link', () => {
  it('leaves a dropped guest to the cover, who comes back to the rest of the wait', async () => {
    const { network, table, guests } = await startedTable(1);
    const heard = listen(table, guests);
    await playRound([table]);
    // Idle for a while, then gone: noticed after 13 s, covered 20 s later.
    await advance(IDLE_MOVE_MS - 30_000);
    network.failWith = new NetError('signalling', 'offline');
    network.mute(network.joined[0]);
    await advance(25_000);
    expect(isReady(table, 1)).toBe(false);
    // Back just before the bot would have come. The limit passes meanwhile, so the idle move follows at once.
    network.failWith = null;
    await advance(10_000);
    expect(table.getSnapshot().players[1]).toMatchObject({ kind: 'remote', connected: true });
    expect(phaseOf(table)).toMatchObject({ direction: 'across' });
    expect(heard).toEqual(['host:1', 'guest1:1']);
  });

  it('never moves twice when the cover takes over', async () => {
    const { network, table, guests } = await startedTable(1);
    const heard = listen(table, guests);
    await advance(IDLE_MOVE_MS - 40_000);
    network.failWith = new NetError('signalling', 'offline');
    network.mute(network.joined[0]);
    // The covering bot passes; the host has not, so the pass cannot complete.
    await advance(IDLE_MOVE_MS * 2);
    expect(table.getSnapshot().players[1]).toMatchObject({ kind: 'bot', connected: false });
    expect(isReady(table, 1)).toBe(true);
    expect(phaseOf(table)).toMatchObject({ direction: 'right' });
    expect(heard).toEqual([]);
  });
});

describe('what people are told', () => {
  it('names the player on the host’s screen', async () => {
    const { table } = await startedTable(1);
    const client = hostClient(table, () => {});
    await playRound([client]);
    await advance(IDLE_MOVE_MS + LOOK);
    expect(getToasts().map((t) => t.message)).toContain('Guest 1 took too long, so a bot played for them.');
    client.dispose();
  });
});
