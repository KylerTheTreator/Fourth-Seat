import { Component } from 'react';
import type { ReactNode } from 'react';
import { Button } from '../../ui/kit';
import { discardGame } from '../game';
import { replaceRoute } from '../router';

interface Props {
  children: ReactNode;
  /** The error came from the table: offer to drop the game, in case the saved copy is what breaks. */
  inGame: boolean;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error(error);
  }

  private home = () => {
    replaceRoute({ name: 'home' });
    this.setState({ error: null });
  };

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="app-screen app-page ui-felt">
        <main className="app-main" role="alert">
          <div className="app-empty">
            {/* Plain markup: whatever broke may be the tile art. */}
            <div className="app-empty-tiles is-fallen" aria-hidden="true">
              <span className="tile is-back" />
              <span className="tile is-back" />
              <span className="tile is-back" />
            </div>
            <h1>Something went wrong</h1>
            <p>Sorry about that. Your settings and cards are safe.</p>
            <Button variant="primary" onClick={this.home}>
              Go to the home screen
            </Button>
            <Button variant="quiet" onClick={() => location.reload()}>
              Reload the app
            </Button>
            {this.props.inGame && (
              <Button
                variant="quiet"
                icon="trash"
                onClick={() => {
                  discardGame();
                  this.home();
                }}
              >
                Discard this game
              </Button>
            )}
            <p className="app-muted">{error.message}</p>
          </div>
        </main>
      </div>
    );
  }
}
