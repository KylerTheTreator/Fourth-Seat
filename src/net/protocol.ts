/** Parsing of everything that arrives from a peer, and the small shared formats (room codes, names). */
import { validateCard } from '../card';
import { kindOf } from '../core';
import type { SeatAction, SeatView } from '../engine/types';
import type { PlayerIndex, TableSnapshot, TableUpdate } from '../session/types';
import type { GuestMessage, HostMessage, LobbyState, RejectReason } from './types';

// ───────────────────────────── Timing

export const PING_MS = 4_000;
/** Silence after which the other side counts as gone. */
export const SILENCE_MS = 13_000;
/** How long after a drop a bot takes over the chair. */
export const COVER_AFTER_MS = 20_000;
/** A connected guest who owes a move and does nothing this long has that one move made by a bot. */
export const IDLE_MOVE_MS = 180_000;
/** How long a guest keeps trying to get back before giving up on the host. */
export const REJOIN_FOR_MS = 75_000;

// ───────────────────────────── Room codes, names, tokens

/** Consonants only (no I, L, O, or accidental words). */
export const CODE_ALPHABET = 'BCDFGHJKMNPQRSTVWXZ';
export const CODE_LENGTH = 5;
export const NAME_LIMIT = 16;

/** `random` returns integers in [0, max). */
export function makeRoomCode(random: (max: number) => number = cryptoInt): string {
  return Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join('');
}

/** A typed or linked code, tidied; null if it cannot be one. */
export function parseRoomCode(input: string): string | null {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}

export function cryptoInt(max: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}

export const makeToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

/** No control or text-direction characters, bounded length; '' if nothing is left. */
export function cleanName(input: unknown): string {
  if (typeof input !== 'string') return '';
  const tidy = input
    .slice(0, 200)
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // By code point, so an emoji is never cut in half.
  return [...tidy].slice(0, NAME_LIMIT).join('').trim();
}

// ───────────────────────────── Guest messages (parsed by the host)

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isPlayer = (v: unknown): v is PlayerIndex => isInt(v, 0, 3);
const isTile = (v: unknown): v is number => isInt(v, 0, 159);
const tileList = (v: unknown, max: number): number[] | null =>
  Array.isArray(v) && v.length <= max && v.every(isTile) && new Set(v).size === v.length ? [...v] : null;

/**
 * A clean copy of an action a guest may send, or null. Extra fields are dropped. This checks the shape only:
 * `isOffered` checks it against what the player may do, and the engine checks the rules.
 */
export function parseAction(v: unknown): SeatAction | null {
  if (!isObj(v) || !isPlayer(v.seat)) return null;
  const seat = v.seat;
  switch (v.type) {
    case 'pass': {
      const tiles = tileList(v.tiles, 3);
      const { blind } = v;
      return tiles && isInt(blind, 0, 3) ? { type: 'pass', seat, tiles, blind: blind as 0 | 1 | 2 | 3 } : null;
    }
    case 'charlestonVote':
      return typeof v.stop === 'boolean' ? { type: 'charlestonVote', seat, stop: v.stop } : null;
    case 'courtesy': {
      const tiles = tileList(v.tiles, 3);
      return tiles ? { type: 'courtesy', seat, tiles } : null;
    }
    case 'draw':
      return { type: 'draw', seat };
    case 'discard':
      return isTile(v.tile) ? { type: 'discard', seat, tile: v.tile } : null;
    case 'exchangeJoker':
      return isTile(v.tile) && isPlayer(v.owner) && isInt(v.exposureId, 0, 1_000_000)
        ? { type: 'exchangeJoker', seat, tile: v.tile, owner: v.owner, exposureId: v.exposureId }
        : null;
    case 'exchangeBlank':
      return isTile(v.blank) && isTile(v.discard) ? { type: 'exchangeBlank', seat, blank: v.blank, discard: v.discard } : null;
    case 'mahjong':
      return { type: 'mahjong', seat };
    case 'claim': {
      const claim = v.claim;
      if (!isObj(claim)) return null;
      if (claim.type === 'pass' || claim.type === 'mahjong') return { type: 'claim', seat, claim: { type: claim.type } };
      const tiles = claim.type === 'expose' ? tileList(claim.tiles, 5) : null;
      return tiles ? { type: 'claim', seat, claim: { type: 'expose', tiles } } : null;
    }
    case 'challenge':
      return isPlayer(v.target) ? { type: 'challenge', seat, target: v.target } : null;
    default:
      // Including 'closeCallWindow', which is the host's alone.
      return null;
  }
}

export function parseGuestMessage(v: unknown): GuestMessage | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'hello': {
      const { protocol, token } = v;
      if (!isInt(protocol, 0, 1_000_000) || typeof token !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
      return { type: 'hello', protocol, token, name: cleanName(v.name) };
    }
    case 'seat':
      return isPlayer(v.player) ? { type: 'seat', player: v.player } : null;
    case 'action': {
      const action = parseAction(v.action);
      return action && isInt(v.requestId, 1, Number.MAX_SAFE_INTEGER)
        ? { type: 'action', requestId: v.requestId, action }
        : null;
    }
    case 'startCall':
    case 'cancelCall':
    case 'resync':
    case 'ping':
    case 'leave':
      return { type: v.type };
    default:
      return null;
  }
}

/** true if `action` is one of the choices in `view.legal`. */
export function isOffered(view: SeatView, action: SeatAction): boolean {
  if (action.seat !== view.seat) return false;
  const inAll = (tiles: number[], from: number[]) => tiles.every((t) => from.includes(t));
  return view.legal.some((legal) => {
    if (legal.type !== action.type) return false;
    switch (action.type) {
      case 'pass':
        return (
          legal.type === 'pass' &&
          action.blind <= legal.maxBlind &&
          action.tiles.length + action.blind === 3 &&
          inAll(action.tiles, legal.tiles)
        );
      case 'courtesy':
        return legal.type === 'courtesy' && action.tiles.length <= legal.max && inAll(action.tiles, legal.tiles);
      case 'discard':
        return legal.type === 'discard' && legal.tiles.includes(action.tile);
      case 'exchangeJoker':
        return (
          legal.type === 'exchangeJoker' &&
          legal.options.some(
            (o) => o.tile === action.tile && o.owner === action.owner && o.exposureId === action.exposureId,
          )
        );
      case 'exchangeBlank':
        return legal.type === 'exchangeBlank' && legal.blanks.includes(action.blank) && legal.discards.includes(action.discard);
      case 'challenge':
        return legal.type === 'challenge' && legal.targets.includes(action.target);
      case 'claim': {
        if (legal.type !== 'claim') return false;
        const { claim } = action;
        if (claim.type === 'pass') return true;
        if (claim.type === 'mahjong') return legal.mahjong !== null;
        return (
          inAll(claim.tiles, view.rack) &&
          legal.exposures.some(
            (o) => claim.tiles.length === o.size - 1 && claim.tiles.every((t) => [o.kind, 'J'].includes(kindOf(t))),
          )
        );
      }
      default:
        return true;
    }
  });
}

// ───────────────────────────── Host messages (parsed by a guest)

const REJECT_REASONS: readonly RejectReason[] = ['full', 'version', 'started', 'removed', 'replaced'];

function parseLobby(v: unknown): LobbyState | null {
  if (!isObj(v) || typeof v.roomCode !== 'string' || !Array.isArray(v.players) || v.players.length !== 4) return null;
  const players = v.players.map((p: unknown) =>
    isObj(p) && isPlayer(p.index) && ['human', 'bot', 'remote', 'open'].includes(p.kind as string)
      ? {
          index: p.index,
          name: cleanName(p.name),
          kind: p.kind as LobbyState['players'][number]['kind'],
          connected: p.connected === true,
        }
      : null,
  );
  if (players.some((p) => p === null)) return null;
  const difficulty = v.botDifficulty;
  return {
    roomCode: v.roomCode.slice(0, CODE_LENGTH),
    players: players as LobbyState['players'],
    botDifficulty: difficulty === 'beginner' || difficulty === 'expert' ? difficulty : 'intermediate',
    cardName: typeof v.cardName === 'string' ? v.cardName.slice(0, 80) : '',
    started: v.started === true,
  };
}

const PHASES: readonly unknown[] = ['charleston', 'charlestonVote', 'courtesy', 'draw', 'turn', 'callWindow', 'gameOver'];
/** More finished games than one sitting has. */
const MAX_HISTORY = 1_000;

/** The parts of a table that are drawn as they come: a made-up count must not make this device draw millions of tiles. */
function isTable(v: unknown): boolean {
  return (
    isObj(v) &&
    isObj(v.phase) && PHASES.includes(v.phase.type) &&
    isInt(v.wallCount, 0, 160) &&
    Array.isArray(v.discards) && v.discards.length <= 160 && v.discards.every((d) => isObj(d) && isTile(d.tile)) &&
    Array.isArray(v.seats) && v.seats.length === 4 &&
    v.seats.every(
      (s) =>
        isObj(s) && isInt(s.rackCount, 0, 14) && Array.isArray(s.exposures) && s.exposures.length <= 4 &&
        s.exposures.every((e) => isObj(e) && Array.isArray(e.tiles) && e.tiles.length <= 6 && e.tiles.every(isTile)),
    )
  );
}

/** Enough checking that a garbled update cannot crash the table. The card, if sent, is validated in full. */
function parseUpdate(v: unknown): TableUpdate | null {
  if (!isObj(v) || !Array.isArray(v.events) || !v.events.every(isObj) || !isObj(v.snapshot)) return null;
  const s = v.snapshot;
  const view = s.view;
  if (
    !isTable(s.table) ||
    !(view === null || (isObj(view) && isTable(view) && Array.isArray(view.rack) && view.rack.length <= 14 && view.rack.every(isTile) && Array.isArray(view.legal))) ||
    !Array.isArray(s.players) ||
    s.players.length !== 4 ||
    !s.players.every(isObj) ||
    !Array.isArray(s.playerAtSeat) ||
    s.playerAtSeat.length !== 4 ||
    !s.playerAtSeat.every(isPlayer) ||
    !Array.isArray(s.history) ||
    s.history.length > MAX_HISTORY ||
    !s.history.every((r) => isObj(r) && Array.isArray(r.deltas) && r.deltas.length === 4 && r.deltas.every(Number.isFinite))
  ) {
    return null;
  }
  // Names are the host's to choose, and are shown and kept in the stats here.
  const players = s.players.map((p) => ({ ...(p as object), name: cleanName((p as Record<string, unknown>).name) }));
  const snapshot = { ...s, players } as unknown as TableSnapshot;
  if (s.card === undefined) return { ...(v as unknown as TableUpdate), snapshot };
  const checked = validateCard(s.card);
  return checked.ok ? { ...(v as unknown as TableUpdate), snapshot: { ...snapshot, card: checked.card } } : null;
}

export function parseHostMessage(v: unknown): HostMessage | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'welcome':
      return isInt(v.protocol, 0, 1_000_000) && isPlayer(v.player)
        ? { type: 'welcome', protocol: v.protocol, player: v.player }
        : null;
    case 'rejected':
      return REJECT_REASONS.includes(v.reason as RejectReason)
        ? { type: 'rejected', reason: v.reason as RejectReason }
        : null;
    case 'lobby': {
      const lobby = parseLobby(v.lobby);
      return lobby && { type: 'lobby', lobby };
    }
    case 'update': {
      const update = parseUpdate(v.update);
      const remaining = v.timerRemainingMs;
      return update && isInt(v.seq, 1, Number.MAX_SAFE_INTEGER)
        ? {
            type: 'update',
            seq: v.seq,
            full: v.full === true,
            update,
            timerRemainingMs: typeof remaining === 'number' && Number.isFinite(remaining) ? remaining : null,
          }
        : null;
    }
    case 'actionResult': {
      const result = v.result;
      if (!isObj(result) || !isInt(v.requestId, 1, Number.MAX_SAFE_INTEGER)) return null;
      return {
        type: 'actionResult',
        requestId: v.requestId,
        result: result.ok === true ? { ok: true } : { ok: false, message: String(result.message).slice(0, 200) },
      };
    }
    case 'playedFor':
      return isPlayer(v.player) ? { type: 'playedFor', player: v.player } : null;
    case 'pong':
    case 'closed':
      return { type: v.type };
    default:
      return null;
  }
}
