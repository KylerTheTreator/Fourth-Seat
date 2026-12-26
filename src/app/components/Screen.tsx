import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { IconButton, Toaster } from '../../ui/kit';
import { goBack } from '../router';
import { Loading } from './lazy';

interface ScreenProps {
  title: string;
  /** The screen's main action, on a wooden rail that stays at the bottom. */
  footer?: ReactNode;
  children: ReactNode;
}

/** Standard page: back button, title, content. The title takes focus so screen readers announce the new screen. */
export function Screen({ title, footer, children }: ScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="app-screen app-page ui-felt">
      <header className="ui-screen-head">
        <IconButton icon="back" label="Back" onClick={goBack} />
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
      </header>
      <main className="app-main">{children}</main>
      {footer && (
        <footer className="app-dock">
          <div>{footer}</div>
        </footer>
      )}
      <Toaster />
    </div>
  );
}

/** A Back bar above a screen another team draws and that has no way back of its own (tutorial, lobby). */
export function ShellFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <nav className="app-shellbar" aria-label="App">
        <div className="ui-screen-head">
          <IconButton icon="back" label="Back" onClick={goBack} />
        </div>
      </nav>
      <Loading>{children}</Loading>
    </>
  );
}

/** For screens with their own header and Back button (cards): only the loading state and the notch padding. */
export function BareFrame({ children }: { children: ReactNode }) {
  return (
    <div className="app-shellbar">
      <Loading>{children}</Loading>
    </div>
  );
}
