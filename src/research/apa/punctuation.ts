// Where a citation goes relative to the sentence punctuation (APA, Design D7). swapForCitation is for exports only; insertBeforePunctuation places a new citation in the editor.

import { ABBREVIATION } from "../chicago/text";

/**
 * Words whose full stop is their own, in the case they are written in: "MS", "OCT" and "200 ms" are none. A word that also ends a
 * sentence is here only where it cannot be the plain one ("see fig.", "5 Jan.") or not at all ("no", "trans", the name "Ed").
 */
const SHORT_WORD = new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${[
  "[Ee]t al|[Ee]tc|vs|[Cc]f|ca|[Aa]pprox|[Ii]bid|[Vv]iz|[Aa]non|pp|eds?|[Vv]ol|[Cc]h|Figs?",
  "[Jj]r|[Ss]r|[Ee]sq|Mr|Mrs|Ms|Dr|Prof|Rev|Capt|Lt|Sgt|Gov",
  "Inc|Ltd|Pty|Corp|Co|Bros|[Aa]ssn|[Aa]ssoc|[Dd]ept|[Uu]niv|St|Ave|Blvd|Rd|Mt|Ft",
  "Feb|Apr|Jul|Aug|Sept?|Oct|Nov|Dec",
  "[Ss]ee (?:also )?(?:p|figs?)|in fig|(?:\\d|[Ii]n|[Ss]ince|[Uu]ntil|[Ee]arly|[Ll]ate|[Ll]ast|[Nn]ext) (?:Jan|Mar|Jun)",
].join("|")})$`, "u");
/** A full stop that is not only the sentence's: it ends an abbreviation ("U.S.", "et al.", "etc.") or an ellipsis. It stays with its word. The stop after a complete ellipsis is the sentence's. */
const keepsStop = (text: string) => {
  const words = text.slice(0, -1);
  if (/(?:\u2026|\.\s?\.\s?\.)\s?$/.test(words)) return false;
  return text.endsWith(".") && (/[.\u2026]\s?$/.test(words) || ABBREVIATION.test(words) || SHORT_WORD.test(words));
};

/** Adds one space unless the text is empty or already ends in a space (or, when `bracket`, an opening bracket). */
function withSpace(text: string, bracket: boolean): string {
  if (text === "" || /\s$/.test(text) || (bracket && /\($/.test(text))) return text;
  return text + " ";
}

/**
 * `before` is the text run directly before the first mark of an in-text cluster.
 * Returns the text to print before the citation (ending in one space) and what follows the citation.
 * `endsSentence`: the sentence ends with the citation, so after a stop that stays with its word it gets one of its own.
 * `earlier`: the words before that run in other formatting, read only to know an abbreviation (as the style switch reads them).
 */
export function swapForCitation(before: string, inBlockQuote: boolean, endsSentence = false, earlier = ""): { before: string; after: string } {
  // Inside a block quote the writer's punctuation stays where it is.
  if (inBlockQuote) return { before: withSpace(before, false), after: "" };
  const trimmed = before.replace(/\s+$/, "");
  if (keepsStop((earlier + before).trimEnd().replace(/["”]$/, ""))) return { before: withSpace(before, false), after: endsSentence ? "." : "" };
  // A closing quotation mark stays; the period or comma before it moves after the citation.
  const quoted = /^([\s\S]*)([.,])(["”])$/.exec(trimmed);
  if (quoted) return { before: quoted[1] + quoted[3] + " ", after: quoted[2] };
  const plain = /^([\s\S]*)([.,;:])$/.exec(trimmed);
  if (plain) return { before: plain[1].replace(/\s$/, "") + " ", after: plain[2] };
  return { before: withSpace(before, true), after: "" };
}

/** How many characters before the caret a new citation goes in: 1 when the text just before the caret ends in . , ; or : so the citation lands before the mark. An abbreviation or an ellipsis keeps its full stop. */
export function insertBeforePunctuation(textBeforeCaret: string): number {
  return /[.,;:]$/.test(textBeforeCaret) && !keepsStop(textBeforeCaret) ? 1 : 0;
}
