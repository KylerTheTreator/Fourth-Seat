import { useSyncExternalStore } from 'react';
import { dismissToast, getToasts, subscribeToasts } from './toastStore';
import './kit.css';

/** Shows what `toast()` queues, near the top of the screen. TableScreen has its own; other screens mount one. */
export function Toaster() {
  const items = useSyncExternalStore(subscribeToasts, getToasts, getToasts);
  return (
    <div className="ui-toaster" role="status" aria-live="polite">
      {items.map((item) => (
        <button key={item.id} type="button" className={`ui-toast is-${item.tone}`} onClick={() => dismissToast(item.id)}>
          {item.message}
        </button>
      ))}
    </div>
  );
}
