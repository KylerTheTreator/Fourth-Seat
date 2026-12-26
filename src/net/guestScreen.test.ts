/** The real table screen draws from what a guest is sent, at every step of a game against the real bots. */
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listCards } from '../features/cards';
import { TableScreen } from '../ui';
import { advance, isOver, playRound, startedTable } from './testing/kit';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the table screen on a guest’s device', { timeout: 120_000 }, () => {
  it('renders through a whole game', async () => {
    const { table, guests } = await startedTable(1, { card: listCards()[0], seed: 'screen' });
    const client = guests[0].client!;
    const phases = new Set<string>();
    const draw = () => {
      phases.add(client.getSnapshot().table.phase.type);
      return renderToString(createElement(TableScreen, { client, onExit: () => {} }));
    };
    for (let round = 0; round < 1000 && !isOver(table); round++) {
      expect(draw()).toContain('tbl-screen');
      if ((await playRound([table, client])) === 0) await advance(1000);
    }
    await advance();
    expect(draw()).toContain('tbl-screen');
    expect([...phases]).toEqual(expect.arrayContaining(['charleston', 'turn', 'gameOver']));
    table.dispose();
  });
});
