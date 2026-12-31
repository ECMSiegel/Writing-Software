import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { useOptionalAppContext } from "../actions/context";
import { RAIL_ROOM } from "../app/workspaceFit";
import { drawnEdges, reportsUnzoomedRects, totalZoom } from "../components/floating";
import { previewText, useSpyDock } from "../components/scrollspy";
import { SpyRail, type RailItem } from "../components/SpyRail";
import { tipHost } from "../components/tipPlacement";
import { drawnIn, lineSpan } from "../editor/restorePlace";
import { commentHighlightsKey } from "./commentHighlights";
import { commentsOfDeletedSections, onWords, railOrder } from "./commentOrder";
import { askFocus, useCommentView } from "./commentViewStore";
import { isFinger } from "../touchInput";
import "../components/overflow-tip.css";
import "./comment-rail.css";

/** A dash and what its card says. */
type Dash = RailItem & { quote: string; text: string };

/** Right-edge comment rail: wraps `SpyRail` (the sidebar's rail) with one dash per shown comment and one last
 *  dash for comments from deleted sections. Hidden whenever the strip right of the words is narrower than `RAIL_ROOM`. */
export function CommentRail({ editors, scrollerRef }: {
  editors: Record<string, Editor | null>;
  scrollerRef: RefObject<HTMLDivElement | null>;
}) {
  const ctx = useOptionalAppContext();
  const { on, selectedId, showResolved } = useCommentView();
  const project = ctx?.project ?? null;
  const order = useMemo(() => (on && project ? railOrder(project, showResolved) : []), [on, project, showResolved]);
  // `open`: the ids of the comments on screen, joined.
  const [drawn, setDrawn] = useState({ height: 0, room: false, open: "" });
  const wordsMoved = useRef(() => {});
  const some = order.length > 0;

  // Where the words stand is measured when they can have moved, and kept from the top of the scrolled content; a
  // scroll only compares numbers (K8.1).
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!some || !scroller) return;
    let frame = 0;
    let stale = true;
    let room = false;
    let spans = new Map<string, { start: number; end: number }>();
    const surfaces = [...scroller.querySelectorAll<HTMLElement>(".writing-surface")];
    const measure = () => {
      const box = scroller.getBoundingClientRect();
      const rights = surfaces.filter((s) => s.getClientRects().length)
        .map((s) => drawnEdges(s.getBoundingClientRect(), totalZoom(s), reportsUnzoomedRects()).right);
      room = rights.length > 0 && box.left + scroller.clientWidth - Math.max(...rights) >= RAIL_ROOM;
      spans = new Map();
      if (!room) return;
      const down = scroller.scrollTop - box.top;
      for (const editor of Object.values(editors)) {
        if (!editor || editor.isDestroyed || !drawnIn(editor)) continue;
        // C7 holds where each comment's words are now, also while they are being typed.
        for (const { id, from } of commentHighlightsKey.getState(editor.state) ?? []) {
          const line = lineSpan(editor, from);
          if (line) spans.set(id, { start: line.start + down, end: line.end + down });
        }
      }
    };
    const draw = () => {
      frame = 0;
      if (stale) measure();
      stale = false;
      const height = scroller.clientHeight;
      const top = scroller.scrollTop;
      const open = [...spans].filter(([, s]) => s.end >= top && s.start <= top + height).map(([id]) => id).join(" ");
      setDrawn((was) => (was.height === height && was.room === room && was.open === open ? was : { height, room, open }));
    };
    const onScroll = () => { frame ||= requestAnimationFrame(draw); };
    const moved = () => { stale = true; onScroll(); };
    draw();
    wordsMoved.current = moved;
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const resize = new ResizeObserver(moved);
    for (const el of [scroller, scroller.querySelector(".editor-viewport"), ...surfaces]) if (el) resize.observe(el);
    return () => {
      wordsMoved.current = () => {};
      scroller.removeEventListener("scroll", onScroll);
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [some, editors, scrollerRef]);
  useLayoutEffect(() => wordsMoved.current(), [order]);

  if (!project || !ctx || !some || !drawn.room) return null;

  const deleted = commentsOfDeletedSections(project, showResolved);
  const open = new Set(drawn.open.split(" "));
  const dashes = order.map((entry): Dash => {
    const c = entry.kind === "comment" ? entry.comment : deleted[0];
    const chosen = entry.kind === "comment" ? c.id === selectedId : deleted.some((d) => d.id === selectedId);
    return {
      id: c.id,
      title: entry.kind === "deleted" ? `comments from deleted sections (${entry.count})` : previewText(c.text, 60) || previewText(c.quote, 60) || "comment",
      state: chosen ? "active" : open.has(c.id) ? "open" : "idle",
      onActivate: () => {
        ctx.app.goToComment(c.id);
        // Chosen already, and no words to take the caret: its card takes the keyboard.
        if (chosen && !onWords(project, c)) askFocus(c.id);
      },
      quote: entry.kind === "deleted" ? `From deleted sections (${entry.count})` : c.quote || "On the whole section",
      text: previewText(c.text, 240),
    };
  });
  return <CommentRailView dashes={dashes} height={drawn.height} />;
}

/** The dash that had the keyboard when its section replaced the one on screen, and the rail with it. */
let back: string | undefined;

/** Mounted only while it is drawn, so `useSpyDock` finds its element. */
function CommentRailView({ dashes, height }: { dashes: Dash[]; height: number }) {
  const railRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const [shown, setShown] = useState<{ line: HTMLElement; byKey: boolean } | null>(null);
  const dash = shown && dashes.find((d) => d.id === shown.line.dataset.rowId && shown.line.isConnected);
  useSpyDock(railRef);
  useLayoutEffect(() => {
    const rail = railRef.current!;
    if (back && document.activeElement === document.body) rail.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(back)}"]`)?.focus();
    back = undefined;
    return () => { back = rail.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.rowId : undefined; };
  }, []);

  const place = () => {
    const tip = tipRef.current;
    if (!tip || !shown) return;
    tip.style.left = tip.style.top = "0px";
    const origin = tip.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(tip).getPropertyValue("--space-3"));
    const { documentElement: root } = document;
    // Left of the longest line, level with its own (picture 04): no other dash is under the card.
    const line = shown.line.getBoundingClientRect();
    const left = Math.max(gap, line.right - shown.line.offsetWidth - gap - origin.width);
    const top = Math.max(gap, Math.min((line.top + line.bottom - origin.height) / 2, root.clientHeight - gap - origin.height));
    tip.style.left = `${left - origin.left}px`;
    tip.style.top = `${top - origin.top}px`;
  };
  useLayoutEffect(place);

  useLayoutEffect(() => {
    if (!shown?.byKey) return;
    shown.line.setAttribute("aria-describedby", tipId);
    return () => shown.line.removeAttribute("aria-describedby");
  }, [shown, tipId]);

  useEffect(() => {
    if (!shown) return;
    if (!dash) return setShown(null); // its comment is gone
    const hide = () => setShown(null);
    // A card shown by key follows its dash while the rail scrolls to it, as OverflowTip's does.
    const onScroll = () => {
      const rail = shown.line.parentElement!.getBoundingClientRect();
      const line = shown.line.getBoundingClientRect();
      if (shown.byKey && line.bottom > rail.top && line.top < rail.bottom) place();
      else hide();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // A card that is only under the pointer leaves Escape to what is open (Find, the palette, a menu).
      if (shown.byKey) {
        event.preventDefault();
        event.stopPropagation();
      }
      hide();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [shown, !dash]);

  const show = (event: SyntheticEvent, byKey: boolean) => {
    const line = (event.target as Element).closest<HTMLElement>(".spy-line");
    if (line && (!byKey || line.matches(":focus-visible"))) setShown({ line, byKey });
  };
  const leave = (byKey: boolean) => setShown((was) => (was?.byKey === byKey ? null : was));

  return (
    <div
      ref={railRef}
      className="rail-anchor is-after comment-rail"
      // A tap goes to the comment and its card; a tip beside it would flash, and on an iPad could take the tap.
      onPointerOver={(event) => isFinger(event) || show(event, false)}
      onPointerOut={() => leave(false)}
      onFocus={(event) => show(event, true)}
      onBlur={() => leave(true)}
    >
      <div className="rail-box measured-block" style={{ "--measured-height": `${height}px` } as CSSProperties}>
        <SpyRail items={dashes} label="Comments" />
      </div>
      {shown && dash && createPortal(
        <div ref={tipRef} role="tooltip" id={tipId} className="overflow-tip tip comment-rail-tip">
          <div className="comment-rail-quote">{dash.quote}</div>
          {dash.text && <div>{dash.text}</div>}
        </div>,
        tipHost(shown.line),
      )}
    </div>
  );
}
