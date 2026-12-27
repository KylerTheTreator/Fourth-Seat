/** Run a long job in short slices, so that the phone stays responsive. */

/** Longest stretch before the browser gets a turn, ms. */
const SLICE_MS = 12;

/**
 * Runs `job` to its end. `onProgress` gets what it yields, once per slice. Returns a function that stops it; after that
 * neither callback is called.
 */
export function runInSlices<P, R>(job: Generator<P, R, void>, onProgress: (p: P) => void, onDone: (r: R) => void, onError: (error: unknown) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const work = (): void => {
    const start = performance.now();
    try {
      for (;;) {
        const step = job.next();
        if (step.done) return onDone(step.value);
        if (performance.now() - start < SLICE_MS) continue;
        onProgress(step.value);
        timer = setTimeout(work, 0);
        return;
      }
    } catch (error) {
      onError(error);
    }
  };
  timer = setTimeout(work, 0);
  return () => {
    if (timer !== null) clearTimeout(timer);
  };
}
