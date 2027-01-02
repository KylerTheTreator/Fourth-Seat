/** The pure parts of the table, run over the gallery fixtures. */
import { describe, expect, it } from 'vitest';
import { WINNING_RACKS } from '../../card/fixtures';
import type { WinMatch } from '../../card/types';
import { idsOfKind, kindOf, tileName } from '../../core';
import type { PerSeat, Seat, TileId, TileKind } from '../../core';
import type { GameEvent } from '../../engine/types';
import type { TableSnapshot } from '../../session/types';
import { FIXTURES, FIXTURE_NAMES } from '../dev/fixtures';
import { describeEvent, describeLostClaim, describeStatus, listNames, seatNames } from './describe';
import { claimRisk, claimableTiles, isPassAndPlay, jokerSwaps, legalOf, optionForTiles, poolOf } from './legal';
import { layOutWin, scoreRows, signed } from './outcome';
import { ticks } from './Timer';
import { calledGroup, soundFor } from './useTableEvents';

const NAMES: PerSeat<string> = ['You', 'Ruth', 'Marv', 'Bea'];
const event = (body: object): GameEvent => ({ seq: 1, ...body }) as GameEvent;

describe('the countdown', () => {
  it('ticks through the last three seconds of a long wait only', () => {
    const heard = (durationMs: number) => [0, 1, 2, 3, 4].filter((seconds) => ticks(seconds, durationMs));
    expect(heard(2000)).toEqual([]);
    expect(heard(5000)).toEqual([]);
    expect(heard(10_000)).toEqual([1, 2, 3]);
  });
});

describe('fixtures', () => {
  it('never put the same tile on the table twice', () => {
    for (const name of FIXTURE_NAMES) {
      const { table, view } = FIXTURES[name]();
      const ids = [...table.discards.map((d) => d.tile), ...table.seats.flatMap((s) => s.exposures.flatMap((e) => e.tiles)), ...(view?.rack ?? [])];
      if (table.phase.type !== 'gameOver') expect(new Set(ids).size, name).toBe(ids.length);
    }
  });
});

describe('describeStatus', () => {
  it('has words for every state', () => {
    for (const name of FIXTURE_NAMES) {
      const { title, detail } = describeStatus(FIXTURES[name]());
      expect(title, name).toBeTruthy();
      expect(detail, name).toBeTruthy();
    }
  });
  it('says the same about a discard the player can use and one they cannot', () => {
    const say = (name: 'wait' | 'wait-useless') => {
      const snapshot = FIXTURES[name]();
      const discard = snapshot.table.discards.at(-1)!;
      const { title, detail } = describeStatus(snapshot);
      return [title, detail.replace(tileName(discard.tile), 'X')];
    };
    expect(say('wait-useless')).toEqual(say('wait'));
  });
  it('says what the player can do', () => {
    expect(describeStatus(FIXTURES.deal()).title).toBe('You are East');
    // A swap is possible here, and the words must not give it away.
    expect(jokerSwaps(FIXTURES.turn().view)).not.toHaveLength(0);
    expect(describeStatus(FIXTURES.turn()).detail).toBe('Choose a tile to discard');
    expect(describeStatus(FIXTURES['turn-mahjong']()).title).toBe('You have Mahjong!');
    expect(describeStatus(FIXTURES.dead()).title).toBe('Your hand is dead');
    expect(describeStatus(FIXTURES['other-turn']()).title).toBe('Ruth’s turn');
  });
});

describe('names', () => {
  it('uses You only with one person on the device', () => {
    expect(seatNames(FIXTURES.turn())).toContain('You');
    expect(isPassAndPlay(FIXTURES['private-turn']())).toBe(true);
    expect(seatNames(FIXTURES['private-turn']())).not.toContain('You');
  });
  it('joins lists', () => {
    expect(listNames([])).toBe('');
    expect(listNames(['Ruth'])).toBe('Ruth');
    expect(listNames(['Ruth', 'Marv', 'Bea'])).toBe('Ruth, Marv and Bea');
  });
});

describe('describeEvent', () => {
  it('never tells what someone drew', () => {
    expect(describeEvent(event({ type: 'drew', seat: 0, tile: 3, wallCount: 40 }), NAMES)).toBeNull();
  });
  it('explains calls and swaps', () => {
    const [a, b, c] = idsOfKind('6D');
    const exposure = { id: 1, kind: '6D', tiles: [a, b, c], claimed: a, from: 0 };
    expect(describeEvent(event({ type: 'exposed', seat: 1, exposure }), NAMES)).toBe('Ruth called 6 Dot from you for a pung');
    expect(describeEvent(event({ type: 'jokerExchanged', seat: 2, owner: 0, exposureId: 1, tile: a, joker: 144 }), NAMES)).toBe(
      'Marv swapped 6 Dot for a joker in your group',
    );
  });
  it('says whose own group and rack it is', () => {
    const swap = (seat: Seat) => describeEvent(event({ type: 'jokerExchanged', seat, owner: seat, exposureId: 1, tile: idsOfKind('6D')[0], joker: 144 }), NAMES);
    expect([swap(0), swap(1)]).toEqual(['You swapped 6 Dot for a joker in your own group', 'Ruth swapped 6 Dot for a joker in their own group']);
    expect(describeEvent(event({ type: 'blindRefused', seat: 0 }), NAMES)).toBe('Everyone passed blind, so you must choose three tiles from your own rack');
  });
  it('puts you in lower case inside a sentence', () => {
    const none = [null, null, null, null];
    expect(describeEvent(event({ type: 'courtesyPassed', counts: [1, 0, 1, 0], sent: none, received: none }), NAMES)).toBe(
      'Courtesy pass: you and Marv traded 1, Ruth and Bea traded nothing',
    );
  });
  it('says why a claim was lost, and only then', () => {
    const claim = { type: 'expose' as const, tiles: [1, 2] };
    const won = event({ type: 'gameOver', result: { type: 'mahjong', winner: 1 } });
    expect(describeLostClaim(claim, 0, won, NAMES)).toBe('Ruth called Mahjong, which beats a pung');
    expect(describeLostClaim(claim, 1, won, NAMES)).toBeNull();
    expect(describeLostClaim({ type: 'pass' }, 0, won, NAMES)).toBeNull();
  });
});

describe('claims', () => {
  const { view } = FIXTURES.call();
  const options = legalOf(view, 'claim')!.exposures;
  const [d1, d2] = view!.rack.filter((id) => kindOf(id) === '6D');
  const [j1, j2] = view!.rack.filter((id) => kindOf(id) === 'J');
  it('accepts any mix of naturals and jokers of a legal size', () => {
    expect(optionForTiles(options, [d1, d2])?.size).toBe(3);
    expect(optionForTiles(options, [j1, j2])?.size).toBe(3);
    expect(optionForTiles(options, [d1, d2, j1, j2])?.size).toBe(5);
  });
  it('warns when a picked mix would kill the hand', () => {
    const needsJoker = { ...options[0], tiles: [d1, j1], jokers: 1 };
    expect(claimRisk(needsJoker, [d1, j1])).toBeNull();
    expect(claimRisk(needsJoker, [j1, j2])).toBeNull();
    expect(claimRisk(needsJoker, [d1, d2])).toBe('jokers');
    expect(claimRisk({ ...needsJoker, fitsCard: false }, [d1, j1])).toBe('no-hand');
  });
  it('refuses the wrong size or tile', () => {
    expect(optionForTiles(options, [d1])).toBeNull();
    expect(optionForTiles(options, [d1, idsOfKind('8D')[0]])).toBeNull();
    expect(claimableTiles(options, view!.rack)).toEqual([d1, d2, j1, j2]);
    expect(claimableTiles([], view!.rack)).toEqual([]);
  });
});

describe('jokerSwaps', () => {
  it('lists each exposure once', () => {
    const { view } = FIXTURES.turn();
    expect(jokerSwaps(view)).toHaveLength(1);
    expect(jokerSwaps(null)).toEqual([]);
  });
});

describe('poolOf', () => {
  const { table } = FIXTURES.turn();
  it('keeps the latest discard apart until it is claimed', () => {
    const pool = poolOf(table);
    expect(pool.latest?.id).toBe(table.discards.at(-1)!.tile);
    expect(pool.settled).toHaveLength(table.discards.length - 1);
    const claimed = table.discards.map((d, i) => (i === table.discards.length - 1 ? { ...d, claimedBy: 1 as Seat } : d));
    expect(poolOf({ ...table, discards: claimed })).toEqual({ settled: pool.settled, latest: null });
  });
  it('shows the blank where a tile was swapped out', () => {
    const swapped = table.discards.map((d, i) => (i === 0 ? { ...d, swappedForBlank: 152 } : d));
    expect(poolOf({ ...table, discards: swapped }).settled[0]).toMatchObject({ id: 152, discard: table.discards[0].tile });
  });
});

describe('results', () => {
  const resultOf = (snapshot: TableSnapshot) => {
    const { phase } = snapshot.table;
    if (phase.type !== 'gameOver') throw new Error('not over');
    return phase.result;
  };
  it('lays out 14 tiles by group with one winning tile', () => {
    const snapshot = FIXTURES.won();
    const result = resultOf(snapshot);
    if (result.type !== 'mahjong') throw new Error('no win');
    const groups = layOutWin(result.match, result.racks[result.winner], result.winningTile);
    expect(groups.map((g) => g.length)).toEqual([2, 3, 3, 3, 3]);
    expect(groups.flat().map((t) => t.kind).sort()).toEqual([...WINNING_RACKS['evens-pungs']].sort());
    expect(groups.flat().filter((t) => t.winning)).toHaveLength(1);
    const ids = groups.flat().map((t): TileId => t.id);
    expect(new Set(ids).size).toBe(14);
  });
  it('keeps a run of single tiles together', () => {
    const single = (kind: TileKind) => ({ kind, size: 1, jokers: 0 });
    const match = { groups: [{ kind: 'F', size: 2, jokers: 0 }, ...(['2B', '4B', '6B', '8B', '2C', '4C', 'N', 'E', 'W', 'S'] as const).map(single)] };
    const groups = layOutWin(match as unknown as WinMatch, [], null);
    expect(groups.map((g) => g.map((t) => t.kind).join(''))).toEqual(['FF', '2B4B6B8B', '2C4C', 'NEWS']);
  });
  it('adds this game to the totals exactly once', () => {
    const snapshot = FIXTURES.won();
    const result = resultOf(snapshot);
    const rows = scoreRows(snapshot, result);
    expect(rows[0]).toMatchObject({ delta: 100, total: 150 });
    expect(rows.reduce((sum, row) => sum + row.delta, 0)).toBe(0);
    const record = { gameNumber: snapshot.gameNumber, winner: 0 as const, handId: 'evens-pungs', value: 25, deltas: [100, -50, -25, -25] as [number, number, number, number] };
    expect(scoreRows({ ...snapshot, history: [record] }, result)[0].total).toBe(50);
  });
  it('writes signs', () => {
    expect([signed(25), signed(-25), signed(0)]).toEqual(['+25', '−25', '0']);
  });
});

describe('calledGroup', () => {
  const shown = (seq: number, seat: Seat) => ({ ...event({ type: 'exposed', seat, exposure: { id: seq } }), seq }) as GameEvent;
  it('is the newest group of somebody else', () => {
    const events = [shown(1, 1), shown(2, 2), shown(3, 0), event({ type: 'discarded', seat: 0, tile: 5 })];
    expect(calledGroup(events, 0)).toMatchObject({ seq: 2, seat: 2 });
    expect(calledGroup(events, undefined)).toMatchObject({ seq: 3, seat: 0 });
  });
  it('leaves out the player’s own call, and is null when nobody called', () => {
    expect(calledGroup([shown(1, 0)], 0)).toBeNull();
    expect(calledGroup([event({ type: 'drew', seat: 1, tile: null })], 0)).toBeNull();
  });
});

describe('soundFor', () => {
  const update = (snapshot: TableSnapshot, ...bodies: object[]) => ({ seat: null, recap: false, events: bodies.map(event), snapshot });
  it('picks the most telling sound', () => {
    // The same whether or not the player can use the tile: a cue of its own would be advice.
    for (const name of ['wait', 'wait-useless', 'call-wait'] as const) {
      expect(soundFor(update(FIXTURES[name](), { type: 'discarded', seat: 1, tile: 5 })), name).toBe('discardOther');
    }
    expect(soundFor(update(FIXTURES.turn()))).toBeNull();
  });
  it('has a sound for everything that happens at the table', () => {
    const turn = FIXTURES.turn();
    const me = turn.view!.seat;
    const other = ((me + 1) % 4) as Seat;
    const sound = (...bodies: object[]) => soundFor(update(turn, ...bodies));
    expect(sound({ type: 'discarded', seat: me, tile: 5 })).toBe('discard');
    expect(sound({ type: 'discarded', seat: other, tile: 5 })).toBe('discardOther');
    expect(sound({ type: 'drew', seat: me, tile: 5 })).toBe('yourTurn');
    expect(sound({ type: 'drew', seat: other, tile: null })).toBe('draw');
    expect(sound({ type: 'exposed', seat: other })).toBe('expose');
    expect(sound({ type: 'charlestonPassed' })).toBe('pass');
    expect(sound({ type: 'courtesyPassed' })).toBe('pass');
    expect(sound({ type: 'jokerExchanged' })).toBe('swap');
    expect(sound({ type: 'blankExchanged' })).toBe('swap');
    expect(sound({ type: 'handDead', seat: other })).toBe('end');
    expect(sound({ type: 'gameOver', result: { type: 'mahjong' } })).toBe('mahjong');
    expect(sound({ type: 'gameOver', result: { type: 'wall' } })).toBe('end');
    expect(sound({ type: 'dealt' }, { type: 'submitted', seat: other })).toBeNull();
  });
  it('gives the end of the game priority over the tile that ended it', () => {
    const { turn } = FIXTURES;
    expect(soundFor(update(turn(), { type: 'discarded', seat: 1, tile: 5 }, { type: 'gameOver', result: { type: 'mahjong' } }))).toBe('mahjong');
    expect(soundFor(update(turn(), { type: 'exposed', seat: 1 }, { type: 'discarded', seat: 1, tile: 5 }))).toBe('expose');
  });
  it('gives a discard its full sound while the phone changes hands', () => {
    const handoff = FIXTURES.handoff();
    const human = handoff.players.find((player) => player.kind === 'human')!;
    expect(soundFor(update(handoff, { type: 'discarded', seat: human.seat, tile: 5 }))).toBe('discard');
  });
});
