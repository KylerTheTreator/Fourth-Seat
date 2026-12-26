import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { Button, IconButton } from './Button';
import './kit.css';

export interface SheetProps {
  open: boolean;
  /** Close button, backdrop tap, Escape and the Android back gesture. */
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  /** Pinned under the scrolling content. */
  footer?: ReactNode;
  /** sheet (default): slides up from the bottom, for content · dialog: small and centred, for questions. */
  variant?: 'sheet' | 'dialog';
  /** Take the full height even when the content is short (the card viewer). */
  tall?: boolean;
  className?: string;
  children?: ReactNode;
}

/** Bottom sheet or modal, on the native <dialog>: focus trap, Escape and inert background come from the browser. */
export function Sheet(props: SheetProps) {
  return props.open ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ onClose, title, subtitle, footer, variant = 'sheet', tall, className, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Start at the top of the sheet rather than on its close button.
    box.current?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={['ui-sheet', `is-${variant}`, tall && 'is-tall', className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div ref={box} className="ui-sheet-box" tabIndex={-1}>
        <header className="ui-sheet-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {variant === 'sheet' && <IconButton icon="close" label="Close" onClick={onClose} />}
        </header>
        <div className="ui-sheet-body">{children}</div>
        {footer && <footer className="ui-sheet-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** mahjong (red) for anything that cannot be undone. Default primary. */
  tone?: 'primary' | 'mahjong';
  onConfirm: () => void;
  onCancel: () => void;
}

/** A question with two answers. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const { open, title, children, confirmLabel, cancelLabel = 'Cancel', tone = 'primary', onConfirm, onCancel } = props;
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      variant="dialog"
      footer={
        <>
          <Button onClick={onCancel}>{cancelLabel}</Button>
          <Button variant={tone} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Sheet>
  );
}
