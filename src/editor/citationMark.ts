import type { CitationPart } from "../research/citations";

// What the editor puts inside one footnote marker. Under APA an in-text citation is drawn as the
// citation itself, in the sentence; every other marker shows its footnote number. Runs after every
// transaction, so it writes only what changed (RP-16: rewriting every marker cost about 24 ms per keystroke).
const JOINED = "Citation, joined with the one before";
const drawn = new WeakMap<HTMLElement, string>();

function setAttr(el: HTMLElement, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/**
 * parts: the citation to draw; `[]` for a later mark of a merged cluster (drawn empty);
 * `undefined` for a numbered footnote, which shows `number` as it always has.
 * spaceBefore: draw one space before the citation (the text before it ends in neither a space nor "("). It is drawn
 * only: the saved text does not change, and the aria-label stays without it.
 */
export function drawCitationMark(
  el: HTMLElement,
  parts: CitationPart[] | undefined,
  number: number | undefined,
  spaceBefore = false,
): void {
  if (!parts) {
    const text = String(number ?? 1);
    if (el.classList.contains("cite-inline")) el.classList.remove("cite-inline");
    drawn.delete(el);
    if (el.textContent !== text) el.textContent = text;
    setAttr(el, "aria-label", `Edit footnote ${text}`);
    setAttr(el, "role", "button");
    return;
  }
  const text = parts.map((part) => part.text).join("");
  const space = spaceBefore && parts.length > 0;
  const drawnText = space ? ` ${text}` : text;
  const key = JSON.stringify(parts) + (space ? "+space" : "");
  if (!el.classList.contains("cite-inline")) el.classList.add("cite-inline");
  if (drawn.get(el) !== key || el.textContent !== drawnText) {
    const doc = el.ownerDocument;
    el.replaceChildren(
      ...(space ? [doc.createTextNode(" ")] : []),
      ...parts.map((part) => {
        if (!part.italic) return doc.createTextNode(part.text);
        const italic = doc.createElement("i");
        italic.textContent = part.text;
        return italic;
      }),
    );
    drawn.set(el, key);
  }
  setAttr(el, "aria-label", parts.length ? `Edit citation: ${text}` : JOINED);
  setAttr(el, "role", "button");
}
