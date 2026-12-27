// Stand-ins the unit tests share: a PNG header, and the browser preview's IndexedDB held in
// memory, so that nothing touches a real project or backup.

export function png(width: number, height: number, extra = 0): Uint8Array {
  const b = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  const be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  b.push(...be(width), ...be(height), 8, 2, 0, 0, 0, 0, 0, 0, 0);
  const out = new Uint8Array(b.length + extra);
  out.set(b);
  return out;
}

export const idbData = new Map<string, unknown>();
/** A test whose rows no other may see gives a map of its own. */
export function fakeIndexedDB(data = idbData) {
  const req = <T,>(run: () => T) => {
    const r: Record<string, unknown> = {};
    queueMicrotask(() => {
      try {
        r.result = run();
        (r.onsuccess as (() => void) | undefined)?.();
      } catch (err) {
        r.error = err;
        (r.onerror as (() => void) | undefined)?.();
      }
    });
    return r;
  };
  const store = {
    put: (v: unknown, k: string) => req(() => void data.set(k, structuredClone(v))),
    get: (k: string) => req(() => structuredClone(data.get(k))),
  };
  const db = {
    objectStoreNames: { contains: () => true },
    createObjectStore: () => store,
    transaction: () => {
      const tx: Record<string, unknown> = {
        objectStore: () => ({
          put: (v: unknown, k: string) => {
            const r = store.put(v, k);
            queueMicrotask(() => queueMicrotask(() => (tx.oncomplete as () => void)?.()));
            return r;
          },
          get: store.get,
        }),
      };
      return tx;
    },
  };
  return {
    open: () => {
      const r: Record<string, unknown> = { result: db };
      queueMicrotask(() => (r.onsuccess as () => void)());
      return r;
    },
  };
}
