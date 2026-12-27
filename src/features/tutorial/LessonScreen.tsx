/** One lesson: the board or the real table, a speech bubble with the step, then the check questions. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { kindOf } from '../../core';
import { getSettings, navigate } from '../../shared';
import { Button, Icon, IconButton, TableScreen } from '../../ui';
import { HintsContext } from '../../ui/hintsContract';
import type { HintsControl } from '../../ui/hintsContract';
import type { Lesson } from './lessons';
import { LESSONS } from './lessons';
import { getProgress, markDone, saveStep } from './progress';
import { kinds } from './rig';
import { LessonRunner } from './runner';
import type { RunState, Tap } from './runner';
import { Spotlight, useSpotlight } from './Spotlight';
import type { Box, Spot } from './Spotlight';
import { Visuals } from './Visuals';
import { Words } from './words';

/** Time to follow each scripted move. */
const MOVE_MS = 900;
/** Between the bubble and what is next to it. */
const GAP = 10;
/** Between the taps of "Show me". */
const TAP_MS = 350;

const toList = () => navigate({ name: 'tutorial' });

export function LessonScreen({ lesson }: { lesson: Lesson }) {
  const [round, setRound] = useState(0); // bumped by "Play again"
  const runner = useMemo(() => {
    const { resume } = getProgress();
    return new LessonRunner(lesson, {
      delayMs: getSettings().reducedMotion ? 350 : MOVE_MS,
      startAt: round === 0 && resume?.lesson === lesson.id ? resume.step : 0,
    });
  }, [lesson, round]);
  const state = useSyncExternalStore(runner.subscribe, runner.getState, runner.getState);

  useEffect(() => {
    if (state.phase === 'steps') saveStep(lesson.id, state.stepIndex);
    if (state.phase === 'done') markDone(lesson.id);
  }, [lesson, state.phase, state.stepIndex]);

  const onTable = state.phase === 'steps' && state.table !== null;
  return (
    <div className={onTable ? 'tut-at-table' : 'tut-screen'}>
      {!onTable && <div className="tut-felt ui-felt" />}
      {onTable ? (
        <TableStage runner={runner} state={state} />
      ) : state.phase === 'steps' ? (
        <BoardStage runner={runner} state={state} />
      ) : state.phase === 'check' ? (
        <Check runner={runner} state={state} />
      ) : (
        <Done lesson={lesson} onAgain={() => setRound(round + 1)} />
      )}
    </div>
  );
}

interface StageProps {
  runner: LessonRunner;
  state: RunState;
}

// ───────────────────────────── Away from the table

function BoardStage({ runner, state }: StageProps) {
  const { step, gate } = state;
  return (
    <>
      <LessonBar runner={runner} state={state} />
      <div className="tut-board">
        <Visuals
          show={step.show ?? []}
          glow={step.glow}
          onTile={gate.type === 'tile' ? (kind) => void runner.tap({ kind, where: 'board' }) : undefined}
          onHand={gate.type === 'hand' ? (hand) => runner.pickHand(hand) : undefined}
        />
      </div>
      <div className="app-dock">
        <div>
          <Bubble runner={runner} state={state} />
        </div>
      </div>
    </>
  );
}

// ───────────────────────────── At the table

/** What was touched, in the runner's words. null = not ours to judge (sheets, menus). */
function readTap(element: EventTarget): Tap | null {
  if (!(element instanceof Element)) return null;
  const anchor = element.closest('[data-anchor]')?.getAttribute('data-anchor') ?? undefined;
  const id = element.closest('[data-tile-id]')?.getAttribute('data-tile-id');
  if (anchor === 'rack') return id ? { tile: Number(id), where: 'rack' } : null;
  return anchor ? { anchor, where: 'table', ...(id ? { tile: Number(id) } : {}) } : null;
}

/**
 * "Show me" for a choice: tap the tiles and the blind number on the real table, one at a time, so the learner sees it
 * done and the table really has the choice. Returns a way to stop.
 */
function demonstrate(stage: HTMLElement, runner: LessonRunner): () => void {
  const { gate, stepIndex } = runner.getState();
  if (gate.type !== 'select') return () => {};
  const tileButton = (id: number) => stage.querySelector<HTMLElement>(`button[data-tile-id="${id}"]`);
  let left = 8;
  const step = () => {
    const now = runner.getState();
    if (now.gate !== gate || now.stepIndex !== stepIndex) return stop();
    const { tiles, blind } = runner.chosen;
    const missing = kinds(gate.tiles);
    const extra = tiles.filter((t) => {
      const at = missing.indexOf(kindOf(t));
      if (at >= 0) missing.splice(at, 1);
      return at < 0;
    });
    const rack = now.table!.view.rack.filter((t) => !tiles.includes(t));
    const next = rack.find((t) => kindOf(t) === missing[0]);
    let target: HTMLElement | null | undefined;
    if (extra.length > 0) target = tileButton(extra[0]);
    else if (next !== undefined) target = tileButton(next);
    else if (gate.blind !== undefined && blind !== gate.blind) target = stage.querySelectorAll<HTMLElement>('[data-anchor="blind"] input')[gate.blind];
    if (!target || left-- === 0) {
      stop();
      return runner.showMe();
    }
    target.click();
  };
  const timer = setInterval(step, TAP_MS);
  const stop = () => clearInterval(timer);
  step();
  return stop;
}

function TableStage({ runner, state }: StageProps) {
  const { step, table, gate, tableKey } = state;
  const stage = useRef<HTMLDivElement>(null);
  const stopShowing = useRef(() => {});
  useEffect(() => () => stopShowing.current(), []);
  const showMe = () => {
    if (gate.type !== 'select') return runner.showMe();
    stopShowing.current();
    stopShowing.current = demonstrate(stage.current!, runner);
  };
  const spot = useSpotlight(stage, step.glow, table);
  // A lesson is guidance already: the card shows its marks, and there is nothing to ask.
  const [cardMarks, setCardMarks] = useState(true);
  const hints = useMemo<HintsControl>(() => ({ allowed: true, request: async () => true, cardMarks, setCardMarks }), [cardMarks]);

  /** While the card is open the lesson waits and the rack is free to play with; the script still refuses a wrong move. */
  const lookingAtCard = () => stage.current?.querySelector('.tbl-card') != null;
  // Taps are judged before the table sees them: a refused one never reaches it.
  const onPointerDown = (event: PointerEvent) => {
    if (lookingAtCard()) return;
    const tap = readTap(event.target);
    if (tap && !runner.allows(tap)) event.stopPropagation();
  };
  const onClick = (event: MouseEvent) => {
    if (lookingAtCard()) return;
    const tap = readTap(event.target);
    if (tap && !runner.tap(tap)) {
      event.stopPropagation();
      event.preventDefault();
    }
  };

  return (
    <>
      <div ref={stage} className="tut-stage" onPointerDownCapture={onPointerDown} onClickCapture={onClick}>
        <HintsContext.Provider value={hints}>
          <TableScreen key={tableKey} client={table!} onExit={toList} onSelectionChange={(s) => runner.selectionChanged(s.tiles, s.blind)} />
        </HintsContext.Provider>
      </div>
      <Spotlight boxes={spot.lit} act={gate.type !== 'next' && !state.busy} />
      <Floating spot={spot}>
        <Bubble runner={runner} state={state} onShowMe={showMe} compact>
          {step.show && (
            <Visuals show={step.show} glow={step.glow} onHand={gate.type === 'hand' ? (hand) => runner.pickHand(hand) : undefined} />
          )}
        </Bubble>
      </Floating>
    </>
  );
}

interface Band {
  from: number;
  to: number;
}

/** A band of the screen that none of these boxes touches: the lowest one with enough room, else the widest. */
function freeBand(boxes: readonly Box[], height: number, need: number): Band {
  let from = 0;
  let best: Band = { from: 0, to: 0 };
  const spans = boxes.map((b): Band => ({ from: b.y, to: b.y + b.h })).sort((a, b) => a.from - b.from);
  for (const span of [...spans, { from: height, to: height }]) {
    const room = span.from - from;
    if (room >= need || room > best.to - best.from) best = { from, to: span.from };
    from = Math.max(from, span.to);
  }
  return best;
}

/** Keeps the bubble next to the spotlight and off the lit parts; off the player's own tiles too where it fits. */
function Floating({ spot, children }: { spot: Spot; children: ReactNode }) {
  const [height, setHeight] = useState(() => window.innerHeight);
  const [need, setNeed] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(() => {
    const bubble = box.current?.firstElementChild;
    if (bubble) setNeed(bubble.scrollHeight + 2 * GAP);
  });
  const { lit, tap, own } = spot;
  let band = freeBand([...lit, ...own], height, need);
  if (band.to - band.from < need) band = freeBand(lit, height, need);
  if (band.to - band.from < need) band = freeBand(tap, height, need);
  // A phone on its side may have no band that fits: then cover a little of what is lit rather than leave the screen.
  const most = Math.max(GAP, height - need + GAP);
  const style: CSSProperties =
    band.to >= height && lit.length > 0 ? { top: Math.min(band.from + GAP, most) } : { bottom: Math.min(height - band.to + GAP, most) };
  style.maxHeight = Math.max(160, band.to - band.from - 2 * GAP);
  return (
    <div ref={box} className="tut-floating" style={style}>
      {children}
    </div>
  );
}

// ───────────────────────────── The speech bubble

interface BubbleProps extends StageProps {
  compact?: boolean;
  onShowMe?: () => void;
  children?: ReactNode;
}

function Bubble({ runner, state, compact = false, onShowMe = () => runner.showMe(), children }: BubbleProps) {
  const { step, gate, note, nudges, busy, stepIndex, offerHelp } = state;
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    text.current?.focus({ preventScroll: true });
  }, [stepIndex]);
  const total = runner.lesson.steps.length;
  return (
    <section className={compact ? 'tut-bubble tut-compact' : 'tut-bubble'} aria-label="Lesson">
      <p ref={text} tabIndex={-1} className="tut-text">
        <Words text={step.text} />
      </p>
      {children}
      {note && (
        <p key={nudges} className="tut-note" role="status">
          {note.text}
        </p>
      )}
      <div className="tut-actions">
        <IconButton icon="back" label="Previous step" onClick={() => runner.back()} disabled={stepIndex === 0} />
        <span className="tut-count">
          {stepIndex + 1} of {total}
        </span>
        {compact && <IconButton icon="list" label="All lessons" onClick={toList} />}
        {gate.type === 'next' ? (
          <Button variant="primary" onClick={() => runner.next()} disabled={busy}>
            {gate.label ?? 'Next'}
          </Button>
        ) : busy ? (
          <span className="tut-wait">One moment…</span>
        ) : offerHelp ? (
          <Button onClick={onShowMe}>Show me</Button>
        ) : (
          <span className="tut-your-turn">Your turn</span>
        )}
      </div>
    </section>
  );
}

function LessonBar({ runner, state }: StageProps) {
  const total = runner.lesson.steps.length + runner.lesson.check.length;
  const at = state.phase === 'steps' ? state.stepIndex : runner.lesson.steps.length + state.questionIndex;
  return (
    <header className="tut-bar">
      <h1>{runner.lesson.title}</h1>
      <IconButton icon="list" label="All lessons" onClick={toList} />
      <div className="tut-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={at} aria-label="Lesson progress">
        <i style={{ width: `${(100 * at) / total}%` }} />
      </div>
    </header>
  );
}

// ───────────────────────────── After the steps

function Check({ runner, state }: StageProps) {
  const { questionIndex, tried } = state;
  const question = runner.lesson.check[questionIndex];
  const settled = tried.includes(question.answer);
  const missed = tried.length > 0 && !settled;
  return (
    <>
      <LessonBar runner={runner} state={state} />
      <section className="tut-check" aria-live="polite">
        <p className="tut-kicker">
          Quick check, {questionIndex + 1} of {runner.lesson.check.length}
        </p>
        <h2>
          <Words text={question.ask} />
        </h2>
        <div className="tut-options">
          {question.options.map((option, i) => {
            const mark = !tried.includes(i) ? '' : i === question.answer ? ' tut-right' : ' tut-wrong';
            return (
              <button key={option} type="button" className={`tut-option${mark}`} disabled={settled || tried.includes(i)} onClick={() => runner.answer(i)}>
                <span>
                  <Words text={option} />
                </span>
                {mark && <Icon name={i === question.answer ? 'check' : 'close'} />}
                {mark && <span className="ui-sr">{i === question.answer ? 'Right' : 'Wrong'}</span>}
              </button>
            );
          })}
        </div>
        {tried.length > 0 && (
          <p className="tut-why">
            <strong>{settled ? 'Right! ' : missed ? 'Not quite. ' : ''}</strong>
            <Words text={question.why} />
          </p>
        )}
      </section>
      {settled && (
        <div className="app-dock">
          <div>
            <Button variant="primary" block onClick={() => runner.nextQuestion()}>
              {questionIndex + 1 < runner.lesson.check.length ? 'Next question' : 'Finish lesson'}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

function Done({ lesson, onAgain }: { lesson: Lesson; onAgain: () => void }) {
  const next = LESSONS[LESSONS.indexOf(lesson) + 1];
  return (
    <>
      <section className="tut-done">
        <span className="tut-tick">
          <Icon name="check" />
        </span>
        <h1>{next ? 'Lesson done!' : 'You’re ready to play!'}</h1>
        <p>{next ? `Next up: ${next.title}` : `You know the basics. Start with Beginner bots.`}</p>
      </section>
      <div className="app-dock">
        <div>
          {next ? (
            <Button variant="primary" block onClick={() => navigate({ name: 'tutorial', lessonId: next.id })}>
              Next lesson
            </Button>
          ) : (
            <Button variant="primary" block onClick={() => navigate({ name: 'newGame' })}>
              Play a game
            </Button>
          )}
          <div className="tut-row">
            <Button onClick={onAgain}>Play again</Button>
            <Button onClick={toList}>All lessons</Button>
          </div>
        </div>
      </div>
    </>
  );
}
