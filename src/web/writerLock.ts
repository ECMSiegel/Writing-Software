// The browser version has one writing tab (CONTRACTS K3): one Web Lock for the whole site, held until release() or
// until the page ends. Nobody takes it by force.
const NAME = "folio.writer";

export type WriterLock = { release(): void };

/** A granted lock lasts as long as the promise its callback answers with. */
const keep = (held: (lock: WriterLock) => void) => new Promise<void>((release) => held({ release }));

/** Takes the lock if nobody holds it or waits for it, trying every 200 ms for `retryMs`. */
export async function acquireWriterLock({ retryMs }: { retryMs: number }): Promise<({ held: true } & WriterLock) | { held: false }> {
  const until = performance.now() + retryMs;
  for (;;) {
    const lock = await new Promise<WriterLock | null>((resolve, reject) => {
      navigator.locks.request(NAME, { ifAvailable: true }, (free) => (free ? keep(resolve) : resolve(null))).catch(reject);
    });
    if (lock) return { held: true, ...lock };
    if (performance.now() >= until) return { held: false };
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

/** Waits in line for the lock. An aborted request leaves the line; one granted as it was aborted is let go at once. */
export function waitForWriterLock(signal: AbortSignal): Promise<WriterLock> {
  return new Promise((resolve, reject) => {
    navigator.locks
      .request(NAME, { signal }, () => (signal.aborted ? reject(signal.reason) : keep(resolve)))
      .catch(reject);
  });
}
