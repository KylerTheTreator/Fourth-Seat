/**
 * Plays one lesson: which step is showing, what the learner may touch, and when to move on.
 * Free of React and the DOM, so tests can run whole lessons. The screen feeds it taps and draws `getState()`.
 */
import { countKinds, kindOf } from '../../core';
import type { TileId, TileKind } from '../../core';
import type { SeatAction, SeatView } from '../../engine';
import type { ActionGate, Gate, Lesson, Step } from './lessons/types';
import { kinds, rigGame } from './rig';
import { ScriptedTable } from './scriptedTable';
import type { Schedule } from './scriptedTable';

export interface RunnerOptions {
  /** Pause between scripted opponents' moves. 0 = at once. */
  delayMs?: number;
  schedule?: Schedule;
  /** Resume here. */
  startAt?: number;
}

export type Note = { tone: 'gentle' | 'good'; text: string };

export interface RunState {
  phase: 'steps' | 'check' | 'done';
  /** 0-based index into lesson.steps. */
  stepIndex: number;
  step: Step;
  gate: Gate;
  /** Opponents are playing a scripted move; Next has to wait. */
  busy: boolean;
  /** Reply to a wrong try; `nudges` counts them, so the screen can shake again. */
  note: Note | null;
  nudges: number;
  /** After a few wrong tries: offer to do the step for the learner. */
  offerHelp: boolean;
  /** The table, while the lesson is at one. */
  table: ScriptedTable | null;
  /** Changes with every new position, so the screen starts a fresh table (nothing lifted, nothing chosen). */
  tableKey: number;
  questionIndex: number;
  /** Options tried for this question. The question is settled once it includes the right one. */
  tried: number[];
}

/** Something the learner touched on the table or board. */
export type Tap = { tile?: TileId; kind?: TileKind; anchor?: string; where: 'rack' | 'table' | 'board' };

const TRY_GLOWING = 'Not that one. Look for the glow.';
const TAP_NEXT = 'Nothing to do here yet. Tap Next when you’re ready.';
const HELP_AFTER = 2;
/** Harmless at any time. */
const FREE_ANCHORS = ['card', 'sort'];
/** Parts that are looked at rather than pressed: no need to scold anyone for touching them. */
const isScenery = (anchor: string | undefined): boolean => !anchor || /^(rack|wall|discards|last-discard|winning-hand|payments|seat-|exposures-)/.test(anchor);

interface Verdict {
  through: boolean;
  /** The tap is what the step asked for. */
  done?: boolean;
  /** Tell the learner why not. */
  say?: string;
  counts?: boolean;
}

const NEXT: Gate = { type: 'next' };

const sameTiles = (a: readonly TileKind[], b: readonly TileKind[]): boolean => {
  const [x, y] = [countKinds(a), countKinds(b)];
  return x.every((n, i) => n === y[i]);
};

export class LessonRunner {
  readonly lesson: Lesson;
  private state: RunState;
  private readonly listeners = new Set<() => void>();
  private readonly delayMs: number;
  private readonly schedule?: Schedule;
  private selection: { tiles: readonly TileId[]; blind: number } = { tiles: [], blind: 0 };
  private client: ScriptedTable | null = null;
  private tableKey = 0;
  /** Steps before this one are being replayed: no pauses, no redraws. */
  private target = 0;
  private disposed = false;

  constructor(lesson: Lesson, options: RunnerOptions = {}) {
    this.lesson = lesson;
    this.delayMs = options.delayMs ?? 0;
    this.schedule = options.schedule;
    this.state = this.fresh();
    this.goTo(Math.min(options.startAt ?? 0, lesson.steps.length - 1));
  }

  readonly getState = (): RunState => this.state;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  dispose(): void {
    this.disposed = true;
    this.client?.dispose();
    this.listeners.clear();
  }

  // ───────────────────────────── What the learner does

  /** The Next button. */
  next(): void {
    const { phase, gate, busy } = this.state;
    if (phase === 'steps' && gate.type === 'next' && !busy) this.finishStep();
  }

  /** Read the previous step again. The position is rebuilt by replaying the lesson. */
  back(): void {
    const { phase, stepIndex } = this.state;
    if (phase !== 'steps') this.goTo(this.lesson.steps.length - 1);
    else if (stepIndex > 0) this.goTo(stepIndex - 1);
  }

  /** Something was tapped. Returns whether the table may react to it. */
  tap(target: Tap): boolean {
    const verdict = this.judge(target);
    if (verdict.done) this.finishStep();
    else if (verdict.say !== undefined) this.nudge(verdict.say, verdict.counts);
    return verdict.through;
  }

  /** The same question without consequences, e.g. for the start of a drag. */
  allows(target: Tap): boolean {
    return this.judge(target).through;
  }

  private judge(target: Tap): Verdict {
    const { phase, gate, busy } = this.state;
    if (phase !== 'steps') return { through: false };
    const { anchor, where } = target;
    const kind = target.kind ?? (target.tile === undefined ? undefined : kindOf(target.tile));
    if (gate.type === 'anchor' && anchor === gate.anchor && !busy) return { through: true, done: true };
    if (anchor && FREE_ANCHORS.includes(anchor)) return { through: true };
    if (busy) return { through: false };
    const fallback: Verdict = { through: false, say: TRY_GLOWING };
    switch (gate.type) {
      case 'next':
        return where !== 'rack' && isScenery(anchor) ? { through: false } : { through: false, say: TAP_NEXT, counts: false };
      case 'tile':
        if (kind && where === (gate.where ?? 'board') && kinds(gate.tiles).includes(kind)) return { through: false, done: true };
        return { through: false, say: (kind && gate.wrong?.(kind)) || TRY_GLOWING };
      case 'hand':
        return { through: false, say: 'Tap a hand on the card.' };
      case 'select':
      case 'action': {
        const touch = gate.type === 'select' ? gate.tiles : (gate.touch ?? '');
        const buttons: string[] = gate.buttons ?? [];
        const no = gate.type === 'select' && gate.hint ? { ...fallback, say: gate.hint } : fallback;
        if (where === 'rack') {
          if (kind && kinds(touch).includes(kind)) return { through: true };
          // Putting a chosen tile back is always fine.
          if (gate.type === 'select' && this.selection.tiles.includes(target.tile!)) return { through: true };
          const wrong = gate.type === 'action' && kind ? gate.wrong?.(kind) : null;
          return wrong ? { through: false, say: wrong } : no;
        }
        // A tile on the table counts as part of the area it lies in (an exposure, the discards).
        if (anchor && buttons.includes(anchor)) return { through: true };
        return isScenery(anchor) ? { through: false } : no;
      }
      case 'anchor':
        // Learning to sort: tiles may be dragged about meanwhile.
        if (gate.anchor === 'sort' && where === 'rack') return { through: true };
        return isScenery(anchor) ? { through: false } : fallback;
    }
  }

  /** The table reports which rack tiles are lifted. */
  selectionChanged(tiles: readonly TileId[], blind: number): void {
    this.selection = { tiles, blind };
    this.checkSelection();
  }

  /** What is lifted now; "Show me" works from it. */
  get chosen(): { tiles: readonly TileId[]; blind: number } {
    return this.selection;
  }

  /** A hand on the card, or 'none'. */
  pickHand(handId: string): void {
    const { phase, gate, busy } = this.state;
    if (phase !== 'steps' || gate.type !== 'hand' || busy) return;
    if (handId === gate.hand) this.finishStep();
    else this.nudge(gate.wrong?.(handId) ?? 'Not that one. Look again.');
  }

  answer(option: number): void {
    const { phase, questionIndex, tried } = this.state;
    const question = this.lesson.check[questionIndex];
    if (phase !== 'check' || tried.includes(question.answer) || tried.includes(option)) return;
    this.set({ tried: [...tried, option] });
  }

  /** After the right answer. */
  nextQuestion(): void {
    const { phase, questionIndex, tried } = this.state;
    if (phase !== 'check' || !tried.includes(this.lesson.check[questionIndex].answer)) return;
    if (questionIndex + 1 < this.lesson.check.length) this.set({ questionIndex: questionIndex + 1, tried: [] });
    else this.set({ phase: 'done', tried: [] });
  }

  /** Do the taught action for the learner ("Show me"). */
  showMe(): void {
    const { phase, gate, busy, table } = this.state;
    if (phase !== 'steps' || busy) return;
    if (gate.type !== 'action') return this.finishStep();
    const result = table?.trySubmit(gate.solution(table.view));
    if (!result?.ok) throw new Error(`Lesson ${this.lesson.id}, step ${this.state.stepIndex + 1}: ${result?.message ?? 'no table'}`);
  }

  // ───────────────────────────── Moving through the steps

  private fresh(): RunState {
    const step = this.lesson.steps[0];
    return {
      phase: 'steps', stepIndex: 0, step, gate: step.gate ?? NEXT, busy: false, note: null, nudges: 0,
      offerHelp: false, table: null, tableKey: this.tableKey, questionIndex: 0, tried: [],
    };
  }

  /**
   * Jump to a step by playing everything before it at once. Tiles chosen on the table cannot be replayed, so a step
   * that builds on a choice starts from that choice.
   */
  private goTo(index: number): void {
    while (this.lesson.steps[index - 1]?.gate?.type === 'select') index--;
    this.client?.stop();
    this.target = index;
    this.state = this.fresh();
    this.enter(0);
    while (this.state.stepIndex < index) this.showMe();
  }

  private finishStep(): void {
    const { step, gate, table } = this.state;
    // "Show me" and going back press the button for the learner.
    if (gate.type === 'anchor' && gate.anchor === 'call') table?.startCall();
    this.play(step.leave, () => {
      const next = this.state.stepIndex + 1;
      if (next < this.lesson.steps.length) this.enter(next);
      else this.set({ phase: 'check', note: null, questionIndex: 0, tried: [] });
    });
  }

  private enter(index: number): void {
    const step = this.lesson.steps[index];
    let { table } = this.state;
    if (step.board) table = null;
    if (step.scene) {
      const state = rigGame(step.scene, `${this.lesson.id}:${index}`);
      if (this.client) this.client.load(state);
      else {
        this.client = new ScriptedTable(state, this.schedule);
        this.client.guard = this.guard;
        this.client.onAccepted = this.accepted;
      }
      table = this.client;
      this.tableKey++;
      this.selection = { tiles: [], blind: 0 };
    }
    // While opponents play, the text is already there to read; the gate opens when they are done.
    this.set({ stepIndex: index, step, gate: step.gate ?? NEXT, note: null, nudges: 0, offerHelp: false, table, tableKey: this.tableKey });
    this.play(step.enter, () => this.checkSelection());
  }

  private play(moves: Step['enter'], done: () => void): void {
    const { table } = this.state;
    if (!moves?.length || !table) return done();
    table.delayMs = this.state.stepIndex < this.target ? 0 : this.delayMs;
    let finished = false;
    table.play(moves, () => {
      finished = true;
      if (this.state.busy) this.set({ busy: false });
      done();
    });
    if (!finished) this.set({ busy: true });
  }

  private checkSelection(): void {
    const { phase, gate, busy } = this.state;
    if (phase !== 'steps' || gate.type !== 'select' || busy) return;
    const { tiles, blind } = this.selection;
    if (sameTiles(tiles.map(kindOf), kinds(gate.tiles)) && (gate.blind === undefined || gate.blind === blind)) this.finishStep();
  }

  /**
   * The step whose action gate should judge an action. A table may do several taught taps in one go (choose, then
   * send), so tap and select steps directly before an action step do not stand in its way.
   */
  private actionStep(): number | null {
    const { phase, stepIndex, busy } = this.state;
    if (phase !== 'steps' || busy) return null;
    for (let i = stepIndex; i < this.lesson.steps.length; i++) {
      const type = this.lesson.steps[i].gate?.type;
      if (type === 'action') return i;
      if ((type !== 'select' && type !== 'anchor') || this.lesson.steps[i + 1]?.enter) return null;
    }
    return null;
  }

  private readonly guard = (action: SeatAction, view: SeatView): string | null => {
    const at = this.actionStep();
    if (at === null) {
      const text = this.state.gate.type === 'next' ? TAP_NEXT : TRY_GLOWING;
      this.nudge(text, this.state.gate.type !== 'next');
      return text;
    }
    const verdict = (this.lesson.steps[at].gate as ActionGate).accept(action, view);
    if (verdict === true) return null;
    this.nudge(verdict ?? TRY_GLOWING);
    return verdict ?? TRY_GLOWING;
  };

  private readonly accepted = (): void => {
    const at = this.actionStep();
    if (at === null) return;
    this.selection = { tiles: [], blind: 0 };
    if (at !== this.state.stepIndex) this.set({ stepIndex: at, step: this.lesson.steps[at] });
    this.finishStep();
  };

  private nudge(text: string, counts = true): void {
    const nudges = this.state.nudges + 1;
    this.set({ note: { tone: 'gentle', text }, nudges, offerHelp: this.state.offerHelp || (counts && nudges >= HELP_AFTER) });
  }

  private set(patch: Partial<RunState>): void {
    this.state = { ...this.state, ...patch };
    if (this.state.stepIndex >= this.target) this.notify();
  }

  private notify(): void {
    if (!this.disposed) for (const listener of [...this.listeners]) listener();
  }
}
