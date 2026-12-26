/** Service worker registration, update prompt state and the install prompt. */
import { useSyncExternalStore } from 'react';

/** The not-yet-standard Chromium event behind "Install app". */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export interface PwaState {
  /** A new version is downloaded and waiting. */
  updateReady: boolean;
  /** The browser offers to install the app. */
  canInstall: boolean;
}

let state: PwaState = { updateReady: false, canInstall: false };
const listeners = new Set<() => void>();
function patch(next: Partial<PwaState>): void {
  state = { ...state, ...next };
  for (const listener of [...listeners]) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const get = () => state;
export const usePwa = (): PwaState => useSyncExternalStore(subscribe, get, get);

let waiting: ServiceWorker | null = null;
let installEvent: InstallPromptEvent | null = null;
let reloadRequested = false;

/** Activate the waiting version and reload. */
export function applyUpdate(): void {
  // Another tab may have activated it, or a newer deploy replaced it: then only a reload is left to do.
  if (!waiting || waiting.state !== 'installed') return location.reload();
  reloadRequested = true;
  waiting.postMessage({ type: 'SKIP_WAITING' });
}

export function dismissUpdate(): void {
  patch({ updateReady: false });
}

export async function promptInstall(): Promise<void> {
  const event = installEvent;
  installEvent = null;
  patch({ canInstall: false });
  await event?.prompt();
}

/** true when running from the home screen. */
export const isInstalled = (): boolean =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function offerUpdate(worker: ServiceWorker): void {
  waiting = worker;
  patch({ updateReady: true });
}

async function register(): Promise<void> {
  // Relative, so it works under any sub-path: the page is always at the app root (hash routes).
  const registration = await navigator.serviceWorker.register('./sw.js');
  // A worker with no controller is the first install, not an update.
  if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting);
  const watch = (worker: ServiceWorker | null) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
    });
  // An update may already be installing, with `updatefound` gone by.
  watch(registration.installing);
  registration.addEventListener('updatefound', () => watch(registration.installing));
  // Installed apps stay open for days; look for updates when they come back to the front.
  let checked = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < 3_600_000) return;
    checked = Date.now();
    registration.update().catch(() => {});
  });
}

/** Call once at startup. The service worker only exists in production builds. */
export function initPwa(): void {
  // Ask the browser not to clear cards, stats and the saved game when it runs short of space.
  void navigator.storage?.persist?.().catch(() => {});

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installEvent = event as InstallPromptEvent;
    patch({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => patch({ canInstall: false }));

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // A first visit gaining its worker is not an update. A later change that this tab did not ask for is another
  // tab's "Update": the old files are gone, so offer to reload here too.
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadRequested) {
      reloadRequested = false;
      location.reload();
    } else if (controlled) {
      patch({ updateReady: true });
    }
    controlled = true;
  });
  window.addEventListener('load', () => {
    register().catch((error) => console.warn('Offline support unavailable', error));
  });
}
