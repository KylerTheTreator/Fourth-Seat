/** Small pieces shared by the card screens. */
import { useEffect, useRef } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { href, navigate } from '../../shared';
import type { Route } from '../../shared';
import { ScreenHeader } from '../../ui';
import './cards.css';

/** Felt page with a title bar. */
export function Page({
  title,
  onBack,
  actions,
  footer,
  className = '',
  children,
}: {
  title: string;
  onBack: () => void;
  actions?: ReactNode;
  /** Stays under the thumb at the bottom of the screen. */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <main className={`cards-screen ui-felt ${className}`}>
      <ScreenHeader title={title} onBack={onBack} actions={actions} />
      <div className="cards-body">{children}</div>
      {footer && <footer className="cards-footer">{footer}</footer>}
    </main>
  );
}

/** Message with an optional action (usually Undo), gone after a few seconds. Change `id` to show a new one. */
export function Toast({
  id,
  message,
  action,
  onAction,
  onClose,
}: {
  id: number;
  message: string;
  action?: string;
  onAction?: () => void;
  onClose: () => void;
}) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const timer = setTimeout(() => close.current(), 8000);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <div className="cards-toast" role="status">
      <span>{message}</span>
      {action && (
        <button
          type="button"
          className="cards-toast-action"
          onClick={() => {
            onAction?.();
            onClose();
          }}
        >
          {action}
        </button>
      )}
    </div>
  );
}

/** A labelled text box. */
export function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="cards-label">
      {label}
      <input className="cards-input" autoComplete="off" {...input} />
    </label>
  );
}

/** Warning or error box. */
export function Notice({ children, role = 'alert' }: { children: ReactNode; role?: 'alert' | 'status' }) {
  return (
    <div className="cards-notice" role={role}>
      {children}
    </div>
  );
}

export const Hint = ({ children }: { children: ReactNode }) => <p className="cards-hint">{children}</p>;

/**
 * Leave a screen by real history when there is some (the app shell stores its depth), so the phone's Back button does
 * not walk through the same screens again.
 */
export function goBack(fallback: Route): void {
  const depth: unknown = history.state?.amjDepth;
  if (typeof depth === 'number' && depth > 0) history.back();
  else replaceWith(fallback);
}

/** Go to a screen in place of this one. */
export function replaceWith(route: Route): void {
  if (typeof HashChangeEvent === 'undefined') return navigate(route);
  history.replaceState({ amjDepth: history.state?.amjDepth }, '', href(route));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** iPhones and iPads get the share sheet ("Save to Files"); elsewhere it is a download. false = cancelled. */
export async function saveTextFile(fileName: string, text: string, type = 'application/json'): Promise<boolean> {
  const file = new File([text], fileName, { type });
  if ('standalone' in navigator && navigator.canShare?.({ files: [file] })) {
    return navigator.share({ files: [file] }).then(
      () => true,
      () => false,
    );
  }
  downloadText(fileName, text, type);
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
