/**
 * An in-memory Storage. Like the real one, Object.keys() of it gives the stored keys and nothing else, and a test
 * may redefine a member. `seed` is what it holds to begin with; `log` is told every write and removal.
 */
export function memoryStorage(seed: Record<string, string> = {}, log: (line: string) => void = () => {}): Storage {
  const data: Record<string, string> = { ...seed };
  return Object.defineProperties(data, {
    getItem: { value: (k: string) => data[k] ?? null, configurable: true },
    setItem: { value: (k: string, v: string) => void (log("set " + k), (data[k] = String(v))), configurable: true },
    removeItem: { value: (k: string) => void (log("remove " + k), delete data[k]), configurable: true },
    length: { get: () => Object.keys(data).length },
  }) as unknown as Storage;
}
