/** Hand-made seat views for unit tests (not exported from index.ts). */
import { EXAMPLE_CARD } from '../../card/fixtures';
import type { Card } from '../../card/types';
import { SEATS, createRng, idsOfKind, isJoker, kindOf, perSeat, sortTiles } from '../../core';
import type { Seat, TileId, TileKind } from '../../core';
import { DEFAULT_RULES } from '../../engine';
import type { DiscardRecord, Exposure, HouseRules, LegalAction, PhaseView, SeatAction, SeatView } from '../../engine/types';
import { chooseBotAction } from '../index';
import type { BotDifficulty } from '../types';

export const DIFFICULTIES: readonly BotDifficulty[] = ['beginner', 'intermediate', 'expert'];

/** '2B 2B J N' -> kinds. */
export const tiles = (text: string): TileKind[] => (text.trim() === '' ? [] : (text.trim().split(/\s+/) as TileKind[]));

export interface Setup {
  /** Own rack, e.g. '2B 2B J'. */
  rack: string;
  seat?: Seat;
  /** Exposures per seat, one string per group; the first tile that is not a joker names the group. */
  exposures?: Partial<Record<Seat, string[]>>;
  /** Tiles lying on the table, oldest first, as [seat, kind]. */
  discards?: [Seat, TileKind][];
  wallCount?: number;
  dead?: Seat[];
  rules?: Partial<HouseRules>;
}

export interface Built {
  view: SeatView;
  /** Physical ids of the own rack tiles of a kind. */
  own(kind: TileKind): TileId[];
}

/** Everything but the phase and the legal actions. Throws if a kind is used more often than it exists. */
export function table(setup: Setup, phase: PhaseView, legal: (rack: TileId[], view: SeatView) => LegalAction[]): Built {
  const used = new Map<TileKind, number>();
  const take = (kind: TileKind): TileId => {
    const n = used.get(kind) ?? 0;
    used.set(kind, n + 1);
    const id = idsOfKind(kind)[n];
    if (id === undefined) throw new Error(`Too many ${kind}`);
    return id;
  };
  const seat = setup.seat ?? 0;
  const rack = sortTiles(tiles(setup.rack).map(take));
  let exposureId = 0;
  const exposuresOf = (s: Seat): Exposure[] =>
    (setup.exposures?.[s] ?? []).map((text) => {
      const group = tiles(text).map(take);
      const natural = group.find((t) => !isJoker(t))!;
      return { id: exposureId++, kind: kindOf(natural), tiles: group, claimed: natural, from: ((s + 1) % 4) as Seat };
    });
  const view: SeatView = {
    cardId: EXAMPLE_CARD.id,
    rules: { ...DEFAULT_RULES, ...setup.rules },
    phase,
    seats: perSeat((s) => {
      const exposures = exposuresOf(s);
      const shown = exposures.reduce((n, e) => n + e.tiles.length, 0);
      return {
        rackCount: s === seat ? rack.length : 13 - shown,
        exposures,
        dead: setup.dead?.includes(s) ? { reason: 'exposures', exposureId: null } : null,
      };
    }),
    discards: (setup.discards ?? []).map(([by, kind]): DiscardRecord => ({ tile: take(kind), by, claimedBy: null, swappedForBlank: null })),
    wallCount: setup.wallCount ?? 80,
    eventCount: 20,
    seat,
    rack,
    legal: [],
  };
  view.legal = legal(rack, view);
  return { view, own: (kind) => rack.filter((t) => kindOf(t) === kind) };
}

/** Own turn with 14 tiles. Joker exchanges are offered as the engine would. */
export function turnView(setup: Setup, extra: LegalAction[] = []): Built {
  const seat = setup.seat ?? 0;
  return table(setup, { type: 'turn', seat, after: 'draw', drawn: null }, (rack, view) => {
    const options = SEATS.flatMap((owner) =>
      view.seats[owner].exposures
        .filter((e) => e.tiles.some(isJoker))
        .flatMap((e) => rack.filter((t) => kindOf(t) === e.kind).map((tile) => ({ tile, owner, exposureId: e.id }))),
    );
    return [{ type: 'discard', tiles: rack }, ...(options.length > 0 ? [{ type: 'exchangeJoker' as const, options }] : []), ...extra];
  });
}

/** Another seat has just discarded `kind`; `sizes` are the exposures on offer. */
export function claimView(setup: Setup, discarder: Seat, kind: TileKind, sizes: (3 | 4 | 5 | 6)[], fitsCard = true): Built {
  const all = { ...setup, discards: [...(setup.discards ?? []), [discarder, kind] as [Seat, TileKind]] };
  const built = table(all, { type: 'callWindow', tile: 0, discarder, mine: null }, (rack) => {
    const helpers = [...rack.filter((t) => kindOf(t) === kind), ...rack.filter(isJoker)];
    return [
      {
        type: 'claim',
        mahjong: null,
        exposures: sizes.map((size) => {
          const group = helpers.slice(0, size - 1);
          return { kind, size, tiles: group, jokers: group.filter(isJoker).length, fitsCard };
        }),
      },
    ];
  });
  built.view.phase = { type: 'callWindow', tile: built.view.discards.at(-1)!.tile, discarder, mine: null };
  return built;
}

export function passView(setup: Setup, maxBlind: 0 | 3 = 0): Built {
  const direction = maxBlind > 0 ? 'left' : 'right';
  const phase: PhaseView = {
    type: 'charleston', round: 1, direction, blindAllowed: maxBlind > 0, mustPassOwn: null, ready: perSeat(() => false), mine: null,
  };
  return table({ wallCount: 99, ...setup }, phase, (rack) => [{ type: 'pass', tiles: rack.filter((t) => !isJoker(t)), maxBlind }]);
}

/** The classic bots: what the judge and its advice are built on. */
export const decide = (view: SeatView, difficulty: BotDifficulty, seed = 'test', card: Card = EXAMPLE_CARD, temper?: string): SeatAction =>
  chooseBotAction({ view, card, difficulty, rng: createRng(seed), temper, style: 'classic' });

/** Does the view offer this action? The bot's side of the contract, checked in every test. */
export function isOffered(view: SeatView, action: SeatAction): boolean {
  if (action.seat !== view.seat) return false;
  const inRack = (ids: readonly TileId[]): boolean => new Set(ids).size === ids.length && ids.every((t) => view.rack.includes(t));
  return view.legal.some((l) => {
    if (l.type !== action.type) return false;
    switch (action.type) {
      case 'pass':
        return l.type === 'pass' && action.tiles.length + action.blind === 3 && action.blind <= l.maxBlind &&
          inRack(action.tiles) && action.tiles.every((t) => l.tiles.includes(t));
      case 'courtesy':
        return l.type === 'courtesy' && action.tiles.length <= l.max && inRack(action.tiles) && action.tiles.every((t) => l.tiles.includes(t));
      case 'discard':
        return l.type === 'discard' && l.tiles.includes(action.tile);
      case 'exchangeJoker':
        return l.type === 'exchangeJoker' &&
          l.options.some((o) => o.tile === action.tile && o.owner === action.owner && o.exposureId === action.exposureId);
      case 'exchangeBlank':
        return l.type === 'exchangeBlank' && l.blanks.includes(action.blank) && l.discards.includes(action.discard);
      case 'mahjong':
        return l.type === 'mahjong' && l.matches.length > 0;
      case 'challenge':
        return l.type === 'challenge' && l.targets.includes(action.target);
      case 'claim': {
        if (l.type !== 'claim') return false;
        const { claim } = action;
        if (claim.type === 'pass') return true;
        if (claim.type === 'mahjong') return l.mahjong !== null && l.mahjong.length > 0;
        return l.exposures.some((o) => o.fitsCard && o.size === claim.tiles.length + 1) && inRack(claim.tiles);
      }
      default:
        return true;
    }
  });
}
