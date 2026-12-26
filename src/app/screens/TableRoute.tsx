import { useEffect } from 'react';
import type { CoachProps } from '../../features/tutorial';
import { STORAGE_KEYS, getSettings, loadJson } from '../../shared';
import { TableScreen } from '../../ui';
import { Coach } from '../components/lazy';
import { endGame, getActiveGame, resumeGame, useActiveGame } from '../game';
import { parseChoices } from '../newGame';
import { goBack, replaceRoute } from '../router';

// `selection` is passed on once the table reports it.
const renderCoach = (
  snapshot: CoachProps['snapshot'],
  onSuggest: CoachProps['onSuggest'],
  selection?: CoachProps['selection'],
) => <Coach snapshot={snapshot} onSuggest={onSuggest} selection={selection} />;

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
      renderCoach={game.coach ? renderCoach : undefined}
    />
  );
}
