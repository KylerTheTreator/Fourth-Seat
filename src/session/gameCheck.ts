/**
 * Is this value a game the engine can carry on with? The engine trusts its state, so everything a saved game claims is
 * checked here: shapes, that each tile is in exactly one place, hand sizes, and the choices made so far in the phase.
 */
import { ALL_KINDS, SEATS, TILE_COUNT, isBlank, isJoker, kindOf } from '../core';
import type { Seat, TileId, TileKind } from '../core';
import type { Claim, Exposure, GameEvent, GameResult, GameState, HouseRules, PassSelection, Phase } from '../engine/types';

type Check = (v: unknown) => boolean;
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = (...options: unknown[]): Check => (v) => options.includes(v);
const int = (min: number, max: number): Check => (v) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const orNull = (check: Check): Check => (v) => v === null || check(v);
const list = (check: Check): Check => (v) => Array.isArray(v) && v.every(check);
const perSeat = (check: Check): Check => (v) => Array.isArray(v) && v.length === 4 && v.every(check);
const shape = (fields: Record<string, Check>): Check => (v) => isObj(v) && Object.entries(fields).every(([key, check]) => check(v[key]));

const num: Check = (v) => Number.isFinite(v);
const count = int(0, 9999);
const str: Check = (v) => typeof v === 'string';
const bool: Check = (v) => typeof v === 'boolean';
const seat = int(0, 3);
const tile = int(0, 159);
const tiles = list(tile);
const kind: Check = (v) => ALL_KINDS.includes(v as TileKind) && v !== 'J' && v !== 'X';
const direction = oneOf('right', 'across', 'left');
const round = oneOf(1, 2);

const exposureShape = shape({ id: count, kind, tiles, claimed: tile, from: seat });
const exposure: Check = (v) => {
  if (!exposureShape(v)) return false;
  const e = v as Exposure;
  return e.tiles.length >= 3 && e.tiles.length <= 6 && e.tiles.includes(e.claimed) && !isJoker(e.claimed) &&
    e.tiles.every((t) => isJoker(t) || kindOf(t) === e.kind);
};
const dead = shape({ reason: oneOf('exposures', 'unavailable', 'false-mahjong'), exposureId: orNull(count) });
const seatState = shape({ rack: tiles, exposures: list(exposure), dead: orNull(dead) });
const discard = shape({
  tile, by: seat, claimedBy: orNull(seat), swappedForBlank: orNull((v) => tile(v) && isBlank(v as TileId)),
});

const win = shape({
  winner: seat,
  match: shape({
    handId: str, section: str, value: num, concealed: bool, jokers: count, singlesAndPairs: bool,
    groups: list(shape({ kind, size: int(1, 6), groupIndex: count, jokers: int(0, 6), exposed: bool })),
  }),
  winningTile: orNull(tile),
  selfDrawn: bool,
  discarder: orNull(seat),
  score: shape({
    base: num, jokerless: bool, deltas: perSeat(num),
    payments: list(shape({ from: seat, to: seat, amount: num, reasons: list(oneOf('discarder', 'self-drawn', 'jokerless', 'hot-wall')) })),
  }),
  racks: perSeat(tiles),
});
const wallGame = shape({ reason: oneOf('wall-empty', 'all-dead'), racks: perSeat(tiles) });
const result: Check = (v) => isObj(v) && (v.type === 'mahjong' ? win(v) : v.type === 'wall' && wallGame(v));

const claim: Check = (v) =>
  isObj(v) && (v.type === 'pass' || v.type === 'mahjong' || (v.type === 'expose' && tiles(v.tiles)));

const PHASES: Record<Phase['type'], Check> = {
  charleston: shape({
    round, direction, blindAllowed: bool, mustPassOwn: orNull(seat),
    submitted: perSeat(orNull(shape({ tiles, blind: int(0, 3) }))),
  }),
  charlestonVote: shape({ stop: perSeat(orNull(bool)) }),
  courtesy: shape({ offers: perSeat(orNull(tiles)) }),
  draw: shape({ seat }),
  turn: shape({ seat, after: oneOf('deal', 'draw', 'call'), drawn: orNull(tile) }),
  callWindow: shape({ tile, discarder: seat, eligible: list(seat), responses: perSeat(orNull(claim)) }),
  gameOver: shape({ result }),
};

/** The log is replayed to players as a recap, and the engine reads it back when a hand is won. */
const EVENTS: Record<GameEvent['type'], Check> = {
  dealt: shape({ racks: perSeat(tiles) }),
  submitted: shape({ seat, what: oneOf('pass', 'charlestonVote', 'courtesy') }),
  blindRefused: shape({ seat }),
  charlestonPassed: shape({ round, direction, sent: perSeat(tiles), received: perSeat(tiles), blind: perSeat(int(0, 3)) }),
  charlestonStopped: shape({ by: list(seat) }),
  charlestonContinued: shape({}),
  courtesyPassed: shape({ counts: perSeat(int(0, 3)), sent: perSeat(tiles), received: perSeat(tiles) }),
  drew: shape({ seat, tile, wallCount: count }),
  discarded: shape({ seat, tile }),
  exposed: shape({ seat, exposure }),
  jokerExchanged: shape({ seat, owner: seat, exposureId: count, tile, joker: tile }),
  blankExchanged: shape({ seat, blank: tile, tile }),
  handDead: shape({ seat, dead }),
  challenged: shape({ seat, target: seat, upheld: bool }),
  gameOver: shape({ result }),
};

/** An object with a known `type` and the fields that go with it. */
const typed = (checks: Record<string, Check>): Check => (v) =>
  isObj(v) && typeof v.type === 'string' && Object.hasOwn(checks, v.type) && checks[v.type](v);
const phaseShape = typed(PHASES);
const eventShape = typed(EVENTS);

const gameShape = shape({
  version: oneOf(1),
  seed: str,
  options: shape({ card: isObj, rules: isObj }),
  wall: tiles,
  seats: perSeat(seatState),
  discards: list(discard),
  phase: phaseShape,
  log: (v) => Array.isArray(v) && v.length > 0 && v.every((e, i) => eventShape(e) && (e as Obj).seq === i),
});

const distinct = (values: readonly unknown[]): boolean => new Set(values).size === values.length;

/** Every tile of the set is in exactly one place: the wall, a rack, an exposure or the discard area. */
function tilesAddUp({ wall, seats, discards, options }: GameState): boolean {
  const all = [...wall];
  for (const s of seats) all.push(...s.rack, ...s.exposures.flatMap((e) => e.tiles));
  for (const d of discards) if (d.claimedBy === null) all.push(d.swappedForBlank ?? d.tile);
  const size = TILE_COUNT + options.rules.blanks;
  return all.length === size && distinct(all) && all.every((t) => t < size);
}

/** R5.7: 14 tiles for East before play and for whoever is on turn, else 13. A dead or finished hand may have either. */
function handsAddUp({ seats, phase }: GameState): boolean {
  const beforePlay = phase.type === 'charleston' || phase.type === 'charlestonVote' || phase.type === 'courtesy';
  const holdsExtra = phase.type === 'turn' ? phase.seat : beforePlay ? 0 : null;
  return SEATS.every((s) => {
    const total = seats[s].rack.length + seats[s].exposures.reduce((n, e) => n + e.tiles.length, 0);
    if (phase.type === 'gameOver' || seats[s].dead) return total === 13 || total === 14;
    return total === (s === holdsExtra ? 14 : 13);
  });
}

/** Do the choices waiting in this phase fit the racks and the table? */
function phaseAddsUp({ seats, phase, wall, discards }: GameState): boolean {
  const own = (s: Seat, chosen: readonly TileId[]): boolean => distinct(chosen) && chosen.every((t) => seats[s].rack.includes(t));
  const passed = (s: Seat, chosen: readonly TileId[]): boolean => own(s, chosen) && !chosen.some(isJoker);
  switch (phase.type) {
    case 'charleston': {
      const fits = (s: Seat, p: PassSelection): boolean =>
        passed(s, p.tiles) && p.tiles.length + p.blind === 3 && (p.blind === 0 || phase.blindAllowed);
      return phase.submitted.includes(null) && SEATS.every((s) => !phase.submitted[s] || fits(s, phase.submitted[s]));
    }
    case 'charlestonVote':
      return phase.stop.includes(null);
    case 'courtesy':
      return phase.offers.includes(null) && SEATS.every((s) => !phase.offers[s] || (phase.offers[s].length <= 3 && passed(s, phase.offers[s])));
    case 'draw':
      return !seats[phase.seat].dead && wall.length > 0;
    case 'turn':
      return !seats[phase.seat].dead && (phase.drawn === null || own(phase.seat, [phase.drawn])) &&
        (phase.after !== 'call' || seats[phase.seat].exposures.length > 0);
    case 'callWindow': {
      const { tile: thrown, discarder, eligible, responses } = phase;
      const last = discards.at(-1);
      const fits = (s: Seat, c: Claim): boolean =>
        c.type !== 'expose' ||
        (own(s, c.tiles) && c.tiles.length >= 2 && c.tiles.length <= 5 && c.tiles.length < seats[s].rack.length &&
          c.tiles.every((t) => isJoker(t) || kindOf(t) === kindOf(thrown)));
      return (
        last?.tile === thrown && last.by === discarder && last.claimedBy === null && last.swappedForBlank === null &&
        !isJoker(thrown) && !isBlank(thrown) && distinct(eligible) && !eligible.includes(discarder) &&
        SEATS.every((s) => {
          const answer = responses[s];
          if (answer) return eligible.includes(s) && fits(s, answer);
          return !eligible.includes(s) || !seats[s].dead;
        })
      );
    }
    case 'gameOver':
      return resultAddsUp(phase.result);
  }
}

const resultAddsUp = (r: GameResult): boolean => r.type === 'wall' || r.score.deltas.reduce((a, b) => a + b, 0) === 0;

/** `rules` and `card` are the session's own, already checked: the game must be played with the same. */
export function isGame(v: unknown, rules: HouseRules, card: unknown): v is GameState {
  if (!gameShape(v)) return false;
  const game = v as GameState;
  const sameRules = (Object.keys(rules) as (keyof HouseRules)[]).every((key) => game.options.rules[key] === rules[key]);
  // Saved from one and the same object, so the text is identical too.
  if (!sameRules || JSON.stringify(game.options.card) !== JSON.stringify(card)) return false;
  return (
    distinct(game.seats.flatMap((s) => s.exposures.map((e) => e.id))) &&
    tilesAddUp(game) && handsAddUp(game) && phaseAddsUp(game)
  );
}
