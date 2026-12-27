/** One line saying which game is waiting, for the Continue button and the warning before a new one. Pure. */
import type { Seat } from '../core';
import type { TableView } from '../engine/types';
import type { PlayerSetup } from '../session/types';

export interface GameSummaryInput {
  /** By chair. */
  players: readonly { name: string; kind: PlayerSetup['kind']; seat: Seat }[];
  table: TableView;
  gameNumber: number;
}

/** For example "vs 3 bots · your turn · 62 tiles left". */
export function describeGame({ players, table, gameNumber }: GameSummaryInput): string {
  const humans = players.filter((p) => p.kind === 'human');
  const online = players.some((p) => p.kind === 'remote');
  const solo = !online && humans.length === 1;
  const bots = players.filter((p) => p.kind === 'bot').length;
  const who = online
    ? 'Online game'
    : solo
      ? `vs ${bots} bots`
      : `Pass & Play: ${humans.map((p) => p.name).join(', ')}`;
  const { phase, wallCount } = table;
  let now: string;
  if (phase.type === 'gameOver') now = 'finished, deal the next one';
  else if (phase.type === 'turn' || phase.type === 'draw') {
    const mover = players.find((p) => p.seat === phase.seat)!;
    now = solo && mover.kind === 'human' ? 'your turn' : `${mover.name}’s turn`;
  } else now = phase.type === 'callWindow' ? 'a discard is up' : 'in the Charleston';
  return [
    ...(gameNumber > 1 ? [`Game ${gameNumber}`] : []),
    who,
    now,
    // Nothing has been drawn yet in the Charleston, and a finished game has no use for the count.
    ...(phase.type === 'turn' || phase.type === 'draw' || phase.type === 'callWindow' ? [`${wallCount} tiles left`] : []),
  ].join(' · ');
}
