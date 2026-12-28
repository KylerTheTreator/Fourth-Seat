/** Turns game state and events into short sentences. Uses public information only, so any screen may show them. */
import { kindName, tileName } from '../../core';
import type { PerSeat, Seat } from '../../core';
import type { Claim, DeadHand, GameEvent, PhaseView } from '../../engine/types';
import type { TableSnapshot } from '../../session/types';
import { GROUP_NAMES, bottomSeat, isPassAndPlay, jokerSwaps, legalOf, playerAt } from './legal';

/** Seat names; the only player on this device is 'You'. */
export function seatNames(snapshot: TableSnapshot): PerSeat<string> {
  const me = snapshot.view && !isPassAndPlay(snapshot) ? snapshot.view.seat : null;
  const name = (seat: Seat) => (seat === me ? 'You' : playerAt(snapshot, seat).name);
  return [name(0), name(1), name(2), name(3)];
}

/** '1 tile', '3 tiles'. */
export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

/** 'You and Bea', 'Ruth, Marv and Bea'. */
export function listNames(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "Your" / "Ruth's". */
export const possessive = (name: string): string => (name === 'You' ? 'Your' : `${name}’s`);
/** A name inside a sentence. */
const who = (name: string): string => (name === 'You' ? 'you' : name);
/** "your" / "Ruth's", inside a sentence. */
const whose = (name: string): string => (name === 'You' ? 'your' : `${name}’s`);

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export const DEAD_REASONS: Record<DeadHand['reason'], string> = {
  exposures: 'the exposed groups fit no hand on the card',
  unavailable: 'the tiles it needs are gone',
  'false-mahjong': 'the Mahjong call was wrong',
};

/** One line for the log and the recap, or null for events not worth a line. */
export function describeEvent(event: GameEvent, names: PerSeat<string>): string | null {
  switch (event.type) {
    case 'dealt':
      return 'The tiles are dealt';
    case 'submitted':
    case 'drew':
      return null;
    case 'blindRefused':
      return `Everyone passed blind, so ${who(names[event.seat])} must choose three tiles from ${names[event.seat] === 'You' ? 'your' : 'their'} own rack`;
    case 'charlestonPassed': {
      const blind = event.blind.reduce((sum, n) => sum + n, 0);
      return `Everyone passed three tiles ${event.direction}${blind ? `, ${blind} of them blind` : ''}`;
    }
    case 'charlestonStopped':
      return `${listNames(event.by.map((seat) => names[seat]))} stopped the Charleston`;
    case 'charlestonContinued':
      return 'Everyone agreed to a second Charleston';
    case 'courtesyPassed': {
      const pair = (a: Seat, b: Seat) => `${who(names[a])} and ${who(names[b])} traded ${event.counts[a] || 'nothing'}`;
      return `Courtesy pass: ${pair(0, 2)}, ${pair(1, 3)}`;
    }
    case 'discarded':
      return `${names[event.seat]} discarded ${tileName(event.tile)}`;
    case 'exposed':
      return `${names[event.seat]} called ${kindName(event.exposure.kind)} from ${who(names[event.exposure.from])} for a ${lower(GROUP_NAMES[event.exposure.tiles.length] ?? 'group')}`;
    case 'jokerExchanged':
      return `${names[event.seat]} swapped ${tileName(event.tile)} for a joker in ${event.seat === event.owner ? `${names[event.seat] === 'You' ? 'your' : 'their'} own group` : `${whose(names[event.owner])} group`}`;
    case 'blankExchanged':
      return `${names[event.seat]} took ${tileName(event.tile)} from the table for a blank`;
    case 'handDead':
      return `${possessive(names[event.seat])} hand is dead: ${DEAD_REASONS[event.dead.reason]}`;
    case 'challenged':
      return event.upheld
        ? `${names[event.seat]} called ${whose(names[event.target])} hand dead`
        : `${names[event.seat]} challenged ${who(names[event.target])}, but the hand is fine`;
    case 'gameOver':
      return event.result.type === 'mahjong' ? `Mahjong! ${names[event.result.winner]} won` : 'Wall game: nobody won';
  }
}

/** Events that deserve a toast: everything the board itself does not make obvious. */
export function isToastWorthy(event: GameEvent): boolean {
  switch (event.type) {
    case 'exposed':
    case 'jokerExchanged':
    case 'blankExchanged':
    case 'blindRefused':
    case 'charlestonStopped':
    case 'charlestonContinued':
    case 'courtesyPassed':
    case 'handDead':
    case 'challenged':
      return true;
    default:
      return false;
  }
}

/**
 * Why the viewer's claim came to nothing (R6.21), from the event that resolved the window; null if it did not lose.
 */
export function describeLostClaim(claim: Claim, me: Seat, event: GameEvent, names: PerSeat<string>): string | null {
  if (claim.type === 'pass') return null;
  if (event.type === 'exposed' && event.seat !== me) return `${names[event.seat]} was next in turn, so the tile is theirs`;
  if (event.type === 'gameOver' && event.result.type === 'mahjong' && event.result.winner !== me) {
    return claim.type === 'expose'
      ? `${names[event.result.winner]} called Mahjong, which beats a ${lower(GROUP_NAMES[claim.tiles.length + 1] ?? 'group')}`
      : `${names[event.result.winner]} also had Mahjong and was next in turn`;
  }
  return null;
}

export interface Status {
  title: string;
  detail: string;
}

const waitingFor = (ready: PerSeat<boolean>, snapshot: TableSnapshot, names: PerSeat<string>) => {
  const late = ([0, 1, 2, 3] as const).filter((seat) => !ready[seat] && seat !== snapshot.view?.seat);
  return late.length ? `Waiting for ${listNames(late.map((seat) => names[seat]))}` : 'All set';
};

/**
 * The two lines beside the rack: what is happening, and what the viewer can do about it. `advice`: hints are on. In a
 * strict game finding your own Mahjong is the player's job, so only hints say that the hand is complete.
 */
export function describeStatus(snapshot: TableSnapshot, advice = false): Status {
  const { view, table } = snapshot;
  const phase: PhaseView = view?.phase ?? table.phase;
  const names = seatNames(snapshot);
  const me = bottomSeat(snapshot);
  const dead = table.seats[me].dead;
  if (view && dead && phase.type !== 'gameOver') {
    return { title: 'Your hand is dead', detail: `Because ${DEAD_REASONS[dead.reason]}. You sit out, and pay as usual.` };
  }
  switch (phase.type) {
    case 'charleston':
    case 'charlestonVote':
    case 'courtesy':
      return { title: 'The Charleston', detail: waitingFor(phase.ready, snapshot, names) };
    case 'draw':
      if (view && phase.seat === view.seat) return { title: 'Your turn', detail: snapshot.autoDraw ? 'Drawing' : 'Tap Draw to take a tile' };
      return { title: `${possessive(names[phase.seat])} turn`, detail: 'Drawing' };
    case 'turn': {
      if (!view || phase.seat !== view.seat) {
        return { title: `${possessive(names[phase.seat])} turn`, detail: phase.after === 'call' ? 'Choosing a discard after the call' : 'Thinking' };
      }
      if (legalOf(view, 'mahjong')?.matches.length && (advice || table.rules.mahjongMode !== 'strict')) {
        return { title: 'You have Mahjong!', detail: 'Declare it, or play on' };
      }
      if (phase.after === 'deal') return { title: 'You are East', detail: 'Choose your first discard' };
      if (jokerSwaps(view).length) return { title: 'Your turn', detail: 'Swap for a joker, or discard' };
      return { title: 'Your turn', detail: phase.after === 'call' ? 'You called. Now discard' : 'Choose a tile to discard' };
    }
    case 'callWindow': {
      if (phase.discarder === view?.seat) return { title: 'You discarded', detail: 'Does anyone want it?' };
      if (snapshot.callWait?.choosing) return { title: 'You called', detail: 'Choose what to show, or never mind' };
      if (view && phase.mine) return { title: phase.mine.type === 'pass' ? 'You passed' : 'You called', detail: 'Waiting for the others' };
      // The same words whether or not the tile is any use to the viewer.
      if (snapshot.callWait) {
        const tile = tileName(phase.tile);
        return { title: `${names[phase.discarder]} discarded`, detail: snapshot.callWait.held ? `${tile}. Someone is calling it` : `${tile}. Call it, or pass` };
      }
      return { title: `${names[phase.discarder]} discarded`, detail: 'Does anyone want it?' };
    }
    case 'gameOver':
      return phase.result.type === 'mahjong'
        ? { title: `${names[phase.result.winner]} won`, detail: 'See the result for everyone’s tiles' }
        : { title: 'Wall game', detail: 'Nobody won this one' };
  }
}
