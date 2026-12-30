import { useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { pageLeft, type PageRoom } from "../app/pageLeft";

export const FLOAT_GAP = 16;
/** The sidebar's resize clamp (ProjectSidebar.tsx): C3 renders min(prefs.width, floatFit.width). */
export const SIDEBAR_MIN = 190;
export const SIDEBAR_MAX = 520;
export const CARD_MIN = 280;
export const CARD_MAX = 360;

/** documentOnScreen false (a destination page or Versions covers the document): does not fit.
 *  key: any change re-measures (App folds in the project, destination, entry, zoom and
 *  focus mode -- none of them resizes the observed elements). */
export type FloatContext = {
  paged: boolean;
  split: boolean;
  documentOnScreen?: boolean;
  key?: string;
  /** Layout zoom (%): page view divides it out of the sheet's zoom to get its fit-to-pane scale. */
  zoom?: number;
};
export type Fit = { fits: boolean; width: number };

export function marginFit(side: "left" | "right", marginPx: number, wanted: number): Fit {
  const min = side === "left" ? SIDEBAR_MIN : CARD_MIN;
  const width = Math.min(wanted, marginPx - 2 * FLOAT_GAP);
  return { fits: width >= min, width: Math.max(0, width) };
}

/** Native WebKit (unlike Chromium) reports the rect of an element under CSS `zoom`
 * (the page sheet, Writer.tsx) in that element's own zoomed space: drawn size / zoom.
 * Probed once with a zoomed element. */
let unzoomedRects: boolean | undefined;
export function reportsUnzoomedRects() {
  if (unzoomedRects === undefined) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.appendChild(probe);
    unzoomedRects = probe.getBoundingClientRect().width > 75;
    probe.remove();
  }
  return unzoomedRects;
}

let barWidth: number | undefined;
/** The width the page's scroll bar takes (0 where it lies over the page), whether one shows now or not. Probed once. */
export function scrollBarWidth() {
  if (barWidth === undefined) {
    const probe = document.createElement("div");
    probe.className = "writer-scroll";
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:100px;overflow:scroll";
    document.body.appendChild(probe);
    barWidth = probe.offsetWidth - probe.clientWidth;
    probe.remove();
  }
  return barWidth;
}

/** The room the room rule has set left of the page (app/useWorkspaceFit.ts), read from `main.workspace`. */
export const pagePad = (host: HTMLElement) => parseFloat(host.style.getPropertyValue("--page-pad-start")) || 0;

/** The element's zoom times every ancestor's. */
export function totalZoom(el: Element | null) {
  let zoom = 1;
  if (typeof window === "undefined") return zoom;
  for (let n = el; n; n = n.parentElement) zoom *= parseFloat(getComputedStyle(n).zoom) || 1;
  return zoom;
}

export type Box = { left: number; right: number; top: number; bottom: number };

/** An element's box, or `r` inside it, in drawn pixels (WebKit reports a zoomed element's own space). */
export function drawnBox(el: Element | null, r: Box = el!.getBoundingClientRect()): Box {
  const zoom = totalZoom(el);
  const k = zoom !== 1 && reportsUnzoomedRects() ? zoom : 1;
  return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k };
}

/** A column's left/right in drawn pixels. */
export function drawnEdges(r: { left: number; right: number }, zoom: number, unzoomed: boolean) {
  return unzoomed && zoom !== 1 ? { left: r.left * zoom, right: r.right * zoom } : { left: r.left, right: r.right };
}

/** Widest the measured column can grow, in px, when its pane is squeezed (continuous view:
 * `.editor-paper` has max-width var(--page-width) and fills a narrower pane; the text column
 * inside is that width less the paper padding). undefined: the column keeps its width. */
function columnMaxWidth(doc: HTMLElement, ctx: FloatContext, width: number, zoom: number, unzoomed: boolean) {
  if (ctx.paged) return undefined;
  const paper = doc.closest<HTMLElement>(".editor-paper");
  if (!paper) return undefined;
  const max = parseFloat(getComputedStyle(paper).maxWidth);
  if (!Number.isFinite(max)) return undefined;
  // Everything in drawn px: the CSS max-width is unzoomed, the paper is drawn at its zoom, and
  // native WebKit reports rect widths in zoomed space (see drawnEdges).
  const k = unzoomed ? zoom : 1;
  return drawnColumnMax(max, totalZoom(paper), paper.getBoundingClientRect().width * k, width * k);
}

/** Widest the column can grow, in drawn px: the paper's unzoomed CSS max-width drawn at its zoom,
 * less the paper padding (paper width minus column width, both already drawn px). */
export function drawnColumnMax(cssMax: number, paperZoom: number, paperDrawn: number, columnDrawn: number) {
  return cssMax * paperZoom - (paperDrawn - columnDrawn);
}

/** How the measured column follows the workspace width: it is the room inside the editor viewport
 * (the workspace less `pad`: the page's insets and the scroll bar, plus the paper padding in continuous
 * view; the room rule's pads are no part of it) up to `colMax` (drawn px). Page view: the sheet scales down to the pane (Writer.tsx fitScale),
 * so its widest is the drawn sheet / fitScale. `skew` comes from the shapes, not from where the page stands: a
 * page that has yet to follow its pane's new width is off its centre for a frame. undefined: the column keeps its width. */
function columnGrowth(doc: HTMLElement, host: Element, ctx: FloatContext, width: number, zoom: number, unzoomed: boolean) {
  const viewport = doc.closest<HTMLElement>(".editor-viewport");
  if (!viewport) return undefined;
  const vs = getComputedStyle(viewport);
  const inset = parseFloat(vs.paddingLeft) - pagePad(host as HTMLElement);
  const hostPad = scrollBarWidth() + 2 * inset;
  const k = unzoomed ? zoom : 1;
  if (ctx.paged) {
    // The sheet's own zoom is layout zoom x fitScale; without the layout zoom assume it is unscaled.
    const own = parseFloat(getComputedStyle(doc).zoom) || 1;
    const colMax = ctx.zoom ? (width * k * ctx.zoom) / 100 / own : width * k;
    return { colMax, pad: hostPad, inset, skew: -scrollBarWidth() / 2 };
  }
  const colMax = columnMaxWidth(doc, ctx, width, zoom, unzoomed);
  const paper = doc.closest<HTMLElement>(".editor-paper");
  if (colMax === undefined || !paper) return undefined;
  const p = paper.getBoundingClientRect(), d = doc.getBoundingClientRect();
  const skew = ((d.left - p.left - p.right + d.right) * k - scrollBarWidth()) / 2;
  return { colMax, pad: hostPad + (p.width - width) * k, inset, skew };
}

/** Measured elements: .editor-paper (paged), .writing-surface (continuous),
 * .format-bar, .find-bar (when open) and .pane-footer. */
export function documentEdges(root: ParentNode, ctx: FloatContext) {
  if (ctx.split || ctx.documentOnScreen === false) return null;
  const doc = root.querySelector<HTMLElement>(ctx.paged ? ".editor-paper" : ".writing-surface");
  if (!doc) return null;
  const r = doc.getBoundingClientRect();
  const bar = root.querySelector<HTMLElement>(".format-bar");
  const footer = root.querySelector<HTMLElement>(".pane-footer");
  const focus = root.querySelector<HTMLElement>(".writer[data-focus-toolbar]");
  const barBottom = bar?.getBoundingClientRect().bottom ?? r.top;
  const writer = focus?.getBoundingClientRect();
  const band = focus ? parseFloat(getComputedStyle(focus).getPropertyValue("--control-height")) +
    2 * parseFloat(getComputedStyle(focus).getPropertyValue("--space-1")) : 0;
  // The Find bar opens under the format bar: the sidebar starts under it, not over it.
  const findBottom = root.querySelector<HTMLElement>(".find-bar")?.getBoundingClientRect().bottom;
  const top = Math.max(focus && writer ? writer.top + band : barBottom, findBottom ?? -Infinity);
  const bottom = footer?.getBoundingClientRect().top ?? (typeof window === "undefined" ? 0 : window.innerHeight);
  const zoom = totalZoom(doc);
  const unzoomed = zoom !== 1 && reportsUnzoomedRects();
  const { left, right } = drawnEdges(r, zoom, unzoomed);
  const growth = "getBoundingClientRect" in root ? columnGrowth(doc, root as Element, ctx, r.width, zoom, unzoomed) : undefined;
  return { left, right, top, bottom, ...growth };
}

/** What the right and left of the workspace row can hold, in px. sidebar: the room the pinned
 * sidebar takes when it is docked (0 when it never docks). aside: the room an open right aside
 * takes (panel + resizer; 0 when none). asideStays: the card cannot replace it (fragment library,
 * full research panel), so it is there whatever the right side decides. history: the room History
 * takes. cards: the room comment cards take beside the page when the sidebar floats or not and the
 * citation card shows or not -- asked for each state, never read from the screen, or the two would
 * change each other for ever. */
export type Room = {
  sidebar: number; aside: number; asideStays: boolean; history?: number;
  cards?: (floatLeft: boolean, card: boolean) => number;
};

/** The workspace row, measured the same in every state: row width, how the column follows the
 * workspace (pad/colMax; colMax alone: a fixed column), the page's own room on each side inside `pad`,
 * and skew = (left - right margin) / 2 where nothing moves the page off its centre. */
export type Row = { row: number; colMax: number; pad?: number; inset?: number; skew: number };

/** The room of the floating sidebar and of the floating citation card, 0 for one that is docked, for `pageLeft`. */
export const betweenFloats = (sidebar: number, card: boolean, inset: number, cards: number) => ({
  left: { room: sidebar, least: sidebar ? sidebar + 2 * FLOAT_GAP : inset },
  right: { room: card ? CARD_MAX + FLOAT_GAP : 0, least: card ? cards + CARD_MAX + 2 * FLOAT_GAP : cards || inset },
});

const none: Fit = { fits: false, width: 0 };

/** Both sides decided together. Each candidate end state (both floating, sidebar only, card only,
 * neither) is laid out from the row alone -- workspace = row less what stays docked, column =
 * min(colMax, workspace - pad), where the room rule puts the page -- and the most floating one whose margins fit wins.
 * Nothing here depends on what is docked now, so the result holds in the state it produces. */
export function jointFit(row: Row, room: Room, sidebarWanted: number) {
  for (const [floatLeft, card] of [[true, true], [true, false], [false, true], [false, false]]) {
    const pane = row.row - (floatLeft ? 0 : room.sidebar) - (room.history ?? 0) - (room.asideStays || !card ? room.aside : 0);
    const column = row.pad === undefined ? row.colMax : Math.min(row.colMax, pane - row.pad);
    const { inset = 0 } = row;
    const cards = room.cards?.(floatLeft, card) ?? 0;
    // No pad (a column that keeps its width): the middle of its pane.
    const sides = (between?: PageRoom["between"]) => {
      const centre = row.pad === undefined ? pane / 2
        : pageLeft({ pane, page: column + row.pad - 2 * inset, inset, column: cards || inset, between }).centre;
      return {
        left: floatLeft ? marginFit("left", centre - column / 2 + row.skew, sidebarWanted) : none,
        right: card ? marginFit("right", pane - centre - column / 2 - row.skew - cards, CARD_MAX) : none,
      };
    };
    const { left, right } = sides();
    if ((floatLeft && !left.fits) || (card && !right.fits)) continue;
    // Which state shows is settled; with the sidebar and a side panel both there, the page then stands midway (fitPage).
    const both = room.sidebar > 0 && room.aside > 0 && (floatLeft || !cards);
    return both ? sides(betweenFloats(floatLeft ? room.sidebar : 0, card && !room.asideStays, inset, cards)) : { left, right };
  }
  return { left: none, right: none };
}

export function useMarginFit(
  root: RefObject<HTMLElement | null>,
  ctx: FloatContext,
  enabled: boolean,
  sidebarWidth: number,
  room: () => Room,
) {
  const [value, setValue] = useState({ left: { fits: false, width: 0 }, right: { fits: false, width: 0 }, top: 0, bottom: 0 });
  // The latest render's room (it reads App state), not the one from when the effect ran.
  const roomRef = useRef(room);
  roomRef.current = room;
  useEffect(() => {
    if (!enabled) { setValue({ left: { fits: false, width: 0 }, right: { fits: false, width: 0 }, top: 0, bottom: 0 }); return; }
    const host = root.current;
    if (!host) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const e = documentEdges(host, ctx);
      if (!e) { setValue({ left: { fits: false, width: 0 }, right: { fits: false, width: 0 }, top: 0, bottom: 0 }); return; }
      const rect = host.getBoundingClientRect();
      const row = (host.parentElement ?? host).getBoundingClientRect().width;
      const skew = e.skew ?? ((e.left - rect.left) - (rect.right - e.right)) / 2;
      const fit = jointFit({ row, colMax: e.colMax ?? e.right - e.left, pad: e.pad, inset: e.inset, skew }, roomRef.current(), sidebarWidth);
      setValue({ ...fit, top: e.top, bottom: e.bottom });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    const target = host.querySelector(ctx.paged ? ".editor-paper" : ".writing-surface");
    if (target) observer.observe(target);
    // Opening or closing the Find bar changes the scroll area's height (and the sidebar's top).
    const scroller = host.querySelector(".writer-scroll");
    if (scroller) observer.observe(scroller);
    // WS-10b: the format bar mounts only once the editor exists, after the first measure took the
    // sheet's top for the sidebar's. Re-measure when it mounts and commit before the next paint,
    // so the sidebar is never drawn over the bar, not even for a frame.
    const writer = host.querySelector(".writer");
    const mounts = new MutationObserver(() => flushSync(measure));
    if (writer) mounts.observe(writer, { childList: true });
    window.addEventListener("resize", schedule);
    measure();
    return () => { observer.disconnect(); mounts.disconnect(); window.removeEventListener("resize", schedule); if (frame) cancelAnimationFrame(frame); };
  }, [root, ctx.paged, ctx.split, ctx.documentOnScreen, ctx.key, ctx.zoom, enabled, sidebarWidth]);
  return value;
}
