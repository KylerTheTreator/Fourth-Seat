/** Finished lessons and where the learner left off (amj.tutorial.v1). */
import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS, loadJson, saveJson } from '../../shared';
import { LESSONS } from './lessons';

export interface Progress {
  version: 1;
  /** Lesson ids. */
  done: string[];
  /** Unfinished lesson to pick up again. */
  resume: { lesson: string; step: number } | null;
}

const NONE: Progress = { version: 1, done: [], resume: null };

/** Whatever was stored, reduced to what this version of the lessons knows. */
export function parseProgress(stored: unknown): Progress {
  if (typeof stored !== 'object' || stored === null) return NONE;
  const { done, resume } = stored as { done?: unknown; resume?: unknown };
  const known = LESSONS.filter((l) => Array.isArray(done) && done.includes(l.id)).map((l) => l.id);
  const at = resume as { lesson?: unknown; step?: unknown } | null | undefined;
  const lesson = LESSONS.find((l) => l.id === at?.lesson);
  const step = at?.step;
  const valid = lesson && Number.isInteger(step) && (step as number) > 0 && (step as number) < lesson.steps.length;
  return { version: 1, done: known, resume: valid ? { lesson: lesson.id, step: step as number } : null };
}

let current: Progress | null = null;
const listeners = new Set<() => void>();
export const getProgress = (): Progress => (current ??= parseProgress(loadJson(STORAGE_KEYS.tutorial)));

function save(next: Progress): void {
  current = next;
  saveJson(STORAGE_KEYS.tutorial, next);
  for (const listener of [...listeners]) listener();
}

export function saveStep(lesson: string, step: number): void {
  const { resume } = getProgress();
  if (step === 0 ? resume?.lesson !== lesson : resume?.lesson === lesson && resume.step === step) return;
  save({ ...getProgress(), resume: step === 0 ? null : { lesson, step } });
}

/** Tick a lesson off: finished, or skipped by someone who knows it already. */
export function markDone(lesson: string): void {
  const { done, resume } = getProgress();
  save({
    version: 1,
    done: done.includes(lesson) ? done : [...done, lesson],
    resume: resume?.lesson === lesson ? null : resume,
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const useProgress = (): Progress => useSyncExternalStore(subscribe, getProgress, getProgress);
