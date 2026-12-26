/** One lesson: the board or the real table, a speech bubble with the step, then the check questions. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { getSettings, navigate } from '../../shared';
import { TableScreen } from '../../ui';
import type { Lesson } from './lessons';
import { LESSONS } from './lessons';
import { getProgress, markDone, saveStep } from './progress';
import { LessonRunner } from './runner';
import type { RunState, Tap } from './runner';
import { Spotlight, useSpotlight } from './Spotlight';
import type { Box } from './Spotlight';
import { Visuals } from './Visuals';
import { Words } from './words';

/** Time to follow each scripted move. */
const MOVE_MS = 900;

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
    <div className={onTable ? 'tut-lesson tut-at-table' : 'tut-lesson'}>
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
      <div className="tut-foot">
        <Bubble runner={runner} state={state} />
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

function TableStage({ runner, state }: StageProps) {
  const { step, table, gate } = state;
  const stage = useRef<HTMLDivElement>(null);
  const boxes = useSpotlight(stage, step.glow, table);

  // Taps are judged before the table sees them: a refused one never reaches it.
  const onPointerDown = (event: PointerEvent) => {
    const tap = readTap(event.target);
    if (tap && !runner.allows(tap)) event.stopPropagation();
  };
  const onClick = (event: MouseEvent) => {
    const tap = readTap(event.target);
    if (tap && !runner.tap(tap)) {
      event.stopPropagation();
      event.preventDefault();
    }
  };
  // Disabled buttons (a Joker in the Charleston) send no click, but the lesson may be asking for just that tap.
  const onPointerUp = (event: PointerEvent) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    const tap = readTap(event.target);
    if (button?.disabled && tap) runner.tap(tap);
  };

  return (
    <>
      <div ref={stage} className="tut-stage" onPointerDownCapture={onPointerDown} onPointerUpCapture={onPointerUp} onClickCapture={onClick}>
        <TableScreen client={table!} onExit={toList} />
      </div>
      <Spotlight boxes={boxes} />
      <Floating boxes={boxes}>
        <Bubble runner={runner} state={state} compact>
          {step.show && (
            <Visuals show={step.show} glow={step.glow} onHand={gate.type === 'hand' ? (hand) => runner.pickHand(hand) : undefined} />
          )}
        </Bubble>
      </Floating>
    </>
  );
}

/** Keeps the bubble next to the spotlight, on the side with more room, and off the lit parts. */
function Floating({ boxes, children }: { boxes: readonly Box[]; children: ReactNode }) {
  const [height, setHeight] = useState(() => window.innerHeight);
  useLayoutEffect(() => {
    const onResize = () => setHeight(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  let style: CSSProperties = { top: '50%', transform: 'translateY(-50%)' };
  if (boxes.length > 0) {
    // The widest free band above, between or below the lit parts.
    const spans = boxes.map((b) => [b.y, b.y + b.h]).sort((a, b) => a[0] - b[0]);
    let from = 0;
    let best: { from: number; to: number } = { from: 0, to: 0 };
    for (const [top, bottom] of [...spans, [height, height]]) {
      if (top - from > best.to - best.from) best = { from, to: top };
      from = Math.max(from, bottom);
    }
    style = best.to >= height ? { top: best.from + 10 } : { bottom: height - best.to + 10 };
    style.maxHeight = Math.max(160, best.to - best.from - 20);
  }
  return (
    <div className="tut-floating" style={style}>
      {children}
    </div>
  );
}

// ───────────────────────────── The speech bubble

function Bubble({ runner, state, compact = false, children }: StageProps & { compact?: boolean; children?: ReactNode }) {
  const { step, gate, note, nudges, busy, stepIndex, offerHelp } = state;
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => text.current?.focus({ preventScroll: true }), [stepIndex]);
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
        <button type="button" className="tut-btn tut-btn-quiet" onClick={() => runner.back()} disabled={stepIndex === 0}>
          Back
        </button>
        <span className="tut-count">
          {stepIndex + 1} of {total}
        </span>
        {gate.type === 'next' ? (
          <button type="button" className="tut-btn tut-btn-main" onClick={() => runner.next()} disabled={busy}>
            {gate.label ?? 'Next'}
          </button>
        ) : offerHelp ? (
          <button type="button" className="tut-btn tut-btn-plain" onClick={() => runner.showMe()} disabled={busy}>
            Show me
          </button>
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
      <button type="button" className="tut-btn tut-btn-quiet" onClick={toList}>
        All lessons
      </button>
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
                {mark && <span aria-label={i === question.answer ? 'Right' : 'Wrong'}>{i === question.answer ? '✓' : '✗'}</span>}
              </button>
            );
          })}
        </div>
        {tried.length > 0 && (
          <p className={settled ? 'tut-why tut-good' : 'tut-why'}>
            <strong>{settled ? 'Right! ' : missed ? 'Not quite. ' : ''}</strong>
            <Words text={question.why} />
          </p>
        )}
        {settled && (
          <button type="button" className="tut-btn tut-btn-main" onClick={() => runner.nextQuestion()}>
            {questionIndex + 1 < runner.lesson.check.length ? 'Next question' : 'Finish lesson'}
          </button>
        )}
      </section>
    </>
  );
}

function Done({ lesson, onAgain }: { lesson: Lesson; onAgain: () => void }) {
  const next = LESSONS[LESSONS.indexOf(lesson) + 1];
  return (
    <section className="tut-done">
      <p className="tut-tick" aria-hidden="true">
        ✓
      </p>
      <h1>{next ? 'Lesson done!' : 'You’re ready to play!'}</h1>
      <p>{next ? `Next up: ${next.title}.` : 'You know everything you need for a real game. The Coach will be there to help.'}</p>
      {next ? (
        <button type="button" className="tut-btn tut-btn-main" onClick={() => navigate({ name: 'tutorial', lessonId: next.id })}>
          Next lesson
        </button>
      ) : (
        <button type="button" className="tut-btn tut-btn-main" onClick={() => navigate({ name: 'newGame' })}>
          Play a game
        </button>
      )}
      <div className="tut-row">
        <button type="button" className="tut-btn tut-btn-plain" onClick={onAgain}>
          Play again
        </button>
        <button type="button" className="tut-btn tut-btn-plain" onClick={toList}>
          All lessons
        </button>
      </div>
    </section>
  );
}
