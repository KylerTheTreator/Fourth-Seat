import { Avatar, Button } from '../kit';
import type { Handoff as HandoffInfo, TableSnapshot } from '../../session/types';
import { Tile } from '../Tile';
import { useSettled, useTable } from './context';
import './handoff.css';

const REASONS: Record<HandoffInfo['reason'], string> = {
  turn: 'It is your turn',
  claim: 'You wanted that discard',
  charleston: 'Choose tiles to pass',
  vote: 'Vote on a second Charleston',
  courtesy: 'Choose your courtesy tiles',
  'game-over': 'The game is over',
};

function Cover({ snapshot, player: index, lead, reason, button, onReveal }: {
  snapshot: TableSnapshot;
  player: number;
  lead: string;
  reason: string;
  button: string;
  onReveal: () => void;
}) {
  const player = snapshot.players[index];
  // This button lands where 'Pass 3 tiles' was: a double tap there must not open the next player's rack.
  const settled = useSettled(`${index}${reason}`);
  return (
    <main className="tbl tbl-handoff ui-felt">
      <div className="tbl-handoff-tiles" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Tile key={i} kind={null} />
        ))}
      </div>
      <div className="tbl-handoff-who">
        <p>{lead}</p>
        <Avatar name={player.name} avatar={player.avatar} chair={player.index} />
        <h1>{player.name}</h1>
        <p className="tbl-handoff-why">{reason}</p>
      </div>
      <Button variant="primary" icon="eye" block onClick={() => settled() && onReveal()}>
        {button}
      </Button>
    </main>
  );
}

/** Pass-and-play: hides everything until the named player holds the phone (R15.3). */
export function HandoffScreen({ handoff }: { handoff: HandoffInfo }) {
  const { client, snapshot } = useTable();
  return (
    <Cover
      snapshot={snapshot}
      player={handoff.player}
      lead="Pass the phone to"
      reason={REASONS[handoff.reason]}
      button={`I’m ${snapshot.players[handoff.player].name}`}
      onReveal={client.confirmHandoff}
    />
  );
}

/** The app was in the background during someone's private view: ask before showing it again. */
export function PrivacyCover({ player, onReveal }: { player: number; onReveal: () => void }) {
  const { snapshot } = useTable();
  return (
    <Cover
      snapshot={snapshot}
      player={player}
      lead="These tiles belong to"
      reason="Covered while you were away"
      button={`I’m ${snapshot.players[player].name}`}
      onReveal={onReveal}
    />
  );
}
