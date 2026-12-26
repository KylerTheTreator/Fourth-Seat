/** Small pieces shared by the card screens. */
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import './cards.css';

export function ScreenHeader({
  back,
  onBack,
  title,
  children,
}: {
  back: string;
  onBack: () => void;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="cards-header">
      <button type="button" className="cards-btn cards-btn-quiet" onClick={onBack}>
        ‹ {back}
      </button>
      <h1 className="cards-title">{title}</h1>
      <div className="cards-header-actions">{children}</div>
    </header>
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
          className="cards-btn"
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

export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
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
