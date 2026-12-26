/**
 * Card <-> share code. A code is `amj1z.<base64url of deflate-raw JSON>`, or `amj1j.` (uncompressed) on browsers
 * without CompressionStream. Built-in streams only: no compression dependency.
 */
import type { Card } from '../../card';
import { href } from '../../shared';
import { parseCardShape } from './shape';
import type { ParsedCard } from './shape';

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

/** The code inside whatever was pasted: a whole link, a code (possibly line-wrapped), or card JSON. */
export function extractCode(input: string): string {
  const trimmed = input.trim();
  if (trimmed.startsWith('{')) return trimmed;
  const marker = trimmed.indexOf('#/import/');
  let code = marker >= 0 ? trimmed.slice(marker + '#/import/'.length) : trimmed;
  // A pasted message may have words around the code.
  const found = /amj1[zj](?:\.|%2E)/i.exec(code);
  if (found) code = code.slice(found.index);
  return code.replace(/\s+(?=[\w-])/g, '').split(/[\s"'<>]/)[0];
}

/** Decode and check anything a player can paste or open. Never throws. The card id is NOT made unique here. */
export async function decodeCard(input: string): Promise<ParsedCard> {
  const bad = (error: string): ParsedCard => ({ ok: false, error });
  if (input.length > MAX_CODE_CHARS) return bad('That is far too big to be a card');
  const code = extractCode(input);
  if (!code) return bad('Nothing to import');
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
    return parseCardShape(JSON.parse(json));
  } catch {
    return bad('The card data is damaged');
  }
}

/** A link that opens the import screen. `pageUrl` is normally `location.href`. */
export const shareUrl = (code: string, pageUrl: string): string =>
  pageUrl.split('#')[0] + href({ name: 'importCard', code });

export const cardFileName = (card: Card): string =>
  `${card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mahjong-card'}.json`;
