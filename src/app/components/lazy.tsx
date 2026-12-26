/**
 * The optional parts (card screens, tutorial, coach) load on first use. The service worker precaches every chunk, so
 * they work offline too.
 *
 * The card screens are imported file by file: the library's index is loaded up front for `listCards`, and importing
 * the screens through it would put them all in the first download.
 */
import { Component, Suspense, lazy } from 'react';
import type { ComponentProps, ReactNode } from 'react';

export const CardLibraryScreen = lazy(() =>
  import('../../features/cards/LibraryScreen').then((m) => ({ default: m.CardLibraryScreen })),
);
export const CardEditorScreen = lazy(() =>
  import('../../features/cards/EditorScreen').then((m) => ({ default: m.CardEditorScreen })),
);
export const ImportCardScreen = lazy(() =>
  import('../../features/cards/ImportScreen').then((m) => ({ default: m.ImportCardScreen })),
);
export const TutorialScreen = lazy(() => import('../../features/tutorial').then((m) => ({ default: m.TutorialScreen })));

const LazyCoach = lazy(() => import('../../features/tutorial').then((m) => ({ default: m.Coach })));

/** A failed hint panel must not take the table down with it. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error) {
    console.error(error);
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function Coach(props: ComponentProps<typeof LazyCoach>) {
  return (
    <Quiet>
      <Suspense fallback={null}>
        <LazyCoach {...props} />
      </Suspense>
    </Quiet>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <p className="app-loading" role="status">
          Loading…
        </p>
      }
    >
      {children}
    </Suspense>
  );
}
