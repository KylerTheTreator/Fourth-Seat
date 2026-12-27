/** App shell: routing, home, new game, settings, PWA.  Owner: App team. */
import { useEffect } from 'react';
import { href } from '../shared';
import type { Route } from '../shared';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  CardEditorScreen,
  CardLibraryScreen,
  ImportCardScreen,
  Loading,
  NewGame,
  Online,
  ReviewScreen,
  Rules,
  Settings,
  Stats,
  TableRoute,
  TutorialScreen,
  preloadScreens,
} from './components/lazy';
import { BareFrame, ShellFrame } from './components/Screen';
import { UpdatePrompt } from './components/UpdatePrompt';
import { useActiveGame } from './game';
import { goBack, useRoute } from './router';
import { Home } from './screens/Home';
import './app.css';

function RouteScreen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'newGame':
      return <NewGame mode={route.mode ?? 'bots'} />;
    case 'table':
      return <TableRoute />;
    case 'cards':
      return (
        <BareFrame>
          <CardLibraryScreen />
        </BareFrame>
      );
    case 'cardEditor':
      return (
        <BareFrame>
          <CardEditorScreen cardId={route.cardId} />
        </BareFrame>
      );
    case 'importCard':
      return (
        <BareFrame>
          <ImportCardScreen code={route.code} />
        </BareFrame>
      );
    case 'tutorial':
      return (
        <ShellFrame inside={!!route.lessonId}>
          <TutorialScreen lessonId={route.lessonId} />
        </ShellFrame>
      );
    case 'online':
      return <Online room={route.room} />;
    case 'settings':
      return <Settings />;
    case 'stats':
      return <Stats />;
    case 'review':
      return (
        <BareFrame>
          <ReviewScreen id={route.id} onBack={goBack} />
        </BareFrame>
      );
    case 'rules':
      return <Rules />;
  }
}

export function App() {
  // After the first paint. A failure here is harmless: opening the screen tries again.
  useEffect(() => {
    preloadScreens().catch(() => {});
  }, []);
  const route = useRoute();
  // One key per screen: a new screen starts fresh (state, scroll, error boundary).
  const screen = href(route);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);
  // Updating reloads the page. That would cover or move the rack at the table, and end an online game for everyone.
  const game = useActiveGame();
  const online = route.name === 'online' || game?.client.getSnapshot().players.some((p) => p.kind === 'remote');
  return (
    <>
      <ErrorBoundary key={screen} inGame={route.name === 'table'}>
        <Loading>
          <RouteScreen route={route} />
        </Loading>
      </ErrorBoundary>
      {route.name !== 'table' && !online && <UpdatePrompt />}
    </>
  );
}
