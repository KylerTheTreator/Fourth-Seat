/**
 * Extra checks on a saved game, for the parts `loadSavedSession` takes on trust: the choices made so far in the current
 * phase, a finished game's result and dead-hand marks. Junk there would crash the table or leave it stuck.
 */
import { validateCard } from '../card';
import { ALL_KINDS } from '../core';
import type { SavedSession } from '../session/types';

type Check = (v: unknown) => boolean;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const int =
  (min: number, max: number): Check =>
  (v) =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const str: Check = (v) => typeof v === 'string';
const kind: Check = (v) => (ALL_KINDS as readonly unknown[]).includes(v);
const bool: Check = (v) => typeof v === 'boolean';
const orNull =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const list =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const perSeat =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.length === 4 && v.every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    isObj(v) && Object.entries(fields).every(([key, check]) => check(v[key]));

const seat = int(0, 3);
const tile = int(0, 159);
const tiles = list(tile);

const selection = shape({ tiles, blind: int(0, 3) });
const claim: Check = (v) => isObj(v) && (v.type === 'pass' || v.type === 'mahjong' || (v.type === 'expose' && tiles(v.tiles)));

const group: Check = (v) =>
  shape({ kind, size: int(1, 14), jokers: int(0, 14) })(v) && isObj(v) && (v.jokers as number) <= (v.size as number);
const payment = shape({ from: seat, to: seat, amount: num, reasons: list(str) });
const win = shape({
  winner: seat,
  match: shape({ handId: str, section: str, value: num, concealed: bool, groups: list(group), jokers: num }),
  winningTile: orNull(tile),
  selfDrawn: bool,
  discarder: orNull(seat),
  score: shape({ base: num, jokerless: bool, payments: list(payment), deltas: perSeat(num) }),
  racks: perSeat(tiles),
});
const wall = shape({ reason: str, racks: perSeat(tiles) });

function phaseIntact(phase: SavedSession['game']['phase']): boolean {
  switch (phase.type) {
    case 'charleston':
      return perSeat(orNull(selection))(phase.submitted);
    case 'charlestonVote':
      return perSeat(orNull(bool))(phase.stop);
    case 'courtesy':
      return perSeat(orNull(tiles))(phase.offers);
    case 'callWindow':
      return list(seat)(phase.eligible) && perSeat(orNull(claim))(phase.responses);
    case 'gameOver':
      return phase.result.type === 'mahjong' ? win(phase.result) : wall(phase.result);
    default:
      return true;
  }
}

const dead = orNull(shape({ reason: str, exposureId: orNull(num) }));

/** Never throws for a game that has passed `loadSavedSession`. */
export function isIntact({ game }: SavedSession): boolean {
  return (
    // The session checks the card in its settings; the engine plays with the copy inside the game.
    validateCard(game.options.card).ok && phaseIntact(game.phase) && game.seats.every((s) => dead(s.dead))
  );
}
