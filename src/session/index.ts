/** Public API of the session layer.  Owner: Session team. */
import { LocalSession } from './localSession';
import { parseSavedSession } from './persistence';
import type { GameSession, SavedSession, SessionConfig, SessionDeps } from './types';

export * from './types';
export { createBotController, createHumanController } from './controllers';
export type { BotControllerOptions, RemoteSeatController } from './controllers';
export { createRemoteClient } from './remoteClient';
export type { RemoteLink, RemoteTableClient } from './remoteClient';
export { parseReplay, playBack, replayOf } from './replay';
export type { GameReplay, ReplayDecision, ReplayStep } from './replay';
export { clearSavedSession, loadSavedSession, savedTable } from './persistence';
export { BEAT_MS, CALL_TIME_MS, CHOOSE_CAP_MS, RESUME_MIN_MS } from './timing';

/** Create a session; call `start()` after subscribing. */
export function createSession(config: SessionConfig, deps?: SessionDeps): GameSession {
  return new LocalSession(config, deps);
}

/** Rebuild a session from `save()` output; call `start()` to continue. Throws if it is not a usable save. */
export function restoreSession(saved: SavedSession, deps?: SessionDeps): GameSession {
  const checked = parseSavedSession(saved);
  if (!checked) throw new Error('This saved game cannot be read.');
  return new LocalSession(checked.config, deps, checked);
}
