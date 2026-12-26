/** Connection news drawn over the table on a guest's device, which the table screen itself knows nothing about. */
import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { navigate, parseHash } from '../../shared';
import type { GuestRoom } from '../guestRoom';
import { END_MESSAGES } from './messages';
import './net.css';

const watchHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  // The router replaces entries with a synthetic hashchange, and Back fires popstate.
  window.addEventListener('popstate', listener);
  return () => {
    window.removeEventListener('hashchange', listener);
    window.removeEventListener('popstate', listener);
  };
};
const onTable = () => parseHash(location.hash).name === 'table';
const noUpdates = () => () => {};

function Overlay({ guest, onEnd }: { guest: GuestRoom; onEnd?: () => void }) {
  const { phase, endReason } = useSyncExternalStore(guest.subscribe, guest.getState);
  const visible = useSyncExternalStore(watchHash, onTable);
  const [dismissed, setDismissed] = useState(false);
  const paused = useSyncExternalStore(
    guest.client?.subscribe ?? noUpdates,
    () => guest.client?.getSnapshot().paused ?? false,
  );
  if (!visible) return null;
  if (phase === 'reconnecting') {
    return (
      <p className="net-banner" role="status">
        Reconnecting to the host…
      </p>
    );
  }
  if (phase === 'playing' && paused) {
    return (
      <p className="net-banner" role="status">
        The host has paused the game.
      </p>
    );
  }
  if (phase !== 'ended' || !endReason || endReason === 'left') return null;
  const { title, text } = END_MESSAGES[endReason];
  if (dismissed) {
    return (
      <p className="net-banner" role="status">
        {title}. The game is over.
      </p>
    );
  }
  return (
    <div className="net-modal">
      <div className="net-dialog" role="alertdialog" aria-modal="true" aria-labelledby="net-end-title">
        <h2 id="net-end-title">{title}</h2>
        <p>{text}</p>
        <button
          type="button"
          className="net-btn net-btn-primary"
          autoFocus
          onClick={() => (onEnd ? onEnd() : navigate({ name: 'online' }))}
        >
          Leave the table
        </button>
        <button type="button" className="net-btn" onClick={() => setDismissed(true)}>
          Look at the table
        </button>
      </div>
    </div>
  );
}

/** Returns the function that removes it. */
export function mountGuestOverlay(guest: GuestRoom, onEnd?: () => void): () => void {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  root.render(<Overlay guest={guest} onEnd={onEnd} />);
  return () =>
    queueMicrotask(() => {
      root.unmount();
      host.remove();
    });
}
