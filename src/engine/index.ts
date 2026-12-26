/**
 * Public API of the rules engine.  Owner: Engine team.
 * Pure and deterministic; see types.ts for the contract and docs/RULES.md for behaviour.
 *
 *  createGame(options, seed)   shuffle, deal, first Charleston pass
 *  applyAction(state, action)  validate and apply one action; never throws on bad input, never mutates `state`
 *  legalActions(state, seat)   what `seat` can do now
 *  viewFor / tableViewFor      redacted views for one seat / for the public screen
 *  redactEvent(event, seat)    the same for events
 *  pendingSeats(state)         seats the game waits for. Host-side only: during a call window this is secret. Empty in
 *                              two cases: gameOver, or a call window nobody can use, which needs 'closeCallWindow'
 *  scoreWin(input)             payments for a win
 */
export * from './types';
export { DEFAULT_RULES } from './rules';
export { createGame, pendingSeats } from './state';
export { applyAction } from './apply';
export { legalActions } from './legal';
export { redactEvent, tableViewFor, viewFor } from './view';
export { scoreWin } from './score';
