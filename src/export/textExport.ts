import type { JSONContent } from "@tiptap/react";
import { footnoteText } from "../research/citations";
import { citationStyleOf, listTitle, markKind, noteParts, referenceItems } from "../research/citationStyle";
import { footnoteIdsInOrder, resolveCitationContext } from "../research/noteForms";
import { emptyResearch, type ResearchData } from "../research/types";
import { refuseLostMarks } from "../derived/footnoteLocations";
import { printsTitleLine } from "../layoutTraits";
import type { ApaFormatted } from "../research/apa/types";
import type { AssetId, PendingAsset } from "../assets/types";
import type { ExportProject, Inline } from "./document";
import { placeCitations } from "./document/blocks";
import { placeSpans } from "./document/tables";
import { inText } from "./document/notes";
import { missingImage } from "./document/images";

type Assets = Map<AssetId, PendingAsset>;

// The signs that mean something wherever they stand. `words` is false only for an image's description, which the
// importers read raw. A tilde alone, "&" before anything but a named sign (&copy;, not the M&Ms;) and "<" before anything
// but an address or a tag this app reads are ordinary words and stay as they are.
const escapeInline = (value: string, words = true) => {
  const signs = value.replace(/[\\*_\[\]#`]/g, "\\$&");
  if (!words) return signs;
  return signs
    .replace(/~{2,}/g, (run) => run.replace(/~/g, "\\~"))
    .replace(/&(?![A-Z]s;)(?=[A-Za-z][A-Za-z0-9]+;)/g, "\\&")
    // A typed <sup> or <sub> tag stays words, also when a mark Markdown drops splits it: the start of one at the end of a text.
    .replace(/<(?=\/?su[bp]>|\/?(?:s(?:u[bp]?)?)?$|[A-Za-z][\w.+-]+:[^\s<>]*>|[^\s<>@]+@[^\s<>@]+>)/g, "\\<");
};

/** Whether a Markdown reader makes a table of these two lines: a ruler of |, - and : with as many cells as the line above. */
function readsAsTable(above: string, ruler: string): boolean {
  if (!/^[ \t]*(?:[|:][|:\- \t]|-[|:\-])[|:\- \t]*$/.test(ruler) || !above.includes("|")) return false;
  const cells = (line: string) => {
    const all = line.trim().replace(/\\\|/g, "x").split("|").map((cell) => cell.trim());
    if (all[0] === "") all.shift();
    if (all.at(-1) === "") all.pop();
    return all;
  };
  const rule = cells(ruler);
  return rule.every((cell) => /^:?-+:?$/.test(cell)) && rule.length === cells(above).length;
}

// The signs that mean something only where a line begins: a quote, a list, a rule or the line under a heading, a note's
// text, and the room of a tab or of four blanks, which would make a code block (written as signs that draw it). Two blanks
// before a paragraph would do to take it into the list above it.
const escapeLineStarts = (value: string) => {
  const written = value.split("\n").map((line, i, lines) => {
    // After an empty line (two line breaks in a row) a paragraph starts again.
    const under = i > 0 && lines[i - 1].trim() !== "";
    const [, blanks, rest] = /^([ \t]*)([\s\S]*)$/.exec(line)!;
    const room = (under ? /\t| {4}/ : /\t| {2}/).test(blanks) && rest ? blanks.replace(/ /g, "&nbsp;").replace(/\t/g, "&emsp;") : blanks;
    const rule = /^(?:-[ \t]*){3,}$/.test(rest) || (under && /^(?:-+|=+)[ \t]*$/.test(rest));
    // A marker with nothing after it is a list only at the start of a paragraph.
    const marker = under ? /^(?:([-+])|\d+[.)])[ \t]/.exec(rest) : /^(?:([-+])|\d+[.)])(?:[ \t]|$)/.exec(rest);
    // (Typed runs of tildes are escaped already: "~~~" is a typed one beside the two of struck words.)
    if (rule || /^(?:>|~~~)/.test(rest) || marker?.[1]) return `${room}\\${rest}`;
    return room + (marker ? rest.replace(/^\d+/, "$&\\") : rest.replace(/^(\[\^\d+\]):/, "$1\\:"));
  });
  // Ordinary words that would come back as a table: the ruler's first pipe or colon is written as a word.
  // Behind the sign of a list ("- ") the first line may have a cell more.
  written.forEach((line, i) => {
    if (i && (readsAsTable(written[i - 1], line) || (i === 1 && readsAsTable(`- ${written[0]}`, line)))) written[i] = line.replace(/[|:]/, "\\$&");
  });
  return written.join("\n");
};

const escapeMarkdown = (value: string) => escapeLineStarts(escapeInline(value));

function codeSpan(value: string): string {
  const longest = Math.max(0, ...[...value.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(longest + 1);
  const pad = /^`|`$|^ | $/.test(value) ? " " : "";
  return `${fence}${pad}${value}${pad}${fence}`;
}

function codeBlock(value: string): string {
  const longest = Math.max(0, ...[...value.matchAll(/`+/g)].map((m) => m[0].length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}\n${value}\n${fence}`;
}

// APA: the project being written, set only while projectMarkdown / projectPlainText run (both are synchronous).
let apaNow: { apa: ApaFormatted; research: ResearchData; quote: number } | undefined;

type Run = Inline & { source?: JSONContent };

function apaLeaves(node: JSONContent): Run[] {
  if (node.type === "text") return [{ text: node.text ?? "", source: node }];
  if (node.type === "footnoteReference") return (apaNow && inText(String(node.attrs?.id ?? ""), apaNow.research, apaNow.apa)) ?? [{ text: "", lineBreak: true, source: node }];
  if (node.type === "hardBreak") return [{ text: "", lineBreak: true, source: node }];
  return (node.content ?? []).flatMap(apaLeaves);
}

/** The runs of one paragraph or heading with every APA citation placed in its sentence; undefined when there is nothing to place. */
function apaInlineRuns(node: JSONContent): Run[] | undefined {
  if (!apaNow) return undefined;
  const runs = apaLeaves(node);
  if (!runs.some((run) => run.apaCite)) return undefined;
  return placeCitations(runs, apaNow.quote > 0) as Run[];
}

function inQuote<T>(build: () => T): T {
  if (apaNow) apaNow.quote++;
  try { return build(); } finally { if (apaNow) apaNow.quote--; }
}

function noteReference(id: string, numbers: Map<string, number>, research: ResearchData, markdown: boolean): string {
  const number = numbers.get(id);
  if (number) return markdown ? `[^${number}]` : `[${number}]`;
  const note = research.footnotes.find((candidate) => candidate.id === id)!; // refuseLostMarks has looked
  return `[Note: ${markdown ? escapeMarkdown(footnoteText(note, research)) : footnoteText(note, research)}]`;
}

// The marks Markdown can carry, the outer one first where two cover the same words. Code is always the innermost.
const MARKS = ["superscript", "subscript", "link", "strike", "italic", "bold", "code"];
/** Words with their marks, or a note's number or a line break, which carry none. */
type Piece = { words: string; marks: Map<string, string> } | { sign: string };
/** What is written: words still to be escaped, or signs, which open or close a mark. */
type Token = { words: string; struck: boolean } | { sign: string; side?: "open" | "close" };

function inlinePieces(node: JSONContent, numbers: Map<string, number>, research: ResearchData): Piece[] {
  return (apaInlineRuns(node) ?? apaLeaves(node)).flatMap((run): Piece[] => {
    if (run.source?.type === "hardBreak") return [{ sign: "  \n" }];
    if (run.source?.type === "footnoteReference") return [{ sign: noteReference(String(run.source.attrs?.id ?? ""), numbers, research, true) }];
    const marks = new Map<string, string>();
    for (const mark of run.source?.marks ?? (run.italic ? [{ type: "italic" }] : [])) {
      if (mark.type === "link" ? mark.attrs?.href : MARKS.includes(mark.type)) marks.set(mark.type, String(mark.attrs?.href ?? ""));
    }
    // The room at both ends apart: a mark can neither begin nor end with it.
    return /^(\s*)([\s\S]*\S)?(\s*)$/.exec(run.text)!.slice(1).filter(Boolean).map((words) => ({ words, marks: new Map(marks) }));
  });
}

// A blank would end the address, and "&lt;" in it would be read as "<".
const linkAddress = (href: string) => href.replace(/[()\\]|&(?=#?\w+;)/g, "\\$&").replace(/\s/g, encodeURIComponent);

/** Opens what is new and closes only what ends: of the marks that begin at a place, the one that goes on longest is the outer. */
function markdownTokens(pieces: Piece[], open: string[] = []): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < pieces.length;) {
    const piece = pieces[i];
    if ("sign" in piece) { out.push(piece); i++; continue; }
    let mark = "";
    let end = i;
    for (const type of MARKS) {
      if (!piece.marks.has(type) || open.includes(type) || (type === "code" && mark)) continue;
      let to = i;
      for (let next = pieces[to]; next && "marks" in next && next.marks.get(type) === piece.marks.get(type) && (type !== "code" || to === i || next.words.trim()); next = pieces[to]) to++;
      if (to > end) { mark = type; end = to; }
    }
    if (!mark) {
      const last = out.at(-1);
      if (last && "words" in last) last.words += piece.words;
      else out.push({ words: piece.words, struck: open.includes("strike") });
      i++;
      continue;
    }
    const raised = mark === "superscript" || mark === "subscript";
    const room = (at: number) => !raised && !(pieces[at] as { words: string }).words.trim();
    if (room(i)) { piece.marks.delete(mark); continue; }
    while (room(end - 1)) end--;
    const inside = pieces.slice(i, end);
    // Beside or among the asterisks of bold words, those of italic ones would run into them. But a "_" is no mark beside
    // a letter, and a "*" is: there it is used, unless other bold words touch it or the two marks take turns in one stretch.
    const beside = [pieces[i - 1], pieces[end]];
    const has = (type: string) => (p?: Piece) => Boolean(p && "marks" in p && p.marks.has(type));
    const once = (span: Piece[], type: string) => span.filter((p, at) => has(type)(p) && !has(type)(span[at - 1])).length < 2;
    const nearBold = open.includes("bold") || [...beside, ...inside].some(has("bold"));
    const inWord = beside.some((p, side) => p && "words" in p && LETTER.test([...p.words].at(side ? 0 : -1)!));
    const apart = open.includes("bold") ? beside.every(Boolean) || once(pieces, "italic") : !beside.some(has("bold")) && once(inside, "bold");
    const [before, after] = {
      superscript: ["<sup>", "</sup>"],
      subscript: ["<sub>", "</sub>"],
      link: ["[", `](${linkAddress(piece.marks.get("link") ?? "")})`],
      strike: ["~~", "~~"],
      italic: nearBold && !(inWord && apart) ? ["_", "_"] : ["*", "*"],
      bold: ["**", "**"],
    }[mark] ?? [];
    if (mark === "code") out.push({ sign: codeSpan(inside.map((p) => ("words" in p ? p.words : "")).join("")) });
    else out.push({ sign: before!, side: "open" }, ...markdownTokens(inside, [...open, mark]), { sign: after!, side: "close" });
    i = end;
  }
  return out;
}

const APART = /[\t\n\f\r\p{Zs}\p{P}!-/:-@[-`{-~]/u;
const LETTER = /[^\s\p{P}\p{S}]/u;
/**
 * Whether the letter beside a mark must be written as its number (&#115;), which every reader shows as the letter and
 * counts as a sign: a mark that ends in a sign, or a "_", does not open or close inside a word. Of the two letters at the
 * mark, `outer` stands outside it and `inner` in it (undefined: another sign). A "!" before a link would make a picture of it.
 */
const asNumber = (sign: string, outer: string, inner: string | undefined) =>
  outer === "!" ? sign === "[" : /^[*_~]/.test(sign) && !APART.test(outer) && (sign === "_" || !inner || !LETTER.test(inner));

function inlineMarkdown(node: JSONContent, numbers: Map<string, number>, research: ResearchData): string {
  const tokens = markdownTokens(inlinePieces(node, numbers, research));
  const letters = tokens.map((token) => ("words" in token ? [...token.words] : []));
  // GitHub's reader looks through the tildes of struck words to the letter behind them.
  const beyond = (i: number, step: 1 | -1) => {
    let at = i + step;
    for (let token = tokens[at]; token && "sign" in token && token.sign === "~~"; token = tokens[at]) at += step;
    return at;
  };
  // Whether the first and the last letter of each token go out as numbers. A letter alone in its token, once a number,
  // is a sign to the mark on its other side too: marks that close are looked at forwards, marks that open backwards.
  const first: boolean[] = [];
  const last: boolean[] = [];
  const look = (i: number, side: "open" | "close", step: 1 | -1, done: boolean[]) => {
    const mark = tokens[i];
    if (!("sign" in mark) || mark.side !== side) return;
    const outer = mark.sign === "~~" || mark.sign === "[" ? i + step : beyond(i, step);
    // Asterisks that touch are one sign to a reader: the letter behind them counts.
    let inner = i - step;
    for (let token = tokens[inner]; mark.sign.startsWith("*") && token && "sign" in token && token.side === side && token.sign.startsWith("*"); token = tokens[inner]) inner -= step;
    if (!letters[outer]?.length) return;
    const within = done[inner] && letters[inner].length === 1 ? undefined : letters[inner]?.at(step === 1 ? -1 : 0);
    done[outer] ||= asNumber(mark.sign, letters[outer].at(step === 1 ? 0 : -1)!, within);
  };
  for (let i = 0; i < tokens.length; i++) look(i, "close", 1, first);
  for (let i = tokens.length - 1; i >= 0; i--) look(i, "open", -1, last);
  const number = (letter: string) => (letter === "!" ? "\\!" : `&#${letter.codePointAt(0)};`);
  return tokens.map((token, i) => {
    if ("sign" in token) return token.sign;
    const all = letters[i];
    if (all.length === 1 && (first[i] || last[i])) return number(all[0]);
    const words = escapeInline(all.slice(first[i] ? 1 : 0, last[i] ? -1 : undefined).join(""));
    const [before, after] = [tokens[i - 1], tokens[i + 1]];
    // In struck words, and where a typed "~" touches a mark, each "~" is written so that no reader takes it for a mark.
    const tildes = token.struck || (all[0] === "~" && before && "side" in before) || (all.at(-1) === "~" && after && "side" in after);
    // "(" after a note's number would make a link of the two.
    const guard = before && "sign" in before && before.sign.startsWith("[^") && words.startsWith("(") ? "\\" : "";
    return guard + (first[i] ? number(all[0]) : "")
      + (tildes ? words.replace(/\\.|~/g, (sign) => (sign === "~" ? "\\~" : sign)) : words)
      + (last[i] ? number(all.at(-1)!) : "");
  }).join("");
}

/** A picture's file name in the words and in the zip of a Markdown bundle. */
export const assetFileName = (asset: PendingAsset) => `${asset.id}.${asset.meta.mime === "image/png" ? "png" : "jpg"}`;

function imageAsset(node: JSONContent, assets: Assets): PendingAsset {
  const id = String(node.attrs?.assetId ?? "");
  const asset = assets.get(id);
  if (!asset) throw missingImage(id);
  return asset;
}

function expandedTableRows(node: JSONContent, cellText: (cell: JSONContent) => string): string[][] {
  const rows = node.content ?? [];
  const { placed, columns } = placeSpans(rows.map((row) => (row.content ?? []).map((cell) => cell.attrs ?? {})));
  const grid = rows.map(() => Array<string>(columns).fill(""));
  rows.forEach((row, r) =>
    (row.content ?? []).forEach((cell, c) => {
      const { col, colspan, rowspan } = placed[r][c];
      const value = cellText(cell);
      for (const line of grid.slice(r, r + rowspan)) line.fill(value, col, col + colspan);
    }),
  );
  return grid;
}

/**
 * Markdown table cells hold one line: blocks are joined with <br>, hard breaks
 * become <br>, and pipes are escaped. The first row is always the pipe-table
 * header row (GFM requires one), whether or not it uses tableHeader cells.
 */
function markdownTable(node: JSONContent, numbers: Map<string, number>, research: ResearchData, assets: Assets): string {
  // A cell is one line of the table: nothing in it can begin a block, and the signs of one would be words.
  const blocks = (n: JSONContent): string[] => {
    if (n.type === "paragraph" || n.type === "heading") return [inlineMarkdown(n, numbers, research)];
    if (n.type === "blockquote") return inQuote(() => (n.content ?? []).flatMap(blocks));
    if (n.type === "codeBlock") return (n.content ?? []).map((t) => t.text ?? "").join("").split("\n").filter((line) => line.trim()).map(codeSpan);
    return markdownBlocks(n, numbers, research, "", assets);
  };
  const rows = expandedTableRows(node, (cell) =>
      (cell.content ?? [])
        .flatMap(blocks)
        .flatMap((part) => part.split("\n"))
        .map((line) => line.replace(/ {2}$/, "").trim())
        .filter(Boolean)
        .join("<br>")
        .replace(/\|/g, "\\|"),
  );
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  if (!rows.length) return "";
  return [line(rows[0]), line(rows[0].map(() => "---")), ...rows.slice(1).map(line)].join("\n");
}

function markdownBlocks(node: JSONContent, numbers: Map<string, number>, research: ResearchData, indentation: string, assets: Assets): string[] {
  const children = node.content ?? [];
  switch (node.type) {
    case "image": {
      const asset = imageAsset(node, assets);
      const title = node.attrs?.title ? ` "${String(node.attrs.title).replace(/["\\]/g, "\\$&")}"` : "";
      const caption = typeof node.attrs?.caption === "string" && node.attrs.caption.trim() ? [`Figure: ${escapeMarkdown(node.attrs.caption)}`] : [];
      return [`![${escapeInline(String(node.attrs?.alt ?? ""), false)}](assets/${assetFileName(asset)}${title})`, ...caption];
    }
    case "table":
      return [markdownTable(node, numbers, research, assets)];
    case "paragraph":
      return [escapeLineStarts(inlineMarkdown(node, numbers, research))];
    case "heading": {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1) + 1));
      // One line: a line break in it is a space, as in the contents.
      return [`${"#".repeat(level)} ${inlineMarkdown(node, numbers, research).replace(/[ \t]*\n[ \t]*/g, " ")}`];
    }
    case "codeBlock":
      return [codeBlock(children.map((n) => n.text ?? "").join(""))];
    case "blockquote":
      // One quote: the empty lines between its blocks bear the sign too.
      return children.length ? [inQuote(() => children.flatMap((n) => markdownBlocks(n, numbers, research, "", assets))).join("\n\n").split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n")] : [];
    case "bulletList":
    case "orderedList": {
      const ordered = node.type === "orderedList";
      const start = Number(node.attrs?.start ?? 1);
      return children.flatMap((item, index) => {
        const all = item.content ?? [];
        // Empty first paragraphs are left out before words or a picture: after a marker alone and an empty line nothing is in the list.
        const at = all.findIndex((n) => n.type !== "paragraph" || inlineMarkdown(n, numbers, research).trim());
        const itemChildren = at > 0 && (all[at].type === "image" || inlineMarkdown(all[at], numbers, research).trim()) ? all.slice(at) : all;
        const marker = ordered ? `${start + index}. ` : "- ";
        const prefix = indentation + marker;
        const room = indentation + " ".repeat(marker.length);
        // Every line stands under the item's words: one further out would leave the list.
        const under = (block: string) => room + block.replace(/\n(?=[^\n])/g, `\n${room}`);
        const result = itemChildren.flatMap((child) => child.type === "bulletList" || child.type === "orderedList"
          ? markdownBlocks(child, numbers, research, room, assets)
          : markdownBlocks(child, numbers, research, "", assets).map(under));
        // Blanks before the first word would move the room of all that follows.
        // After the dash of a list two more alone would be a rule.
        if (result.length) result[0] = prefix + result[0].slice(room.length).replace(/^ +/, "").replace(/^--(?=[ \t]*(?:\n|$))/, ordered ? "--" : "\\--");
        return result.length ? result : [prefix.trimEnd()];
      });
    }
    case "pageBreak":
      return ["---"];
    case "horizontalRule":
      return ["---"];
    default:
      return children.flatMap((n) => markdownBlocks(n, numbers, research, indentation, assets));
  }
}

function footnoteNumbers(project: ExportProject): Map<string, number> {
  const notes = project.research?.footnotes ?? [];
  const ids = footnoteIdsInOrder(project);
  refuseLostMarks(project);
  // Under APA an in-text citation takes no number.
  const numbered = ids.filter((id) => markKind(notes.find((n) => n.id === id), project.research) !== "inline");
  return new Map(numbered.map((id, i) => [id, i + 1]));
}

function projectParts(project: ExportProject) {
  const research = project.research ?? emptyResearch();
  const numbers = footnoteNumbers(project);
  const context = resolveCitationContext({ ...project, research });
  const notes = [...numbers.entries()].map(([id, number]) => {
    const note = research.footnotes.find((n) => n.id === id)!;
    const text = apaNow
      ? noteParts(note, research, context[id].form, context[id].locator, apaNow.apa).map((p) => p.text).join("")
      : footnoteText(note, research, context[id].form, context[id].locator);
    return { number, text };
  });
  return { research, numbers, notes };
}

function formatMarkdownFootnote(number: number, text: string): string {
  // A note's lines have no room of their own at the start: the readers take it for the note's own indent.
  const [firstPara = "", ...rest] = text.replace(/^[ \t]+/gm, "").split(/\n{2,}/);
  const first = `[^${number}]: ${escapeMarkdown(firstPara)}`;
  const continuation = rest.map((para) =>
    para.split("\n").map((l) => "    " + escapeMarkdown(l)).join("\n")
  );
  return [first, ...continuation].join("\n\n");
}

/** Runs a text export with the project's APA citations at hand; a Chicago project passes straight through. */
function withApaState<T>(project: ExportProject, build: () => T): T {
  if (citationStyleOf(project.research) !== "apa") return build();
  if (!project.apa) throw new Error("APA citations were not formatted for this export. Try the export again.");
  apaNow = { apa: project.apa, research: project.research ?? emptyResearch(), quote: 0 };
  try { return build(); } finally { apaNow = undefined; }
}

export function projectMarkdown(project: ExportProject, assets: Assets = new Map()): string {
  return withApaState(project, () => markdownText(project, assets));
}

function markdownText(project: ExportProject, assets: Assets): string {
  const { research, numbers, notes } = projectParts(project);
  const sections: string[] = printsTitleLine(project) ? [`# ${escapeInline(project.title)}`] : [];
  for (const id of project.order) {
    const entry = project.entries.find((e) => e.id === id && e.kind === "section");
    if (!entry) continue;
    sections.push(...markdownBlocks(entry.content, numbers, research, "", assets));
  }
  if (notes.length) sections.push("## Notes", ...notes.map((note) => formatMarkdownFootnote(note.number, note.text)));
  const bib = project.documentSettings?.bibliography === false
    ? []
    : referenceItems(project, project.documentSettings, project.apa);
  if (bib.length) {
    sections.push(
      `## ${listTitle(project.research)}`,
      ...bib.map((item) =>
        item.heading
          ? `### ${escapeInline(item.text)}`
          : `- ${escapeMarkdown(item.text)}`,
      ),
    );
  }
  return sections.join("\n\n").trimEnd() + "\n";
}

function plainInline(node: JSONContent, numbers: Map<string, number>, research: ResearchData): string {
  const placed = apaInlineRuns(node);
  if (placed) {
    return placed.map((run) => run.source ? plainInline(run.source.type === "text" ? { ...run.source, text: run.text } : run.source, numbers, research) : run.text).join("");
  }
  if (node.type === "footnoteReference") {
    const runs = apaNow && inText(String(node.attrs?.id ?? ""), apaNow.research, apaNow.apa);
    if (runs) return runs.map((run) => run.text).join("");
    return noteReference(String(node.attrs?.id ?? ""), numbers, research, false);
  }
  if (node.type === "hardBreak") return "\n";
  if (node.type === "text") return node.text ?? "";
  return (node.content ?? []).map((n) => plainInline(n, numbers, research)).join("");
}

function plainBlocks(node: JSONContent, numbers: Map<string, number>, research: ResearchData, indentation: string, assets: Assets): string[] {
  if (node.type === "image") {
    imageAsset(node, assets);
    const alt = String(node.attrs?.alt ?? "").trim();
    const caption = typeof node.attrs?.caption === "string" && node.attrs.caption.trim() ? [`Caption: ${node.attrs.caption}`] : [];
    return [alt ? `[Image: ${alt}]` : "[Image]", ...caption];
  }
  if (node.type === "table") {
    const rows = expandedTableRows(node, (cell) =>
      (cell.content ?? [])
        .flatMap((n) => plainBlocks(n, numbers, research, "", assets))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
    return [rows.map((row) => row.join("\t")).join("\n")];
  }
  if (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock") return [plainInline(node, numbers, research)];
  if (node.type === "pageBreak") return ["[Page break]"];
  if (node.type === "horizontalRule") return ["[Horizontal rule]"];
  if (node.type === "bulletList" || node.type === "orderedList") {
    const start = Number(node.attrs?.start ?? 1);
    return (node.content ?? []).flatMap((item, i) => {
      const content = item.content ?? [];
      const marker = node.type === "orderedList" ? `${start + i}. ` : "- ";
      const prefix = indentation + marker;
      const lines: string[] = [];
      let hasMarker = false;
      for (const child of content) {
        if (child.type === "paragraph") {
          const paragraph = plainInline(child, numbers, research);
          lines.push(hasMarker ? `${indentation}${" ".repeat(marker.length)}${paragraph}` : prefix + paragraph);
          hasMarker = true;
        } else lines.push(...plainBlocks(child, numbers, research, indentation + " ".repeat(marker.length), assets));
      }
      return lines.length ? lines : [prefix.trimEnd()];
    });
  }
  if (node.type === "blockquote") return inQuote(() => (node.content ?? []).flatMap((n) => plainBlocks(n, numbers, research, indentation, assets)));
  return (node.content ?? []).flatMap((n) => plainBlocks(n, numbers, research, indentation, assets));
}

export function projectPlainText(project: ExportProject, assets: Assets = new Map()): string {
  return withApaState(project, () => plainText(project, assets));
}

function plainText(project: ExportProject, assets: Assets): string {
  const { research, numbers, notes } = projectParts(project);
  const sections = printsTitleLine(project) ? [`${project.title}\n${"=".repeat(Math.max(1, project.title.length))}`] : [];
  for (const id of project.order) {
    const entry = project.entries.find((e) => e.id === id && e.kind === "section");
    if (!entry) continue;
    sections.push(...plainBlocks(entry.content, numbers, research, "", assets));
  }
  if (notes.length) sections.push("Notes", "-----", ...notes.map((note) => `${note.number}. ${note.text}`));
  const bib = project.documentSettings?.bibliography === false
    ? []
    : referenceItems(project, project.documentSettings, project.apa);
  if (bib.length) {
    const title = listTitle(project.research);
    sections.push(title, apaNow ? "-".repeat(title.length) : "-----------", ...bib.map((item) => item.text));
  }
  return sections.join("\n\n").trimEnd() + "\n";
}
