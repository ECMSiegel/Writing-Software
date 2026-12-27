import type { JSONContent } from "@tiptap/react";
import { validateProject } from "../model";
import type { Footnote } from "../research/types";
import type { PendingAsset } from "../assets/types";
import {
  MAX_TEXT_IMPORT_BYTES,
  assertTreeDepth,
  checkAbortSignal,
  countBlocks,
  draftProject,
  rectangleTable,
  stageImage,
  titleFromFilename,
  type ImportDraft,
} from "./importLimits";
import { BACK, NOTE, declarations, goalOf, isBackLink, isWordy, readAddresses, splitNumberedLists, styleOf, within, wordsOf } from "./pasteHtml";
import { markerIdsIn } from "../research/pastedNotes";
import { allowedMarks, oneScript } from "./scriptTags";

const BLOCK_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "BLOCKQUOTE",
  "PRE",
  "UL",
  "OL",
  "LI",
  "HR",
  "TABLE",
  "DIV",
  "ARTICLE",
  "SECTION",
  "HEADER",
  "FOOTER",
  "NAV",
  "ASIDE",
  "FIGURE",
  "FIGCAPTION",
  "MAIN",
  "DL",
  "DT",
  "DD",
  "DETAILS",
  "SUMMARY",
  "ADDRESS",
  "CENTER",
  "HGROUP",
  "FIELDSET",
  "LEGEND",
  "MENU",
  "DIALOG",
]);
/** These are read as words whatever they hold. */
const WORD_TAGS = new Set(["SUP", "SUB", "CODE", "SVG"]);
/** These mark the words they hold, those in blocks inside them too. */
const MARK_TAGS: Record<string, string> = {
  STRONG: "bold", B: "bold", EM: "italic", I: "italic", U: "underline", S: "strike", DEL: "strike", STRIKE: "strike",
};

/** The web or mail address an `<a>` leads to: the only links the editor keeps. */
const addressOf = (el: Element) => {
  const href = (el.tagName?.toUpperCase() === "A" && el.getAttribute("href")) || "";
  return /^(https?:|mailto:)/i.test(href) ? href : undefined;
};

const AMBIGUOUS_NUMBER = "A note number could mean more than one note; it was left as plain text.";
const DRAWING = "A drawing (SVG) was omitted.";

type Marks = { type: string; attrs?: Record<string, unknown> }[];

const isImage = (node: JSONContent) => node.type === "image";
/** Something a reader sees as more than space. */
const wordy = (node: JSONContent) => node.type === "footnoteReference" || (node.type === "text" && !!node.text?.trim());

/** A run's edge words without their outer spaces; beside a picture, without line breaks too (the picture ends the line). */
function trimRun(run: JSONContent[], besidePicture: boolean): JSONContent[] {
  const blank = (node: JSONContent) => node.type === "hardBreak" || (node.type === "text" && !node.text?.trim());
  let [from, to] = [0, run.length];
  if (besidePicture) {
    while (from < to && blank(run[from])) from++;
    while (to > from && blank(run[to - 1])) to--;
  }
  const out = run.slice(from, to);
  const [first, last] = [out[0], out[out.length - 1]];
  // Blanks only: a no-break space is the writer's.
  if (first?.type === "text") first.text = first.text?.replace(/^[ \t\r\n\f]+/, "");
  if (last?.type === "text") last.text = last.text?.replace(/[ \t\r\n\f]+$/, "");
  return out.filter((node) => node.type !== "text" || !!node.text);
}

/**
 * What an element's own style, or else the nearest one round it that speaks of it, shows as written: blanks and line
 * ends ("all"), or line ends alone ("lines").
 */
function keptSpace(node: Node): "all" | "lines" | undefined {
  for (let up = node.parentNode as Element | null; up?.getAttribute; up = up.parentNode as Element | null) {
    const said = /white-space(?:-collapse)?\s*:\s*([\w-]+)/i.exec(up.getAttribute("style") ?? "")?.[1];
    if (said) return /^(?:pre-line|preserve-breaks)/i.test(said) ? "lines" : /^(?:pre|break-spaces)/i.test(said) ? "all" : undefined;
  }
}

/**
 * HTML's white space, as a browser shows it: one blank where the source had any, none after another one, and none at the
 * start or end of a block or a line. `written` holds the words whose blanks are kept as they stand.
 */
function collapse(run: JSONContent[], written: WeakSet<JSONContent>): JSONContent[] {
  const loose = (node: JSONContent) => node.type === "text" && !written.has(node);
  const endsLine = (node: JSONContent) => node.type === "hardBreak" || node.type === "image";
  let bare = true; // a line's start, or a blank just before
  for (const node of run) {
    if (!loose(node)) bare = endsLine(node);
    else {
      if (bare) node.text = node.text!.replace(/^ /, "");
      if (node.text) bare = /[ \n]$/.test(node.text);
    }
  }
  bare = true; // a line's end
  for (let i = run.length - 1; i >= 0; i--) {
    const node = run[i];
    if (!loose(node)) bare = endsLine(node);
    else {
      if (bare) node.text = node.text!.replace(/ $/, "");
      if (node.text) bare = node.text.startsWith("\n");
    }
  }
  return run.filter((node) => node.type !== "text" || !!node.text);
}

/** A run cut round its pictures: each picture is a block, and the words between two are a paragraph. */
export function cutAtPictures(run: JSONContent[]): JSONContent[] {
  const cut = run.some(isImage);
  const blocks: JSONContent[] = [];
  let words: JSONContent[] = [];
  const end = () => {
    const content = trimRun(words, cut);
    if (content.some(wordy)) blocks.push({ type: "paragraph", content });
    words = [];
  };
  for (const node of run) {
    if (isImage(node)) {
      end();
      blocks.push(node);
    } else {
      words.push(node);
    }
  }
  end();
  return blocks;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const COMMENT_NODE = 8;

function isBlockElement(node: Node): boolean {
  return node.nodeType === ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName);
}

/** The marks of the elements round a block's words, the outer first. */
function marksRound(node: Node | undefined): Marks {
  const marks: Marks = [];
  for (let up = node?.parentNode as Element | null | undefined; up; up = up.parentNode as Element | null) {
    const type = MARK_TAGS[up.tagName?.toUpperCase()];
    if (type) marks.unshift({ type });
    const href = addressOf(up);
    if (href && !marks.some((m) => m.type === "link")) marks.unshift({ type: "link", attrs: { href } });
  }
  return marks;
}

/** A block tag, or a wrapper round one that the list does not name: a site's own tag, a span, bold or a link round paragraphs. */
function standsAsBlock(node: Node): boolean {
  if (isBlockElement(node)) return true;
  if (node.nodeType !== ELEMENT_NODE) return false;
  const el = node as Element;
  return !WORD_TAGS.has(el.tagName.toUpperCase()) && !saysMarker(el) && !isNoteGoal(goalOf(el)) && hasBlockChildren(el);
}

function hasBlockChildren(element: Element): boolean {
  return Array.from(element.childNodes).some(standsAsBlock);
}

/** Where a page keeps the notes this importer reads. */
const NOTE_BOXES = "section.footnotes, div.footnotes, section[role='doc-endnotes'], .footnotes-list";
const HIDDEN = "Parts the page itself hides were left out.";
const idsOf = (li: Element) =>
  [li.getAttribute("id"), li.getAttribute("data-footnote-id")].filter((id): id is string => !!id);
const numberIn = (name: string) => name.match(/\d+/)?.[0] ?? "";
const isNoteGoal = (goal: string) => NOTE.test(goal.replace(/^fn-/, "fn"));
const saysMarker = (el: Element) =>
  el.tagName !== "LI" && (el.getAttribute("data-footnote-id") !== null || el.classList.contains("footnote-ref"));

/** An element that its own attributes hide. Style sheets are not read, and what the browser's own search opens is not hidden. */
function hides(el: Element): boolean {
  const said = (of: Element, name: string) => declarations(styleOf(of)).get(name)?.toLowerCase();
  const display = said(el, "display");
  if (display ? display === "none" : (el.getAttribute("hidden") ?? "until-found").toLowerCase() !== "until-found") return true;
  return said(el, "visibility") === "hidden" && !Array.from(el.querySelectorAll("[style]")).some((inner) => said(inner, "visibility") === "visible");
}

/**
 * Takes out what the page hides, and answers whether anything was in it. What a reader opens stays: words a shown link
 * leads to, a note that a shown marker leads to or has the number of, and words whose own name says they are a note.
 * So do a formula kept beside its picture (Wikipedia), and a page with nothing else in it: its script shows it.
 */
function leaveOutHidden(body: Element): boolean {
  const all = (selector: string) => Array.from(body.querySelectorAll(selector));
  const hidden = new Set(all("[hidden], [style]").filter(hides));
  const shows = (el: Element): boolean => Array.from(el.childNodes).some((child) =>
    child.nodeType === TEXT_NODE ? !!child.textContent?.trim()
      : child.nodeType === ELEMENT_NODE && !hidden.has(child as Element) && (child as Element).tagName !== "NOSCRIPT" &&
        (/^data:image/i.test((child as Element).getAttribute("src") ?? "") || shows(child as Element)));
  if (!hidden.size || !shows(body)) return false;
  const boxes = new Set(all(NOTE_BOXES));
  const inOne = (el: Element, of: Set<Element>) => {
    for (let up: Element | null = el; up; up = up.parentNode as Element | null) if (of.has(up)) return true;
    return false;
  };
  const isItem = (el: Element) => el.tagName === "LI" && inOne(el, boxes);

  const goals = new Set<string>(); // where the shown links and markers lead
  const asked = new Set<string>(); // those that lead to a note, and its number
  for (const el of all("a[href^='#'], [data-footnote-id], .footnote-ref")) {
    if (el.tagName === "LI" || inOne(el, hidden)) continue;
    const goal = el.getAttribute("data-footnote-id") || goalOf(el);
    // A "#" link or a bare marker leads nowhere: no element without an id is its goal.
    if (goal) goals.add(goal);
    if (saysMarker(el) || isNoteGoal(goal)) asked.add(goal).add(numberIn(goal || el.textContent));
  }
  // What is shown answers them first.
  for (const el of all("[id], li")) {
    if (inOne(el, hidden)) continue;
    for (const id of idsOf(el)) {
      goals.delete(id);
      if (asked.delete(id) || isItem(el)) asked.delete(numberIn(id));
    }
  }
  asked.delete("");
  const stays = (el: Element) =>
    isItem(el)
      ? idsOf(el).some((id) => goals.has(id) || asked.has(numberIn(id)))
      : !/^(?:A|SUP)$/.test(el.tagName) && !saysMarker(el) &&
        ((goals.has(el.getAttribute("id") ?? "") && !BACK.test(el.getAttribute("id")!)) ||
          (/(?:foot|end|side)[-_]?note/i.test(`${el.getAttribute("id")} ${el.getAttribute("class")}`) &&
            !inOne(el, boxes) && !el.querySelector(NOTE_BOXES)));

  let lost = false;
  const takeOut = (node: ChildNode) => {
    const el = node.nodeType === ELEMENT_NODE ? (node as Element) : undefined;
    if ((node.nodeType !== COMMENT_NODE && node.textContent?.trim()) || (el && (/^(?:IMG|SVG)$/i.test(el.tagName) || el.querySelector("img, svg")))) lost = true;
    node.remove();
  };
  /** True when nothing in it stays; else only what does is left in it. */
  const empties = (el: Element): boolean => {
    if (stays(el)) return false;
    const children = Array.from(el.childNodes);
    const gone = children.filter((child) => child.nodeType !== ELEMENT_NODE || empties(child as Element));
    if (gone.length === children.length) return true;
    gone.forEach(takeOut);
    return false;
  };
  for (const el of hidden) {
    const formula = el.querySelector("math")?.textContent?.trim();
    if (formula && formula === el.textContent.trim() && (el.parentNode as Element | null)?.querySelector("img, svg")) continue;
    let up = el.parentNode as Element | null;
    while (up && up !== body && !saysMarker(up) && !isItem(up)) up = up.parentNode as Element | null;
    // Inside a marker, or all the words its note has: this is the note.
    if (up && up !== body && (saysMarker(up) || !/\p{L}/u.test(up.textContent.replace(el.textContent, "")))) continue;
    if (empties(el)) takeOut(el);
  }
  return lost;
}

const LETTERS = "Some letters in this file may be wrong. Check accents, quotation marks and other special letters.";

/** A charset's standard name, if it is a known one. A page read this far as ASCII is not UTF-16. */
function knownCharset(named: string): string | undefined {
  try {
    const { encoding } = new TextDecoder(named);
    return encoding.startsWith("utf-16") ? "utf-8" : encoding;
  } catch { /* a name no browser knows */ }
}

/** The charset a page names near its top, if it is a known one. */
function namedCharset(bytes: Uint8Array): string | undefined {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).replace(/<!--[\s\S]*?(?:-->|$)/g, "");
  for (const [tag] of head.matchAll(/<meta\s[^>]*>/gi)) {
    const named = /\bcharset\s*=\s*["']?\s*([^\s"';/>]+)/i.exec(tag)?.[1];
    // In a `content` attribute it counts only for the content type.
    if (!named || (/\bcontent\s*=/i.test(tag) && !/content-type/i.test(tag))) continue;
    const known = knownCharset(named);
    if (known) return known;
  }
}

/**
 * A web page's letters: what the mark at its front says (UTF-8 or UTF-16), or for UTF-16 its first "<"; else UTF-8
 * wherever the file is that, whatever it names, since hardly any other text fits; else the charset it names; else
 * windows-1252, as in a browser. Letters that do not fit are the only ones lost, and `warn` says so. The decoder
 * leaves no sign of a mark in the text. `sent` is the charset a site named with the page, which goes before the
 * page's own.
 */
export function pageText(bytes: Uint8Array, warn: () => void, sent?: string): string {
  const read = (charset: string) => {
    try { return new TextDecoder(charset, { fatal: true }).decode(bytes); } catch { return undefined; }
  };
  const [a, b, c] = bytes;
  const sure = a === 0xef && b === 0xbb && c === 0xbf ? "utf-8" : (a === 0xff && b === 0xfe) || (a === 0x3c && b === 0) ? "utf-16le" : (a === 0xfe && b === 0xff) || (a === 0 && b === 0x3c) ? "utf-16be" : undefined;
  const named = sure ?? (sent ? knownCharset(sent) : undefined) ?? namedCharset(bytes);
  const utf8 = sure ? undefined : read("utf-8");
  // A file in plain ASCII still follows its name: iso-2022-jp is written so.
  const text = utf8 !== undefined && /[^\0-\x7f]/.test(utf8) ? utf8 : named ? read(named) : utf8;
  if (text !== undefined) return text;
  warn();
  const loose = new TextDecoder(named ?? "utf-8").decode(bytes);
  return named || /[^\0-\x7f\ufffd]/.test(loose) ? loose : new TextDecoder("windows-1252").decode(bytes);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function previewHtml(
  input: string | ArrayBuffer,
  filename: string,
  options?: { signal?: AbortSignal },
): Promise<ImportDraft> {
  const signal = options?.signal;
  checkAbortSignal(signal);

  const warnings: string[] = [];
  const htmlText = typeof input === "string" ? input : pageText(new Uint8Array(input), () => warnings.push(LETTERS));

  if (htmlText.length > MAX_TEXT_IMPORT_BYTES) {
    throw new RangeError("HTML file exceeds 20MB limit.");
  }

  // 1. Inert DOM Parsing (never attached to live DOM)
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, "text/html");
  checkAbortSignal(signal);

  let hadActiveContent = false;
  let hasMergedCells = false;
  let nestedTables = false;

  function sanitizeNode(node: Node, depth: number) {
    assertTreeDepth(depth);
    if (node.nodeType !== ELEMENT_NODE) return;
    const el = node as Element;
    const tagName = el.tagName.toUpperCase();

    if (
      tagName === "SCRIPT" ||
      tagName === "STYLE" ||
      tagName === "IFRAME" ||
      tagName === "OBJECT" ||
      tagName === "EMBED" ||
      tagName === "FORM" ||
      tagName === "INPUT" ||
      tagName === "BUTTON" ||
      tagName === "SELECT" ||
      tagName === "TEXTAREA"
    ) {
      hadActiveContent = true;
      el.remove();
      return;
    }

    const attrsToRemove: string[] = [];
    for (let i = 0; i < el.attributes.length; i++) {
      const attr = el.attributes[i];
      if (/^on/i.test(attr.name)) {
        hadActiveContent = true;
        attrsToRemove.push(attr.name);
      } else if (
        (attr.name.toLowerCase() === "href" || attr.name.toLowerCase() === "src") &&
        /^javascript:/i.test(attr.value.trim())
      ) {
        hadActiveContent = true;
        attrsToRemove.push(attr.name);
      }
    }
    for (const name of attrsToRemove) {
      el.removeAttribute(name);
    }

    const children = Array.from(el.childNodes);
    for (const child of children) {
      sanitizeNode(child, depth + 1);
    }
  }

  sanitizeNode(doc.body, 1);
  if (hadActiveContent) {
    warnings.push("Active content and embedded scripts were removed for security.");
  }
  readAddresses(doc.body);
  if (leaveOutHidden(doc.body)) warnings.push(HIDDEN);
  checkAbortSignal(signal);

  const assets: PendingAsset[] = [];
  let totalStagedBytes = 0;

  const footnotes: Footnote[] = [];
  // The ids the notes of those sections carry, and the numbers in those ids. A number two notes share names neither: null.
  const noteIds = new Map<string, string>(); // htmlRefId -> internalUUID
  const noteNumbers = new Map<string, string | null>();
  /** The note that carries `name`, or else (`byNumber`) the one with the number in it: null when two have that number. */
  const noteNamed = (name: string, byNumber: boolean) =>
    noteIds.get(name) ?? (byNumber ? noteNumbers.get(numberIn(name)) : undefined);
  const newNote = (text: string) => {
    const id = crypto.randomUUID();
    footnotes.push({ id, text });
    return id;
  };
  // Every id in the file: a marker that leads to one of them, and to no note, leads to words that stay where they are.
  const anchors = new Set(Array.from(doc.querySelectorAll("[id]"), (el) => el.getAttribute("id")));

  const footnoteContainers = Array.from(doc.querySelectorAll(NOTE_BOXES));
  const isBack = (a: Element) =>
    isBackLink(a, a.classList.contains("footnote-back") || a.getAttribute("role") === "doc-backlink");
  const inItem = (li: Element, box: Element) => {
    for (let up = li.parentNode as Element | null; up && up !== box; up = up.parentNode as Element | null) {
      if (up.tagName === "LI") return true;
    }
    return false;
  };
  const seenListItems = new Set<Element>();
  for (const container of footnoteContainers) {
    // A list item inside another is part of that note, unless it has an id of its own.
    const items = Array.from(container.querySelectorAll("li")).filter(
      (li) => !seenListItems.has(li) && (idsOf(li).length > 0 || !inItem(li, container)),
    );
    // The inner ones first, so that an outer note's words are read without theirs.
    const read = items.reverse().map((li) => {
      seenListItems.add(li);
      Array.from(li.querySelectorAll("a")).filter(isBack).forEach((a) => a.remove());
      const text = wordsOf(li, () => false, true);
      // An item with no words is no note: it stays, with whatever it holds.
      if (text) li.remove();
      return { li, text };
    });
    for (const { li, text } of read.reverse()) {
      if (!text) continue;
      // A note holds words only.
      if (li.querySelector("img")) warnings.push("A picture inside a note was omitted.");
      if (li.querySelector("svg")) warnings.push(DRAWING);
      const note = newNote(text);
      for (const name of idsOf(li)) {
        // As a browser follows a link: to the first element with that id.
        if (!noteIds.has(name)) noteIds.set(name, note);
        const number = numberIn(name);
        if (number) noteNumbers.set(number, noteNumbers.has(number) && noteNumbers.get(number) !== note ? null : note);
      }
    }
  }
  // What a section still holds stays in the manuscript. An emptied list goes, and so does a section with nothing else than
  // the heading over its notes (GitHub writes one that only a screen reader meets).
  const holds = (el: Element) => !!el.textContent.trim() || !!el.querySelector("img, svg");
  for (const container of [...footnoteContainers].reverse()) {
    for (const list of Array.from(container.querySelectorAll("ol, ul")).reverse()) {
      if (!holds(list)) list.remove();
    }
    const label = /^\s*(?:notes|footnotes|endnotes)\s*$/i.test(container.textContent) && !container.querySelector("img, svg");
    if (label || !holds(container)) container.remove();
  }

  // The words that are left with an id, the first of each: a link to other words than its own cites no note by number.
  const places = new Map(Array.from(doc.querySelectorAll("[id]"), (el): [string, Element] => [el.getAttribute("id")!, el]).reverse());
  const leadsElsewhere = (goal: string, from: Element) => !!goal && places.has(goal) && !within(from, places.get(goal)!);

  /** The note a link leads to, when its address has a note's shape and the file holds that note. */
  const noteAt = (a: Element) => {
    const goal = goalOf(a);
    // "#fn-1" counts as "#fn1" does.
    if (!isNoteGoal(goal)) return undefined;
    // "#fn2" also finds a note that is known by its number only; no other shape does.
    return noteNamed(goal, goal.startsWith("fn") && !leadsElsewhere(goal, a));
  };

  // The notes made of a marker's own words, so that the same marker twice is one note.
  const ownNotes = new Map<string, string>(); // what the marker names and says, or the id alone -> internalUUID
  /**
   * A marker that says it is one, with no note id to go by: the note its own id, link or number names, or else a note of
   * the words it holds. Null when the number could mean two notes; undefined when its words stay words.
   */
  const unlisted = (el: Element, own: string | null) => {
    const links = el.tagName.toUpperCase() === "A" ? [el] : Array.from(el.querySelectorAll("a[href^='#']"));
    const goals = new Set(links.map(goalOf).filter(Boolean));
    // Several markers in one box are read one by one.
    if (goals.size > 1) return undefined;
    const goal = [...goals][0] ?? "";
    const exact = noteIds.get(goal);
    if (exact) return exact;
    // A number counts only in a name made of a word and a number ("fn2", "note-2"), or in a label that is a number.
    const name = own || goal || el.textContent.trim();
    const byNumber = (own || goal ? /^(?!cite_note)[a-z_:.-]*\d+$/i : /^[^\p{L}\p{N}]*\d+[^\p{L}\p{N}]*$/u).test(name);
    const listed = byNumber && (own || !leadsElsewhere(goal, el)) ? noteNumbers.get(numberIn(name)) : undefined;
    if (listed !== undefined) return listed;
    const words = wordsOf(el, () => false, true);
    // Its words stay when it leads to words of the file: a note of its number would be a second, empty one.
    if (!words || (goal && anchors.has(goal))) return undefined;
    const key = JSON.stringify([own, goal, words]);
    // A bare label with an id already met cites that note again.
    const made = ownNotes.get(key) ?? (own && !isWordy(el) ? ownNotes.get(own) : undefined);
    const note = made ?? newNote(words);
    ownNotes.set(key, note);
    if (own && !ownNotes.has(own)) ownNotes.set(own, note);
    return note;
  };

  const warnLink = (href: string) => warnings.push(`Relative or unsupported link '${href}' was retained as plain text.`);

  const written = new WeakSet<JSONContent>(); // words whose blanks and line ends are kept
  async function parseInlineNodes(
    nodes: Node[],
    depth: number,
    inheritedMarks: Marks = marksRound(nodes[0]),
  ): Promise<JSONContent[]> {
    assertTreeDepth(depth);
    const inlines: JSONContent[] = [];

    for (const child of nodes) {

      if (child.nodeType === TEXT_NODE) {
        const kept = keptSpace(child);
        const source = child.textContent ?? "";
        const text = kept === "all" ? source
          : kept ? source.replace(/\r\n?/g, "\n").replace(/[ \t\f]*\n[ \t\f]*/g, "\n").replace(/[ \t\f]+/g, " ")
            : source.replace(/[ \t\r\n\f]+/g, " ");
        const marks = allowedMarks(inheritedMarks);
        if (text) {
          const node = {
            type: "text",
            text,
            ...(marks.length > 0 ? { marks } : {}),
          };
          if (kept === "all") written.add(node);
          inlines.push(node);
        }
      } else if (child.nodeType === ELEMENT_NODE) {
        const el = child as Element;
        const tag = el.tagName.toUpperCase();

        if (tag === "BR") {
          inlines.push({ type: "hardBreak" });
          continue;
        }
        if (tag === "IMG") {
          const image = await parseImageElement(el);
          if (image) inlines.push(image);
          continue;
        }

        if (tag === "SVG") warnings.push(DRAWING);

        // Footnote references: a marker that says it is one, or a link to a note the file holds.
        const footnoteAttr = el.getAttribute("data-footnote-id");
        const declared = footnoteAttr !== null || el.classList.contains("footnote-ref");
        const declaredAt = (a: Element) => {
          const id = a.getAttribute("data-footnote-id");
          return (id ? noteIds.get(id) : undefined) ?? noteAt(a);
        };
        // A declaration on either the raised box or its link takes precedence over the link's words.
        const markerAt = (a: Element) => {
          const saysMarker = declared || a.getAttribute("data-footnote-id") !== null || a.classList.contains("footnote-ref");
          return saysMarker ? declaredAt(a) : isWordy(a) ? undefined : noteAt(a);
        };
        // A <sup> with nothing but brackets round such a link is the marker itself; other words in it stay.
        const held = tag === "SUP" ? Array.from(el.querySelectorAll("a")).find(markerAt) : undefined;
        const alone =
          held && !el.querySelector("img") && /^[\s[\]()]*$/.test(el.textContent.replace(held.textContent, ""));
        // The id an element declares comes before what a link in it says.
        const linked =
          (footnoteAttr ? noteIds.get(footnoteAttr) : undefined) ??
          (tag === "A" ? markerAt(el) : alone ? markerAt(held) : undefined);

        if (declared || linked !== undefined) {
          const note = linked === undefined ? unlisted(el, footnoteAttr) : linked;
          if (note) {
            inlines.push({
              type: "footnoteReference",
              attrs: { id: note },
            });
            continue;
          }
          if (note === null) warnings.push(AMBIGUOUS_NUMBER);
        }

        const currentMarks = [...inheritedMarks];
        if (tag === "SUP") currentMarks.push({ type: "superscript" });
        if (tag === "SUB") currentMarks.push({ type: "subscript" });
        if (MARK_TAGS[tag]) currentMarks.push({ type: MARK_TAGS[tag] });
        if (tag === "CODE") currentMarks.push({ type: "code" });

        if (tag === "A") {
          const aHref = el.getAttribute("href") ?? "";
          if (addressOf(el)) {
            currentMarks.push({ type: "link", attrs: { href: aHref } });
          } else if (aHref && !aHref.startsWith("#")) {
            warnLink(aHref);
          } else if (
            // A raised or lowered in-page link keeps its address; elsewhere only its words come.
            goalOf(el) && oneScript(currentMarks).some((m) => m.type.endsWith("script")) && !el.querySelector("code")
          ) {
            currentMarks.push({ type: "link", attrs: { href: aHref } });
          }
        }

        const childInlines = await parseInlineChildren(el, depth + 1, currentMarks);
        inlines.push(...childInlines);
      }
    }

    return inlines;
  }

  async function parseInlineChildren(
    parentElement: Element,
    depth: number,
    inheritedMarks?: Marks,
  ): Promise<JSONContent[]> {
    return parseInlineNodes(Array.from(parentElement.childNodes), depth, inheritedMarks);
  }

  async function parseBlocks(nodes: Node[], depth: number): Promise<JSONContent[]> {
    const blocks: JSONContent[] = [];
    let inlineRun: Node[] = [];
    const flush = async () => {
      if (inlineRun.length === 0) return;
      const content = await parseInlineNodes(inlineRun, depth + 1);
      inlineRun = [];
      blocks.push(...cutAtPictures(trimRun(collapse(content, written), false)));
    };

    for (const child of nodes) {
      checkAbortSignal(signal);
      if (standsAsBlock(child)) {
        await flush();
        const href = (child as Element).tagName.toUpperCase() === "A" && (child as Element).getAttribute("href");
        if (href && !href.startsWith("#") && !addressOf(child as Element)) warnLink(href);
        blocks.push(...(await parseBlockElement(child as Element, depth + 1)));
      } else if (child.nodeType === ELEMENT_NODE || child.nodeType === TEXT_NODE) {
        inlineRun.push(child);
      }
    }
    await flush();
    return blocks;
  }

  function parseMixedBlocks(parentElement: Element, depth: number): Promise<JSONContent[]> {
    return parseBlocks(Array.from(parentElement.childNodes), depth);
  }

  /** An element with no blocks inside: one paragraph, empty or not, or what it holds cut round its pictures. */
  async function parseRunElement(el: Element, depth: number): Promise<JSONContent[]> {
    const content = collapse(await parseInlineChildren(el, depth + 1), written);
    if (content.some(isImage)) return cutAtPictures(content);
    return [{ type: "paragraph", content: content.length > 0 ? content : undefined }];
  }

  async function parseTableElement(tableEl: Element, depth: number): Promise<JSONContent[]> {
    assertTreeDepth(depth);
    // A caption's words are a paragraph of their own, before the table.
    const captions: JSONContent[] = [];
    for (const child of Array.from(tableEl.children)) {
      if (child.tagName.toUpperCase() !== "CAPTION") continue;
      if (child.textContent.trim() || child.querySelector("img")) {
        captions.push(...(await parseBlockElement(child, depth + 1)));
      }
    }

    const rows: JSONContent[][] = [];
    const trElements = Array.from(tableEl.querySelectorAll("tr")).filter((tr) => tr.closest("table") === tableEl);
    // The editor has no table inside a cell: its cells' blocks stand in the outer cell, in order, as in Word import.
    const nested = !!tableEl.parentElement?.closest("td, th");

    for (let rIdx = 0; rIdx < trElements.length; rIdx++) {
      const tr = trElements[rIdx];
      const cells: JSONContent[] = [];
      const cellElements = Array.from(tr.querySelectorAll("th, td")).filter((cell) => cell.closest("tr") === tr);

      for (const cellEl of cellElements) {
        const isHeader = cellEl.tagName.toUpperCase() === "TH";
        const colspan = Number(cellEl.getAttribute("colspan") || "1");
        const rowspan = Number(cellEl.getAttribute("rowspan") || "1");
        if (colspan > 1 || rowspan > 1) {
          hasMergedCells = true;
        }

        const cellBlocks = hasBlockChildren(cellEl)
          ? await parseMixedBlocks(cellEl, depth)
          : await parseRunElement(cellEl, depth);

        if (cellBlocks.length === 0) {
          cellBlocks.push({ type: "paragraph" });
        }

        cells.push({
          type: isHeader ? "tableHeader" : "tableCell",
          attrs: { colspan: 1, rowspan: 1 },
          content: cellBlocks,
        });
      }

      if (cells.length > 0) {
        rows.push(cells);
      }
    }

    // A table with no cell has no place in the editor.
    if (rows.length === 0) return captions;
    if (nested) {
      nestedTables = true;
      return [...captions, ...rows.flat().flatMap((cell) => cell.content ?? [])];
    }

    return [...captions, rectangleTable(rows)];
  }

  /** All of a preformatted passage in its order, and its pictures after it: code holds text only. */
  async function parsePreformatted(pre: Element): Promise<JSONContent[]> {
    let text = "";
    const pictures: JSONContent[] = [];
    const read = async (node: Node) => {
      if (node.nodeType === TEXT_NODE) text += node.textContent ?? "";
      if (node.nodeType !== ELEMENT_NODE) return;
      const el = node as Element;
      const tag = el.tagName.toUpperCase();
      if (tag === "BR") {
        text += "\n";
      } else if (tag === "IMG") {
        const picture = await parseImageElement(el);
        if (picture) pictures.push(picture);
      } else {
        if (tag === "SVG") warnings.push(DRAWING);
        if (isBlockElement(el) && text && !text.endsWith("\n")) text += "\n";
        for (const child of Array.from(el.childNodes)) await read(child);
      }
    };
    for (const child of Array.from(pre.childNodes)) await read(child);
    text = text.replace(/\r?\n$/, ""); // the line end before the closing tag is no line of its own
    const code: JSONContent = { type: "codeBlock", content: text ? [{ type: "text", text }] : undefined };
    return text || pictures.length === 0 ? [code, ...pictures] : pictures;
  }

  async function parseImageElement(imgEl: Element): Promise<JSONContent | null> {
    const src = imgEl.getAttribute("src") ?? "";
    const alt = imgEl.getAttribute("alt") ?? "";
    const title = imgEl.getAttribute("title") || null;
    const widthAttr = imgEl.getAttribute("width");
    const heightAttr = imgEl.getAttribute("height");
    const width = widthAttr && !isNaN(Number(widthAttr)) ? Math.round(Number(widthAttr)) : null;
    const height = heightAttr && !isNaN(Number(heightAttr)) ? Math.round(Number(heightAttr)) : null;

    if (/^https?:/i.test(src)) {
      warnings.push(
        `Remote image (${src}) was omitted; remote network resources are never fetched.`,
      );
      return null;
    }

    if (/^data:image\/(png|jpeg|jpg);base64,/i.test(src)) {
      try {
        const parts = src.split(",");
        const bytes = base64ToBytes(parts[1]);

        const pending = await stageImage(bytes, totalStagedBytes);
        if (typeof pending === "string") {
          warnings.push({
            size: "Data URI image exceeds 10MB limit and was omitted.",
            total: "Total staged images exceed 50MB limit; image was omitted.",
            pixels: "Data URI image exceeds 25 megapixel limit and was omitted.",
          }[pending]);
          return null;
        }
        const { meta } = pending;
        assets.push(pending);
        totalStagedBytes += bytes.byteLength;

        // Where one side is given, the other follows the picture's own shape, as on the page: exports take both as given.
        const side = (length: number) => Math.max(Math.round(length), 1);
        const [wide, high] = [Math.max(width ?? 0, 0), Math.max(height ?? 0, 0)];
        return {
          type: "image",
          attrs: {
            assetId: pending.id,
            alt,
            title,
            width: wide || (high ? side((high * meta.width) / meta.height) : meta.width),
            height: high || (wide ? side((wide * meta.height) / meta.width) : meta.height),
          },
        };
      } catch {
        warnings.push(
          "Unsupported or invalid inline data image was omitted. Only PNG and JPEG images are supported.",
        );
        return null;
      }
    }

    if (src) {
      warnings.push(`Image reference (${src}) was omitted.`);
    }
    return null;
  }

  async function parseBlockElement(el: Element, depth: number): Promise<JSONContent[]> {
    assertTreeDepth(depth);
    const tag = el.tagName.toUpperCase();

    if (/^H([1-6])$/.test(tag)) {
      const level = Number(tag.charAt(1));
      const inlines = await parseInlineChildren(el, depth + 1);
      const heading = (content: JSONContent[]): JSONContent => ({
        type: "heading",
        attrs: { level },
        content: content.length > 0 ? content : undefined,
      });
      const first = inlines.findIndex(wordy);
      // Collapsed without the pictures, so that the words on both sides of one stay apart.
      const text = collapse(inlines.filter((node) => !isImage(node)), written);
      if (!inlines.some(isImage)) return [heading(text)];
      // A heading holds no picture: one that stood before its words goes before it, any other after it.
      const words = trimRun(text, true);
      return [
        ...inlines.filter((node, i) => isImage(node) && i < first),
        ...(words.some(wordy) ? [heading(words)] : []),
        ...inlines.filter((node, i) => isImage(node) && i > first),
      ];
    }

    if (tag === "HR") {
      return [{ type: "horizontalRule" }];
    }

    if (tag === "PRE") {
      return parsePreformatted(el);
    }

    if (tag === "BLOCKQUOTE") {
      const childBlocks = await parseMixedBlocks(el, depth);
      return [
        {
          type: "blockquote",
          content: childBlocks.length > 0 ? childBlocks : [{ type: "paragraph" }],
        },
      ];
    }

    if (tag === "UL" || tag === "OL") {
      const isOrdered = tag === "OL";
      const start = isOrdered ? Number(el.getAttribute("start") || "1") : undefined;
      const listItems: JSONContent[] = [];
      // The editor's list item opens with a paragraph.
      const item = (content: JSONContent[]): JSONContent => ({
        type: "listItem",
        content: content[0]?.type === "paragraph" ? content : [{ type: "paragraph" }, ...content],
      });
      // What stands in the list beside its items (a list written straight inside it) goes with the item before it.
      let beside: Node[] = [];
      const placeBeside = async () => {
        const content = await parseBlocks(beside, depth);
        beside = [];
        if (content.length === 0) return;
        const last = listItems[listItems.length - 1];
        if (last) last.content!.push(...content);
        else listItems.push(item(content));
      };

      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === ELEMENT_NODE && (child as Element).tagName.toUpperCase() === "LI") {
          await placeBeside();
          const li = child as Element;
          listItems.push(item(hasBlockChildren(li) ? await parseMixedBlocks(li, depth) : await parseRunElement(li, depth)));
        } else {
          beside.push(child);
        }
      }
      await placeBeside();

      if (listItems.length === 0) return [];
      return [
        {
          type: isOrdered ? "orderedList" : "bulletList",
          ...(isOrdered ? { attrs: { start } } : {}),
          content: listItems,
        },
      ];
    }

    if (tag === "TABLE") {
      return parseTableElement(el, depth);
    }

    if (tag === "IMG") {
      const imgBlock = await parseImageElement(el);
      return imgBlock ? [imgBlock] : [];
    }

    // Default container or paragraph (P, DIV, SECTION, ARTICLE, etc.)
    if (hasBlockChildren(el)) {
      return parseMixedBlocks(el, depth);
    }
    return parseRunElement(el, depth);
  }

  splitNumberedLists(doc); // after the notes are taken out of their own lists
  const documentBlocks = await parseMixedBlocks(doc.body, 0);

  if (hasMergedCells) {
    warnings.push("Merged table cells were flattened to standard cells.");
  }
  if (nestedTables) warnings.push("Tables inside table cells were imported as plain paragraphs in the cell.");

  const project = draftProject(titleFromFilename(filename, /\.(html|htm)$/i), documentBlocks, footnotes);

  // Its raised number stayed as words: the note is in the project, and an export prints only notes with a marker.
  const marked = markerIdsIn(project.entries[0].content);
  const loose = footnotes.filter((note) => !marked.has(note.id)).length;
  if (loose > 0) {
    warnings.push(
      loose === 1
        ? "1 note has no marker in the text. It is kept with the project, but exports leave it out."
        : `${loose} notes have no marker in the text. They are kept with the project, but exports leave them out.`,
    );
  }

  validateProject(project);

  const counts = countBlocks([project.entries[0].content]);

  return {
    project,
    assets,
    warnings: [...new Set(warnings)],
    counts: {
      paragraphs: counts.paragraphs,
      images: assets.length,
      tables: counts.tables,
      notes: footnotes.length,
    },
    format: "HTML",
    filename,
  };
}
