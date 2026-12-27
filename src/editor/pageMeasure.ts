// Measuring helpers for page view: where an element sits, where a paragraph's
// lines end, and which character starts below a given y. This file imports
// nothing from pagination.ts, so no import cycle can form.
import type { EditorView } from "@tiptap/pm/view";

/**
 * Unzoomed layout offset of `el` from the top of `ancestor` (which must be
 * positioned), in whole px. offsetTop is reported in unzoomed CSS px in both
 * Chromium and WebKit, so it never drifts with zoom.
 */
export function offsetWithin(el: HTMLElement, ancestor: HTMLElement) {
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    y += node.offsetTop;
    const parent: Element | null = node.offsetParent;
    if (parent === ancestor) return y;
    node = parent instanceof HTMLElement ? parent : null;
  }
  return node === ancestor ? y : NaN;
}

let marginCache = new WeakMap<Element, { mt: number; mb: number }>();

/** An element's top and bottom margin in px, read once and cached until `resetMarginCache`. */
export function getMargins(dom: HTMLElement): { mt: number; mb: number } {
  let margins = marginCache.get(dom);
  if (!margins) {
    const style = getComputedStyle(dom);
    margins = {
      mt: parseFloat(style.marginTop) || 0,
      mb: parseFloat(style.marginBottom) || 0,
    };
    marginCache.set(dom, margins);
  }
  return margins;
}

/** Drops every cached margin (after a layout or document-setting change). */
export function resetMarginCache(): void {
  marginCache = new WeakMap();
}

/**
 * How far down (client px) raised or lowered text of `el` has to move to stand on its line's baseline again; 0 for any
 * other text. Both engines raise by a third and lower by a fifth of the parent's letter size, and 1 px. Moved back, its
 * smaller box ends no lower than the words beside it, so it never decides where a line is or ends unless it is alone there.
 */
export function scriptShift(node: Text, el: HTMLElement) {
  let shift = 0;
  for (let s = node.parentElement; s && s !== el; s = s.parentElement) {
    if (!/^SU[BP]$/.test(s.tagName)) continue;
    const align = getComputedStyle(s).verticalAlign;
    const size = parseFloat(getComputedStyle(s.parentElement!).fontSize);
    if (align === "super") shift += size / 3 + 1;
    else if (align === "sub") shift -= size / 5 + 1;
  }
  return shift && (shift * el.getBoundingClientRect().width) / el.offsetWidth;
}

/**
 * A paragraph's lines in client px: the lowest glyph bottom on each line and
 * the tallest glyph box. Text boxes whose centres sit within three quarters of
 * a glyph box of each other share a line.
 */
export function glyphLines(el: HTMLElement, natural: (y: number) => number) {
  const rects: { top: number; bottom: number; height: number }[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    const shift = scriptShift(node as Text, el);
    for (const r of range.getClientRects())
      if (r.height > 0) {
        const top = natural(r.top) + shift;
        rects.push({ top, bottom: top + r.height, height: r.height });
      }
  }
  const lineHeight = Math.max(0, ...rects.map((r) => r.height));
  rects.sort((a, b) => a.top + a.bottom - b.top - b.bottom);
  const bottoms: number[] = [];
  let center = -Infinity;
  for (const r of rects) {
    const c = (r.top + r.bottom) / 2;
    if (c - center > (lineHeight * 3) / 4) {
      bottoms.push(r.bottom);
      center = c;
    } else bottoms[bottoms.length - 1] = Math.max(bottoms[bottoms.length - 1], r.bottom);
  }
  return { bottoms, lineHeight };
}

/** The first index below `n` that `accepts`, which is false up to some index and true from it on; else the last one. */
export function firstIndex(n: number, accepts: (index: number) => boolean) {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (accepts(mid)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** Document position of the first character, or footnote number, below client y `below` in `el`. */
export function firstCharBelow(
  view: EditorView,
  el: HTMLElement,
  below: number,
  natural: (y: number) => number,
) {
  const range = document.createRange();
  const bottom = (node: Text, k: number) => {
    range.setStart(node, k);
    range.setEnd(node, k + 1);
    const rects = range.getClientRects();
    const r = rects[rects.length - 1];
    return r ? natural(r.top) + r.height + scriptShift(node, el) : -Infinity;
  };
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    // Text drawn by an atom (a footnote number) has one position, before its first character.
    const atom = node.parentElement!.closest('[contenteditable="false"]');
    const n = atom && el.contains(atom) ? 1 : node.data.length;
    if (!n || bottom(node, n - 1) <= below) continue;
    const at = firstIndex(n, (k) => bottom(node, k) > below);
    try {
      return view.posAtDOM(node, at);
    } catch {
      return null;
    }
  }
  return null;
}
