import { useEffect } from 'react';
import { STORAGE_KEYS, getSettings, loadJson, navigate, saveJson } from '../../shared';
import { TableScreen } from '../../ui';
import type { TableScreenProps } from '../../ui';
import { Coach } from '../components/lazy';
import { endGame, getActiveGame, resumeGame, setCoach, useActiveGame } from '../game';
import { applyDefaults, parseChoices } from '../newGame';
import { hasReplay } from '../../features/review/records';
import { goBack, replaceRoute } from '../router';

const renderCoach: TableScreenProps['renderCoach'] = (snapshot, onSuggest, selection) => (
  <Coach snapshot={snapshot} onSuggest={onSuggest} selection={selection} />
);

/** Turned on or off at the table: for this game, also when it is resumed after a reload. */
function onCoachChange(coach: boolean): void {
  setCoach(coach);
  const choices = applyDefaults(loadJson(STORAGE_KEYS.newGame), { coach }, getSettings());
  if (choices) saveJson(STORAGE_KEYS.newGame, choices);
}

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
    const { coach } = parseChoices(loadJson(STORAGE_KEYS.newGame), getSettings());
    if (!resumeGame(coach).ok) replaceRoute({ name: 'home' });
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

  if (!game) return null;
  return (
    <TableScreen
      client={game.client}
      onExit={() => {
        endGame();
        goBack();
      }}
      onReview={reviewFor}
      renderCoach={renderCoach}
      coachOn={game.coach}
      onCoachChange={onCoachChange}
    />
  );
}
