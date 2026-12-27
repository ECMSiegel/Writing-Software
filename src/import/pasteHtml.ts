/**
 * What pasted html needs before the editor reads it: the footnotes of Word, Google Docs and web pages become the
 * editor's own markers with their words apart, Word's list lines become lists, and the look of the words is put where
 * the editor reads it, without the source's spacing. Only `DOMParser` ever reads the html: in its document no script
 * runs and nothing is fetched. An element of the page would do both.
 */
import type { JSONContent } from "@tiptap/react";
import { highlightCss, textColourCss, type ColourName } from "../editor/colours";
import { emptyReport, type PasteReport } from "../editor/pasteReport";
import { safeFontFamily } from "../fontValues";
import type { PastedNote } from "../research/pastedNotes";
import { romanValue } from "../research/pdf/pageLabels";
import { cssColourToHex, pastedHighlightSwatch, pastedTextSwatch } from "./colours";
import { buildNestedList, type ListItemAcc } from "./listBuild";

/** The addresses notes have: Word's, Google Docs', web pages' (MediaWiki; Pandoc and other Markdown). */
export const NOTE = /^(?:(?:_ftn|_edn|ftnt|fn:?)\d+|cite_note-.+)$/;
/** The addresses of links from a note back to its marker. */
export const BACK = /^(?:(?:_ftnref|_ednref|ftnt_ref|fnref:?)\d+(?::\d+)?|cite_ref-.+)$/;
const BLOCK = /^(?:P|LI|DIV|SECTION|ASIDE|OL|UL|DL|DT|DD|TABLE|TR|TD|TH|BLOCKQUOTE|PRE|H[1-6])$/;
/** WebKit writes a pasted page's own `#x` links so when the paste comes from another app. */
const BLANK = /(<a\s[^<>]*?href\s*=\s*["']?)about:blank#/gi;

type Pair = { marker: Element; body: Element; text: string };

const parentOf = (el: Element) => el.parentNode as Element | null;
export const within = (el: Element, box: Element): boolean => {
  for (let up: Element | null = el; up; up = parentOf(up)) if (up === box) return true;
  return false;
};
/** Where a link inside the clipboard leads, or "". */
export const goalOf = (a: Element) => /^#(.+)$/.exec(a.getAttribute("href") ?? "")?.[1] ?? "";
/**
 * A browser reads "#caf%C3%A9" as leading to "café". Such a link is written out so, where the file holds that name and
 * none spelled with the code, so that every look-up of a note finds it.
 */
export function readAddresses(root: Element) {
  const coded = Array.from(root.querySelectorAll<Element>("a")).filter((a) => goalOf(a).includes("%"));
  if (!coded.length) return;
  const names = new Set(
    Array.from(root.querySelectorAll("[id], a[name], [data-footnote-id]")).flatMap((el) =>
      ["id", "name", "data-footnote-id"].map((attribute) => el.getAttribute(attribute))),
  );
  for (const a of coded) {
    const goal = goalOf(a);
    try {
      const read = decodeURIComponent(goal);
      if (!names.has(goal) && names.has(read)) a.setAttribute("href", `#${read}`);
    } catch { /* a "%" that encodes nothing */ }
  }
}
/** The note labels that can be words in a link: numbers, letters, and common citation shorthand. */
const NOTE_LABEL = /^[\s()[\].,:;]*(?:[\p{L}]|[ivxlcdm]+|(?:ibid|idem)\.?|(?:op|loc)\.\s*cit\.?)\s*[\s()[\].,:;]*$/iu;
/** A link with ordinary words is not a note number, even when its address looks like one. */
export const isWordy = (a: Element) => {
  const textOf = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";
    const el = node as Element;
    return el.tagName.toUpperCase() === "BR"
      ? " "
      : Array.from(node.childNodes, textOf).join("");
  };
  const text = textOf(a).replace(/\s+/g, " ").trim();
  if (!text || !/[\p{L}\p{N}]/u.test(text)) return false;
  if (text.split(/\s+/u).length >= 3) return true;
  const bracketed = /^(?:\[[\s\S]*\]|\([\s\S]*\)|\{[\s\S]*\})$/u.test(text);
  const raised = (() => {
    for (let up: Node | null = a; up; up = up.parentNode) {
      if (up.nodeType === 1 && (up as Element).tagName.toUpperCase() === "SUP") return true;
    }
    return !!a.querySelector("sup");
  })();
  return !/[\p{N}]/u.test(text) && !bracketed && !raised && !NOTE_LABEL.test(text);
};

/** A link from a note back to its marker: known as one by the caller or by its address, and, where it has ordinary
 *  words, only when they are a short way of saying "back". */
export const isBackLink = (a: Element, known: boolean) => {
  const goal = goalOf(a);
  const shortReturn = /^(?:up|back|return|back to note|return to note)$/i.test(a.textContent.replace(/\s+/g, " ").trim());
  return (known || BACK.test(goal) || /^fnref/i.test(goal)) && (!isWordy(a) || shortReturn);
};

/**
 * The paragraphs of a note, without the links back. `asWritten`, for a file read as a document: a line break stays one
 * and a space that must not break stays such; a paste makes both ordinary spaces.
 */
export function wordsOf(body: Element, isBack: (a: Element) => boolean, asWritten = false): string {
  const spaces = asWritten ? /[^\S\u00a0\u202f]+/g : /\s+/g;
  const read = (node: Node): string => {
    if (node.nodeType === 3) return (node.textContent ?? "").replace(spaces, " ");
    const el = node as Element;
    if (node.nodeType !== 1 || /^(?:STYLE|SCRIPT)$/.test(el.tagName) || (el.tagName === "A" && isBack(el))) return "";
    // Held as a character that no text node has left, so that it is not taken for the end of a paragraph.
    if (el.tagName === "BR") return asWritten ? "\u2028" : " ";
    const words = Array.from(el.childNodes, read).join("");
    return BLOCK.test(el.tagName) ? `\n${words}\n` : words;
  };
  return read(body)
    .split("\n")
    .map((paragraph) => paragraph.split("\u2028").map((line) => line.replace(spaces, " ").trim()).join("\n").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** A note's words without the links back (`mine`), and without the number, arrow or caret that stands in front of them. */
function noteText(body: Element, mine: Set<string>, markers: Set<Element>): string {
  const back: Element[] = [];
  const words = wordsOf(body, (a) => {
    // Back addresses are removed only for labels or short return phrases, even when the marker itself is absent.
    const isBack = isBackLink(a, mine.has(goalOf(a)));
    if (isBack) back.push(a);
    return isBack;
  });
  const text = words.replace(/^[\^↑↩]\s*/, "");
  const [label, another] = new Set(Array.from(markers, (marker) => marker.textContent.replace(/[\s[\]().]/g, "")));
  // A number in the link back has gone with it, a list item's is not written, and markers with two numbers name none: then
  // "1 Corinthians" is the note.
  if (!label || another !== undefined || body.tagName === "LI" || back.some((a) => a.textContent.includes(label))) return text;
  const front = [`[${label}] `, `${label}. `, `${label}) `, `${label} `].find((form) => `${text} `.startsWith(form));
  return front ? text.slice(front.length) : text;
}

/**
 * The footnotes in a clipboard: a marker that links to a body, and a body that links back (K9.1). `unmatched`: markers
 * with a note's address whose note is not here. It only reads.
 */
export function findNotes(root: Element): { pairs: Pair[]; unmatched: Element[] } {
  const places = new Map<string, Element>();
  const links = Array.from(root.querySelectorAll<Element>("a"));
  const enter = (el: Element, name: string | null) => {
    if (name && !places.has(name)) places.set(name, el);
  };
  for (const el of Array.from(root.querySelectorAll("*"))) enter(el, el.getAttribute("id"));
  for (const a of links) enter(a, a.getAttribute("name"));

  /** The element with that address; round an anchor its paragraph or list item. */
  const bodyOf = (goal: string): Element | null => {
    let el = places.get(goal) ?? null;
    if (el?.tagName !== "A") return el;
    while (el && !BLOCK.test(el.tagName)) el = parentOf(el);
    if (!el || !/^(?:P|LI)$/.test(el.tagName)) return null;
    // Word names a note's first paragraph "_ftn1" and the box round all its paragraphs "ftn1".
    const box = goal.startsWith("_") && places.get(goal.slice(1));
    return box && within(el, box) ? box : el;
  };
  const bodies = new Map<string, Element>();
  const held = new Map<Element, number>();
  for (const goal of places.keys()) {
    const body = NOTE.test(goal) && bodyOf(goal);
    if (!body) continue;
    bodies.set(goal, body);
    held.set(body, (held.get(body) ?? 0) + 1);
  }

  type Note = { back: Set<string>; mine: Set<string>; markers: Set<Element>; text: string };
  const notes = new Map<Element, Note>();
  const markers = links.filter((a) => NOTE.test(goalOf(a)) && !isWordy(a));
  for (const marker of markers) {
    const body = bodies.get(goalOf(marker));
    // Two notes in one paragraph would each get the other's words.
    if (!body || held.get(body) !== 1 || within(marker, body)) continue;
    const note = notes.get(body) ?? { back: new Set(Array.from(body.querySelectorAll<Element>("a"), goalOf)), mine: new Set(), markers: new Set(), text: "" };
    notes.set(body, note);
    const around = parentOf(marker);
    const names = [marker.getAttribute("id"), marker.getAttribute("name")];
    if (around && /^(?:SUP|SPAN)$/.test(around.tagName)) names.push(around.getAttribute("id"));
    for (const name of names) if (name && note.back.has(name)) {
      note.mine.add(name);
      note.markers.add(marker);
    }
  }
  for (const [body, note] of notes) {
    note.text = note.markers.size ? noteText(body, note.mine, note.markers) : "";
    if (!note.text) notes.delete(body);
  }

  const pairs: Pair[] = [];
  const unmatched: Element[] = [];
  // A note's words are bare: a marker in them can bring no note of its own, so that one's words stay where they are.
  const inNote = (el: Element | null): boolean => !!el && (notes.has(el) || inNote(parentOf(el)));
  for (const marker of markers) {
    const body = bodies.get(goalOf(marker));
    const note = body && notes.get(body);
    if (note?.markers.has(marker) && !inNote(marker)) pairs.push({ marker, body: body!, text: note.text });
    else unmatched.push(marker);
  }
  return { pairs, unmatched };
}

/** `el`, or the outermost `sup` or `span` that holds nothing else. */
function alone(el: Element): Element {
  const up = parentOf(el);
  return up && /^(?:SUP|SPAN)$/.test(up.tagName) && up.children.length === 1 && up.textContent === el.textContent ? alone(up) : el;
}

/** Puts a marker of the editor's own in place of `marker`. */
function mark(marker: Element, id: string) {
  const own = marker.ownerDocument.createElement("sup");
  own.setAttribute("data-footnote-id", id);
  alone(marker).replaceWith(own);
}

/** Takes a note's body out, and the boxes that held nothing else (their rule and line break too). */
function takeOut(body: Element) {
  let box = parentOf(body);
  body.remove();
  while (box && box.tagName !== "BODY" && !box.textContent.trim() && !box.querySelector("img, sup")) {
    const up = parentOf(box);
    box.remove();
    box = up;
  }
}

export const styleOf = (el: Element) => el.getAttribute("style") ?? "";

/** The number a list line's label stands for ("3.", "c)", "iv."), or null for a bullet: Word's are bare letters of symbol faces. */
function numberOf(label: string): number | null {
  const last = /([\p{L}\p{N}]+)[^\p{L}\p{N}]*$/u.exec(label)?.[1].toLowerCase();
  if (!last || /^\p{L}+$/u.test(label)) return null;
  if (/^\d+$/.test(last)) return Number(last);
  if (!/^[ivx]+$/.test(last) && /^([a-z])\1*$/.test(last)) return last.charCodeAt(0) - 96 + 26 * (last.length - 1);
  return romanValue(last) ?? 1;
}

/** A list number as written, or NaN for one no list can have. */
const listNumber = (written: string | null) => {
  const number = parseInt(written ?? "", 10);
  return Math.abs(number) < 2 ** 31 ? number : NaN;
};

/**
 * A numbered list that jumps (an item's `value`) or counts down (`reversed`) is cut into lists side by side, each with
 * its first number: the editor only counts up, by one.
 */
export function splitNumberedLists(doc: Document) {
  for (const list of Array.from(doc.querySelectorAll("ol"))) {
    const reversed = list.getAttribute("reversed") !== null;
    const items = Array.from(list.children).filter((el) => el.tagName === "LI");
    const start = listNumber(list.getAttribute("start"));
    if (Number.isNaN(start)) list.removeAttribute("start");
    else list.setAttribute("start", String(start));
    let next = Number.isNaN(start) ? (reversed ? items.length : 1) : start;
    for (const item of items) {
      const value = listNumber(item.getAttribute("value"));
      const number = Number.isNaN(value) ? next : value;
      if (reversed || number !== next) {
        if (item !== items[0]) {
          const before = list.cloneNode(false) as Element;
          const nodes = Array.from(list.childNodes);
          before.append(...nodes.slice(0, nodes.indexOf(item)));
          list.before(before);
        }
        list.setAttribute("start", String(number));
      }
      next = number + (reversed ? -1 : 1);
    }
  }
}

const TAGS: Record<string, string> = { orderedList: "ol", bulletList: "ul", listItem: "li" };

/** Word writes a list as paragraphs, each with its level in the style and its number or bullet in the text. */
function wordLists(doc: Document) {
  type Line = { el: Element; list: string; item: ListItemAcc };
  const runs: Line[][] = [];
  for (const el of Array.from(doc.querySelectorAll("p"))) {
    // Word has nine levels; a section nested some thirty deep cannot be saved.
    const [, id, level, restart] = /mso-list:\s*(l\d+)\s+level([1-9])(?!\d)(\s+lfo\d+)?/i.exec(styleOf(el)) ?? [];
    const label = Array.from(el.querySelectorAll("span")).find((span) => /mso-list:\s*ignore/i.test(styleOf(span)));
    if (!id || !label) continue;
    const start = numberOf(label.textContent.trim().slice(0, 40)); // the search takes the square of its length
    const item: ListItemAcc = {
      kind: start === null ? "bullet" : "ordered",
      ilvl: Number(level) - 1,
      start: start ?? undefined,
      paragraph: { type: "paragraph" },
      list: start === null ? undefined : id + (restart ?? ""),
    };
    label.remove();
    const line: Line = { el, list: id + (restart ?? ""), item };
    const run = runs[runs.length - 1];
    let before = el.previousSibling;
    while (before && before.nodeType !== 1 && (before.nodeType === 8 || !before.textContent?.trim())) before = before.previousSibling;
    const follows = run && before === run[run.length - 1].el;
    if (follows && (item.ilvl > 0 || run.find((l) => l.item.ilvl === 0)?.list === line.list)) run.push(line);
    else runs.push([line]);
  }
  for (const run of runs) {
    const lines = new Map(run.map(({ el, item }) => [item.paragraph, el]));
    const draw = (node: JSONContent): Element => {
      const el = lines.get(node) ?? doc.createElement(TAGS[node.type!]);
      if (node.attrs?.start !== undefined) el.setAttribute("start", String(node.attrs.start));
      el.append(...(node.content ?? []).map(draw));
      return el;
    };
    const place = doc.createElement("div");
    run[0].el.before(place);
    place.replaceWith(...buildNestedList(run.map(({ item }) => item)).map(draw));
  }
}

/**
 * A browser reads the clipboard's style sheet onto the elements after us, and Word's brings its margins and line
 * heights back. So the rules are written onto the elements here, before their own styles, and the sheets go.
 */
function foldSheets(doc: Document) {
  const given = new Map<Element, Map<string, string>>();
  for (const sheet of Array.from(doc.querySelectorAll("style"))) {
    // Comments, and the rules that are no element's or not for every page (@font-face, @page, Word's @list, @media).
    const css = sheet.textContent.replace(/<!--|-->|\/\*[\s\S]*?\*\/|@[^{};]*(?:;|\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})/g, "");
    for (const rule of css.split("}")) {
      const [selector, rules = ""] = rule.split("{");
      let found: Element[] = [];
      try {
        found = Array.from(doc.querySelectorAll<Element>(selector.trim()));
      } catch {
        // A selector the browser does not know.
      }
      const says = declarations(rules);
      for (const el of found) {
        const all = given.get(el) ?? new Map<string, string>();
        given.set(el, all);
        for (const [name, value] of says) all.set(name, value);
      }
    }
    sheet.remove();
  }
  for (const [el, rules] of given)
    el.setAttribute("style", Array.from(new Map([...rules, ...declarations(styleOf(el))]), (rule) => rule.join(":")).join(";"));
}

/**
 * Word's comments: a mark in the text that links to a comment in a list at the end. A pair goes, and is counted; a
 * mark or a comment alone stays as it is, and is counted as another thing that did not come along.
 */
function dropComments(doc: Document, report: PasteReport) {
  const elements = () => Array.from(doc.querySelectorAll<Element>("*"));
  const isList = (el: Element) => /mso-element:\s*comment-list/i.test(styleOf(el));
  const isComment = (el: Element) => /mso-element:\s*comment(?![\w-])/i.test(styleOf(el));
  const lists = elements().filter(isList);
  const inList = (el: Element) => lists.some((list) => within(el, list));
  const comments = elements().filter((el) => isComment(el) && inList(el));
  const bodies = new Map<string, Element>();
  for (const el of elements()) {
    const name = el.getAttribute("name") ?? el.getAttribute("id");
    const comment = name && comments.find((box) => within(el, box));
    if (name && comment) bodies.set(name, comment);
  }
  const gone = new Set<Element>();
  for (const anchor of Array.from(doc.querySelectorAll<Element>("a"))) {
    if (!/^_msocom_/.test(goalOf(anchor)) || inList(anchor)) continue;
    const body = bodies.get(goalOf(anchor));
    if (!body) {
      report.other += 1;
      continue;
    }
    alone(anchor).remove();
    gone.add(body);
  }
  report.comments += gone.size;
  report.other += comments.filter((comment) => !gone.has(comment)).length;
  for (const body of gone) takeOut(body);
}

/** Word's drawn shapes, text boxes and equations have no place here; their words stay. */
function countObjects(doc: Document): number {
  return Array.from(doc.querySelectorAll<Element>("*")).filter((el) => {
    const tag = el.tagName.toUpperCase();
    // A text box is a shape with its words inside: one thing.
    if (tag === "V:SHAPE") return !Array.from(el.querySelectorAll("*")).some((inner) => inner.tagName.toUpperCase() === "W:TXBXCONTENT");
    if (tag === "O:OLEOBJECT") return /equation/i.test(el.getAttribute("progid") ?? "");
    return tag === "W:TXBXCONTENT" || tag === "M:OMATH";
  }).length;
}

/** What a word looks like, as far as the editor keeps it. */
type Look = { color?: ColourName; highlight?: ColourName; font?: string; size?: string; script?: "sup" | "sub" };
type Around = { look: Look; align?: string; link: boolean; heading: boolean };

export const declarations = (style: string) =>
  new Map(style.split(";").flatMap((rule): [string, string][] => {
    const at = rule.indexOf(":");
    return at < 0 ? [] : [[rule.slice(0, at).trim().toLowerCase(), rule.slice(at + 1).replace(/!important\s*$/i, "").trim()]];
  }));

/** A size in points, which the exports take it to be; other units are left to the document. */
function points(value: string): string | undefined {
  const [, number, unit] = /^(\d*\.?\d+)(pt|px)$/i.exec(value) ?? [];
  return number && Number(number) > 0 ? `${Math.round(Number(number) * (unit.toLowerCase() === "px" ? 7.5 : 10)) / 10}pt` : undefined;
}

/** The sizes of a `font` tag. "+1" and the like are left to the document. */
const FONT_SIZES: Record<string, string> = { 1: "8pt", 2: "10pt", 3: "12pt", 4: "14pt", 5: "18pt", 6: "24pt", 7: "36pt" };
const READ = /^(?:font-weight|font-style|text-decoration(?:-line)?|list-style-type|white-space)$/;
const ALIGN = /^(?:-webkit-)?(left|center|right|justify)$/i;
/** Only words in these are painted by a background: a page's or a cell's colour behind everything is no highlighter. */
const INLINE = /^(?:A|B|DEL|EM|FONT|I|INS|MARK|S|SPAN|STRIKE|STRONG|SUB|SUP|U)$/;

/**
 * Each run of words gets one `span` with the whole of its look: the editor holds one such mark for a word, so an inner
 * one with a colour alone would take away the font of the one round it. Element styles keep only what the editor reads
 * from them itself (bold, italic, lines through and under, alignment, list letters, meant spaces); margins, line
 * heights, indents and all of Word's `mso-` go. Inside a heading no font or size is kept, inside a link no colour or
 * underline.
 */
function restyle(el: Element, around: Around) {
  // Left as they are: our own footnote marker, and where a `span` written in would be read as words or thrown out.
  if (/^(?:HEAD|STYLE|SCRIPT|TITLE|TEXTAREA|IFRAME|XMP|NOEMBED|SVG|MATH)$/i.test(el.tagName) || el.getAttribute("data-footnote-id") !== null) return;
  const doc = el.ownerDocument;
  const css = declarations(styleOf(el));
  const link = around.link || (el.tagName === "A" && el.getAttribute("href") !== null);
  const heading = around.heading || /^H[1-6]$/.test(el.tagName);
  const look = { ...around.look };
  const font = el.tagName === "FONT";

  const family = css.get("font-family") ?? (font ? el.getAttribute("face") : null);
  if (family && !/^(?:inherit|initial|unset|revert|var\()/i.test(family)) look.font = safeFontFamily(family) ?? undefined;
  const size = points(css.get("font-size") ?? (font ? FONT_SIZES[el.getAttribute("size") ?? ""] ?? "" : ""));
  if (size) look.size = size;
  const color = css.get("color") ?? (font ? el.getAttribute("color") : null);
  if (color && !/^(?:inherit|unset|currentcolor)$/i.test(color)) look.color = pastedTextSwatch(color) ?? undefined;
  // A background that shows through (none, transparent) leaves the one behind it; white covers it.
  const behind = css.get("background-color") ?? css.get("background");
  const paint = INLINE.test(el.tagName) ? behind?.replace(/url\([^)]*\)/gi, "").match(/rgba?\([^)]*\)|#?[\w-]+/g)?.find(cssColourToHex) : undefined;
  if (paint) look.highlight = pastedHighlightSwatch(paint) ?? undefined;
  const vertical = css.get("vertical-align")?.toLowerCase();
  const word = /\bMso(Super|Sub)script\b/i.exec(el.getAttribute("class") ?? "")?.[1].toLowerCase();
  if (vertical === "super" || word === "super") look.script = "sup";
  else if (vertical === "sub" || word === "sub") look.script = "sub";
  else if (vertical) look.script = undefined;

  // On a table or a picture `align` is where it stands, not where its words do.
  const asked = css.get("text-align") ?? (/^(?:TABLE|IMG|HR)$/.test(el.tagName) ? null : el.getAttribute("align"));
  const align = ALIGN.exec(asked ?? "")?.[1].toLowerCase() ?? around.align;

  if (heading) look.font = look.size = undefined;
  if (link) look.color = undefined;

  // What the editor's own rules and its parser read from an element: a numbered list's letters, spaces that are meant.
  const kept = [...css].filter(([name, value]) => READ.test(name) && (name !== "white-space" || value.startsWith("pre")));
  const style = kept.flatMap(([name, value]) => {
    // The editor's bold is taken off by 400 inside a `b`, and by "normal" on the `b` itself (Google Docs).
    if (name === "font-weight" && /^(?:400|normal)$/.test(value)) return [`font-weight:${el.tagName === "B" ? "normal" : 400}`];
    if (!name.startsWith("text-")) return [`${name}:${value}`];
    const lines = link ? value.replace(/underline/i, "").trim() : value;
    return lines ? [`text-decoration:${lines}`] : [];
  });
  if (align && (asked || /^(?:P|H[1-6])$/.test(el.tagName))) style.unshift(`text-align:${align}`);
  if (style.length) el.setAttribute("style", style.join(";"));
  else el.removeAttribute("style");

  for (const child of Array.from(el.childNodes) as Element[]) {
    if (child.nodeType === 1) restyle(child, { look, align, link, heading });
    // Blank space between blocks is the html's own layout, not words.
    else if (child.nodeType === 3 && (child.textContent.trim() || INLINE.test(el.tagName))) wrap(child, look);
  }

  // A link's underline is its own; a span that is left with bold or italic alone would be read as an empty look.
  if (link && el.tagName === "U") el.replaceWith(...Array.from(el.childNodes));
  else if (el.tagName === "SPAN" && style.length) {
    const plain = doc.createElement("font");
    plain.setAttribute("style", style.join(";"));
    plain.append(...Array.from(el.childNodes));
    el.replaceWith(plain);
  }
}

/** Puts a text node into the `span`, and the `sup` or `sub`, that say its look. */
function wrap(text: Node, look: Look) {
  const doc = text.ownerDocument!;
  const css = [
    look.font && `font-family:${look.font}`,
    look.size && `font-size:${look.size}`,
    look.color && textColourCss(look.color),
    look.highlight && highlightCss(look.highlight),
  ].filter(Boolean);
  let box: Element | null = null;
  if (css.length) {
    box = doc.createElement("span");
    box.setAttribute("style", css.join(";"));
    if (look.color) box.setAttribute("data-colour", look.color);
    if (look.highlight) box.setAttribute("data-highlight", look.highlight);
  }
  let outer = box;
  if (look.script) {
    outer = doc.createElement(look.script);
    if (box) outer.append(box);
  }
  if (!outer) return;
  (text as ChildNode).replaceWith(outer);
  (box ?? outer).append(text);
}

/** False for a paste from this editor, and for html that has nothing to change or to count. */
export const needsNormalising = (html: string): boolean =>
  !html.includes("data-pm-slice") &&
  /style=|<style|<font\s|align=|<su[pb]\b|mso|<img\b|<ol\b[^>]*\sreversed\b|<li\b[^>]*\svalue\s*=|href\s*=\s*["']?(?:about:blank#|#(?:_ftn|_edn|ftnt|fn:?\d|cite_note-))/i.test(html);

export function normalisePastedHtml(html: string): { html: string; notes: PastedNote[]; report: PasteReport } {
  const source = html.replace(BLANK, "$1#");
  // Cells and rows copied with no table round them: the parser would drop their tags and run their words together.
  // A comment must match in one way only, ending at its first "-->": else a run of them takes exponential time.
  const bare = /^(?:<meta[^>]*>|<!--[^-]*(?:-(?!->)[^-]*)*-->|\s)*<(?:t[rdh]|tbody|thead)\b/i.test(source);
  const doc = new DOMParser().parseFromString(bare ? `<table>${source}</table>` : source, "text/html");
  readAddresses(doc.body);
  const { pairs, unmatched } = findNotes(doc.body);
  // A picture of ours (copied from a saved version) comes along.
  const pictures = Array.from(doc.querySelectorAll("img")).filter((img) => !img.closest("[data-asset-id]")).length;
  const report = { ...emptyReport(), footnotes: unmatched.length, pictures, other: countObjects(doc) };
  const notes = pairs.map(({ marker, text }) => {
    const id = crypto.randomUUID();
    mark(marker, id);
    return { id, text };
  });
  for (const { body } of pairs) takeOut(body);
  // In this order: the lists and comments are found by styles and classes that the last step takes away.
  foldSheets(doc);
  wordLists(doc);
  splitNumberedLists(doc);
  dropComments(doc, report);
  restyle(doc.documentElement, { look: {}, link: false, heading: false });
  return { html: doc.documentElement.innerHTML, notes, report };
}
