import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../shared';
import { TableScreen } from '../../ui';
import { HintsContext } from '../../ui/hintsContract';
import { Coach, TutorialScreen } from './index';
import { LESSONS } from './lessons';
import { getProgress, markDone, parseProgress, saveStep } from './progress';
import { LEARNER, rigGame } from './rig';
import { ScriptedTable } from './scriptedTable';

const store = new Map<string, string>();
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal('window', { innerHeight: 640 });
});

describe('screens', () => {
  it('lists every lesson, also for an unknown id', () => {
    const html = renderToStaticMarkup(<TutorialScreen lessonId="nope" />);
    for (const l of LESSONS) expect(html).toContain(l.title.replace(/'/g, '&#x27;'));
  });
  it.each(LESSONS.map((l) => l.id))('opens lesson %s', (id) => {
    const html = renderToStaticMarkup(<TutorialScreen lessonId={id} />);
    expect(html).toContain('1 of ');
  });
  it('draws the coach', () => {
    const table = new ScriptedTable(rigGame({ start: 'charleston', racks: {} }, 'ui'));
    const html = renderToStaticMarkup(<Coach snapshot={table.getSnapshot()} onSuggest={() => {}} />);
    expect(html).toContain('Pass these');
    expect(renderToStaticMarkup(<Coach snapshot={{ ...table.getSnapshot(), view: null }} onSuggest={() => {}} />)).toBe('');
    expect(LEARNER).toBe(1);
  });
  it.each([
    { coachOn: true, allowed: true, shown: true },
    { coachOn: false, allowed: true, shown: false },
    // Without consent the coach never speaks, whatever was asked for.
    { coachOn: true, allowed: false, shown: false },
  ])('has a coach button; the coach shows: %o', ({ coachOn, allowed, shown }) => {
    const table = new ScriptedTable(rigGame({ start: 'charleston', racks: {} }, 'ui'));
    const hints = { allowed, request: async () => allowed, cardMarks: false, setCardMarks: () => {} };
    const html = renderToStaticMarkup(
      <HintsContext.Provider value={hints}>
        <TableScreen client={table} onExit={() => {}} renderCoach={() => 'a hint'} coachOn={coachOn} />
      </HintsContext.Provider>,
    );
    expect(html).toContain(`aria-label="Coach" aria-pressed="${shown}"`);
    expect(html.includes('a hint')).toBe(shown);
  });
});

describe('progress', () => {
  it('remembers finished lessons and the place in an unfinished one', () => {
    saveStep('charleston', 3);
    markDone('tiles');
    markDone('tiles');
    expect(getProgress()).toEqual({ version: 1, done: ['tiles'], resume: { lesson: 'charleston', step: 3 } });
    expect(parseProgress(JSON.parse(store.get(STORAGE_KEYS.tutorial)!))).toEqual(getProgress());
    markDone('charleston');
    expect(getProgress().resume).toBeNull();
  });
  it('survives rubbish', () => {
    const empty = { version: 1, done: [], resume: null };
    for (const junk of [null, 3, 'x', [], { done: 4, resume: 7 }, { done: ['zzz'], resume: { lesson: 'tiles', step: 99 } }]) expect(parseProgress(junk)).toEqual(empty);
  });
});
