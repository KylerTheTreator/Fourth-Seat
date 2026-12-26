/** Queue behind `toast()`. Kept apart from React so any code may call it. */
export interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'good' | 'warn';
}
export interface ToastOptions {
  tone?: ToastItem['tone'];
  /** Default 3200. */
  durationMs?: number;
}

const MAX_VISIBLE = 3;
let items: readonly ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: readonly ToastItem[]): void {
  items = next;
  for (const listener of [...listeners]) listener();
}

export const getToasts = (): readonly ToastItem[] => items;
export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function dismissToast(id: number): void {
  if (items.some((item) => item.id === id)) set(items.filter((item) => item.id !== id));
}

/** Show a short message. Needs one <Toaster /> on the page. The newest three stay visible; a repeat replaces itself. */
export function toast(message: string, { tone = 'info', durationMs = 3200 }: ToastOptions = {}): void {
  const id = nextId++;
  set([...items.filter((item) => item.message !== message), { id, message, tone }].slice(-MAX_VISIBLE));
  setTimeout(() => dismissToast(id), durationMs);
}
