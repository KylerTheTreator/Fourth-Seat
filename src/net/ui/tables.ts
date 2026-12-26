/** Wraps a room into the client the app shell plays, tying page events and clean-up to its life. */
import type { PlayerIndex, TableClient } from '../../session/types';
import { toast } from '../../ui';
import type { GuestRoom } from '../guestRoom';
import type { HostRoom, HostTable } from '../hostRoom';
import { mountGuestOverlay } from './GuestOverlay';
import { keepAwake } from './keepAwake';

/** Tell guests when the host's page is closing for good. */
export function closeOnPageExit(room: HostRoom): () => void {
  const onHide = (event: PageTransitionEvent) => {
    if (!event.persisted) room.close();
  };
  window.addEventListener('pagehide', onHide);
  return () => window.removeEventListener('pagehide', onHide);
}

function tellPlayedFor(client: TableClient, player: PlayerIndex, me: PlayerIndex | null): void {
  const { name } = client.getSnapshot().players[player];
  toast(player === me ? 'You took too long, so a bot played for you.' : `${name} took too long, so a bot played for them.`, { durationMs: 5000 });
}

export function hostClient(table: HostTable, release: () => void): TableClient {
  const stop = table.onPlayedFor((player) => tellPlayedFor(table, player, null));
  return {
    ...table,
    dispose: () => {
      stop();
      release();
      table.dispose();
    },
  };
}

export function guestClient(guest: GuestRoom, release: () => void, onEnd?: () => void): TableClient {
  const client = guest.client!;
  const removeOverlay = mountGuestOverlay(guest, onEnd);
  const stop = guest.onPlayedFor((player) => tellPlayedFor(client, player, guest.getState().player));
  return {
    ...client,
    dispose: () => {
      stop();
      removeOverlay();
      release();
      client.dispose();
    },
  };
}

/** While in a guest room: check the link as soon as the page is visible again, and keep the screen on. */
export function watchGuest(guest: GuestRoom): () => void {
  const onVisible = () => {
    if (!document.hidden) guest.wake();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
  const release = keepAwake();
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onVisible);
    release();
  };
}
