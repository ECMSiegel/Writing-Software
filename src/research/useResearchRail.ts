import { useEffect, useState, type MouseEvent, type RefObject } from "react";
import type { RailItem } from "../components/SpyRail";
import { prefersReducedMotion } from "../motion";

/** The Research panel's line rail: one mark per `[data-research-row]`, the row nearest the top of the view is current.
 *  `body` is the scroller itself (`.research-body`, under the fixed title and tabs); the rail box is as tall as it.
 *  There is no rail when fewer than two rows or everything fits. A click or Enter on a line calls `openSource(id)`
 *  first (RS-2: the panel opens it when the id is a source) and scrolls on the next frame, as the row grows when it opens. */
export function useResearchRail(body: RefObject<HTMLElement | null>, openSource: (id: string) => void) {
  const [state, setState] = useState<{ rows: { id: string; title: string }[]; current: string; height: number }>({ rows: [], current: "", height: 0 });
  useEffect(() => {
    const scroller = body.current;
    if (!scroller) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const els = [...scroller.querySelectorAll<HTMLElement>("[data-research-row]")];
      const view = scroller.getBoundingClientRect();
      const fits = scroller.scrollHeight <= scroller.clientHeight + 1;
      const rows = els.length < 2 || fits ? [] : els.map((el) => ({ id: el.dataset.researchRow!, title: el.dataset.researchTitle || el.textContent!.trim().slice(0, 60) }));
      const nearest = els.find((el) => el.getBoundingClientRect().bottom > view.top + 1) ?? els[els.length - 1];
      const next = { rows, current: nearest?.dataset.researchRow ?? "", height: Math.max(0, scroller.clientHeight) };
      setState((prev) => (prev.current === next.current && prev.height === next.height && JSON.stringify(prev.rows) === JSON.stringify(next.rows) ? prev : next));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    scroller.addEventListener("scroll", schedule, { passive: true });
    const resize = new ResizeObserver(schedule);
    resize.observe(scroller);
    const mutate = new MutationObserver(schedule);
    mutate.observe(scroller, { childList: true, subtree: true });
    return () => {
      scroller.removeEventListener("scroll", schedule);
      resize.disconnect();
      mutate.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [body]);
  const items: RailItem[] = state.rows.map((row) => ({
    id: row.id,
    title: row.title,
    state: row.id === state.current ? "active" : "idle",
    onActivate: (event: MouseEvent) => {
      const behavior = event.detail === 0 || prefersReducedMotion() ? "auto" : "smooth";
      openSource(row.id);
      requestAnimationFrame(() => {
        const el = body.current?.querySelector<HTMLElement>(`[data-research-row="${CSS.escape(row.id)}"]`);
        el?.scrollIntoView({ block: "start", behavior });
      });
    },
  }));
  return { items, height: state.height };
}
