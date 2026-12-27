import { createContext, useContext } from 'react';

/**
 * Hints control for one player in one game. Provided by the app (src/app TableRoute); read by the table and the card sheet.
 * "Hints" are: the coach, the card marks (crossed-out impossible hands, tile tallies / "N away"), and "pin the closest hands".
 * All are off by default. The first time any of them is wanted in a game, call request(): it shows the "are you sure" dialog
 * (once per game) and marks the game as played with hints.
 */
export interface HintsControl {
  /** True once the player has agreed to use hints in this game. */
  allowed: boolean;
  /** Ask to use hints now. Shows the confirm dialog the first time in a game. Resolves true if hints may be used. */
  request: () => Promise<boolean>;
  /** Whether the card marks are currently shown. Always false while allowed is false. */
  cardMarks: boolean;
  /** Turn the card marks on or off. Call request() first when turning them on. */
  setCardMarks: (on: boolean) => void;
}

const off: HintsControl = { allowed: false, request: async () => false, cardMarks: false, setCardMarks: () => {} };

export const HintsContext = createContext<HintsControl>(off);

export function useHints(): HintsControl {
  return useContext(HintsContext);
}
