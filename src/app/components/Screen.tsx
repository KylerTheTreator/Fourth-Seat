import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { goBack } from '../router';

export function BackButton() {
  return (
    <button type="button" className="app-btn app-btn-quiet app-back" onClick={goBack} aria-label="Back">
      <span aria-hidden="true">‹ Back</span>
    </button>
  );
}

/** Standard page: back button, title, content. The title takes focus so screen readers announce the new screen. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="app-screen">
      <header className="app-header">
        <BackButton />
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}

/** A Back bar above a screen another team draws (cards, tutorial, lobby). */
export function ShellFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <nav className="app-shellbar" aria-label="App">
        <div className="app-header">
          <BackButton />
        </div>
      </nav>
      {children}
    </>
  );
}
