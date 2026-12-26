/** Full games over the network with the real bots in the empty chairs, on a real card. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BotDifficulty } from '../bots/types';
import { listCards } from '../features/cards';
import { LoopbackNetwork } from './loopback';
import { addGuest, advance, clientsOf, isOver, openRoom, playToEnd, startOptions } from './testing/kit';
import { NetError } from './types';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function tableWithBots(difficulty: BotDifficulty, seed: string) {
  const { network, room } = await openRoom(new LoopbackNetwork(), 5_000);
  const guest = await addGuest(network, 'Ann', 1);
  room.setChoices({ difficulty });
  const table = room.start(startOptions({ card: listCards()[0], seed }));
  table.start();
  await advance();
  expect(table.getSnapshot().players.map((p) => p.kind)).toEqual(['human', 'remote', 'bot', 'bot']);
  return { network, table, guest };
}

describe('real bots over the network', { timeout: 120_000 }, () => {
  it.each(['beginner', 'intermediate', 'expert'] as const)('finish a game at %s', async (difficulty) => {
    const { table, guest } = await tableWithBots(difficulty, `bots-${difficulty}`);
    await playToEnd(table, clientsOf(table, [guest]));
    expect(isOver(table)).toBe(true);
    expect(guest.client!.getSnapshot().history).toEqual(table.getSnapshot().history);
    expect(guest.client!.getSnapshot().table).toEqual(table.getSnapshot().table);
    table.dispose();
  });

  it('play out the game of a guest who leaves and never returns', async () => {
    const { network, table } = await tableWithBots('intermediate', 'bots-cover');
    network.failWith = new NetError('signalling', 'gone');
    network.mute(network.joined[0]);
    await advance(30_000);
    expect(table.getSnapshot().players[1]).toMatchObject({ kind: 'bot', connected: false });
    await playToEnd(table, [table]);
    expect(isOver(table)).toBe(true);
    table.dispose();
  });
});
