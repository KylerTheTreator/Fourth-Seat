/** Stop the screen from locking while this device is at an online table, where the browser allows it. */
export function keepAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const request = () => {
    if (done || document.hidden) return;
    navigator.wakeLock?.request('screen').then(
      (next) => {
        if (done) void next.release();
        else lock = next;
      },
      () => {}, // Refused (battery saver and the like): nothing to do.
    );
  };
  // The lock is dropped whenever the page is hidden.
  document.addEventListener('visibilitychange', request);
  request();
  return () => {
    done = true;
    document.removeEventListener('visibilitychange', request);
    void lock?.release().catch(() => {});
  };
}
