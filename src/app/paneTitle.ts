// WS-20: when two open panes' titles start the same, the part that tells them apart is kept whole and only the
// start is cut. `head` is the shared start (it may carry a trailing space) and `tail` runs from the first word
// that differs from the most similar other title to the end, so head + tail is always the whole title.
// `tail` is "" when the titles differ at the first word, or when no other title shares a first word.

const words = (title: string) => title.split(/(?<=\s)/);

export function paneTitleParts(title: string, others: string[]): { head: string; tail: string } {
  const mine = words(title);
  let best = 0;
  for (const other of others) {
    const theirs = words(other);
    let shared = 0;
    while (shared < mine.length && shared < theirs.length && mine[shared] === theirs[shared]) shared += 1;
    // A title that ends where the other goes on, or one equal to it, has no word of its own to keep.
    if (shared < mine.length && shared < theirs.length) best = Math.max(best, shared);
  }
  if (best === 0) return { head: title, tail: "" };
  return { head: mine.slice(0, best).join(""), tail: mine.slice(best).join("") };
}
