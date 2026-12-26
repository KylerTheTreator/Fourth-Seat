/** Test helpers: build positions by hand, drive games, check invariants. Not shipped. */
import { EXAMPLE_CARD } from '../../card/fixtures';
import { analyzeCard } from '../../card';
import type { Card } from '../../card';
import { SEATS, fullSet, idsOfKind, isBlank, isJoker, kindOf, perSeat, seatsAfter, sortTiles } from '../../core';
import type { PerSeat, Rng, Seat, TileId, TileKind } from '../../core';
import { DEFAULT_RULES, applyAction, createGame, legalActions } from '../index';
import type { Action, EngineErrorCode, Exposure, GameEvent, GameState, HouseRules, LegalAction, TurnPhase } from '../index';

export const kinds = (text: string): TileKind[] => text.split(/\s+/).filter(Boolean) as TileKind[];

export interface Position {
  /** Tiles that matter; the rest of each rack is filled with unrelated single tiles. */
  racks?: Partial<Record<Seat, string>>;
  /** Groups such as '5C 5C J'; the first tile is the claimed one. */
  exposures?: Partial<Record<Seat, string[]>>;
  discards?: string;
  seat?: Seat;
  after?: TurnPhase['after'];
  /** Cut the wall to this many tiles. */
  wall?: number;
  rules?: Partial<HouseRules>;
  card?: Card;
}

/** A game in the turn phase of `seat` (default East, after a draw), with the given tiles. */
export function position(p: Position = {}): GameState {
  const { seat = 0, after = 'draw' } = p;
  const state = createGame({ card: p.card ?? EXAMPLE_CARD, rules: { ...DEFAULT_RULES, ...p.rules } }, 'position');
  const pool = new Set(fullSet(state.options.rules.blanks));
  const take = (kind: TileKind): TileId => {
    const id = idsOfKind(kind).find((t) => pool.has(t));
    if (id === undefined) throw new Error(`no ${kind} left`);
    pool.delete(id);
    return id;
  };
  let nextId = 0;
  const exposures = perSeat((s) =>
    (p.exposures?.[s] ?? []).map((text): Exposure => {
      const tiles = kinds(text).map(take);
      return { id: nextId++, kind: kindOf(tiles[0]), tiles, claimed: tiles[0], from: ((s + 3) % 4) as Seat };
    }),
  );
  const wanted = perSeat((s) => kinds(p.racks?.[s] ?? ''));
  const racks = perSeat((s) => wanted[s].map(take));
  state.discards = kinds(p.discards ?? '').map((k) => ({ tile: take(k), by: 0, claimedBy: null, swappedForBlank: null }));
  const named = new Set(SEATS.flatMap((s) => wanted[s]));
  for (const s of SEATS) {
    const size = (s === seat ? 14 : 13) - exposures[s].reduce((n, e) => n + e.tiles.length, 0);
    if (racks[s].length > size) throw new Error(`seat ${s} has ${racks[s].length} tiles, expected ${size}`);
    for (const t of [...pool].reverse()) {
      if (racks[s].length === size) break;
      const k = kindOf(t);
      if (isJoker(t) || isBlank(t) || k === 'F' || named.has(k) || racks[s].some((r) => kindOf(r) === k)) continue;
      racks[s].push(t);
      pool.delete(t);
    }
    if (racks[s].length !== size) throw new Error('not enough filler tiles');
  }
  state.seats = perSeat((s) => ({ rack: sortTiles(racks[s]), exposures: exposures[s], dead: null }));
  state.wall = [...pool].slice(0, p.wall ?? pool.size);
  state.phase = { type: 'turn', seat, after, drawn: after === 'draw' ? racks[seat][0] : null };
  return state;
}

/** The n-th tile of a kind in a seat's rack. */
export function tileOf(state: GameState, seat: Seat, kind: string, n = 0): TileId {
  const id = state.seats[seat].rack.filter((t) => kindOf(t) === kind)[n];
  if (id === undefined) throw new Error(`seat ${seat} has no ${kind}`);
  return id;
}
export const tilesOf = (state: GameState, seat: Seat, text: string): TileId[] => {
  const seen: Record<string, number> = {};
  return kinds(text).map((k) => tileOf(state, seat, k, (seen[k] = (seen[k] ?? -1) + 1)));
};

/** Apply actions that must all succeed. */
export function play(state: GameState, ...actions: Action[]): GameState {
  for (const a of actions) {
    const r = applyAction(state, a);
    if (!r.ok) throw new Error(`${JSON.stringify(a)} -> ${r.error.code}: ${r.error.message}`);
    state = r.state;
  }
  return state;
}
export function errorOf(state: GameState, action: unknown): EngineErrorCode | null {
  const r = applyAction(state, action as Action);
  return r.ok ? null : r.error.code;
}
export function findLegal<T extends LegalAction['type']>(state: GameState, seat: Seat, type: T): Extract<LegalAction, { type: T }> | undefined {
  return legalActions(state, seat).find((l): l is Extract<LegalAction, { type: T }> => l.type === type);
}
/** Close an open call window with nobody claiming. */
export const nobody = (state: GameState): GameState =>
  play(state, { type: 'closeCallWindow', tile: (state.phase as { tile: TileId }).tile });

// ───────────────────────────── Invariants

export function checkInvariants(state: GameState): void {
  const fail = (why: string): never => {
    throw new Error(`invariant: ${why} (log ${state.log.length}, phase ${JSON.stringify(state.phase)})`);
  };
  const { rules } = state.options;
  const all: TileId[] = [...state.wall];
  for (const s of state.seats) all.push(...s.rack, ...s.exposures.flatMap((e) => e.tiles));
  for (const d of state.discards) {
    if (d.claimedBy !== null) continue;
    all.push(d.swappedForBlank ?? d.tile);
  }
  const size = 152 + rules.blanks;
  if (all.length !== size) fail(`${all.length} tiles`);
  const seen = new Uint8Array(size);
  for (const t of all) {
    if (!(t >= 0 && t < size)) fail('unknown tile');
    if (seen[t]++) fail('duplicate tile');
  }

  const { phase } = state;
  for (const s of SEATS) {
    const { rack, exposures, dead } = state.seats[s];
    const total = rack.length + exposures.reduce((n, e) => n + e.tiles.length, 0);
    const playing = 'seat' in phase && phase.type === 'turn' && phase.seat === s;
    const early = ['charleston', 'charlestonVote', 'courtesy'].includes(phase.type) && s === 0;
    const okay = phase.type === 'gameOver' || dead ? total === 13 || total === 14 : total === (playing || early ? 14 : 13);
    if (!okay) fail(`seat ${s} has ${total} tiles`);
    if (rack.some((t, i) => i > 0 && rack[i - 1] >= t)) fail('rack not sorted');
    if (playing && rack.length === 0) fail('nothing to discard');
    if (dead && 'seat' in phase && phase.seat === s) fail('dead player on turn');
    for (const e of exposures) {
      if (e.tiles.length < 3 || e.tiles.length > 6) fail('exposure size');
      if (!e.tiles.some((t) => !isJoker(t))) fail('exposure without a real tile');
      if (e.tiles.some((t) => !isJoker(t) && kindOf(t) !== e.kind)) fail('mixed exposure');
    }
  }
  const ids = state.seats.flatMap((s) => s.exposures.map((e) => e.id));
  if (new Set(ids).size !== ids.length) fail('exposure ids');
  if (state.log[state.log.length - 1].seq !== state.log.length - 1) fail('event seq');
  if (phase.type === 'callWindow') {
    if (isJoker(phase.tile) || isBlank(phase.tile)) fail('window for a dead tile');
    if (phase.eligible.includes(phase.discarder) || phase.eligible.some((s) => state.seats[s].dead && !phase.responses[s])) fail('eligible');
  }
  if (phase.type === 'gameOver' && phase.result.type === 'mahjong') {
    const { deltas, payments } = phase.result.score;
    if (deltas.reduce((a, b) => a + b, 0) !== 0 || payments.some((p) => p.amount <= 0)) fail('payments');
  }
}

/** Whether legalActions offers this action. Must agree exactly with applyAction. */
export function isOffered(state: GameState, a: Action): boolean {
  if (a.type === 'closeCallWindow') return state.phase.type === 'callWindow' && state.phase.tile === a.tile;
  const legal = <T extends LegalAction['type']>(type: T) => findLegal(state, a.seat, type);
  const from = (tiles: readonly TileId[], allowed: readonly TileId[]): boolean => tiles.every((t) => allowed.includes(t));
  switch (a.type) {
    case 'pass': {
      const l = legal('pass');
      return !!l && from(a.tiles, l.tiles) && a.blind <= l.maxBlind && a.tiles.length + a.blind === 3;
    }
    case 'courtesy': {
      const l = legal('courtesy');
      return !!l && from(a.tiles, l.tiles) && a.tiles.length <= l.max;
    }
    case 'charlestonVote':
    case 'draw':
    case 'mahjong':
      return !!legal(a.type);
    case 'discard':
      return !!legal('discard')?.tiles.includes(a.tile);
    case 'exchangeJoker':
      return !!legal('exchangeJoker')?.options.some((o) => o.tile === a.tile && o.owner === a.owner && o.exposureId === a.exposureId);
    case 'exchangeBlank': {
      const l = legal('exchangeBlank');
      return !!l && l.blanks.includes(a.blank) && l.discards.includes(a.discard);
    }
    case 'challenge':
      return !!legal('challenge')?.targets.includes(a.target);
    case 'claim': {
      const l = legal('claim');
      if (!l) return false;
      if (a.claim.type === 'pass') return true;
      if (a.claim.type === 'mahjong') return l.mahjong !== null;
      const { tiles } = a.claim;
      const { rack } = state.seats[a.seat];
      const option = l.exposures.find((o) => o.size === tiles.length + 1);
      return !!option && tiles.every((t) => rack.includes(t) && (isJoker(t) || kindOf(t) === option.kind));
    }
  }
}

// ───────────────────────────── Hidden information

/** Same position as seen by `viewer`, with everything hidden from it changed at random. */
export function scrambleHidden(state: GameState, viewer: Seat | null, rng: Rng): GameState {
  const hidden = SEATS.filter((s) => s !== viewer);
  const pool = rng.shuffle([...state.wall, ...hidden.flatMap((s) => state.seats[s].rack)]);
  const seats = perSeat((s) => (s === viewer ? state.seats[s] : { ...state.seats[s], rack: sortTiles(pool.splice(0, state.seats[s].rack.length)) }));
  const swap = <T>(values: PerSeat<T | null>, other: T): PerSeat<T | null> =>
    perSeat((s) => (s === viewer || values[s] === null ? values[s] : other));
  let phase = state.phase;
  if (phase.type === 'charleston') phase = { ...phase, submitted: swap(phase.submitted, { tiles: [1, 2, 3], blind: 0 }) };
  else if (phase.type === 'charlestonVote') phase = { ...phase, stop: swap(phase.stop, rng.int(2) === 0) };
  else if (phase.type === 'courtesy') phase = { ...phase, offers: swap(phase.offers, [9]) };
  else if (phase.type === 'turn' && phase.seat !== viewer) phase = { ...phase, drawn: seats[phase.seat].rack[0] ?? null };
  else if (phase.type === 'callWindow') {
    const { eligible, discarder, responses } = phase;
    phase = {
      ...phase,
      eligible: seatsAfter(discarder).filter((s) => (s === viewer ? eligible.includes(s) : rng.int(2) === 0)),
      responses: perSeat((s) => (s === viewer ? responses[s] : rng.int(2) === 0 ? { type: 'mahjong' } : null)),
    };
  }
  return { ...state, seed: 'other', wall: pool, seats, phase };
}

/** Every tile id in an event, found by field name. */
export function tilesInEvent(event: GameEvent): TileId[] {
  const out: TileId[] = [];
  const walk = (value: unknown, isTile: boolean): void => {
    if (typeof value === 'number') {
      if (isTile) out.push(value);
    } else if (Array.isArray(value)) value.forEach((v) => walk(v, isTile));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, ['tile', 'tiles', 'racks', 'sent', 'received', 'joker', 'blank', 'claimed', 'winningTile'].includes(k) && !(k === 'blank' && Array.isArray(v)));
    }
  };
  walk(event, false);
  return out;
}

// ───────────────────────────── Random play

/** Turn one LegalAction description into a concrete random action. */
export function pickFrom(state: GameState, seat: Seat, rng: Rng): Action {
  const legal = legalActions(state, seat);
  const l = legal[rng.int(legal.length)];
  const some = (tiles: readonly TileId[], n: number): TileId[] => rng.shuffle(tiles).slice(0, n);
  switch (l.type) {
    case 'pass': {
      const blind = rng.int(l.maxBlind + 1) as 0 | 1 | 2 | 3;
      return { type: 'pass', seat, tiles: some(l.tiles, 3 - blind), blind };
    }
    case 'charlestonVote':
      return { type: 'charlestonVote', seat, stop: rng.int(5) === 0 };
    case 'courtesy':
      return { type: 'courtesy', seat, tiles: some(l.tiles, rng.int(l.max + 1)) };
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return { type: 'discard', seat, tile: rng.pick(junk(state, seat, rng) ?? l.tiles) };
    case 'exchangeJoker':
      return { type: 'exchangeJoker', seat, ...rng.pick(l.options) };
    case 'exchangeBlank':
      return { type: 'exchangeBlank', seat, blank: rng.pick(l.blanks), discard: rng.pick(l.discards) };
    case 'mahjong':
      // A false call (strict mode) is legal but ends that hand, so only try it now and then.
      if (l.matches.length > 0 || rng.int(40) === 0) return { type: 'mahjong', seat };
      return { type: 'discard', seat, tile: rng.pick(state.seats[seat].rack) };
    case 'challenge':
      return { type: 'challenge', seat, target: rng.pick(l.targets) };
    case 'claim': {
      if (l.mahjong && l.mahjong.length > 0 && rng.int(10) > 0) return { type: 'claim', seat, claim: { type: 'mahjong' } };
      if (l.mahjong && rng.int(60) === 0) return { type: 'claim', seat, claim: { type: 'mahjong' } };
      const options = l.exposures.filter((o) => o.fitsCard || rng.int(15) === 0);
      if (options.length === 0 || rng.int(3) === 0) return { type: 'claim', seat, claim: { type: 'pass' } };
      const { tiles } = rng.pick(options);
      return { type: 'claim', seat, claim: { type: 'expose', tiles } };
    }
  }
}

/** Now and then discard sensibly, so that some games are won. */
function junk(state: GameState, seat: Seat, rng: Rng): TileId[] | null {
  if (rng.int(5) === 0) return null;
  const { rack, exposures } = state.seats[seat];
  const groups = exposures.map((e) => ({ kind: e.kind, size: e.tiles.length as 3, jokers: e.tiles.filter(isJoker).length }));
  const [best] = analyzeCard(state.options.card, rack.filter((t) => !isBlank(t)).map(kindOf), groups, [], { limit: 1, possibleOnly: true });
  const spare = rack.filter((t) => best?.spare.includes(kindOf(t)));
  return spare.length > 0 ? spare : null;
}

/** An arbitrary, mostly illegal action, to compare applyAction with legalActions. */
export function randomAction(state: GameState, rng: Rng): Action {
  const seat = 'seat' in state.phase && rng.int(3) > 0 ? state.phase.seat : rng.pick(SEATS);
  const { rack } = state.seats[seat];
  const tile = (): TileId => (rack.length > 0 && rng.int(6) > 0 ? rng.pick(rack) : rng.int(156));
  const tiles = (n: number): TileId[] => [...new Set(Array.from({ length: n }, tile))];
  const exposed = SEATS.flatMap((owner) => state.seats[owner].exposures.map((e) => ({ owner, e })));
  switch (rng.int(10)) {
    case 0:
      return { type: 'pass', seat, tiles: tiles(rng.int(5)), blind: rng.int(4) as 0 };
    case 1:
      return { type: 'courtesy', seat, tiles: tiles(rng.int(5)) };
    case 2:
      return rng.int(2) ? { type: 'draw', seat } : { type: 'charlestonVote', seat, stop: true };
    case 3:
      return { type: 'discard', seat, tile: tile() };
    case 4:
    case 5: {
      if (exposed.length === 0) return { type: 'exchangeJoker', seat, tile: tile(), owner: 0, exposureId: 0 };
      const { owner, e } = rng.pick(exposed);
      const match = rack.find((t) => kindOf(t) === e.kind);
      return { type: 'exchangeJoker', seat, tile: match ?? tile(), owner, exposureId: e.id };
    }
    case 6:
      return {
        type: 'exchangeBlank', seat, blank: rack.find(isBlank) ?? tile(),
        discard: state.discards.length > 0 ? rng.pick(state.discards).tile : tile(),
      };
    case 7:
      return rng.int(2) ? { type: 'mahjong', seat } : { type: 'challenge', seat, target: rng.pick(SEATS) };
    default: {
      const { phase } = state;
      const usable = phase.type === 'callWindow' ? rack.filter((t) => isJoker(t) || kindOf(t) === kindOf(phase.tile)) : [];
      const pick = rng.int(4);
      if (pick === 0) return { type: 'claim', seat, claim: { type: 'mahjong' } };
      if (pick === 1) return { type: 'claim', seat, claim: { type: 'pass' } };
      return { type: 'claim', seat, claim: { type: 'expose', tiles: pick === 2 ? tiles(3) : rng.shuffle(usable).slice(0, 2 + rng.int(5)) } };
    }
  }
}

/** Swap tiles with the wall and other racks so that `seat` holds these kinds (as far as they are available). */
export function rigRack(state: GameState, seat: Seat, wanted: readonly TileKind[]): void {
  const mine = state.seats[seat].rack;
  const want = wanted.slice(0, mine.length);
  const places: TileId[][] = [state.wall, ...seatsAfter(seat).map((s) => state.seats[s].rack)];
  const fixed = new Set<number>();
  for (const kind of want) {
    const at = mine.findIndex((t, i) => !fixed.has(i) && kindOf(t) === kind);
    if (at >= 0) {
      fixed.add(at);
      continue;
    }
    const place = places.find((p) => p.some((t) => kindOf(t) === kind));
    const slot = mine.findIndex((t, i) => !fixed.has(i) && !want.includes(kindOf(t)));
    if (!place || slot < 0) continue;
    const from = place.findIndex((t) => kindOf(t) === kind);
    [mine[slot], place[from]] = [place[from], mine[slot]];
    fixed.add(slot);
  }
  for (const s of state.seats) s.rack = sortTiles(s.rack);
}

/** Move wall tiles to the discard area, to reach the end game sooner. */
export function burnWall(state: GameState, count: number): void {
  for (const tile of state.wall.splice(0, count)) state.discards.push({ tile, by: 0, claimedBy: null, swappedForBlank: null });
}
