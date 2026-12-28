/** With hints off the table gives no advice: no warnings, and nothing picked for the player by what the card says. */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { kindOf } from '../../core';
import type { LegalAction } from '../../engine/types';
import type { TableSnapshot } from '../../session/types';
import { FIXTURES } from '../dev/fixtures';
import { createMockClient } from '../dev/mockClient';
import { HintsContext } from '../hintsContract';
import { TableScreen } from '../TableScreen';
import { legalOf, plainMix } from './legal';

beforeAll(() => {
  vi.stubGlobal('window', { innerHeight: 640, innerWidth: 360 });
});

interface Hints {
  allowed?: boolean;
  cardMarks?: boolean;
  coachOn?: boolean;
}

function render(snapshot: TableSnapshot, { allowed = false, cardMarks = false, coachOn = false }: Hints = {}): string {
  const hints = { allowed, cardMarks, request: async () => allowed, setCardMarks: () => {} };
  return renderToStaticMarkup(
    <HintsContext.Provider value={hints}>
      <TableScreen client={createMockClient(snapshot)} onExit={() => {}} renderCoach={() => null} coachOn={coachOn} />
    </HintsContext.Provider>,
  );
}

const OFF: [string, Hints][] = [
  ['never asked for', {}],
  ['agreed to earlier, both switched off again', { allowed: true }],
];
const ON: [string, Hints][] = [
  ['the coach', { allowed: true, coachOn: true }],
  ['the card marks', { allowed: true, cardMarks: true }],
];

/** The tiles of the viewer's rack that are marked as going down with the call. */
const marked = (html: string): number[] =>
  [...html.matchAll(/data-tile-id="(\d+)" class="[^"]*is-match/g)].map((m) => Number(m[1])).sort((a, b) => a - b);

describe('a call that would kill the hand', () => {
  it.each(OFF)('is not warned about when hints are %s', (_name, hints) => {
    const html = render(FIXTURES['call-misfit'](), hints);
    expect(html).not.toContain('Careful');
    expect(html).not.toContain('is-warn');
    expect(html).toContain('Choose a group, or tap the tiles to show');
    expect(html).toContain('data-anchor="call-confirm"');
  });

  it.each(ON)('is warned about with %s on', (_name, hints) => {
    expect(render(FIXTURES['call-misfit'](), hints)).toContain('this group fits no hand on the card');
  });
});

/** The call fixture, with an engine whose card-aware pick for a pung is both jokers, keeping the real tiles back. */
function jokersPreferred(): TableSnapshot {
  const snapshot = FIXTURES.call();
  const view = snapshot.view!;
  const jokers = view.rack.filter((id) => kindOf(id) === 'J');
  const legal = view.legal.map((action): LegalAction =>
    action.type === 'claim'
      ? { ...action, exposures: action.exposures.map((o) => (o.size === 3 ? { ...o, tiles: jokers.slice(0, 2), jokers: 2 } : o)) }
      : action,
  );
  return { ...snapshot, view: { ...view, legal } };
}

describe('the tiles offered for a call', () => {
  const snapshot = jokersPreferred();
  const rack = snapshot.view!.rack;
  const of = (kind: string) => rack.filter((id) => kindOf(id) === kind).sort((a, b) => a - b);

  it.each(OFF)('are for the player to choose when hints are %s', (_name, hints) => {
    const html = render(snapshot, hints);
    expect(marked(html)).toEqual([]);
    expect(html).not.toContain('aria-checked="true"');
    expect(html).not.toContain('Careful');
  });

  it.each(ON)('follow the card with %s on', (_name, hints) => {
    expect(marked(render(snapshot, hints))).toEqual(of('J'));
  });

  it('counts jokers only where real tiles run out', () => {
    const pick = legalOf(snapshot.view, 'claim')!.exposures.map((o) => plainMix(o, rack));
    expect(pick.map((o) => [o.size, o.jokers])).toEqual([[3, 0], [4, 1], [5, 2]]);
  });
});

describe('a waiting discard', () => {
  /** The two fixtures differ only in what the engine says is possible. */
  beforeAll(() => void vi.useFakeTimers());
  afterAll(() => void vi.useRealTimers());

  it.each(OFF)('looks the same whether or not the player can use it when hints are %s', (_name, hints) => {
    const useful = render(FIXTURES.wait(), hints);
    expect(render(FIXTURES['wait-useless'](), hints) === useful).toBe(true);
    expect(useful).toContain('data-anchor="claim-pass"');
    expect(useful).toContain('data-anchor="call"');
  });

  it('has the buttons in the same place on the player’s own turn', () => {
    const buttons = (html: string) =>
      [...html.slice(html.indexOf('class="tbl-moves')).matchAll(/data-anchor="([a-z-]+)"/g)].map((m) => m[1]);
    const during = buttons(render(FIXTURES.wait()));
    expect(during).toEqual(['claim-pass', 'call', 'discard']);
    expect(buttons(render(FIXTURES.turn()))).toEqual(during);
    expect(buttons(render(FIXTURES['other-turn']()))).toEqual(during);
  });
});

describe('a strict game with a complete hand', () => {
  const snapshot = FIXTURES['turn-mahjong']();
  const strict = (from: TableSnapshot): TableSnapshot => {
    const rules = { ...from.table.rules, mahjongMode: 'strict' as const };
    return { ...from, table: { ...from.table, rules }, view: { ...from.view!, rules } };
  };

  it('leaves it to the player to notice, unless hints are on', () => {
    expect(render(strict(snapshot))).not.toContain('You have Mahjong!');
    expect(render(strict(snapshot), { allowed: true, cardMarks: true })).toContain('You have Mahjong!');
  });

  it('still says so in a guarded game, where the button only appears for a real win', () => {
    expect(render(snapshot)).toContain('You have Mahjong!');
  });
});
