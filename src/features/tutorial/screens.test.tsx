import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '../../shared';
import { TableScreen } from '../../ui';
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
  it.each([true, false])('has a coach button at a table that starts with the coach on: %s', (on) => {
    const table = new ScriptedTable(rigGame({ start: 'charleston', racks: {} }, 'ui'));
    const html = renderToStaticMarkup(<TableScreen client={table} onExit={() => {}} renderCoach={() => 'a hint'} coachOn={on} />);
    expect(html).toContain(`aria-label="Coach" aria-pressed="${on}"`);
    expect(html.includes('a hint')).toBe(on);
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
