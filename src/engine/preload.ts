/**
 * Wraps an async preload task so it runs to completion once. A failed run is
 * not latched: the next call retries. Concurrent callers share the in-flight promise.
 */
export function createRetryableOnce(task: () => Promise<void>): () => Promise<void> {
  let done = false;
  let inflight: Promise<void> | null = null;
  return () => {
    if (done) return Promise.resolve();
    if (!inflight) {
      inflight = task().then(
        () => {
          done = true;
        },
        (err: unknown) => {
          inflight = null;
          throw err;
        },
      );
    }
    return inflight;
  };
}
