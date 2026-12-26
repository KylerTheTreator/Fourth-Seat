import { applyUpdate, dismissUpdate, usePwa } from '../pwa/register';

export function UpdatePrompt() {
  if (!usePwa().updateReady) return null;
  return (
    <div className="app-toast" role="status">
      <span>A new version is ready.</span>
      <button type="button" className="app-btn app-btn-primary" onClick={applyUpdate}>
        Update
      </button>
      <button type="button" className="app-btn app-btn-quiet" onClick={dismissUpdate}>
        Later
      </button>
    </div>
  );
}
