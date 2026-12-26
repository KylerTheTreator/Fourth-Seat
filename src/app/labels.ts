/** Display names for the choices shared by the new-game and settings screens. */
import { CALL_TIMER_CHOICES } from '../shared';
import { DIFFICULTIES, SPEEDS } from './newGame';

const capitalise = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export const DIFFICULTY_OPTIONS = DIFFICULTIES.map((value) => ({ value, label: capitalise(value) }));
export const SPEED_OPTIONS = SPEEDS.map((value) => ({ value, label: capitalise(value) }));
export const CALL_TIMER_OPTIONS = CALL_TIMER_CHOICES.map((value) => ({
  value,
  label: value === null ? 'Wait for me' : `${value / 1000} s`,
}));
