import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { shares, thirdPaneFits, wouldAddPane, type PaneContent, type Split } from "../split";
import { fitWorkspace, MIN_SPLIT_PANE, RESIZER_ROOM, TUCK_BELOW, type FitPane } from "./workspaceFit";
import { ASIDE_MIN } from "./asideResizer";

export type WorkspaceFit = {
  tucked: boolean;
  panelWidth: number | null;
  fitScale: number;
  bringBack: () => void;
  choosePanel: () => void;
  predict: (panes: FitPane[], panelWidth: number | null) => ReturnType<typeof fitWorkspace>;
};

/** The panes of a split as the fit sees them: real shares, a PDF pane is not a writer. */
export function panesOf(split: Split | null): FitPane[] {
  if (!split) return [{ share: 1, writing: true }];
  const all = shares(split);
  return split.panes.map((pane, i) => ({ share: all[i], writing: pane.kind === "entry" }));
}

/**
 * WS-1: fits the workspace to the window (W1-W4, W22, W25). Measures the `.app` row; takes the stored
 * sidebar dock and the stored panel width as inputs and never reads the drawn sidebar or panel back.
 * Nothing here writes a preference: a tuck, a narrowed panel and a hand override last for the session
 * and end on the next window resize.
 */
export function useWorkspaceFit({
  rowRef, dock, floatFits, panes, pageWidth, zoom, panelWidth,
}: {
  rowRef: RefObject<HTMLElement | null>;
  dock: { pinned: boolean; width: number };
  /** The floating sidebar is in its margin, so it takes no room in the row. */
  floatFits: boolean;
  panes: FitPane[];
  pageWidth: number;
  zoom: number;
  /** The stored width of the open Research or Fragments panel; null when neither is open. */
  panelWidth: number | null;
}): WorkspaceFit {
  const [rowWidth, setRowWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const read = () => setRowWidth(row.getBoundingClientRect().width);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(row);
    return () => observer.disconnect();
  }, [rowRef]);
  // Session-only choices (W3, W4, W22): the hand "bring it back" and a deliberate panel width.
  const [override, setOverride] = useState(false);
  const [panelChosen, setPanelChosen] = useState(false);
  useEffect(() => {
    const clear = () => {
      setOverride(false);
      setPanelChosen(false);
    };
    window.addEventListener("resize", clear);
    return () => window.removeEventListener("resize", clear);
  }, []);
  const sidebarDocked = dock.pinned && !floatFits;
  const fit = (row: number, fitPanes: FitPane[], panel: number | null, docked = sidebarDocked) => {
    // W22: a chosen panel keeps its width, except with two or more writers (W25 comes first).
    const chosen = panelChosen && panel !== null && fitPanes.filter((p) => p.writing).length < 2;
    return fitWorkspace({
      rowWidth: row, sidebarDocked: docked, sidebarWidth: dock.width, panelWidth: panel,
      panelMin: chosen ? panel : ASIDE_MIN, panes: fitPanes, pageWidth, zoom,
    });
  };
  const base = rowWidth === null ? null : fit(rowWidth, panes, panelWidth);
  let result = base;
  if (base && rowWidth !== null && override && base.tuckSidebar) {
    // Brought back by hand: the sidebar docks at its stored width and the rest is fitted beside it.
    const docked = fit(rowWidth - dock.width, panes, panelWidth, false);
    const multi = panes.filter((p) => p.writing).length >= 2;
    // W25: with several writers a dock that leaves a pane under 112 px stays an overlay.
    if (!multi || Math.min(...docked.paneWidths) >= MIN_SPLIT_PANE) result = { ...docked, tuckSidebar: false };
  }
  const tuckNeeded = !!base?.tuckSidebar;
  useEffect(() => {
    if (!tuckNeeded) setOverride(false); // W4: once no tuck is needed, a later one applies again
  }, [tuckNeeded]);
  const bringBack = useCallback(() => setOverride(true), []);
  const choosePanel = useCallback(() => setPanelChosen(true), []);
  const predict = (fitPanes: FitPane[], panel: number | null) =>
    fit(rowRef.current?.getBoundingClientRect().width ?? rowWidth ?? window.innerWidth, fitPanes, panel);
  return {
    tucked: !!result?.tuckSidebar,
    panelWidth: result ? result.panelWidth : panelWidth,
    fitScale: result?.fitScale ?? 1,
    bringBack,
    choosePanel,
    predict,
  };
}

/**
 * WS-1 step 6 (W17): what "Open beside" on a PDF does with an open Research panel. One writer in the
 * proposed split: Research stays only if the page is still predicted at 85% or more with it. Two or more
 * writers: a new third pane must give every pane 420 px in the row less the stored docked sidebar and
 * the open panel; failing that, without the panel (which then closes); failing both, it is refused.
 * Replacing a pane keeps Research and asks nothing.
 */
export function pdfBesideChoice({
  open, proposed, target, panelWidth, room, predict,
}: {
  open: Split | null;
  proposed: Split;
  target: PaneContent;
  /** The stored Research width when Research is open, else null. */
  panelWidth: number | null;
  /** The row less the stored docked sidebar. */
  room: number;
  predict: WorkspaceFit["predict"];
}): "keep" | "close" | "refuse" {
  const panes = panesOf(proposed);
  if (panes.filter((p) => p.writing).length < 2) {
    return panelWidth !== null && predict(panes, panelWidth).fitScale >= TUCK_BELOW - 1e-9 ? "keep" : "close";
  }
  if (!open || open.panes.length < 2 || !wouldAddPane(open, target)) return "keep";
  if (panelWidth !== null && thirdPaneFits(open, room - panelWidth - RESIZER_ROOM)) return "keep";
  return thirdPaneFits(open, room) ? "close" : "refuse";
}
