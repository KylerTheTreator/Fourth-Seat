/**
 * The TableClient behind the lessons: the real engine, a stacked deal, and opponents that follow a script.
 * It only knows the table; LessonRunner decides what the learner may do, through `guard` and `onAccepted`.
 */
import { SEATS, kindOf, perSeat } from '../../core';
import type { PerSeat, Seat, TileId } from '../../core';
import { applyAction, redactEvent, tableViewFor, viewFor } from '../../engine';
import type { Action, GameState, SeatAction, SeatView } from '../../engine';
import type { GameRecord, PlayerIndex, SubmitResult, TableClient, TablePlayer, TableSnapshot, TableUpdate } from '../../session';
import { TUTORIAL_CARD } from './card';
import { EAST, LEARNER, NORTH, WEST, kinds } from './rig';

/** A scripted action, worked out from the state when it is played. null = nothing to do. */
export type Move = (state: GameState) => Action | null;

function pick(state: GameState, seat: Seat, text: string): TileId[] {
  const left = [...state.seats[seat].rack];
  return kinds(text).map((k) => {
    const at = left.findIndex((t) => kindOf(t) === k);
    if (at < 0) throw new Error(`Seat ${seat} has no ${k} to play`);
    return left.splice(at, 1)[0];
  });
}

export const draw = (seat: Seat): Move => () => ({ type: 'draw', seat });
export const toss = (seat: Seat, kind: string): Move => (s) => ({ type: 'discard', seat, tile: pick(s, seat, kind)[0] });
export const passTiles = (seat: Seat, text: string): Move => (s) => ({ type: 'pass', seat, tiles: pick(s, seat, text), blind: 0 });
export const vote = (seat: Seat, stop: boolean): Move => () => ({ type: 'charlestonVote', seat, stop });
export const courtesy = (seat: Seat, text: string): Move => (s) => ({ type: 'courtesy', seat, tiles: pick(s, seat, text) });
export const callWith = (seat: Seat, text: string): Move => (s) => ({
  type: 'claim', seat, claim: { type: 'expose', tiles: pick(s, seat, text) },
});
/** Nobody else wants the discard. */
export const closeWindow: Move = (s) => (s.phase.type === 'callWindow' ? { type: 'closeCallWindow', tile: s.phase.tile } : null);

/** Fixed chairs: you, then the players to your right. */
const NAMES = ['You', 'West', 'North', 'East'];
const LEARNER_INDEX: PlayerIndex = 0;
const PLAYER_AT_SEAT: PerSeat<PlayerIndex> = perSeat((s) => ((s + 3) % 4) as PlayerIndex);

const QUIET: readonly Action['type'][] = ['pass', 'charlestonVote', 'courtesy', 'closeCallWindow'];

export type Schedule = (fn: () => void, ms: number) => unknown;

export class ScriptedTable implements TableClient {
  /** Say why an action is refused, or null to allow it. */
  guard: (action: SeatAction, view: SeatView) => string | null = () => null;
  onAccepted: (action: SeatAction) => void = () => {};
  /** Pause between scripted moves; 0 plays them at once. */
  delayMs = 0;

  private state: GameState;
  private snapshot: TableSnapshot;
  private readonly changes = new Set<() => void>();
  private readonly updates = new Set<(update: TableUpdate) => void>();
  private received: TileId[] = [];
  private choosing = false;
  /** Bumped by load() and dispose(), so a script that is still waiting stops. */
  private run = 0;

  private readonly schedule: Schedule;

  constructor(state: GameState, schedule: Schedule = (fn, ms) => setTimeout(fn, ms)) {
    this.schedule = schedule;
    this.state = state;
    this.snapshot = this.build();
  }

  /** Drop a script that is still being played. */
  stop(): void {
    this.run++;
  }

  /** Replace the position (a new scene, or going back a step). */
  load(state: GameState): void {
    this.stop();
    this.state = state;
    this.choosing = false;
    this.received = [];
    this.publish(null);
  }

  /** Play scripted moves, then call `done`. Moves with little to see get a short pause. */
  play(moves: readonly Move[], done: () => void): void {
    const run = this.run;
    const next = (i: number): void => {
      if (run !== this.run) return;
      if (i >= moves.length) return done();
      const action = moves[i](this.state);
      if (action) this.apply(action);
      if (action && this.delayMs > 0) this.schedule(() => next(i + 1), QUIET.includes(action.type) ? this.delayMs / 4 : this.delayMs);
      else next(i + 1);
    };
    next(0);
  }

  /** Tiles the learner got in the latest pass. */
  get lastReceived(): readonly TileId[] {
    return this.received;
  }

  get view(): SeatView {
    return this.snapshot.view!;
  }

  readonly getSnapshot = (): TableSnapshot => this.snapshot;
  readonly subscribe = (listener: () => void) => {
    this.changes.add(listener);
    return () => void this.changes.delete(listener);
  };
  readonly onUpdate = (listener: (update: TableUpdate) => void) => {
    this.updates.add(listener);
    return () => void this.updates.delete(listener);
  };

  readonly submit = (action: SeatAction): Promise<SubmitResult> => Promise.resolve(this.trySubmit(action));

  trySubmit(action: SeatAction): SubmitResult {
    if (action.seat !== LEARNER) return { ok: false, message: 'That is not your seat.' };
    const refusal = this.guard(action, this.view);
    if (refusal !== null) return { ok: false, message: refusal };
    const result = applyAction(this.state, action);
    if (!result.ok) return { ok: false, message: result.error.message };
    this.commit(result.state, result.events);
    this.onAccepted(action);
    return { ok: true };
  }

  // One person, no clock, one game: the rest of the contract has nothing to do.
  readonly confirmHandoff = (): void => {};
  readonly requestClaim = (): void => {};
  readonly closeClaims = (): void => {};
  readonly hideRack = (): void => {};
  readonly startCall = (): void => this.choose(true);
  readonly cancelCall = (): void => this.choose(false);
  readonly setPaused = (): void => {};
  readonly setCallTimer = (): void => {};
  readonly nextGame = (): void => {};
  readonly dispose = (): void => {
    this.run++;
    this.changes.clear();
    this.updates.clear();
  };

  /** The learner pressed Call, or "never mind". A lesson has no clock to stop. */
  private choose(choosing: boolean): void {
    if (!this.snapshot.callWait || this.choosing === choosing) return;
    this.choosing = choosing;
    this.publish(null);
  }

  private apply(action: Action): void {
    const result = applyAction(this.state, action);
    if (!result.ok) throw new Error(`Lesson script: ${action.type} was refused (${result.error.message})`);
    this.commit(result.state, result.events);
  }

  private commit(state: GameState, events: GameState['log']): void {
    this.state = state;
    this.choosing = false;
    for (const e of events) {
      if (e.type === 'charlestonPassed' || e.type === 'courtesyPassed') this.received = e.received[LEARNER] ?? [];
    }
    this.publish(events);
  }

  private publish(events: GameState['log'] | null): void {
    this.snapshot = this.build();
    for (const listener of [...this.changes]) listener();
    if (!events || events.length === 0) return;
    const update: TableUpdate = {
      seat: LEARNER, recap: false, events: events.map((e) => redactEvent(e, LEARNER)), snapshot: this.snapshot,
    };
    for (const listener of [...this.updates]) listener(update);
  }

  private build(): TableSnapshot {
    const history = finished(this.state);
    const deltas = history[0]?.deltas ?? [0, 0, 0, 0];
    const players = SEATS.map((index): TablePlayer => ({
      index,
      name: NAMES[index],
      kind: index === LEARNER_INDEX ? 'human' : 'bot',
      seat: ((index + 1) % 4) as Seat,
      score: deltas[index],
      connected: true,
    })) as TableSnapshot['players'];
    const view = viewFor(this.state, LEARNER);
    return {
      table: tableViewFor(this.state),
      view,
      viewer: LEARNER_INDEX,
      perspective: LEARNER_INDEX,
      handoff: null,
      claimPrompt: null,
      callWait: view.legal.some((l) => l.type === 'claim') ? { choosing: this.choosing, held: this.choosing, spent: false } : null,
      history,
      players,
      playerAtSeat: PLAYER_AT_SEAT,
      card: TUTORIAL_CARD,
      gameNumber: 1,
      timer: null,
      callTimerMs: null,
      paused: false,
      canStartNextGame: false,
    };
  }
}

function finished(state: GameState): GameRecord[] {
  if (state.phase.type !== 'gameOver') return [];
  const { result } = state.phase;
  if (result.type === 'wall') return [{ gameNumber: 1, winner: null, handId: null, value: 0, deltas: [0, 0, 0, 0] }];
  const { deltas } = result.score;
  // Player 0 is South, so by player: South, West, North, East.
  return [
    {
      gameNumber: 1,
      winner: PLAYER_AT_SEAT[result.winner],
      handId: result.match.handId,
      value: result.match.value,
      deltas: [deltas[LEARNER], deltas[WEST], deltas[NORTH], deltas[EAST]],
    },
  ];
}
