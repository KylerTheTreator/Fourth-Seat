/** Hash routes. Owner: App team. Build links with `href`, and never hard-code '#/...' strings elsewhere. */

export type Route =
  | { name: 'home' }
  /** New-game setup: against bots, or `mode: 'party'` for pass-and-play. */
  | { name: 'newGame'; mode?: 'party' }
  /** The current game. */
  | { name: 'table' }
  | { name: 'cards' }
  /** Edit a library card; cardId 'new' starts an empty one. */
  | { name: 'cardEditor'; cardId: string }
  /** Shared card link; `code` is the compressed card. */
  | { name: 'importCard'; code: string }
  | { name: 'tutorial'; lessonId?: string }
  | { name: 'settings' }
  /** Results history. */
  | { name: 'stats' }
  /** Going over a finished game; `id` as in its record (features/review). */
  | { name: 'review'; id: string }
  /** Rules reference. */
  | { name: 'rules' }
  /** Online lobby; `room` when following an invitation link ('#/join/CODE' is accepted too). */
  | { name: 'online'; room?: string };

/** '#/cards/edit/user%3Aabc' and so on. */
export function href(route: Route): string {
  const e = encodeURIComponent;
  switch (route.name) {
    case 'home':
      return '#/';
    case 'newGame':
      return route.mode === 'party' ? '#/new/party' : '#/new';
    case 'table':
      return '#/table';
    case 'cards':
      return '#/cards';
    case 'cardEditor':
      return `#/cards/edit/${e(route.cardId)}`;
    case 'importCard':
      return `#/import/${e(route.code)}`;
    case 'tutorial':
      return route.lessonId ? `#/learn/${e(route.lessonId)}` : '#/learn';
    case 'settings':
      return '#/settings';
    case 'stats':
      return '#/stats';
    case 'review':
      return `#/review/${e(route.id)}`;
    case 'rules':
      return '#/rules';
    case 'online':
      return route.room ? `#/online/${e(route.room)}` : '#/online';
  }
}

/** Parse location.hash. Unknown or malformed hashes go home. */
export function parseHash(hash: string): Route {
  let parts: string[];
  try {
    parts = hash.replace(/^#?\/?/, '').split('/').map(decodeURIComponent);
  } catch {
    return { name: 'home' };
  }
  const [page, arg, arg2] = parts;
  switch (page) {
    case 'new':
      return arg === 'party' ? { name: 'newGame', mode: 'party' } : { name: 'newGame' };
    case 'table':
      return { name: 'table' };
    case 'cards':
      return arg === 'edit' && arg2 ? { name: 'cardEditor', cardId: arg2 } : { name: 'cards' };
    case 'import':
      return arg ? { name: 'importCard', code: arg } : { name: 'cards' };
    case 'learn':
      return arg ? { name: 'tutorial', lessonId: arg } : { name: 'tutorial' };
    case 'settings':
      return { name: 'settings' };
    case 'stats':
      return { name: 'stats' };
    case 'review':
      return arg ? { name: 'review', id: arg } : { name: 'stats' };
    case 'rules':
      return { name: 'rules' };
    case 'join':
    case 'online':
      return arg ? { name: 'online', room: arg } : { name: 'online' };
    default:
      return { name: 'home' };
  }
}

export function navigate(route: Route): void {
  location.hash = href(route);
}
