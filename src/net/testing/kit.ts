/** Test table: a host room and guests over the loopback network, on vitest's fake timers. */
import { vi } from 'vitest';
import { EXAMPLE_CARD } from '../../card/fixtures';
import type { TableClient } from '../../session/types';
import { GuestRoom } from '../guestRoom';
import { HostRoom } from '../hostRoom';
import type { HostTable, StartOptions } from '../hostRoom';
import { LoopbackNetwork } from '../loopback';
import { dullestAction } from './moves';

export const CODE = 'BCDFG';

/** Let messages, promises and due timers run. */
export const advance = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

export const token = (n: number) => `token-number-${n}-abcdef`;

export async function openRoom(network = new LoopbackNetwork(), coverAfterMs?: number) {
  const transport = await network.host(CODE);
  return { network, room: new HostRoom(transport, { roomCode: CODE, hostName: 'Hana', coverAfterMs }) };
}

export async function addGuest(network: LoopbackNetwork, name: string, n: number): Promise<GuestRoom> {
  const guest = new GuestRoom(network, { roomCode: CODE, name, token: token(n) });
  await guest.connect();
  await advance();
  return guest;
}

export const startOptions = (patch: Partial<StartOptions> = {}): StartOptions => ({
  card: EXAMPLE_CARD,
  speed: 'instant',
  callTimerMs: 5000,
  seed: 'net-test',
  firstDealer: 0,
  ...patch,
});

/** A started table with `count` guests, in chairs 1.. */
export async function startedTable(count = 3, patch: Partial<StartOptions> = {}, coverAfterMs?: number) {
  const { network, room } = await openRoom(new LoopbackNetwork(), coverAfterMs);
  const guests: GuestRoom[] = [];
  for (let i = 0; i < count; i++) guests.push(await addGuest(network, `Guest ${i + 1}`, i + 1));
  const table = room.start(startOptions(patch));
  table.start();
  await advance();
  return { network, room, table, guests };
}

export const clientsOf = (table: HostTable, guests: GuestRoom[]): TableClient[] => [
  table,
  ...guests.map((g) => g.client!),
];

export const isOver = (client: TableClient) => client.getSnapshot().table.phase.type === 'gameOver';

/** One move by every client that has one. Throws if a move is refused for any reason but being overtaken. */
export async function playRound(clients: TableClient[]): Promise<number> {
  let moves = 0;
  for (const client of clients) {
    const view = client.getSnapshot().view;
    const action = view && dullestAction(view);
    // The session draws by itself.
    if (!action || action.type === 'draw') continue;
    let settled = false;
    const answer = client.submit(action).finally(() => (settled = true));
    await advance();
    // A guest that lost its link hears nothing until its reply timeout runs.
    if (!settled) await advance(9_000);
    const result = await answer;
    if (!result.ok) throw new Error(`${action.type} by seat ${action.seat}: ${result.message}`);
    moves++;
  }
  return moves;
}

export async function playToEnd(table: HostTable, clients: TableClient[]): Promise<void> {
  for (let round = 0; round < 1000 && !isOver(table); round++) {
    if ((await playRound(clients)) === 0) await advance(1000);
  }
  await advance();
}
