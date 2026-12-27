import { useEffect } from 'react';
import { hasReplay } from '../../features/review/records';
import { navigate } from '../../shared';
import { AssistedContext, TableScreen } from '../../ui';
import type { TableScreenProps } from '../../ui';
import { HintsContext } from '../../ui/hintsContract';
import { Coach } from '../components/lazy';
import { endGame, getActiveGame, resumeGame, useActiveGame } from '../game';
import type { ActiveGame } from '../game';
import { goBack, replaceRoute } from '../router';
import { useTableHints } from '../useTableHints';

const renderCoach: TableScreenProps['renderCoach'] = (snapshot, onSuggest, selection) => (
  <Coach snapshot={snapshot} onSuggest={onSuggest} selection={selection} />
);

/** Go over the game that has just ended, if there is a record of it. */
const reviewFor: TableScreenProps['onReview'] = (gameNumber) => {
  const id = getActiveGame()?.replayId(gameNumber);
  return id && hasReplay(id) ? () => navigate({ name: 'review', id }) : undefined;
};

export function TableRoute() {
  const game = useActiveGame();

  // After a reload, or a bookmark: continue the saved game. Only on arrival, or leaving would resume it again.
  useEffect(() => {
    if (getActiveGame()) return;
    if (!resumeGame().ok) replaceRoute({ name: 'home' });
  }, []);

  // Runs after TableScreen's own effects, so it is subscribed before the deal.
  useEffect(() => {
    if (!game) return;
    game.start();
    game.unsuspend();
    // An online host switching apps must not freeze everybody else's game.
    const online = game.client.getSnapshot().players.some((p) => p.kind === 'remote');
    const onVisibility = () => (document.hidden && !online ? game.suspend() : game.unsuspend());
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (getActiveGame() === game) game.suspend();
    };
  }, [game]);

  return game && <HintedTable game={game} />;
}

/** The table, with hints only for those who have agreed to them. */
function HintedTable({ game }: { game: ActiveGame }) {
  const hints = useTableHints(game);
  return (
    <HintsContext.Provider value={hints.control}>
      <AssistedContext.Provider value={hints.assisted}>
        <TableScreen
          client={game.client}
          onExit={() => {
            endGame();
            goBack();
          }}
          onReview={reviewFor}
          renderCoach={renderCoach}
          coachOn={hints.coach}
          onCoachChange={hints.setCoach}
        />
      </AssistedContext.Provider>
      {hints.question}
    </HintsContext.Provider>
  );
}
