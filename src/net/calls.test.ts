/** Calling a discard online: everyone gets the host's time, nobody learns who wants the tile, and nobody can hold up the table. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableClient } from '../session/types';
import { CHOOSE_CAP_MS, RESUME_MIN_MS } from '../session/timing';
import { advance, clientsOf, isOver, playRound, startedTable } from './testing/kit';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const claimOf = (client: TableClient) => client.getSnapshot().view!.legal.find((l) => l.type === 'claim');
const asked = (client: TableClient) => claimOf(client) !== undefined;
const wait = (client: TableClient) => client.getSnapshot().callWait;
const phase = (client: TableClient) => client.getSnapshot().table.phase;
const pass = (client: TableClient) => client.submit({ type: 'claim', seat: client.getSnapshot().view!.seat, claim: { type: 'pass' } });
const left = (client: TableClient) => client.getSnapshot().timer!.endsAt - Date.now();
/** Next in turn, so that no bot's pung comes first. */
const canCall = (client: TableClient) => {
  const now = phase(client);
  const next = now.type === 'callWindow' && client.getSnapshot().view!.seat === (now.discarder + 1) % 4;
  return next && (claimOf(client)?.exposures.length ?? 0) > 0;
};
/** Everyone's answer to one message. */
const settle = () => advance(50);

/** A table at a waiting discard that `wanted` accepts. */
async function atDiscard(callTimerMs: number | null, wanted: (clients: TableClient[]) => boolean, seed = 'calls') {
  const { table, guests } = await startedTable(2, { callTimerMs, seed });
  const clients = clientsOf(table, guests);
  const found = () => phase(table).type === 'callWindow' && clients.filter(asked).length >= 2 && wanted(clients);
  for (let i = 0; i < 600 && !found() && !isOver(table); i++) {
    // One at a time: a round could play right past the discard looked for.
    const next = clients.find((client) => client.getSnapshot().view!.legal.some((l) => l.type !== 'draw'));
    if (next) await playRound([next]);
    else await advance(20);
  }
  expect(found()).toBe(true);
  return { table, guests, clients, waiting: clients.filter(asked) };
}

describe('a discard at an online table', () => {
  it('waits for every person, whether or not they can use it, and goes on once all have passed', async () => {
    const { table, waiting } = await atDiscard(null, () => true);
    for (const [i, client] of waiting.entries()) {
      expect(phase(table).type).toBe('callWindow');
      await advance(60_000);
      expect(await Promise.all([pass(client), settle()]).then(([r]) => r)).toEqual({ ok: true });
      expect(asked(client)).toBe(false);
      if (i < waiting.length - 1) expect(phase(table).type).toBe('callWindow');
    }
    expect(phase(table).type).not.toBe('callWindow');
  });

  it('ends after the host’s time to call', async () => {
    const { table, waiting } = await atDiscard(5000, (clients) => clients.filter(asked).length === 2 && left(clients[0]) > 4900);
    for (const client of waiting) expect(client.getSnapshot().timer?.durationMs).toBe(5000);
    const before = phase(table);
    await advance(4850);
    expect(phase(table)).toEqual(before);
    await advance(250);
    expect(phase(table)).not.toEqual(before);
  });

  it('shows a call only when everyone has had their say', async () => {
    const { waiting, clients } = await atDiscard(null, (all) => all.some(canCall));
    const caller = waiting.find(canCall)!;
    const others = waiting.filter((c) => c !== caller);
    const events: string[] = [];
    for (const client of clients) client.onUpdate((u) => events.push(...u.events.map((e) => `${e.type} ${'seat' in e ? e.seat : ''}`)));
    const { seat } = caller.getSnapshot().view!;
    caller.startCall();
    await settle();
    const seen = others.map((c) => JSON.stringify([c.getSnapshot().table, c.getSnapshot().view]));
    const answer = caller.submit({ type: 'claim', seat, claim: { type: 'expose', tiles: claimOf(caller)!.exposures[0].tiles } });
    await settle();
    expect(await answer).toEqual({ ok: true });
    // That somebody was choosing is told, but not whether they called or thought better of it.
    expect(others.map((c) => JSON.stringify([c.getSnapshot().table, c.getSnapshot().view]))).toEqual(seen);
    expect(events).toEqual([]);
    expect(caller.getSnapshot().view!.phase).toMatchObject({ mine: { type: 'expose' } });
    for (const client of others) {
      void pass(client);
      await settle();
    }
    expect(events).toContain(`exposed ${seat}`);
  });

  it('stops for everyone while a guest chooses, but not for ever', async () => {
    const { table, guests } = await atDiscard(5000, (clients) => asked(clients[1]) && clients.filter(asked).length === 2);
    const guest = guests[0].client!;
    const other = [table, guests[1].client!].find(asked)!;
    const before = phase(table);
    guest.startCall();
    await settle();
    expect(wait(guest)).toMatchObject({ choosing: true, held: true });
    expect(wait(other)).toMatchObject({ choosing: false, held: true });
    expect(other.getSnapshot().timer).toBeNull();
    // Only the one who is choosing sees how long they have.
    expect(guest.getSnapshot().timer?.durationMs).toBe(CHOOSE_CAP_MS);
    await advance(CHOOSE_CAP_MS - 200);
    expect(phase(table)).toEqual(before);
    expect(wait(guest)).toMatchObject({ choosing: true });
    await advance(300);
    expect(phase(table)).toEqual(before);
    expect(wait(guest)).toEqual({ choosing: false, held: false, spent: true });
    // It counts as "never mind": the wait goes on, and they may still pass.
    expect(left(other)).toBeGreaterThan(RESUME_MIN_MS - 500);
    guest.startCall();
    await settle();
    expect(wait(guest)).toMatchObject({ choosing: false });
    expect(asked(guest)).toBe(true);
    await advance(5000);
    expect(phase(table)).not.toEqual(before);
  });

  it('cannot be held up by calling and taking it back over and over', async () => {
    const { table, guests } = await atDiscard(5000, (clients) => asked(clients[1]));
    const guest = guests[0].client!;
    const before = phase(table);
    const from = Date.now();
    while (JSON.stringify(phase(table)) === JSON.stringify(before) && Date.now() - from < 300_000) {
      guest.startCall();
      await advance(100);
      guest.cancelCall();
      await advance(100);
    }
    expect(Date.now() - from).toBeLessThan(CHOOSE_CAP_MS + 5000);
  });

  it('goes on without a guest who has left', async () => {
    const { table, guests, waiting } = await atDiscard(null, (clients) => asked(clients[1]) && clients.filter(asked).length === 2);
    guests[0].client!.startCall();
    await settle();
    for (const client of waiting.filter((c) => c !== guests[0].client)) {
      void pass(client);
      await settle();
    }
    expect(phase(table).type).toBe('callWindow');
    guests[0].leave();
    await advance(1000);
    expect(phase(table).type).not.toBe('callWindow');
  });
});
