import { href, parseHash } from '../../shared';

/** A link that opens the app on this room. Uses '#/join/CODE' when the router knows it. */
export function inviteLink(code: string, base = `${location.origin}${location.pathname}`): string {
  const short = `#/join/${code}`;
  return `${base}${parseHash(short).name === 'online' ? short : href({ name: 'online', room: code })}`;
}
