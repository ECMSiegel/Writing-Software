export type MatchPiece = { text: string; hit: boolean };

/**
 * Cuts `text` into pieces, marking each place the typed `query` occurs as one literal run (partial words
 * included, case ignored). The query is trimmed, as the search itself trims it. Offsets stay in the original
 * text even where lower-casing changes a character's length.
 */
export function splitMatches(text: string, query: string): MatchPiece[] {
  const needle = query.trim().toLowerCase();
  if (!needle || !text) return [{ text, hit: false }];

  let folded = "";
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const lower = character.toLowerCase();
    folded += lower;
    for (let i = 0; i < lower.length; i += 1) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }

  const pieces: MatchPiece[] = [];
  let done = 0;
  for (let from = 0; ; ) {
    const index = folded.indexOf(needle, from);
    if (index < 0) break;
    const start = starts[index];
    const end = ends[index + needle.length - 1];
    if (start >= done) {
      if (start > done) pieces.push({ text: text.slice(done, start), hit: false });
      pieces.push({ text: text.slice(start, end), hit: true });
      done = end;
    }
    from = index + needle.length;
  }
  if (done < text.length) pieces.push({ text: text.slice(done), hit: false });
  return pieces.length ? pieces : [{ text, hit: false }];
}
