import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog } from '../../ui/kit';

export interface Question {
  title: string;
  text?: ReactNode;
  /** Verbs, not Yes and No. */
  yes: string;
  no?: string;
  /** Cannot be undone: the confirming button is red. */
  danger?: boolean;
}

/**
 * `window.confirm` in the app's own clothes: `const [ask, question] = useConfirm()`, render `question`, and
 * `if (!(await ask({ … }))) return;`.
 */
export function useConfirm(): [(question: Question) => Promise<boolean>, ReactNode] {
  const [open, setOpen] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const ask = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => {
        setOpen({
          ...question,
          answer: (yes) => {
            setOpen(null);
            resolve(yes);
          },
        });
      }),
    [],
  );
  const dialog = open && (
    <ConfirmDialog
      open
      title={open.title}
      confirmLabel={open.yes}
      cancelLabel={open.no}
      tone={open.danger ? 'mahjong' : 'primary'}
      onConfirm={() => open.answer(true)}
      onCancel={() => open.answer(false)}
    >
      {open.text && <p>{open.text}</p>}
    </ConfirmDialog>
  );
  return [ask, dialog];
}
