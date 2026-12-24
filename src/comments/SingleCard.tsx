import { createRef, useLayoutEffect, useMemo, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { CARD_SLIM } from "../app/workspaceFit";
import { Popover } from "../components/Popover";

/** Where the card's words are, in the layer; null: there are none to stand by, and it stays at the top of the pane. */
export type WordsBox = { left: number; top: number; width: number; height: number; end: boolean } | null;

let chosen: string | null = null; // the chosen comment that is on some pane's card
const panes = new Set<() => void>();
const choose = (id: string | null) => {
  chosen = id;
  panes.forEach((tell) => tell());
};
const subscribe = (tell: () => void) => (panes.add(tell), () => void panes.delete(tell));

/** `mine` is the chosen comment on this pane's card. True while any pane has one: then no pane draws the draft. */
export function useChosenCard(mine: string | null): boolean {
  useLayoutEffect(() => {
    if (!mine) return;
    choose(mine);
    return () => choose(null);
  }, [mine]);
  return !!useSyncExternalStore(subscribe, () => chosen);
}

/**
 * The one card of a pane that has no room for a column (C12): the shared Popover under its words. `box` and `children`
 * are what it showed last, so it closes where it stood.
 */
export function SingleCard({ open, box, top, onDismiss, onEscape, children }: {
  open: boolean;
  box: WordsBox;
  /** How far under the top of the pane a card without words stays. */
  top: number;
  onDismiss?: () => void;
  onEscape(): void;
  children: ReactNode;
}) {
  // A new object when the words have moved: the Popover places itself again.
  const anchor = useMemo(() => createRef<HTMLSpanElement>(), [box?.left, box?.top, box?.width, box?.height, box?.end]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.nativeEvent.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  };
  const style = { "--measured-top": `${box ? box.top : top}px`, "--measured-left": `${box?.left ?? 0}px`, "--measured-width": `${box?.width ?? 0}px`, "--measured-height": `${box?.height ?? 0}px`, "--measured-card": `${CARD_SLIM}px` };
  return (
    <div className={"comment-single measured-block" + (box ? "" : " is-held")} style={style as CSSProperties}>
      <span ref={anchor} className="comment-single-anchor" aria-hidden="true" />
      <Popover open={open} anchor={anchor} align={box && !box.end ? "start" : "end"} onDismiss={onDismiss} className="comment-single-card" onKeyDown={onKeyDown}>
        {children}
      </Popover>
    </div>
  );
}
