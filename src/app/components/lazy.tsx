/**
 * Only Home is in the first download. Every other screen is its own chunk (the service worker precaches them all, so
 * they work offline too); the shell's own screens are fetched right after the first paint, so opening one does not wait.
 *
 * The card screens are imported file by file: the library's index is loaded up front for `listCards`, and importing
 * the screens through it would put them all in the first download.
 */
import { Component, Suspense, lazy } from 'react';
import type { ComponentProps, ComponentType, LazyExoticComponent, ReactNode } from 'react';

/**
 * `lazy`, plus `preload`. Once loaded, the screen renders at once: a plain `lazy` shows its fallback on first use even
 * when the module is already there.
 */
function preloadable<P extends object>(load: () => Promise<ComponentType<P>>) {
  type Module = { default: ComponentType<P> };
  let ready: Module | undefined;
  const fetch = () => load().then((component): Module => (ready = { default: component }));
  // React reads an already-resolved "thenable" straight away, without suspending.
  const now = (module: Module) => ({ then: (done: (m: Module) => void) => done(module) }) as unknown as Promise<Module>;
  const Screen: LazyExoticComponent<ComponentType<P>> = lazy(() => (ready ? now(ready) : fetch()));
  return Object.assign(Screen, { preload: fetch });
}

export const TableRoute = preloadable(() => import('../screens/TableRoute').then((m) => m.TableRoute));
export const NewGame = preloadable(() => import('../screens/NewGame').then((m) => m.NewGame));
export const Online = preloadable(() => import('../screens/Online').then((m) => m.Online));
export const Rules = preloadable(() => import('../screens/Rules').then((m) => m.Rules));
export const Settings = preloadable(() => import('../screens/Settings').then((m) => m.Settings));
export const Stats = preloadable(() => import('../screens/Stats').then((m) => m.Stats));

export const preloadScreens = () =>
  Promise.all([TableRoute, NewGame, Online, Rules, Settings, Stats].map((screen) => screen.preload()));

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

export const ReviewScreen = lazy(() => import('../../features/review').then((m) => ({ default: m.ReviewScreen })));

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
