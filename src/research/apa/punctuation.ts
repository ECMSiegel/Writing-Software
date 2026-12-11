// Where a citation goes relative to the sentence punctuation (APA, Design D7). Export-only; the editor keeps the writer's text.

/** Adds one space unless the text is empty or already ends in a space (or, when `bracket`, an opening bracket). */
function withSpace(text: string, bracket: boolean): string {
  if (text === "" || /\s$/.test(text) || (bracket && /\($/.test(text))) return text;
  return text + " ";
}

/**
 * `before` is the text run directly before the first mark of an in-text cluster.
 * Returns the text to print before the citation (ending in one space) and what follows the citation.
 */
export function swapForCitation(before: string, inBlockQuote: boolean): { before: string; after: string } {
  // Inside a block quote the writer's punctuation stays where it is.
  if (inBlockQuote) return { before: withSpace(before, false), after: "" };
  const trimmed = before.replace(/\s+$/, "");
  // A closing quotation mark stays; the period or comma before it moves after the citation.
  const quoted = /^([\s\S]*)([.,])(["”])$/.exec(trimmed);
  if (quoted) return { before: quoted[1] + quoted[3] + " ", after: quoted[2] };
  const plain = /^([\s\S]*)([.,;:])$/.exec(trimmed);
  if (plain) return { before: plain[1] + " ", after: plain[2] };
  return { before: withSpace(before, true), after: "" };
}

/** How many characters before the caret a new citation goes in: 1 when the text just before the caret ends in . , ; or : so the citation lands before the mark. */
export function insertBeforePunctuation(textBeforeCaret: string): number {
  return /[.,;:]$/.test(textBeforeCaret) ? 1 : 0;
}
