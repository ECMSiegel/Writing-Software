/** Work that a page loaded anew would cut short: a file being made, an import, a picture or PDF being stored. */
let running = 0;

export const atWork = (): boolean => running > 0;

export async function working<T>(work: () => Promise<T>): Promise<T> {
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
  }
}
