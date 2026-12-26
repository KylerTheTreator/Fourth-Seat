import { Component } from 'react';
import type { ReactNode } from 'react';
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
      <div className="app-screen">
        <main className="app-main" role="alert">
          <h1>Something went wrong</h1>
          <p>Sorry about that. Your settings and cards are safe.</p>
          <p className="app-muted">{error.message}</p>
          <button type="button" className="app-btn app-btn-primary" onClick={this.home}>
            Go to the home screen
          </button>
          <button type="button" className="app-btn" onClick={() => location.reload()}>
            Reload the app
          </button>
          {this.props.inGame && (
            <button
              type="button"
              className="app-btn app-btn-danger"
              onClick={() => {
                discardGame();
                this.home();
              }}
            >
              Discard this game
            </button>
          )}
        </main>
      </div>
    );
  }
}
