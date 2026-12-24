import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { X } from "lucide-react";
import { reportsUnzoomedRects, totalZoom } from "./floating";

export type NoticeAction = { label: string; run: () => void };
type NoticeProps = {
  text: string;
  action?: NoticeAction;
  style?: CSSProperties;
  onDismiss: () => void;
  /** How long it stays, from when it came or was last held. */
  lingerMs: number;
  boxRef: RefObject<HTMLDivElement | null>;
  /** Which notice it is: another one starts the time again. */
  turn: number;
};

type Box = { left: number; right: number; top: number; bottom: number };

const DEFAULT_BOTTOM = 16;

function isVisible(el: Element): boolean {
  const s = getComputedStyle(el);
  if (s.display === "none" || s.visibility === "hidden") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function drawnBox(el: Element): Box {
  const r = el.getBoundingClientRect();
  const zoom = totalZoom(el);
  const k = zoom !== 1 && reportsUnzoomedRects() ? zoom : 1;
  return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k };
}

function intersects(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

type EditorDom = HTMLElement & {
  editor?: {
    view?: {
      state: { selection: { head: number } };
      domAtPos: (pos: number) => { node: Node; offset: number };
      coordsAtPos: (pos: number, side?: number) => { left: number; right: number; top: number; bottom: number };
    };
  };
};

function findCaretBox(): { scroller: HTMLElement; box: Box } | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && sel.focusNode) {
    const focusEl = sel.focusNode instanceof Element ? sel.focusNode : sel.focusNode.parentElement;
    const scroller = focusEl?.closest<HTMLElement>(".writer-scroll");
    if (scroller) {
      const cell = focusEl?.closest<HTMLElement>("td, th");
      if (cell && scroller.contains(cell)) return { scroller, box: drawnBox(cell) };
      const range = document.createRange();
      range.setStart(sel.focusNode, sel.focusOffset);
      range.collapse(true);
      const r = range.getBoundingClientRect();
      if (r.height > 0) {
        const zoom = totalZoom(focusEl);
        const k = zoom !== 1 && reportsUnzoomedRects() ? zoom : 1;
        return {
          scroller,
          box: { left: r.left * k, right: Math.max(r.right, r.left + 1) * k, top: r.top * k, bottom: r.bottom * k },
        };
      }
      if (focusEl) return { scroller, box: drawnBox(focusEl) };
    }
  }
  const pm =
    document.querySelector<EditorDom>(".split-pane[data-focused] .ProseMirror") ??
    document.querySelector<EditorDom>(".writer .ProseMirror");
  const scroller = pm?.closest<HTMLElement>(".writer-scroll");
  const view = pm?.editor?.view;
  if (!scroller || !view) return null;
  const head = view.state.selection.head;
  const domAt = view.domAtPos(head);
  const el = domAt.node instanceof Element ? domAt.node : domAt.node.parentElement;
  const cell = el?.closest<HTMLElement>("td, th");
  if (cell && scroller.contains(cell)) return { scroller, box: drawnBox(cell) };
  const c = view.coordsAtPos(head, 1);
  const zoom = totalZoom(pm);
  const k = zoom !== 1 && reportsUnzoomedRects() ? zoom : 1;
  return {
    scroller,
    box: { left: c.left * k, right: Math.max(c.right, c.left + 1) * k, top: c.top * k, bottom: c.bottom * k },
  };
}

export default function Notice({ text, action, style, onDismiss, lingerMs, boxRef: ref, turn }: NoticeProps) {
  const didScroll = useRef(false);
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; }, [onDismiss]);
  // It waits while the pointer is on one of its buttons (the rest of it lets the pointer through) or focus is
  // inside it, and then has its whole time again.
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const point = { onPointerEnter: () => setPointed(true), onPointerLeave: () => setPointed(false) };
  const held = pointed || focused;
  const since = useRef(0);
  useEffect(() => { since.current = performance.now(); }, [held, turn]);
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dismiss.current(), since.current + lingerMs - performance.now());
    return () => window.clearTimeout(timer);
  }, [held, turn, lingerMs]);

  useLayoutEffect(() => {
    didScroll.current = false;
  }, [!!action, text]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // MAC-1: the notice does not move under a pointer pressed on it. A press on its Undo that closes a menu (the
    // Popover closes on pointerdown) would raise the notice before the release, and the click would miss the
    // button. The move waits for the release, and for the frame after it, so the click lands first.
    let pressed = false;
    let waiting = false;
    let frame = 0;
    const down = (event: PointerEvent) => {
      if (el.contains(event.target as Node)) pressed = true;
    };
    const up = () => {
      pressed = false;
      if (waiting) frame = requestAnimationFrame(place);
      waiting = false;
    };
    const place = () => {
      if (pressed) {
        waiting = true;
        return;
      }
      const rawSpace2 = parseFloat(getComputedStyle(el).getPropertyValue("--space-2"))
        || parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-2"));
      const space2 = Number.isFinite(rawSpace2) && rawSpace2 > 0 ? rawSpace2 : 8;
      // A revealed sidebar overlay (an unpinned or tucked sidebar) is drawn above the notice: the
      // notice narrows to start --space-2 right of the sidebar's edge instead of sliding under it.
      // The edge is the sidebar's laid-out width, not its box, which is still sliding in.
      el.style.maxWidth = "";
      const overlay = document.querySelector<HTMLElement>(".sidebar-shell.is-overlay.is-revealed");
      const sidebar = overlay?.querySelector<HTMLElement>(".sidebar");
      if (overlay && sidebar) {
        const edge = overlay.getBoundingClientRect().left + sidebar.offsetWidth + space2;
        const box = el.getBoundingClientRect();
        // Never under 160 px: past that (a very wide panel in a narrow window) the overlay may cover its start.
        if (box.left < edge) el.style.maxWidth = `${Math.max(160, box.right - edge)}px`;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      // An open menu or popover keeps the notice in its corner: the raise is for footers and the
      // caret, and a raised notice must not sit over a menu's rows (the Export popover's PDF row at
      // 1280 x 480, since RD-1 added its "Section headings" row).
      if (Array.from(document.querySelectorAll('.popover:not([data-state="closing"])')).some(isVisible)) {
        el.style.bottom = "";
        return;
      }

      const footers = Array.from(document.querySelectorAll<HTMLElement>(".pane-footer")).filter((f) => {
        if (!isVisible(f)) return false;
        const r = f.getBoundingClientRect();
        return r.left < rect.right && rect.left < r.right;
      });
      if (footers.length === 0) {
        el.style.bottom = "";
        return;
      }

      const minFooterTop = Math.min(...footers.map((f) => f.getBoundingClientRect().top));
      const bottomPx = Math.max(DEFAULT_BOTTOM, window.innerHeight - minFooterTop + space2);
      el.style.bottom = `${bottomPx}px`;

      const placed = el.getBoundingClientRect();
      const obstacles = Array.from(
        document.querySelectorAll<HTMLElement>(".editor-paper, .pane-footer span, .research-aside, .versions, .citation-card-float, .comment-card, .comment-rail"),
      ).filter(isVisible);
      const meetsDeskObstacle = obstacles.some((obs) => intersects(placed, drawnBox(obs)));
      if (!meetsDeskObstacle || didScroll.current) return;

      const caret = findCaretBox();
      if (!caret || !intersects(placed, caret.box)) return;
      const delta = Math.ceil(caret.box.bottom - (placed.top - space2));
      if (delta > 0) {
        caret.scroller.scrollBy(0, delta);
        didScroll.current = true;
      }
    };

    place();
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    const ro = new ResizeObserver(place);
    // Also the footers that come after it, as when a project is opened while it shows.
    const watchFooters = () => document.querySelectorAll<HTMLElement>(".pane-footer").forEach((f) => ro.observe(f));
    watchFooters();
    window.addEventListener("resize", place);
    // A menu opening or closing, or the sidebar overlay showing or hiding, while the notice shows
    // places it again (before that frame paints).
    // Only those changes run it, not every edit to the page (no layout reads while typing).
    const isMenu = (n: Node) => n instanceof Element && (n.matches(".popover, .pane-footer") || !!n.querySelector(".popover, .pane-footer"));
    const menus = new MutationObserver((records) => {
      const moved = records.some((r) =>
        r.type === "attributes"
          ? (r.target as Element).classList.contains("sidebar-shell")
          : [...r.addedNodes, ...r.removedNodes].some(isMenu),
      );
      if (moved) {
        watchFooters();
        place();
      }
    });
    menus.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    return () => {
      ro.disconnect();
      menus.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      cancelAnimationFrame(frame);
    };
  }, [!!action, text, style?.right]);

  return (
    <div ref={ref} className="notice" role="status" style={style} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
      <span>{text}</span>
      {action && <button {...point} onClick={action.run}>{action.label}</button>}
      <button {...point} aria-label="Dismiss notification" onClick={onDismiss}>
        <X size={16} />
      </button>
    </div>
  );
}
