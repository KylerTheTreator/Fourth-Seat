import { Button } from '../../ui/kit';
import { applyUpdate, dismissUpdate, usePwa } from '../pwa/register';

export function UpdatePrompt() {
  if (!usePwa().updateReady) return null;
  return (
    <div className="app-toast" role="status">
      <span>A new version is ready.</span>
      <Button variant="quiet" onClick={dismissUpdate}>
        Later
      </Button>
      <Button variant="primary" onClick={applyUpdate}>
        Update
      </Button>
    </div>
  );
}
