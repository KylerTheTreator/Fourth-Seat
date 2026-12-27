/** Online play. The lobby belongs to src/net; the shell takes its client to the table and takes it back. */
import { LobbyScreen } from '../../net';
import type { TableClient } from '../../session/types';
import { Screen } from '../components/Screen';
import { adoptClient, endGame } from '../game';
import { replaceRoute } from '../router';

export function Online({ room }: { room?: string }) {
  const onPlay = (client: TableClient) => {
    if (adoptClient(client).ok) replaceRoute({ name: 'table' });
  };
  // A guest whose game has ended for good: drop the client and offer to join again.
  const onEnd = () => {
    endGame();
    replaceRoute({ name: 'online' });
  };
  return (
    <Screen title="Play online" bare>
      <LobbyScreen room={room} onPlay={onPlay} onEnd={onEnd} />
    </Screen>
  );
}
