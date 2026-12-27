import type { JSONContent } from "@tiptap/react";
import type { Block, Inline, ListInfo } from "./index";
import { points } from "./inline";
import { tableBlock } from "./tables";
import { swapForCitation } from "../../research/apa/punctuation";
import { textDescendants } from "../../organization/contents";
import { headingLook, type HeadingLook, type HeadingStyle } from "../../page/headingLook";

const isSpace = (run: Inline) => !run.apaCite && !run.lineBreak && !run.superscript && !run.subscript && run.footnote === undefined && run.endnote === undefined && run.text.trim() === "";

/** Marks that may stand between two sentences: brackets, quotation marks and the like, not the signs that carry a sentence on (a comma, a dash, "&"). */
const BETWEEN = String.raw`[^\p{L}\p{N}\s.,;:!?&/\p{Pd}\p{Sm}]*`;
const NEW_SENTENCE = new RegExp(String.raw`^${BETWEEN}\s*${BETWEEN}(?:$|(?!\p{Ll})[\p{L}\p{N}])`, "u");
/** Nothing more in the block, or a new sentence: what follows does not begin with a small letter. The number of a note does not count. */
const newSentence = (rest: Inline[]): boolean => {
  let text = "";
  for (const run of rest) {
    if (!run.superscript && run.footnote === undefined && run.endnote === undefined) text += run.lineBreak ? " " : run.text;
    if (/[\p{L}\p{N}]/u.test(text)) break;
  }
  return NEW_SENTENCE.test(text);
};

/** The words right before `runs` end, across formatting, up to a citation, a note or a line break. */
const wordsBefore = (runs: Inline[]): string => {
  let text = "";
  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i];
    if (run.apaCite || run.lineBreak || run.footnote !== undefined || run.endnote !== undefined) break;
    text = run.text + text;
  }
  return text;
};

/**
 * APA: puts each in-text citation in the sentence. The marks of one cluster (tagged runs with only spaces between)
 * lose the spaces between them, and the citation goes before the full stop or comma that stood before the first mark.
 */
export function placeCitations(runs: Inline[], inBlockQuote: boolean): Inline[] {
  if (!runs.some((run) => run.apaCite)) return runs;
  const out: Inline[] = [];
  let i = 0;
  while (i < runs.length) {
    if (!runs[i].apaCite) { out.push(runs[i++]); continue; }
    const cluster: Inline[] = [];
    let end = i;
    for (let j = i; j < runs.length; j++) {
      if (runs[j].apaCite) { cluster.push(runs[j]); end = j + 1; }
      else if (!isSpace(runs[j])) break;
    }
    i = end;
    const shown = cluster.filter((run) => run.text !== "");
    if (!shown.length) continue;
    const previous = out[out.length - 1];
    let after = "";
    if (previous && !previous.lineBreak) {
      out.pop();
      const swapped = swapForCitation(previous.text, inBlockQuote, newSentence(runs.slice(end)), wordsBefore(out));
      after = swapped.after;
      if (swapped.before) out.push({ ...previous, text: swapped.before });
    }
    // Two citations side by side are one unless one of them also stands elsewhere: then each has its own brackets.
    shown.forEach((run, at) => {
      if (at && shown[at - 1].text.endsWith(")") && run.text.startsWith("(")) out.push({ text: " " });
      out.push(run);
    });
    if (after) out.push({ ...previous, text: after });
  }
  return out;
}

/** A heading's size and weight go on its runs, so an engine draws them with no rule of its own. The writer's own size wins. */
const stamped = (runs: Inline[], look: HeadingLook, size: number): Inline[] =>
  runs.map((r) =>
    r.lineBreak
      ? r
      : {
          ...r,
          ...(!r.fontSize && look.sizePt !== size ? { fontSize: look.sizePt } : {}),
          ...(look.bold ? { bold: true } : {}),
        });

// Walks the document and appends blocks; one numbering id per source list.
export function createVisit(
  blocks: Block[],
  textWidth: number,
  inline: (node: JSONContent) => Inline[],
  imageBlock: (node: JSONContent, maxWidth: number) => Block[],
  look?: "indent" | "space",
  size = 12,
  quoteLook?: "single" | "body",
  headings: HeadingStyle = "plain",
) {
  let nextListId = 0;
  let quoteDepth = 0;
  const visit = (
    node: JSONContent,
    list?: ListInfo,
    out: Block[] = blocks,
    maxWidth: number = textWidth,
  ) => {
    if (node.type === "image") {
      out.push(...imageBlock(node, maxWidth));
      return;
    }
    if (node.type === "table") {
      tableBlock(node, maxWidth, out, visit);
      return;
    }
    if (["paragraph", "heading", "codeBlock"].includes(node.type ?? "")) {
      // The look is a default for body paragraphs (top level, not in a list or a table cell):
      // a paragraph's own indent or spacing always wins.
      const body = node.type === "paragraph" && out === blocks && !list && !!look;
      const heading = node.type === "heading" ? headingLook(node.attrs?.level ?? 1, headings, size) : undefined;
      const runs = placeCitations(inline(node), quoteDepth > 0);
      out.push({
        kind: node.type!,
        level: node.attrs?.level,
        ...(heading ? { words: textDescendants(node) } : {}),
        align: node.attrs?.textAlign,
        lineHeight: parseFloat(node.attrs?.lineHeight) || undefined,
        spaceBefore: points(node.attrs?.spaceBefore) ?? heading?.spaceBeforePt,
        indentLeft: points(node.attrs?.indentLeft),
        indentRight: points(node.attrs?.indentRight),
        firstLineIndent:
          points(node.attrs?.firstLineIndent) ??
          // A centred or right-aligned line is never indented: the indent would push it off-centre.
          (node.type === "paragraph" && ["center", "right"].includes(node.attrs?.textAlign) ? 0 : undefined) ??
          (body ? (look === "indent" ? 36 : 0) : undefined),
        spaceAfter:
          points(node.attrs?.spaceAfter) ??
          (body && look === "space" ? size : undefined),
        style: node.attrs?.paragraphStyle ?? node.attrs?.screenplayStyle,
        list,
        runs: heading ? stamped(runs, heading, size) : runs,
      });
      return;
    }
    if (node.type === "pageBreak") {
      out.push({ kind: "pageBreak", runs: [] });
      return;
    }
    if (node.type === "horizontalRule") {
      out.push({ kind: "paragraph", runs: [{ text: "--" }] });
      return;
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      // One numbering instance per source list, so Word continues 7, 8, 9
      // instead of restarting the start value on every item's paragraph.
      const id = nextListId++;
      const level = (list?.level ?? -1) + 1;
      const start = Number(node.attrs?.start ?? 1);
      (node.content ?? []).forEach((child, i) =>
        (child.content ?? []).forEach((p, at) =>
          visit(
            p,
            {
              kind: node.type === "bulletList" ? "bullet" : "ordered",
              level,
              id,
              start,
              number: node.type === "orderedList" ? start + i : undefined,
              ...(at ? { continued: true as const } : {}),
            },
            out,
            maxWidth,
          ),
        ),
      );
      return;
    }
    if (node.type === "blockquote") {
      // Turabian block quotation: 0.5 in from the left as a block, single-spaced, no first-line indent,
      // a blank line before and after, no quotation marks. Gathered apart so the paragraph look skips it.
      const inner: Block[] = [];
      quoteDepth++;
      (node.content ?? []).forEach((n) => visit(n, list, inner, maxWidth));
      quoteDepth--;
      // The APA look keeps the body line height and adds no blank line around the quote.
      const bodyLook = quoteLook === "body";
      let seen = 0;
      inner.forEach((b) => {
        if (b.kind !== "paragraph") return;
        b.indentLeft = (b.indentLeft ?? 0) + 36;
        if (!bodyLook) b.lineHeight ??= 1;
        if (b.list) return;
        // Turabian 25.2.2.1: the first paragraph is flush, later ones take a first-line indent.
        b.firstLineIndent ??= seen++ ? 36 : 0;
      });
      if (inner.length && !bodyLook) {
        inner[0].spaceBefore ??= size;
        inner[inner.length - 1].spaceAfter ??= size;
      }
      out.push(...inner);
      return;
    }
    (node.content ?? []).forEach((n) => visit(n, list, out, maxWidth));
  };
  return visit;
}
