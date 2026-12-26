/** Public API of the session layer.  Owner: Session team. */
import { notImplemented } from '../core';
import type { GameSession, SavedSession, SessionConfig, SessionDeps } from './types';

export * from './types';

/** Create a session; call `start()` after subscribing. */
export function createSession(_config: SessionConfig, _deps?: SessionDeps): GameSession {
  return notImplemented('Session', 'createSession');
}

/** Rebuild a session from `save()` output; call `start()` to continue. */
export function restoreSession(_saved: SavedSession, _deps?: SessionDeps): GameSession {
  return notImplemented('Session', 'restoreSession');
}

/** The saved local game, or null if there is none or it is unreadable or outdated. */
export function loadSavedSession(): SavedSession | null {
  return null; // TODO(Session)
}
export function clearSavedSession(): void {
  // TODO(Session)
}
