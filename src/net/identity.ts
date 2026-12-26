/** What this device remembers for online play (amj.net.v1): the player's name and reconnect tokens per room. */
import { STORAGE_KEYS, loadJson, saveJson } from '../shared';
import { cleanName, makeToken, parseRoomCode } from './protocol';

const KEEP_ROOMS = 5;
/** A room older than this is not offered again. */
const RECENT_MS = 6 * 60 * 60 * 1000;

export interface RoomTicket {
  code: string;
  token: string;
  at: number;
}

export interface Identity {
  name: string;
  /** Most recent first. */
  rooms: RoomTicket[];
}

export function loadIdentity(): Identity {
  const stored = loadJson(STORAGE_KEYS.net) as { name?: unknown; rooms?: unknown } | null;
  const rooms = Array.isArray(stored?.rooms) ? (stored.rooms as Partial<RoomTicket>[]) : [];
  return {
    name: cleanName(stored?.name),
    rooms: rooms
      .filter(
        (r): r is RoomTicket =>
          typeof r?.code === 'string' &&
          parseRoomCode(r.code) === r.code &&
          typeof r.token === 'string' &&
          /^[A-Za-z0-9_-]{16,64}$/.test(r.token) &&
          typeof r.at === 'number',
      )
      .slice(0, KEEP_ROOMS),
  };
}

export function saveName(name: string): void {
  saveJson(STORAGE_KEYS.net, { ...loadIdentity(), name: cleanName(name) });
}

/** The token for this room: the same one as last time, so the host gives back the same chair. */
export function tokenFor(code: string, now = Date.now()): string {
  const identity = loadIdentity();
  const token = identity.rooms.find((r) => r.code === code)?.token ?? makeToken();
  const rooms = [{ code, token, at: now }, ...identity.rooms.filter((r) => r.code !== code)].slice(0, KEEP_ROOMS);
  saveJson(STORAGE_KEYS.net, { ...identity, rooms });
  return token;
}

/** The room to offer "Rejoin" for, if any. */
export function recentRoom(now = Date.now()): string | null {
  const [latest] = loadIdentity().rooms;
  return latest && now - latest.at < RECENT_MS ? latest.code : null;
}

export function forgetRoom(code: string): void {
  const identity = loadIdentity();
  saveJson(STORAGE_KEYS.net, { ...identity, rooms: identity.rooms.filter((r) => r.code !== code) });
}
