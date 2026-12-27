import { words } from "../model";

/** Whether `inside`, what stands between a first and a last mark, closes one quoted phrase and then opens another: "One" and "two". A closing mark alone is an apostrophe (workers’) or inches. */
function twoPhrases(inside: string, open: string, close: string): boolean {
  let depth = 0;
  let closed = false;
  for (let i = 0; i < inside.length; i++) {
    const mark = inside[i];
    if (mark !== open && mark !== close) continue;
    const before = inside[i - 1] ?? " ";
    // An apostrophe within a word.
    if (/['’]/.test(mark) && /\p{L}/u.test(before) && /\p{L}/u.test(inside[i + 1] ?? "")) continue;
    // A straight mark opens where a word begins, also right behind a comma or a slash: "One"/"two". Between two letters (Chinese has no spaces) it cannot be told.
    if (open === close ? /[\s([\p{Pd}]/u.test(before) || /^[,;/][\p{L}\p{N}]/u.test(before + (inside[i + 1] ?? "")) : mark === open) {
      if (closed) return true;
      depth++;
    } else if (depth) depth--;
    else closed = true;
  }
  return false;
}

export function cleanPastedQuote(raw: string): string {
  const joined = raw.replace(/-\r?\n\s*/g, "").replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  const pairs: Array<[string, string]> = [["\"", "\""], ["'", "'"], ["“", "”"], ["‘", "’"]];
  for (const [open, close] of pairs) {
    if (joined.startsWith(open) && joined.endsWith(close) && joined.length >= open.length + close.length) {
      const inside = joined.slice(open.length, -close.length);
      if (!twoPhrases(inside, open, close)) return inside.trim();
    }
  }
  return joined;
}

export function pasteIntoQuote(
  current: string,
  start: number,
  end: number,
  rawPaste: string,
): { text: string; caret: number } {
  const pasted = cleanPastedQuote(rawPaste);
  if (!pasted) return { text: current, caret: end };
  return {
    text: current.slice(0, start) + pasted + current.slice(end),
    caret: start + pasted.length,
  };
}

export function isBlockQuote(text: string): boolean {
  return words(text) >= 100;
}
