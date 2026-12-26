/**
 * Online play. The lobby belongs to src/net: when it exports `LobbyScreen`, it appears here (and on Home) with no
 * other change. Expected props are LobbyProps below.
 */
import type { ComponentType } from 'react';
import * as net from '../../net';
import type { TableClient } from '../../session/types';
import { STORAGE_KEYS, getSettings, href, loadJson } from '../../shared';
import { Screen, ShellFrame } from '../components/Screen';
import { adoptClient } from '../game';
import { parseChoices } from '../newGame';
import { replaceRoute } from '../router';

export interface LobbyProps {
  /** Room code from an invitation link. */
  room?: string;
  /**
   * The game is ready: the shell shows the table for this client and disposes it on exit. The lobby calls
   * client.start() itself where that is needed (host).
   */
  onPlay: (client: TableClient) => void;
}

// Looked up by name so the shell builds whether or not the lobby exists yet.
const exportName = ['Lobby', 'Screen'].join('');
const Lobby = (net as unknown as Record<string, unknown>)[exportName] as ComponentType<LobbyProps> | undefined;

export const onlineAvailable = Lobby !== undefined;

export function Online({ room }: { room?: string }) {
  if (!Lobby) {
    return (
      <Screen title="Online">
        <p>
          <strong>Coming soon.</strong> Playing with friends on their own phones is not ready yet.
        </p>
        <p>For now, gather round one phone with Pass &amp; Play.</p>
        <a className="app-btn app-btn-primary" href={href({ name: 'newGame', mode: 'party' })}>
          Pass &amp; Play
        </a>
      </Screen>
    );
  }
  const onPlay = (client: TableClient) => {
    const { coach } = parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings());
    if (adoptClient(client, coach).ok) replaceRoute({ name: 'table' });
  };
  return (
    <ShellFrame>
      <Lobby room={room} onPlay={onPlay} />
    </ShellFrame>
  );
}
