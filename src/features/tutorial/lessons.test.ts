import { describe, expect, it } from 'vitest';
import { analyzeCard, analyzeHand, validateCard, winningTiles } from '../../card';
import { countKinds, copiesOf, isJoker, kindIndex, kindOf, tileInfo } from '../../core';
import type { TileKind } from '../../core';
import { T1, T2, T3, TUTORIAL_CARD, tutorialHand } from './card';
import { LESSONS } from './lessons';
import { GOAL_RACK } from './lessons/basics';
import type { Gate } from './lessons';
import { LEARNER, NORTH, WEST, kinds } from './rig';
import { LessonRunner } from './runner';
import type { RunState } from './runner';

const make = (id: string, startAt = 0) => new LessonRunner(LESSONS.find((l) => l.id === id)!, { startAt });

/** Do what the step asks, the way the screen would: taps, selections, and actions through the TableClient. */
async function perform(run: LessonRunner): Promise<void> {
  const { gate, table } = run.getState();
  switch (gate.type) {
    case 'next':
      return run.next();
    case 'tile': {
      const kind = kinds(gate.tiles)[0];
      if (gate.where === 'rack') {
        const tile = table!.view.rack.find((t) => kindOf(t) === kind)!;
        expect(tile).toBeDefined();
        run.tap({ tile, where: 'rack' });
      } else run.tap({ kind, where: 'board' });
      return;
    }
    case 'anchor':
      run.tap({ anchor: gate.anchor, where: 'table' });
      return;
    case 'select': {
      const want = kinds(gate.tiles);
      const tiles = table!.view.rack.filter((t) => want.includes(kindOf(t)));
      for (const tile of tiles) expect(run.tap({ tile, where: 'rack' })).toBe(true);
      return run.selectionChanged(tiles, gate.blind ?? 0);
    }
    case 'hand':
      return run.pickHand(gate.hand);
    case 'action': {
      const result = await table!.submit(gate.solution(table!.view));
      expect(result).toEqual({ ok: true });
    }
  }
}

function finishCheck(run: LessonRunner): void {
  run.lesson.check.forEach((q, i) => {
    expect(run.getState().questionIndex).toBe(i);
    const wrong = (q.answer + 1) % q.options.length;
    run.answer(wrong);
    run.nextQuestion(); // a wrong answer does not move on
    expect(run.getState().questionIndex).toBe(i);
    run.answer(q.answer);
    run.nextQuestion();
  });
  expect(run.getState().phase).toBe('done');
}

const away = (rack: readonly TileKind[], hand: string, exposed: string[] = []) =>
  analyzeHand(tutorialHand(hand), rack, exposed.map((e) => {
    const t = kinds(e);
    return { kind: t[0], size: t.length as 4, jokers: t.filter((k) => k === 'J').length };
  })).distance;

describe('tutorial card', () => {
  it('validates without a single issue', () => {
    const result = validateCard(TUTORIAL_CARD);
    expect(result.issues).toEqual([]);
    expect(result.ok && result.card).toEqual(TUTORIAL_CARD);
  });
});

describe.each(LESSONS.map((l) => [l.id, l] as const))('lesson %s', (_id, lesson) => {
  it('can be completed by a scripted learner, wrong tries included', async () => {
    const run = new LessonRunner(lesson);
    for (let i = 0; i < lesson.steps.length; i++) {
      expect(run.getState().stepIndex).toBe(i);
      const { gate, table } = run.getState();
      // Nonsense never moves the lesson on, and never blocks it.
      run.tap({ kind: '9C', where: 'board' });
      if (table) await table.submit({ type: 'draw', seat: LEARNER });
      if (gate.type === 'hand') run.pickHand('nonsense');
      expect(run.getState().stepIndex).toBe(i);
      if (gate.type !== 'next') expect(run.getState().offerHelp || run.getState().nudges > 0).toBe(true);
      await perform(run);
    }
    expect(run.getState().phase).toBe('check');
    finishCheck(run);
  });

  it('can be completed with nothing but Show me, and resumed or reread at any step', () => {
    const seen: string[] = [];
    const run = new LessonRunner(lesson);
    const position = (s: RunState) => JSON.stringify([s.stepIndex, s.table?.getSnapshot() ?? null]);
    while (run.getState().phase === 'steps') {
      seen.push(position(run.getState()));
      run.showMe();
    }
    expect(seen).toHaveLength(lesson.steps.length);
    // Tiles chosen on the table are not remembered, so a step that builds on a choice goes back to making it.
    const settled = (i: number): number => (lesson.steps[i - 1]?.gate?.type === 'select' ? settled(i - 1) : i);
    seen.forEach((_, startAt) => expect(position(new LessonRunner(lesson, { startAt }).getState())).toBe(seen[settled(startAt)]));
    for (let i = settled(lesson.steps.length - 1); ; i = settled(i - 1)) {
      run.back();
      expect(position(run.getState())).toBe(seen[i]);
      if (i === 0) break;
    }
  });

  it('only points at tiles that are there', () => {
    const run = new LessonRunner(lesson);
    while (run.getState().phase === 'steps') {
      const { step, table } = run.getState();
      const where = `step ${step.text}`;
      if (table) {
        const { rack, seats } = table.view;
        for (const k of kinds(step.glow?.tiles ?? '')) expect(rack.map(kindOf), where).toContain(k);
        if (step.glow?.received) expect(table.lastReceived.length, where).toBeGreaterThan(0);
        const { exposed } = step.glow ?? {};
        if (exposed) {
          const shown = seats[exposed.seat].exposures.flatMap((e) => e.tiles.map(kindOf));
          for (const k of kinds(exposed.tiles)) expect(shown, where).toContain(k);
        }
      } else {
        const board = (step.show ?? []).flatMap((v) => (v.type === 'tiles' ? kinds(v.tiles) : []));
        for (const k of kinds(step.glow?.tiles ?? '')) expect(board, where).toContain(k);
      }
      for (const v of step.show ?? []) {
        const texts = v.type === 'groups' ? [v.groups] : v.type === 'examples' ? v.rows.map((r) => r.groups) : [];
        for (const t of texts) {
          const all = kinds(t.replace(/[|?]/g, ' '));
          countKinds(all).forEach((n, i) => all.forEach((k) => kindIndex(k) === i && expect(n).toBeLessThanOrEqual(copiesOf(k))));
        }
      }
      run.showMe();
    }
  });

  it('has sound questions', () => {
    for (const q of lesson.check) expect(q.options[q.answer]).toBeDefined();
    expect(lesson.check).toHaveLength(3);
  });
});

describe('the lessons tell the truth', () => {
  const at = (id: string, find: RegExp) => {
    const lesson = LESSONS.find((l) => l.id === id)!;
    const index = lesson.steps.findIndex((s) => find.test(s.text));
    expect(index).toBeGreaterThanOrEqual(0);
    return make(id, index).getState().table!;
  };
  const rackAt = (id: string, find: RegExp) => at(id, find).view.rack.map(kindOf);

  it('goal: 4 away, and Even Stairs is the best hand', () => {
    expect(kinds(GOAL_RACK)).toHaveLength(13);
    expect(away(kinds(GOAL_RACK), T1)).toBe(4);
    expect(analyzeCard(TUTORIAL_CARD, kinds(GOAL_RACK), [])[0].handId).toBe(T1);
  });

  it('charleston: the promised tiles arrive', () => {
    const received = (find: RegExp) => at('charleston', find).lastReceived.map(kindOf);
    expect(received(/A Flower, a 4 and an 8/)).toEqual(['4B', '8B', 'F']);
    expect(received(/first 6 Bam/)).toEqual(['6B', '3C', '1D']);
    expect(received(/A Flower and a 7 Dot/)).toEqual(['7D', 'F']);
    expect(rackAt('charleston', /2 tiles away/)).toEqual(kinds('2B 2B 4B 4B 6B 8B 8B 8B 7D F F F J'));
    expect(away(rackAt('charleston', /2 tiles away/), T1)).toBe(2);
  });

  it('play: one away after the call, then Flower or 4 Bam wins', () => {
    expect(away(rackAt('calling', /one away/), T1, ['8B 8B 8B 8B'])).toBe(1);
    const jokers = rackAt('jokers', /Flower or a 4 Bam/);
    expect(winningTiles(TUTORIAL_CARD, jokers, [{ kind: '8B', size: 4, jokers: 0 }])).toEqual(['4B', 'F', 'J']);
    expect(rackAt('mahjong', /You’re waiting/)).toEqual(jokers);
    expect(at('jokers', /Flower or a 4 Bam/).view.seats.map((s) => s.dead)).toEqual([null, null, null, null]);
  });

  it('mahjong: +100, -50, -25, -25', () => {
    const { players, view } = at('mahjong', /You win/).getSnapshot();
    expect(players.map((p) => [p.name, p.score])).toEqual([['You', 100], ['West', -25], ['North', -25], ['East', -50]]);
    expect(view?.phase.type).toBe('gameOver');
  });

  it('scoring: West dies on the second group, not the first', () => {
    expect(at('scoring', /Three 5 Dots/).view.seats[WEST].dead).toBeNull();
    const west = at('scoring', /earlier, proper group/).view.seats[WEST];
    expect(west.dead).toEqual({ reason: 'exposures', exposureId: west.exposures[1].id });
    expect(west.exposures.map((e) => [e.kind, e.tiles.filter(isJoker).length])).toEqual([['5D', 1], ['2C', 1]]);
  });

  it('strategy: distances and the late game', () => {
    const early = rackAt('strategy', /stay \*\*flexible/);
    expect([away(early, T2), away(early, T3)]).toEqual([6, 7]);
    const without = (k: TileKind) => early.filter((_, i) => i !== early.indexOf(k));
    for (const k of ['8C', 'N'] as const) expect([away(without(k), T2), away(without(k), T3)]).toEqual([6, 7]);
    const late = at('strategy', /probably \*\*Breezes/).view;
    expect(late.wallCount).toBe(18);
    expect(at('strategy', /can’t help North/).view.seats[NORTH].dead).toBeNull();
  });

  it('never leaves you holding a call you were not told about', () => {
    for (const lesson of LESSONS) {
      const run = new LessonRunner(lesson);
      while (run.getState().phase === 'steps') {
        const { table, gate, step } = run.getState();
        const claim = table?.view.legal.some((l) => l.type === 'claim');
        const taught = (g: Gate) => g.type === 'select' || g.type === 'action' || (g.type === 'anchor' && g.anchor === 'call');
        if (claim) expect(taught(gate), step.text).toBe(true);
        run.showMe();
      }
    }
  });
});

describe('gating', () => {
  it('lets only taught tiles and buttons through', () => {
    const run = make('charleston', 2);
    const { table } = run.getState();
    const tile = (k: TileKind) => table!.view.rack.find((t) => kindOf(t) === k)!;
    expect(run.tap({ tile: tile('1C'), where: 'rack' })).toBe(true);
    expect(run.tap({ tile: tile('2B'), where: 'rack' })).toBe(false);
    expect(run.getState().note?.text).toMatch(/glow/);
    expect(run.tap({ anchor: 'pass', where: 'table' })).toBe(true);
    expect(run.tap({ anchor: 'card', where: 'table' })).toBe(true);
    expect(run.tap({ anchor: 'vote-stop', where: 'table' })).toBe(false);
  });

  it('teaches the call: first the button, then the group', () => {
    const run = make('calling', 1);
    const { table } = run.getState();
    expect(table!.getSnapshot().callWait).toMatchObject({ choosing: false });
    expect(run.tap({ anchor: 'claim-pass', where: 'table' })).toBe(false);
    expect(run.tap({ anchor: 'call', where: 'table' })).toBe(true);
    expect(run.getState().stepIndex).toBe(2);
    expect(table!.getSnapshot().callWait).toMatchObject({ choosing: true });
    expect(run.tap({ anchor: 'call-cancel', where: 'table' })).toBe(false);
  });

  it('teaches the call: Kong first, then Call Kong', async () => {
    const run = make('calling', 2);
    const { table, tableKey } = run.getState();
    expect(table!.getSnapshot().callWait).toMatchObject({ choosing: true });
    const { rack } = table!.view;
    const eights = rack.filter((t) => kindOf(t) === '8B');
    const joker = rack.find(isJoker)!;
    run.selectionChanged(eights.slice(0, 2), 0); // a pung
    expect(run.getState().stepIndex).toBe(2);
    expect(run.tap({ anchor: 'call-confirm', where: 'table' })).toBe(false);
    expect(run.getState().note?.text).toMatch(/Kong/);
    expect(run.tap({ anchor: 'call-options', where: 'table' })).toBe(true);
    expect(run.tap({ tile: joker, where: 'rack' })).toBe(false);
    run.selectionChanged([...eights, joker], 0); // the quint; its joker may be put back
    expect(run.tap({ tile: joker, where: 'rack' })).toBe(true);
    run.selectionChanged(eights, 0);
    expect(run.getState().stepIndex).toBe(3);
    // Back: a fresh table with nothing chosen, not straight on again.
    run.back();
    expect(run.getState().stepIndex).toBe(2);
    expect(run.getState().tableKey).not.toBe(tableKey);
    expect(run.chosen.tiles).toEqual([]);
  });

  it('accepts a call sent straight from the choice', async () => {
    const run = make('calling', 2);
    const { table } = run.getState();
    const eights = table!.view.rack.filter((t) => kindOf(t) === '8B');
    const pung = await table!.submit({ type: 'claim', seat: LEARNER, claim: { type: 'expose', tiles: eights.slice(0, 2) } });
    expect(pung).toMatchObject({ ok: false, message: expect.stringMatching(/four 8s/) });
    expect(await table!.submit({ type: 'claim', seat: LEARNER, claim: { type: 'expose', tiles: eights } })).toEqual({ ok: true });
    expect(run.getState().stepIndex).toBe(4);
  });

  it('waits for scripted opponents', () => {
    const queue: (() => void)[] = [];
    const run = new LessonRunner(LESSONS.find((l) => l.id === 'turns')!, { delayMs: 500, schedule: (fn) => queue.push(fn) });
    expect(run.getState().busy).toBe(true);
    run.next();
    expect(run.getState().stepIndex).toBe(0);
    while (queue.length) queue.shift()!();
    expect(run.getState().busy).toBe(false);
    run.next();
    expect(run.getState().stepIndex).toBe(1);
    run.back(); // while opponents are still moving
    while (queue.length) queue.shift()!();
    expect(run.getState()).toMatchObject({ stepIndex: 0, busy: false });
  });
});

it('uses friendly names for every tile in the scripts', () => {
  for (const lesson of LESSONS) for (const s of lesson.steps) expect(s.text).not.toMatch(/\b[1-9][BCD]\b/);
  expect(tileInfo('WD').type).toBe('dragon');
});
