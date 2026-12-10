// Measuring helpers for page view: where an element sits, where a paragraph's
// lines end, and which character starts below a given y. Moved out of
// pagination.ts unchanged (card RP-1). This file imports nothing from
// pagination.ts, so no import cycle can form.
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
 * A paragraph's lines in client px: the lowest glyph bottom on each line and
 * the tallest glyph box. Text boxes whose centres sit within three quarters of
 * a glyph box of each other share a line, so a raised footnote number stays on
 * its line.
 */
export function glyphLines(el: HTMLElement, natural: (y: number) => number) {
  const rects: { top: number; bottom: number; height: number }[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const r of range.getClientRects())
      if (r.height > 0) {
        const top = natural(r.top);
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

/** Document position of the first character below client y `below` in `el`. */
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
    return r ? natural(r.top) + r.height : -Infinity;
  };
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const n = node.data.length;
    // Text drawn by an atom (a footnote number) has no position of its own.
    if (node.parentElement?.closest('[contenteditable="false"]') !== null &&
      el.contains(node.parentElement!.closest('[contenteditable="false"]')))
      continue;
    if (!n || bottom(node, n - 1) <= below) continue;
    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (bottom(node, mid) > below) hi = mid;
      else lo = mid + 1;
    }
    try {
      return view.posAtDOM(node, lo);
    } catch {
      return null;
    }
  }
  return null;
}
