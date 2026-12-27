/** Work that a page loaded anew would cut short: a file being made, an import, a picture or PDF being stored. */
let running = 0;
let begun = 0;

export const atWork = (): boolean => running > 0;
/** How many were ever begun: whether one came in between, also when it is done. */
export const workBegun = (): number => begun;

export async function working<T>(work: () => Promise<T>): Promise<T> {
  running += 1;
  begun += 1;
  try {
    return await work();
  } finally {
    running -= 1;
  }
}
