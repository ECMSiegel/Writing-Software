import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CARD_NEED } from "../app/workspaceFit";
import { getCommentView } from "../comments/commentViewStore";
import { FLOAT_GAP, drawnEdges, reportsUnzoomedRects, totalZoom } from "../components/floating";
import type { CitationPart } from "./citations";
import { peekDelay, peekWidth } from "./notePeek.ts";
import "./note-peek.css";

type Peek = { id: string; top: number; left: number; width: number };
export type PeekNote = (id: string) => { number: number; parts: CitationPart[] } | null;

/** A footnote's note as plain text in the right page margin, its first line level with the marker. */
export function NotePeek({ top, left, width, number, parts }: { top: number; left: number; width: number; number: number; parts: CitationPart[] }) {
  const empty = parts.map((p) => p.text).join("").trim() === "";
  return createPortal(
    <p className="note-peek" role="note" style={{ top, left, width }}>
      <span className="note-peek-number">{number}</span>{" "}
      {empty ? "Empty note" : parts.map((p, i) => (p.italic ? <em key={i}>{p.text}</em> : <span key={i}>{p.text}</span>))}
    </p>,
    document.body,
  );
}

const markerOf = (target: EventTarget | null) => {
  const marker = (target as HTMLElement | null)?.closest?.<HTMLElement>("[data-footnote-id]") ?? null;
  return marker && !marker.closest(".page-footnotes, .footnote-area") ? marker : null;
};

/** Where the peek goes for a marker, or null when the right margin is too narrow or the citation card
 * already fills it. Measured like the floating sidebar and card measure theirs (zoom included). */
function place(marker: HTMLElement): Peek | null {
  if (document.querySelector(".citation-card-float")) return null;
  const doc = marker.closest<HTMLElement>(".editor-paper") ?? marker.closest<HTMLElement>(".writing-surface") ?? marker.closest<HTMLElement>(".read-prose");
  const pane = marker.closest<HTMLElement>(".manuscript-read") ?? marker.closest<HTMLElement>(".editor-viewport");
  if (!doc || !pane) return null;
  const zoom = totalZoom(doc);
  const unzoomed = zoom !== 1 && reportsUnzoomedRects();
  const { right } = drawnEdges(doc.getBoundingClientRect(), zoom, unzoomed);
  const paneBox = pane.getBoundingClientRect();
  // The comment cards' column stands next to the page: the note goes past it.
  const { cardsMode } = getCommentView();
  const column = cardsMode === "wide" || cardsMode === "slim" ? CARD_NEED[cardsMode] : 0;
  const width = peekWidth(paneBox.left + pane.clientWidth - right - column);
  if (width === null) return null;
  const top = marker.getBoundingClientRect().top * (unzoomed ? totalZoom(marker) : 1);
  return { id: marker.dataset.footnoteId!, top, left: right + column + FLOAT_GAP, width };
}

/** True when the peek has room for this marker (the margin beside the page is wide enough and the citation card is not in it). */
export function peekRoom(marker: HTMLElement): boolean {
  return place(marker) !== null;
}

/** Sits inside the editor or reading area it serves: one delegated listener set on its parent. Resting
 * on a footnote number for `peekDelay` ms shows the note; it goes on leaving the number, scrolling, a
 * key, a click or the number leaving the page. It never takes focus and never edits. `caretMarker`
 * (editor only) is the footnote id the caret touches, for the "Peek at note" action. */
export function NotePeekHost({ peekNote, caretMarker }: { peekNote: PeekNote; caretMarker?: () => string | null }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<Peek | null>(null);
  const latest = useRef({ peekNote, caretMarker });
  latest.current = { peekNote, caretMarker };
  useEffect(() => {
    const scope = anchor.current?.parentElement;
    if (!scope) return;
    let timer = 0;
    let hovered: HTMLElement | null = null;
    let keyboard = false;
    let marker: HTMLElement | null = null;
    let watch = 0;
    let restTop = 0;
    let point = { x: 0, y: 0 };
    const hide = () => {
      window.clearTimeout(timer);
      window.clearInterval(watch);
      timer = 0;
      hovered = null;
      keyboard = false;
      marker = null;
      setShown(null);
    };
    const show = (el: HTMLElement) => {
      const spot = place(el);
      if (!spot || !latest.current.peekNote(spot.id)) return;
      marker = el;
      setShown(spot);
      window.clearInterval(watch);
      watch = window.setInterval(() => { if (marker && !marker.isConnected) hide(); }, 300);
    };
    const move = (event: PointerEvent) => { point = { x: event.clientX, y: event.clientY }; };
    const over = (event: PointerEvent) => {
      move(event);
      const el = markerOf(event.target);
      if (!el || el === hovered) return;
      hide();
      hovered = el;
      restTop = el.getBoundingClientRect().top;
      timer = window.setTimeout(() => {
        // The page view redraws its sheet while it paginates, which swaps the number for a new element
        // under a pointer that has not moved: find the one now under it.
        const now = hovered === el && !el.isConnected ? markerOf(document.elementFromPoint(point.x, point.y)) : el;
        if (hovered === el && now?.isConnected) { hovered = now; show(now); }
      }, peekDelay);
    };
    const out = (event: PointerEvent) => {
      if (hovered && !(event.relatedTarget instanceof Node && hovered.contains(event.relatedTarget))) hide();
    };
    // A scroll that does not move the number (a panel scrolling elsewhere) leaves the peek alone.
    const onScroll = () => {
      const el = marker ?? hovered;
      if (el && Math.abs(el.getBoundingClientRect().top - restTop) > 0.5) hide();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) hide();
    };
    // Keyboard focus on a number shows its note (a mouse click focuses too, but is not :focus-visible).
    const onFocusIn = (event: FocusEvent) => {
      const el = markerOf(event.target);
      if (!el || !(event.target as HTMLElement).matches(":focus-visible")) return;
      hide();
      keyboard = true;
      show(el);
    };
    const onSelection = () => { if (keyboard) hide(); };
    const onAction = () => {
      if (!scope.contains(document.activeElement)) return;
      const id = latest.current.caretMarker?.();
      const el = id ? [...scope.querySelectorAll<HTMLElement>("[data-footnote-id]")].find((m) => m.dataset.footnoteId === id && markerOf(m)) : null;
      if (!el) return;
      // After the key that ran the action has finished, so that key does not close it at once.
      window.setTimeout(() => { hide(); keyboard = true; show(el); }, 0);
    };
    scope.addEventListener("pointerover", over);
    scope.addEventListener("pointermove", move);
    scope.addEventListener("pointerout", out);
    scope.addEventListener("pointerdown", hide);
    scope.addEventListener("focusin", onFocusIn);
    scope.addEventListener("focusout", hide);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", hide);
    document.addEventListener("keydown", onKey);
    document.addEventListener("selectionchange", onSelection);
    window.addEventListener("personal-word:peek-note", onAction);
    return () => {
      hide();
      scope.removeEventListener("pointerover", over);
      scope.removeEventListener("pointermove", move);
      scope.removeEventListener("pointerout", out);
      scope.removeEventListener("pointerdown", hide);
      scope.removeEventListener("focusin", onFocusIn);
      scope.removeEventListener("focusout", hide);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", hide);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("selectionchange", onSelection);
      window.removeEventListener("personal-word:peek-note", onAction);
    };
  }, []);
  const note = shown ? peekNote(shown.id) : null;
  return (
    <>
      <span ref={anchor} hidden />
      {shown && note && <NotePeek top={shown.top} left={shown.left} width={shown.width} number={note.number} parts={note.parts} />}
    </>
  );
}
