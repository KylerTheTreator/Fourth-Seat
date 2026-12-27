/** One game as readable text, with nothing in it that a person at the table would not see. */
import { BUNDLED_CARDS, handText } from '../../card';
import type { Card } from '../../card';
import { SEATS, kindOf, sortTiles } from '../../core';
import type { Seat, TileId } from '../../core';
import { playGame } from './arena';
import type { Chair } from './arena';

const WINDS = ['East', 'South', 'West', 'North'] as const;
/** Pause for a normal choice at normal speed, in seconds. */
const NORMAL_S = 1.5;

const tilesText = (tiles: readonly TileId[]): string => sortTiles([...tiles]).map(kindOf).join(' ');

/** Players are only ever called by their seat; how they were made to play is not mentioned. */
export function transcript(title: string, seed: string, chairs: readonly Chair[], card: Card = BUNDLED_CARDS[0]): string {
  const pauses = new Map<number, number>();
  const { state } = playGame(seed, chairs, (d) => {
    if (d.action.type !== 'claim') pauses.set(d.view.eventCount, d.decision.effort * NORMAL_S);
  }, undefined, card);
  const lines = [
    title, '='.repeat(title.length), '',
    `Card: ${card.name}. Four players, called by their seat. Everything here could be seen by anybody at the table.`,
    'Tiles: 1B-9B bams, C cracks, D dots, N E W S winds, RD GD WD dragons, F flower, J joker. (1.5 s) = pause before the move.', '',
    'CHARLESTON',
  ];
  const who = (s: Seat): string => WINDS[s];
  const pause = (seq: number): string => {
    const s = pauses.get(seq);
    return s === undefined ? '' : `  (${s.toFixed(1)} s)`;
  };
  let playing = false;
  let wall = 0;
  let drew = '';
  for (const e of state.log) {
    switch (e.type) {
      case 'charlestonPassed': {
        const blind = SEATS.filter((s) => e.blind[s] > 0).map((s) => `${who(s)} ${e.blind[s]} unseen`);
        lines.push(`Round ${e.round}, ${e.direction}: everybody passes three${blind.length ? ` (${blind.join(', ')})` : ''}.`);
        break;
      }
      case 'charlestonStopped':
        lines.push(`Second round stopped by ${e.by.map(who).join(', ')}.`);
        break;
      case 'charlestonContinued':
        lines.push('Everybody wants a second round.');
        break;
      case 'courtesyPassed':
        lines.push(`Courtesy: East and West swap ${e.counts[0]}, South and North swap ${e.counts[1]}.`);
        break;
      case 'drew':
        wall = e.wallCount;
        drew = 'draws, ';
        break;
      case 'discarded':
        if (!playing) lines.push('', 'PLAY (number = tiles left in the wall)');
        playing = true;
        lines.push(`${String(wall || 99).padStart(2)}  ${who(e.seat).padEnd(5)} ${drew}throws ${kindOf(e.tile)}${pause(e.seq)}`);
        drew = '';
        break;
      case 'exposed':
        lines.push(`    ${who(e.seat).padEnd(5)} CALLS it and shows ${tilesText(e.exposure.tiles)}`);
        break;
      case 'jokerExchanged':
        lines.push(`    ${who(e.seat).padEnd(5)} ${drew}puts ${kindOf(e.tile)} into ${e.owner === e.seat ? 'its own' : `${who(e.owner)}'s`} group and takes the joker${pause(e.seq)}`);
        drew = 'then ';
        break;
      case 'gameOver': {
        const { result } = e;
        lines.push('');
        if (result.type === 'wall') lines.push('No tiles left: nobody wins.');
        else {
          const hand = card.hands.find((h) => h.id === result.match.handId);
          lines.push(`MAHJONG by ${who(result.winner)}, ${result.selfDrawn ? 'self-drawn' : `on ${who(result.discarder!)}'s ${kindOf(result.winningTile!)}`}: ${hand ? handText(hand) : result.match.handId}, ${result.match.value} points${result.match.jokers === 0 ? ', no jokers' : ''}.`);
        }
        lines.push('', 'HANDS AT THE END (shown groups in brackets)');
        for (const s of SEATS) {
          const shown = state.seats[s].exposures.map((x) => `[${tilesText(x.tiles)}]`).join(' ');
          lines.push(`${who(s).padEnd(5)} ${shown ? `${shown} ` : ''}${tilesText(result.racks[s])}`);
        }
        break;
      }
      default:
        break;
    }
  }
  return `${lines.join('\n')}\n`;
}
