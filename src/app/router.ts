/**
 * Hash routing with mobile-friendly back behaviour. Each history entry remembers how deep in the app it is, so the
 * in-app Back button can use real history (matching the Android back button and iOS swipe) without ever leaving the
 * app, e.g. after opening a shared link.
 */
import { useSyncExternalStore } from 'react';
import { href, parseHash } from '../shared';
import type { Route } from '../shared';

const DEPTH = 'amjDepth';
let depth = 0;

function track(): void {
  const known = (history.state as Record<string, unknown> | null)?.[DEPTH];
  if (typeof known === 'number') {
    depth = known;
  } else {
    depth += 1;
    history.replaceState({ [DEPTH]: depth }, '');
  }
}

/** Call once before rendering. */
export function initRouter(): void {
  depth = -1;
  track();
  window.addEventListener('hashchange', track);
}

const subscribe = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};
const getHash = () => location.hash;

export function useRoute(): Route {
  return parseHash(useSyncExternalStore(subscribe, getHash, getHash));
}

/** Change screen without adding a history entry (so Back skips the current one). */
export function replaceRoute(route: Route): void {
  history.replaceState({ [DEPTH]: depth }, '', href(route));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function goBack(): void {
  if (depth > 0) history.back();
  else replaceRoute({ name: 'home' });
}
