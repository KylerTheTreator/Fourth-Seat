/** Display names for the choices shared by the new-game and settings screens. */
import { BOT_DELAY_MS, CALL_WINDOW_MS } from '../session';
import type { GameSpeed } from '../session/types';
import { DIFFICULTIES, SPEEDS } from './newGame';

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((value) => ({ value, label: capitalise(value) }));
export const SPEED_OPTIONS = SPEEDS.map((value) => ({ value, label: capitalise(value) }));
export const CALL_WAIT_OPTIONS = [
  { value: 'wait', label: 'Wait for me' },
  { value: 'timed', label: 'Countdown' },
] as const;

/** What a speed does, in plain words. */
export function speedHelp(speed: GameSpeed): string {
  const move = speed === 'instant' ? 'bots move at once, with no pauses' : `bots take about ${BOT_DELAY_MS[speed] / 1000} s a move`;
  return `${move}; a call countdown is ${CALL_WINDOW_MS[speed] / 1000} s`;
}
