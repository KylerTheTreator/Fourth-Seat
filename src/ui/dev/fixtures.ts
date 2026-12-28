/** Snapshots for every state of the table, for the gallery, screenshots and tests. */
import { findWinningHands } from '../../card';
import { EXAMPLE_CARD, WINNING_RACKS } from '../../card/fixtures';
import { idsOfKind, isTileKind, kindOf, perSeat, sortTiles } from '../../core';
import type { PerSeat, Seat, TileId, TileKind } from '../../core';
import { DEFAULT_RULES, scoreWin } from '../../engine';
import type {
  DiscardRecord, Exposure, ExposureOption, GameEvent, GameResult, HouseRules, LegalAction, PhaseView, PublicSeat, SeatView,
  TableView,
} from '../../engine/types';
import type { PlayerIndex, TablePlayer, TableSnapshot } from '../../session/types';

// ───────────── Tiles

/** Hands out physical tiles, so that no tile appears twice on one table. */
function tileBag() {
  const used = new Map<TileKind, number>();
  const one = (kind: string): TileId => {
    if (!isTileKind(kind)) throw new Error(`Unknown tile ${kind}`);
    const n = used.get(kind) ?? 0;
    used.set(kind, n + 1);
    const id = idsOfKind(kind)[n];
    if (id === undefined) throw new Error(`Too many ${kind}`);
    return id;
  };
  return (kinds: string): TileId[] => (kinds ? kinds.split(' ').map(one) : []);
}

const last = <T>(items: readonly T[]): T => items[items.length - 1];

// ───────────── Players

const BOTS = ['Ruth', 'Marv', 'Bea'] as const;

/** Player 0 is the viewer; `dealer` decides the winds. */
function makePlayers(dealer: PlayerIndex, scores: readonly number[], people: number): TableSnapshot['players'] {
  const names = people > 1 ? ['Dana', 'Lou', ...BOTS.slice(1)] : ['You', ...BOTS];
  const player = (index: PlayerIndex): TablePlayer => ({
    index,
    name: names[index],
    kind: index < people ? 'human' : 'bot',
    ...(index < people ? {} : { difficulty: 'intermediate' as const }),
    seat: ((index - dealer + 4) % 4) as Seat,
    score: scores[index],
    connected: true,
  });
  return [player(0), player(1), player(2), player(3)];
}

// ───────────── Table

interface SeatSpec {
  rack?: number;
  /** 'kind: tiles', e.g. '3B: 3B 3B J'. */
  exposures?: string[];
  dead?: PublicSeat['dead'];
}

interface Spec {
  dealer?: PlayerIndex;
  /** Seats relative to the viewer: 0 = viewer, 1 = right, 2 = across, 3 = left. */
  seats?: SeatSpec[];
  rack?: string;
  discards?: string;
  /** Relative seat that threw the last discard. */
  lastBy?: number;
  wall?: number;
  rules?: Partial<HouseRules>;
  people?: number;
  scores?: number[];
  phase: (at: (relative: number) => Seat, rack: TileId[], discards: DiscardRecord[]) => PhaseView;
  legal?: (rack: TileId[], me: Seat, seats: PerSeat<PublicSeat>, discards: DiscardRecord[]) => LegalAction[];
  /** Pass-and-play screens without a private view. */
  hidden?: boolean;
  snapshot?: Partial<TableSnapshot>;
}

function build(spec: Spec): TableSnapshot {
  const dealer = spec.dealer ?? 2;
  const people = spec.people ?? 1;
  const bag = tileBag();
  const players = makePlayers(dealer, spec.scores ?? [50, 25, 75, -150], people);
  const at = (relative: number) => ((players[0].seat + relative) % 4) as Seat;
  let exposureId = 0;
  const specOf = (seat: Seat) => spec.seats?.[(seat - players[0].seat + 4) % 4] ?? {};
  const rack = sortTiles(bag(spec.rack ?? '1B 1B 2B 5C 5C 7C 9C 2D 2D 4D N F J'));
  const seats = perSeat((seat): PublicSeat => {
    const { exposures = [], rack: count, dead = null } = specOf(seat);
    const groups = exposures.map((text): Exposure => {
      const [kind, tiles] = text.split(': ');
      const ids = bag(tiles);
      return { id: exposureId++, kind: kind as TileKind, tiles: ids, claimed: ids[0], from: ((seat + 1) % 4) as Seat };
    });
    const concealed = 13 - groups.reduce((sum, e) => sum + e.tiles.length, 0);
    return { rackCount: seat === players[0].seat ? rack.length : (count ?? Math.max(1, concealed)), exposures: groups, dead };
  });
  const thrown = bag(spec.discards ?? '');
  const discards = thrown.map((tile, i): DiscardRecord => {
    const relative = i === thrown.length - 1 ? (spec.lastBy ?? 3) : i % 4;
    return { tile, by: at(relative), claimedBy: null, swappedForBlank: null };
  });
  const phase = spec.phase(at, rack, discards);
  const table: TableView = {
    cardId: EXAMPLE_CARD.id,
    rules: { ...DEFAULT_RULES, ...spec.rules },
    phase: publicPhase(phase),
    seats,
    discards,
    wallCount: spec.wall ?? 58,
    eventCount: 40 + discards.length,
  };
  const me = players[0].seat;
  const view: SeatView = { ...table, phase, seat: me, rack, legal: spec.legal?.(rack, me, seats, discards) ?? [] };
  const inTurnOrder = perSeat((seat) => players.find((player) => player.seat === seat)!.index);
  return {
    table,
    view: spec.hidden ? null : view,
    viewer: spec.hidden ? null : 0,
    perspective: 0,
    handoff: null,
    claimPrompt: null,
    callWait: null,
    history: [],
    players,
    playerAtSeat: inTurnOrder,
    card: EXAMPLE_CARD,
    gameNumber: 3,
    timer: null,
    callTimerMs: 5000,
    paused: false,
    canStartNextGame: true,
    ...spec.snapshot,
  };
}

function publicPhase(phase: PhaseView): PhaseView {
  if ('mine' in phase) return { ...phase, mine: null } as PhaseView;
  return phase.type === 'turn' ? { ...phase, drawn: null } : phase;
}

// ───────────── Pieces

const noJokers = (rack: TileId[]) => rack.filter((id) => kindOf(id) !== 'J');
const READY = (...late: Seat[]): PerSeat<boolean> => perSeat((seat) => !late.includes(seat));

const POOL = '1D 9C W S 7B RD 1B 9D E 4C 2B 9B WD 1C 7D 5B E 6C 2C 9B 1B S 3C 4B 7C WD 8B';
const LONG_POOL =
  '1B 2B 3B 4B 5B 6B 7B 9B 1C 3C 4C 6C 7C 9C 1D 2D 3D 5D W E RD 1B 2B 4B 5B 6B 7B 9B 3C 4C 6C 7C 9C 1D 2D 3D 5D W E RD 1B 2B 4B 6B 7B 9B 3C 4C 6C 7C 9C 1D 2D 3D 5D W E RD 1B 2B 4B 6B 7B 9B 3C 4C 6C 7C 9C 1D 2D 3D 5D W E';

const MIDGAME: SeatSpec[] = [
  { exposures: ['8C: 8C 8C 8C J'] },
  { exposures: ['3B: 3B 3B J'] },
  { exposures: ['GD: GD GD GD GD', '5C: 5C 5C J'] },
  { exposures: ['N: N N N'] },
];
const MID_RACK = 'F F 6D 6D J 8D 8D 8D 3B';

type Turn = Extract<PhaseView, { type: 'turn' }>;
const myTurn =
  (drawn: TileKind | null, after: Turn['after'] = 'draw'): Spec['phase'] =>
  (at, rack) => ({ type: 'turn', seat: at(0), after, drawn: drawn === null ? null : last(rack.filter((id) => kindOf(id) === drawn)) });

const discardAny: Spec['legal'] = (rack) => [{ type: 'discard', tiles: rack }];

/** What the engine would offer for the joker in an exposure, given the rack. */
const swaps = (rack: TileId[], seats: PerSeat<PublicSeat>): LegalAction[] => {
  const options = seats.flatMap((seat, owner) =>
    seat.exposures
      .filter((e) => e.tiles.some((id) => kindOf(id) === 'J'))
      .flatMap((e) => rack.filter((id) => kindOf(id) === e.kind).map((tile) => ({ tile, owner: owner as Seat, exposureId: e.id }))),
  );
  return options.length ? [{ type: 'exchangeJoker', options }] : [];
};

const calling =
  (by: number): Spec['phase'] =>
  (at, _rack, discards) => ({ type: 'callWindow', tile: last(discards).tile, discarder: at(by), mine: null });

function options(rack: TileId[], kind: TileKind, sizes: readonly (3 | 4 | 5)[], fitsCard = true): ExposureOption[] {
  const naturals = rack.filter((id) => kindOf(id) === kind);
  const jokers = rack.filter((id) => kindOf(id) === 'J');
  return sizes.map((size) => {
    const tiles = [...naturals, ...jokers].slice(0, size - 1);
    return { kind, size, tiles, jokers: tiles.filter((id) => kindOf(id) === 'J').length, fitsCard };
  });
}

const timer = (): TableSnapshot['timer'] => ({ endsAt: Date.now() + 6200, durationMs: 10000 });
const waiting = (choosing = false): Partial<TableSnapshot> => ({ callWait: { choosing, held: choosing, spent: false }, timer: choosing ? null : timer() });
const passing = (rack: TileId[], maxBlind: 0 | 3 = 0): LegalAction[] => [{ type: 'pass', tiles: noJokers(rack), maxBlind }];

function finished(kind: 'claimed' | 'drawn' | 'bot' | 'wall'): Pick<Spec, 'phase' | 'seats' | 'rack' | 'snapshot' | 'discards'> {
  const handId = kind === 'drawn' ? 'news-pairs' : 'evens-pungs';
  const tiles = WINNING_RACKS[handId];
  const winnerAt = kind === 'bot' ? 2 : 0;
  const own = kind === 'bot' || kind === 'wall' ? undefined : tiles.join(' ');
  return {
    rack: own ?? '1C 1C 3C 5D 5D 7D 9D S S WD F F J',
    discards: '1D 9C W 5B',
    phase: (at, rack) => {
      const others = tileBag();
      const rackOf = (seat: Seat): TileId[] => {
        if (seat === at(0)) return rack;
        const text = seat === at(winnerAt) ? tiles.join(' ') : '1D 1D 3D 3D 5C 6C 6C 9C E E GD GD 8D';
        // Only for looks: tiles of the losing racks may repeat between seats.
        return seat === at(winnerAt) ? others(text) : tileBag()(text);
      };
      const racks = perSeat(rackOf);
      if (kind === 'wall') return { type: 'gameOver', result: { type: 'wall', reason: 'wall-empty', racks } };
      const match = findWinningHands(EXAMPLE_CARD, [...tiles], [])[0];
      const discarder = kind === 'drawn' ? null : at(1);
      const result: GameResult = {
        type: 'mahjong',
        winner: at(winnerAt),
        match,
        winningTile: last(racks[at(winnerAt)].filter((id) => kindOf(id) === (kind === 'drawn' ? 'RD' : '8B'))),
        selfDrawn: kind === 'drawn',
        discarder,
        score: scoreWin({ match, winner: at(winnerAt), discarder, hotWall: false }),
        racks,
      };
      return { type: 'gameOver', result };
    },
  };
}

// ───────────── The states

export const FIXTURES = {
  // Charleston
  charleston: () =>
    build({
      rack: '2D 2D 4D 6D 6D 8D 8C 8C 1C W RD F J',
      phase: (at) => ({ type: 'charleston', round: 1, direction: 'right', blindAllowed: false, mustPassOwn: null, ready: READY(at(0), at(3)), mine: null }),
      legal: (rack) => passing(rack),
    }),
  'charleston-across': () =>
    build({
      phase: (at) => ({ type: 'charleston', round: 1, direction: 'across', blindAllowed: false, mustPassOwn: null, ready: READY(at(0)), mine: null }),
      legal: (rack) => passing(rack),
    }),
  'charleston-blind': () =>
    build({
      phase: (at) => ({ type: 'charleston', round: 1, direction: 'left', blindAllowed: true, mustPassOwn: null, ready: READY(at(0)), mine: null }),
      legal: (rack) => passing(rack, 3),
    }),
  'charleston-refused': () =>
    build({
      phase: (at) => ({ type: 'charleston', round: 2, direction: 'right', blindAllowed: true, mustPassOwn: at(0), ready: READY(at(0)), mine: null }),
      legal: (rack) => passing(rack),
    }),
  'charleston-waiting': () =>
    build({
      phase: (at, rack) => ({ type: 'charleston', round: 2, direction: 'left', blindAllowed: false, mustPassOwn: null, ready: READY(at(1), at(3)), mine: { tiles: rack.slice(2, 5), blind: 0 } }),
    }),
  vote: () => build({ phase: (at) => ({ type: 'charlestonVote', ready: READY(at(0), at(1)), mine: null }), legal: () => [{ type: 'charlestonVote' }] }),
  'vote-waiting': () => build({ phase: (at) => ({ type: 'charlestonVote', ready: READY(at(1)), mine: false }) }),
  courtesy: () =>
    build({
      phase: (at) => ({ type: 'courtesy', ready: READY(at(0), at(2)), mine: null }),
      legal: (rack) => [{ type: 'courtesy', tiles: noJokers(rack), max: 3 }],
    }),
  'courtesy-waiting': () => build({ phase: (at, rack) => ({ type: 'courtesy', ready: READY(at(2)), mine: rack.slice(0, 2) }) }),

  // Turns
  deal: () => build({ dealer: 0, rack: 'F F 2B 2B 5B 1C 4C 4C 7D 7D S RD WD J', wall: 99, phase: myTurn(null, 'deal'), legal: discardAny }),
  turn: () =>
    build({
      rack: `${MID_RACK} W`,
      seats: MIDGAME,
      discards: POOL,
      phase: myTurn('3B'),
      legal: (rack, _me, seats) => [{ type: 'discard', tiles: rack }, ...swaps(rack, seats)],
    }),
  'turn-mahjong': () =>
    build({
      rack: 'F F 2B 2B 2B 4B 4B J 6B 6B 6B 8B 8B 8B',
      discards: '1D 9C W S 7B RD 1B 9D E',
      phase: myTurn('8B'),
      legal: (rack) => [{ type: 'discard', tiles: rack }, { type: 'mahjong', matches: findWinningHands(EXAMPLE_CARD, rack.map(kindOf), []) }],
    }),
  'turn-blank': () =>
    build({
      rack: `${MID_RACK} X`,
      seats: MIDGAME,
      discards: POOL,
      rules: { blanks: 4, hotWall: true },
      wall: 17,
      phase: myTurn('X'),
      legal: (rack, _me, seats, discards) => [
        { type: 'discard', tiles: rack },
        ...swaps(rack, seats),
        { type: 'exchangeBlank', blanks: rack.filter((id) => kindOf(id) === 'X'), discards: discards.map((d) => d.tile) },
      ],
    }),
  draw: () => build({ rack: `${MID_RACK}`, seats: MIDGAME, discards: POOL, phase: (at) => ({ type: 'draw', seat: at(0) }), legal: () => [{ type: 'draw' }] }),
  /** The host of an online game. */
  'host-turn': () => {
    const snapshot = build({ rack: MID_RACK, seats: MIDGAME, discards: POOL, phase: (at) => ({ type: 'turn', seat: at(1), after: 'draw', drawn: null }) });
    return { ...snapshot, players: snapshot.players.map((p) => ({ ...p, kind: p.index === snapshot.perspective ? 'human' : 'remote' })) as TableSnapshot['players'] };
  },
  'other-turn': () => build({ rack: MID_RACK, seats: MIDGAME, discards: POOL, phase: (at) => ({ type: 'turn', seat: at(1), after: 'draw', drawn: null }) }),
  dead: () =>
    build({
      rack: MID_RACK,
      seats: [{ ...MIDGAME[0], dead: { reason: 'exposures', exposureId: 0 } }, MIDGAME[1], { ...MIDGAME[2], dead: { reason: 'unavailable', exposureId: null } }, MIDGAME[3]],
      discards: POOL,
      phase: (at) => ({ type: 'turn', seat: at(3), after: 'call', drawn: null }),
    }),
  challenge: () =>
    build({
      rack: `${MID_RACK} W`,
      seats: MIDGAME,
      discards: POOL,
      rules: { deadHandMode: 'manual' },
      phase: myTurn('W'),
      legal: (rack, me) => [{ type: 'discard', tiles: rack }, { type: 'challenge', targets: [((me + 2) % 4) as Seat] }],
    }),
  endgame: () =>
    build({
      rack: '8D 8D GD',
      seats: [
        { exposures: ['8C: 8C 8C 8C J', 'F: F F F F', '6D: 6D 6D 6D'] },
        { exposures: ['3B: 3B J J', 'WD: WD WD WD WD', '1C: 1C 1C J', '8B: 8B 8B 8B J'] },
        { exposures: ['GD: GD GD GD', '5C: 5C 5C J', '7D: 7D 7D 7D J', '4D: 4D 4D 4D'] },
        { exposures: ['N: N N N', '2C: 2C 2C 2C J', '9D: 9D 9D 9D 9D', 'S: S S S'] },
      ],
      discards: LONG_POOL,
      wall: 3,
      phase: myTurn('GD'),
      legal: discardAny,
    }),

  /** Late in the game with two groups down: the discards need every bit of room. */
  'two-groups': () =>
    build({
      rack: '8D 8D F F F F J GD',
      seats: [{ exposures: ['8C: 8C 8C 8C', '6D: 6D 6D 6D'] }, { exposures: [] }, { exposures: ['5C: 5C 5C J', '4D: 4D 4D 4D'] }, { exposures: ['N: N N N'] }],
      discards: LONG_POOL,
      wall: 9,
      phase: myTurn('GD'),
      legal: discardAny,
    }),

  // Calls
  /** A discard waits. The table looks the same whether or not the player can use it: 'wait' they can, 'wait-useless' not. */
  wait: () =>
    build({
      rack: 'F F 6D 6D J J 8D 8D 8D',
      seats: MIDGAME,
      discards: `${POOL} 6D`,
      lastBy: 1,
      phase: calling(1),
      legal: (rack) => [{ type: 'claim', exposures: options(rack, '6D', [3, 4, 5]), mahjong: null }],
      snapshot: waiting(),
    }),
  'wait-useless': () =>
    build({
      rack: 'F F 6D 6D J J 8D 8D 8D',
      seats: MIDGAME,
      discards: `${POOL} 6D`,
      lastBy: 1,
      phase: calling(1),
      legal: () => [{ type: 'claim', exposures: [], mahjong: null }],
      snapshot: waiting(),
    }),
  /** The player pressed Call. */
  call: () =>
    build({
      rack: 'F F 6D 6D J J 8D 8D 8D',
      seats: MIDGAME,
      discards: `${POOL} 6D`,
      lastBy: 1,
      phase: calling(1),
      legal: (rack) => [{ type: 'claim', exposures: options(rack, '6D', [3, 4, 5]), mahjong: findWinningHands(EXAMPLE_CARD, WINNING_RACKS['evens-pungs'], []) }],
      snapshot: waiting(true),
    }),
  'call-misfit': () =>
    build({
      rack: 'F F 6D 6D 9D 9D 8D 8D 8D',
      seats: MIDGAME,
      discards: `${POOL} 9D`,
      lastBy: 3,
      phase: calling(3),
      legal: (rack) => [{ type: 'claim', exposures: options(rack, '9D', [3], false), mahjong: null }],
      snapshot: waiting(true),
    }),
  /** Online: this player has passed, others have not. */
  'call-wait': () =>
    build({
      rack: MID_RACK,
      seats: MIDGAME,
      discards: `${POOL} 6D`,
      lastBy: 2,
      phase: (at, rack, discards) => ({ ...calling(2)(at, rack, discards), mine: { type: 'pass' } }) as PhaseView,
      snapshot: waiting(),
    }),

  // Ends
  won: () => build({ ...finished('claimed'), wall: 41 }),
  'won-drawn': () => build({ ...finished('drawn'), wall: 41 }),
  'won-guest': () => build({ ...finished('bot'), wall: 41, snapshot: { canStartNextGame: false } }),
  lost: () => build({ ...finished('bot'), wall: 41 }),
  'wall-game': () => build({ ...finished('wall'), wall: 0 }),

  // Pass-and-play
  handoff: () => build({ people: 2, hidden: true, discards: POOL, seats: MIDGAME, rack: MID_RACK, phase: (at) => ({ type: 'turn', seat: at(1), after: 'draw', drawn: null }), snapshot: { handoff: { player: 1, reason: 'turn' } } }),
  public: () => build({ people: 2, hidden: true, discards: POOL, seats: MIDGAME, rack: MID_RACK, phase: (at) => ({ type: 'turn', seat: at(2), after: 'draw', drawn: null }) }),
  'public-claim': () => build({ people: 2, hidden: true, discards: POOL, seats: MIDGAME, rack: MID_RACK, phase: calling(3), snapshot: { claimPrompt: { players: [0, 1] }, timer: timer() } }),
  'private-claim': () => build({ people: 2, discards: POOL, seats: MIDGAME, rack: MID_RACK, phase: calling(3) }),
  'private-turn': () => build({ people: 2, discards: POOL, seats: MIDGAME, rack: `${MID_RACK} W`, phase: myTurn('W'), legal: discardAny }),
} satisfies Record<string, () => TableSnapshot>;

export type FixtureName = keyof typeof FIXTURES;
export const FIXTURE_NAMES = Object.keys(FIXTURES) as FixtureName[];

/** Events of a pass-and-play recap, matching the 'private-turn' fixture. */
export function recapEvents(snapshot: TableSnapshot): GameEvent[] {
  const { discards, seats } = snapshot.table;
  const recent = discards.slice(-3).map((d, i): GameEvent => ({ seq: 100 + i, type: 'discarded', seat: d.by, tile: d.tile }));
  const seat = ([0, 1, 2, 3] as const).find((s) => s !== snapshot.view?.seat && seats[s].exposures.length > 0);
  if (seat === undefined) return [...recent, { seq: 200, type: 'charlestonContinued' }];
  return [...recent.slice(0, 1), { seq: 200, type: 'exposed', seat, exposure: seats[seat].exposures[0] }, ...recent.slice(1)];
}
