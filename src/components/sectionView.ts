import { activeIndex, sectionProgress } from "./scrollspy";

/** SC-11: the section slots of the scrolling view, found through the scroller's own children (`.editor-viewport` >
 *  `.section-scroll` > `.section-slot`) so the search stays cheap outside the mode, where there are none. */
function sectionSlots(scroller: HTMLElement): HTMLElement[] {
  for (const viewport of scroller.children) {
    if (!viewport.classList.contains("editor-viewport")) continue;
    for (const list of viewport.children) {
      if (list.classList.contains("section-scroll")) {
        return Array.from(list.children).filter((slot): slot is HTMLElement => slot.classList.contains("section-slot"));
      }
    }
  }
  return [];
}

/** SC-11b: a revealed section (row click or jump) is the viewed one until the reader scrolls (coordinator's ruling).
 *  The pin belongs to the scroller; the reveal sets it, a reader's scroll clears it (useViewedSection). */
const pins = new WeakMap<HTMLElement, { id: string; at: number }>();
export const pinView = (scroller: HTMLElement, id: string) => pins.set(scroller, { id, at: performance.now() });
/** Clears the pin when the reader's last input (`inputAt`) came after it was set. */
export const unpinView = (scroller: HTMLElement, inputAt: number) => {
  if ((pins.get(scroller)?.at ?? Infinity) < inputAt) pins.delete(scroller);
};

/** The time a pinned section may be out of the view before the pin ends: longer than the window needs to put it back
 *  (SC-23b's hold, 200 ms). Counted in drawn frames, so a stall while sections load is not time away. */
const AWAY_MS = 250;
/** One drawn frame of `ms`: the time the pinned section has been out of the view, in a row; null when it is in view or
 *  nothing is pinned. At AWAY_MS the reader has left, however they moved the view: the pin ends ("ended"). */
export function pinAway(scroller: HTMLElement, away: number, ms: number): number | "ended" | null {
  const pin = pins.get(scroller);
  if (!pin) return null;
  const slots = sectionSlots(scroller);
  const at = slots.findIndex((slot) => slot.dataset.entry === pin.id);
  const view = scroller.getBoundingClientRect();
  const inView = at < 0 || (slots[at].getBoundingClientRect().top < view.top + scroller.clientHeight &&
    (at + 1 === slots.length || slots[at + 1].getBoundingClientRect().top > view.top));
  if (inView) return null;
  const total = away + Math.min(ms, 34);
  if (total < AWAY_MS) return total;
  pins.delete(scroller);
  return "ended";
}

/** A wheel event that carries on the stream before it: soon after it and no stronger (trackpad momentum only decays).
 *  Any other wheel is the reader's own input. */
const WHEEL_STREAM_MS = 60;
export function wheelStream(): (e: WheelEvent) => boolean {
  let last = { at: -Infinity, size: 0 };
  return (e) => {
    const size = Math.abs(e.deltaX) + Math.abs(e.deltaY);
    const stream = e.timeStamp - last.at < WHEEL_STREAM_MS && size <= last.size + 1;
    last = { at: e.timeStamp, size };
    return stream;
  };
}

/** The section under the top third of the scrolling view (the useReadSpy rule: the last one at the very bottom), the
 *  slots' tops from the top of the view, and how far the top-third line is through that section. Null outside the mode.
 *  The lit row (useViewedSection) and the sidebar line's fill (useWriteProgress) both read it, so they cannot disagree. */
export function viewedSlot(scroller: HTMLElement): { index: number; tops: number[]; progress: number } | null {
  const slots = sectionSlots(scroller);
  if (!slots.length) return null;
  const base = scroller.getBoundingClientRect().top;
  const tops = slots.map((slot) => slot.getBoundingClientRect().top - base);
  const bottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 50;
  const pin = pins.get(scroller);
  // Named while the pin stands, also when loading sections push it out of the view for a moment (useViewedSection ends
  // the pin of a section that stays away, whatever moved it: an overlay scroll bar sends no press).
  const at = pin ? slots.findIndex((slot) => slot.dataset.entry === pin.id) : -1;
  const index = at >= 0 ? at : activeIndex(tops, scroller.clientHeight, bottom);
  const nextTop = index + 1 < tops.length ? tops[index + 1] : scroller.scrollHeight - scroller.scrollTop;
  const progress = sectionProgress(tops[index], nextTop - tops[index], scroller.clientHeight, bottom && index === tops.length - 1);
  return { index, tops, progress };
}

/** The sidebar line's fill in the scrolling view: the progress through the viewed section; null outside the mode. */
export const viewedProgress = (scroller: HTMLElement): number | null => viewedSlot(scroller)?.progress ?? null;
