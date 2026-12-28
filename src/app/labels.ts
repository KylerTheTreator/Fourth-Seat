/** Display names for the choices shared by the new-game and settings screens. */
import { CALL_TIME_MS } from '../session';
import type { CallTime } from '../session/types';
import { CALL_TIMES, DIFFICULTIES, PARTY_CALL_MIN_MS } from './newGame';

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((value) => ({ value, label: capitalise(value) }));
export const CALL_TIME_OPTIONS = CALL_TIMES.map((value) => ({ value, label: value === 'none' ? 'No limit' : capitalise(value) }));

/** What a time to call does, in plain words. `party`: around one phone, where nobody sees their tiles at first. */
export function callTimeHelp(value: CallTime, party = false): string {
  const ms = CALL_TIME_MS[value];
  if (ms === null) return party ? 'Each discard waits until someone answers' : 'Each discard waits until you tap Pass or Call';
  if (party) return `Each discard waits ${Math.max(ms, PARTY_CALL_MIN_MS) / 1000} seconds, as you must pass the phone to look`;
  return `Each discard waits ${ms / 1000} seconds before the next player’s turn`;
}
