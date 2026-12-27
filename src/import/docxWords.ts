// How the words a Word file shows are read, the same in the body (docxImport), its notes and its comments.
import { assertTreeDepth } from "./importLimits";

export const childNamed = (el: Element | null | undefined, name: string): Element | undefined =>
  el ? Array.from(el.children).find((child) => child.localName === name) : undefined;

/** A Word attribute, whatever the file calls Word's namespace: "w" as Word writes it, none, or another name. */
export const wordAttr = (el: Element | null | undefined, name: string): string | null =>
  el
    ? (el.getAttribute(`w:${name}`) ??
      el.getAttribute(name) ??
      el.getAttributeNS("http://schemas.openxmlformats.org/wordprocessingml/2006/main", name))
    : null;

/** Word's on or off value: on unless it says 0, false or off. */
export const isOn = (value: string | null): boolean => !["0", "false", "off"].includes(value ?? "");

/** Words, a table's row or its cell, deleted or moved away under tracked changes: never read. */
export const takenAway = (el: Element): boolean =>
  el.localName === "del" ||
  el.localName === "moveFrom" ||
  (el.localName === "tr" && !!childNamed(childNamed(el, "trPr"), "del")) ||
  (el.localName === "tc" && !!childNamed(childNamed(el, "tcPr"), "cellDel"));

/** A paragraph deleted whole: its mark is taken away and it shows nothing. Read, it would be an empty line. */
export function paragraphTakenAway(p: Element): boolean {
  const mark = childNamed(childNamed(p, "pPr"), "rPr");
  const showsRun = (el: Element): boolean => shownChildren(el).some((child) => child.localName === "r" || showsRun(child));
  return !!mark && Array.from(mark.children).some(takenAway) && !showsRun(p);
}

/**
 * What is read in place of an element: nothing of words taken away, and of mc:AlternateContent (Word wraps an emoji
 * so) its fallback alone.
 */
export function readAs(el: Element): Element | null {
  if (takenAway(el)) return null;
  if (el.localName !== "AlternateContent") return el;
  return childNamed(el, "Fallback") ?? null;
}

/** An element's children as read, with a fallback's own children in place of the two branches. */
export function shownChildren(parent: Element): Element[] {
  return Array.from(parent.children).flatMap((child) => {
    const el = readAs(child);
    return !el ? [] : el.localName === "Fallback" ? shownChildren(el) : [el];
  });
}

/** What a content control (w:sdt) or custom XML wrapper holds, or null: not a wrapper, or a control still showing Word's prompt ("Click or tap here to enter text."), which is not writing. */
export function wrapperContent(el: Element): Element | null {
  if (el.localName === "customXml") return el;
  if (el.localName !== "sdt") return null;
  const prompt = childNamed(childNamed(el, "sdtPr"), "showingPlcHdr");
  if (prompt && isOn(wordAttr(prompt, "val"))) return null;
  return childNamed(el, "sdtContent") ?? null;
}

/** What one child of a run says: its words, a tab or a line break; null for anything else. */
export function wordsOf(el: Element): string | null {
  switch (el.localName) {
    case "t":
      return el.textContent;
    case "tab":
    case "ptab":
      return "\t";
    case "br":
    case "cr":
      return "\n";
    case "noBreakHyphen":
      return "-"; // the PDF exporter has no sure glyph for U+2011, so it is an ordinary hyphen
    default:
      return null;
  }
}

/**
 * The words of a note or a comment, a string to a paragraph, a table's paragraphs among them. `leftOut` is asked of
 * each element met; true keeps the walk out of it.
 */
export function paragraphsShown(root: Element, leftOut: (el: Element) => boolean): string[] {
  const paragraphs = [""];
  const walk = (parent: Element, depth: number): void => {
    assertTreeDepth(depth);
    const inRun = parent.localName === "r"; // a w:tab under w:tabs is a setting
    for (const el of shownChildren(parent)) {
      if (leftOut(el)) continue;
      const words = inRun || el.localName === "t" ? wordsOf(el) : null;
      if (words !== null) paragraphs[paragraphs.length - 1] += words;
      else if (el.localName === "sdt") {
        const content = wrapperContent(el);
        if (content) walk(content, depth + 1);
      } else {
        if (el.localName === "p") paragraphs.push("");
        walk(el, depth + 1);
      }
    }
  };
  walk(root, 1);
  return paragraphs;
}
