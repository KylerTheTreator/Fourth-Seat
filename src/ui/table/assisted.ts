import { createContext } from 'react';

/** Chairs (PlayerIndex) that used hints in the game on screen; the result screen says so. Provided by the app. */
export const AssistedContext = createContext<readonly number[]>([]);
