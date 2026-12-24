import { Component, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { animatesNow } from "../inputMode";
import { usePresence } from "../motion";
import { asideHidden, cardHidden } from "../research/asideMotion";

type Shell = RefObject<HTMLElement | null>;

const boxOf = (el: HTMLElement) => ({ top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight });

/** Requested means the writer wants the panel. Drawn means it also stands in the
 * layout. A panel stood aside is still requested and neither moves nor closes.
 * Closing holds only the last drawn frame for a pointer leave without a swap.
 * Otherwise an ended request is unmounted immediately. */
export function useAsidePresence(requested: boolean, ref: Shell, kind: "aside" | "card",
  opts?: { instant?: boolean; standing?: boolean }) {
  const box = useRef<Record<string, number> | null>(null);
  const drawn = useRef(false);
  // A leave that another panel cut short is over, even once `instant` is gone.
  const cut = useRef(false);
  if (requested) cut.current = false;
  else if (opts?.instant) cut.current = true;
  // Run before usePresence starts or reverses the animation.
  useLayoutEffect(() => {
    const el = ref.current;
    if (requested) drawn.current = opts?.standing !== false;
    if (!el || kind === "card") return;
    // No cleanup: a leaving shell without its size for one commit loses its scroll.
    for (const [name, value] of Object.entries(box.current ?? {})) {
      if (requested) el.style.removeProperty("--measured-" + name);
      else el.style.setProperty("--measured-" + name, value + "px");
    }
    if (requested && drawn.current) box.current = boxOf(el);
  });
  // The window can change the panel's height without anything being drawn again.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !requested || kind === "card") return;
    const seen = new ResizeObserver(() => { if (drawn.current) box.current = boxOf(el); });
    seen.observe(el);
    return () => seen.disconnect();
  }, [requested, ref, kind]);
  const state = usePresence(requested, ref, kind === "aside" ? asideHidden : cardHidden, {
    showSpeed: "base", showEasing: "out", hideSpeed: "fast", hideEasing: "in",
    animate: () => !opts?.instant && opts?.standing !== false && (requested || drawn.current) && animatesNow(),
  });
  // A second request can replace the slot during an earlier leave.
  return cut.current ? { mounted: false, closing: false } : state;
}

/** React removes the live body at close, including effects, listeners and draft
 * state. Keep its last pixels in the same animated shell. Take the copy before
 * React detaches children, and remove it before a fresh body can take focus. */
export class AsideFrame extends Component<{ shell: Shell; closing: boolean; children: ReactNode }> {
  private copies: Element[] = [];

  private clearCopies() {
    for (const node of this.copies) node.remove();
    this.copies = [];
  }

  componentWillUnmount() { this.clearCopies(); }

  getSnapshotBeforeUpdate() {
    // These nodes are ours alone. Remove them before React inserts the new
    // children, so even a layout effect resolving an id gets the live one.
    const el = this.props.shell.current;
    if (!this.props.closing && this.copies.length) {
      this.clearCopies();
      // A fresh body starts at its top, not where the copy was scrolled.
      el?.scrollTo(0, 0);
    }
    if (!el || !this.props.closing || this.copies.length) return null;
    const copy = el.cloneNode(true) as HTMLElement;
    const originals = el.querySelectorAll("*");
    const scroll: [Element, number, number][] = [];
    const keep = (node: Element, { scrollTop, scrollLeft }: Element) => {
      if (scrollTop || scrollLeft) scroll.push([node, scrollTop, scrollLeft]);
    };
    // The shell itself scrolls in Fragments.
    keep(el, el);
    copy.querySelectorAll("*").forEach((node, i) => keep(node, originals[i]));
    return { nodes: Array.from(copy.children), scroll };
  }

  componentDidUpdate(_prev: unknown, _state: unknown, snapshot: ReturnType<AsideFrame["getSnapshotBeforeUpdate"]>) {
    if (snapshot) {
      this.copies = snapshot.nodes;
      this.props.shell.current?.append(...this.copies);
      // The parent layout effect applies the recorded size in this commit.
      queueMicrotask(() => {
        for (const [node, top, left] of snapshot.scroll) if (node.isConnected) node.scrollTo(left, top);
      });
    }
  }

  render() { return this.props.closing ? null : this.props.children; }
}

/** An async read belongs to one opening, even if the same project reopens. */
export function usePanelLifetime() {
  const live = useRef(true);
  useLayoutEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  return () => live.current;
}
