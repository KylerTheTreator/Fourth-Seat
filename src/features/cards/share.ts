/**
 * Card <-> share code. A code is `amj1z.<base64url of deflate-raw JSON>`, or `amj1j.` (uncompressed) on browsers
 * without CompressionStream. Built-in streams only: no compression dependency. Reading also takes card JSON and plain
 * card text (cardText.ts), so one box and one file button accept everything.
 */
import { CARD_SCHEMA_VERSION } from '../../card';
import type { Card } from '../../card';
import { href } from '../../shared';
import { MAX_TEXT_CHARS, parseCardText } from './cardText';
import type { TextProblem } from './cardText';
import { NEWER_VERSION, parseCardShape } from './shape';
import { isTooComplex } from './validation';

const PACKED = 'amj1z.';
const PLAIN = 'amj1j.';
/** Far above any real card; stops junk and decompression bombs. */
export const MAX_CODE_CHARS = 400_000;
export const MAX_JSON_BYTES = 1_000_000;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** Run bytes through a (de)compressor, giving up beyond `limit` bytes of output. */
async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array> {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new RangeError('too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export async function encodeCard(card: Card): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(card));
  if (typeof CompressionStream === 'undefined') return PLAIN + toBase64Url(json);
  return PACKED + toBase64Url(await pipe(json, new CompressionStream('deflate-raw'), MAX_JSON_BYTES));
}

/**
 * The code inside whatever was pasted: a whole link, a code, or card JSON. `wrapped`: the code may go on over line
 * breaks (some mail programs cut long lines); otherwise what follows a space is the sender's own words.
 */
export function extractCode(input: string, wrapped = true): string {
  const trimmed = input.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const marker = trimmed.indexOf('#/import/');
  let code = marker >= 0 ? trimmed.slice(marker + '#/import/'.length) : trimmed;
  // A pasted message may have words around the code.
  const found = /amj1[zj](?:\.|%2E)/i.exec(code);
  if (found) code = code.slice(found.index);
  if (wrapped) {
    // Join lines while they look like more code. Split, not replaced: that stays fast on a very long run of spaces.
    const [first, ...rest] = code.split(/\s+/);
    const end = rest.findIndex((part) => !/^[\w-]/.test(part));
    code = first + (end < 0 ? rest : rest.slice(0, end)).join('');
  }
  return code.split(/[\s"'<>]/)[0];
}

/** `problems`: lines of card text that could not be used. */
export type DecodedCard = { ok: true; card: Card; problems: TextProblem[] } | { ok: false; error: string };

const isCode = (text: string) => /amj1[zj](?:\.|%2E)|#\/import\//i.test(text);

function decodeText(input: string): DecodedCard {
  if (input.length > MAX_TEXT_CHARS) return { ok: false, error: 'That is far too big to be a card' };
  const { name, author, description, sections, hands, problems } = parseCardText(input);
  if (hands.length === 0) {
    const first = problems[0];
    return {
      ok: false,
      error: first ? `No hands found. Line ${first.line}: ${first.message}` : 'That is not a card link, code or card text',
    };
  }
  const card: Card = { schemaVersion: CARD_SCHEMA_VERSION, id: 'user:text', name: name || 'Imported card', sections, hands };
  if (author) card.author = author;
  if (description) card.description = description;
  return { ok: true, card, problems };
}

/** Decode and check anything a player can paste or open. Never throws. The card id is NOT made unique here. */
export async function decodeCard(input: string): Promise<DecodedCard> {
  const decoded = await decode(input);
  if (decoded.ok && isTooComplex(decoded.card)) {
    return { ok: false, error: 'This card has too many hands with a lot of "any" choices' };
  }
  return decoded;
}

async function decode(input: string): Promise<DecodedCard> {
  const bad = (error: string): DecodedCard => ({ ok: false, error });
  if (input.length > MAX_CODE_CHARS) return bad('That is far too big to be a card');
  if (!input.trim()) return bad('Nothing to import');
  if (input.trim().startsWith('{')) return decodeCode(input.trim());
  if (!isCode(input)) return decodeText(input);
  const first = await decodeCode(extractCode(input, false));
  return first.ok || !/\s/.test(input.trim()) ? first : decodeCode(extractCode(input));
}

const DAMAGED = 'This card file is damaged or was not made by Fourth Seat.';

async function decodeCode(code: string): Promise<DecodedCard> {
  const bad = (error: string): DecodedCard => ({ ok: false, error });
  let json = code;
  if (!code.startsWith('{')) {
    const packed = code.startsWith(PACKED);
    if (!packed && !code.startsWith(PLAIN)) return bad('That is not a card link or code');
    if (packed && typeof DecompressionStream === 'undefined') {
      return bad('This browser is too old to open card links. Ask for the .json file instead.');
    }
    try {
      let bytes: Uint8Array = fromBase64Url(code.slice(PACKED.length));
      if (packed) bytes = await pipe(bytes as Uint8Array<ArrayBuffer>, new DecompressionStream('deflate-raw'), MAX_JSON_BYTES);
      json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return bad('The code is damaged or incomplete. Copy all of it and try again.');
    }
  }
  try {
    const parsed = parseCardShape(JSON.parse(json));
    if (parsed.ok) return { ...parsed, problems: [] };
    if (parsed.error === NEWER_VERSION) return parsed;
    console.warn('Card not read:', parsed.error);
    return bad(DAMAGED);
  } catch {
    return bad(DAMAGED);
  }
}

/** A link that opens the import screen. `pageUrl` is normally `location.href`. */
export const shareUrl = (code: string, pageUrl: string): string =>
  pageUrl.split('#')[0] + href({ name: 'importCard', code });

export const cardFileName = (card: Card, extension: 'json' | 'txt' = 'json'): string =>
  `${card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mahjong-card'}.${extension}`;
