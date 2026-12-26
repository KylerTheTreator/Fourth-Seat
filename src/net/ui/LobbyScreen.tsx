import { Suspense, lazy } from 'react';
import type { TableClient } from '../../session/types';

export interface LobbyScreenProps {
  /** Room code from an invitation link. */
  room?: string;
  /** The game is ready: show the table for this client, and dispose it on exit. */
  onPlay: (client: TableClient) => void;
  /**
   * Optional: leave the table and dispose the client, offered when a guest's game has ended for good. Without it the
   * guest is only taken back to Online.
   */
  onEnd?: () => void;
}

const Lobby = lazy(() => import('./Lobby').then((module) => ({ default: module.Lobby })));

/** Online play: create or join a room. Goes inside the shell's `<Screen bare>`, which draws the title bar. */
export function LobbyScreen(props: LobbyScreenProps) {
  return (
    <Suspense
      fallback={
        <main className="app-main">
          <p role="status">Loading online play…</p>
        </main>
      }
    >
      <Lobby {...props} />
    </Suspense>
  );
}
