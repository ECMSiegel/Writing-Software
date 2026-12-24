import { useLayoutEffect } from "react";
import type { Split, PaneContent } from "../split";
import { MIN_PANE_WIDTH, openBeside } from "../split";
import { fullPanes, panesOf, pdfBesideChoice, type WorkspaceFit } from "./useWorkspaceFit";
import { useDividerDrag } from "./asideResizer";
import type { Destination } from "./destinations";

export type OpenBesideDeps = {
  splitRef: { readonly current: Split | null };
  active: string;
  splitRatio: number;
  /** The panel the writer asked for, as wide as they set it; null when there is none. */
  panelWidth: number | null;
  stoodAside: boolean;
  stepAside: () => void;
  bringBack: () => void;
  workspace: Pick<WorkspaceFit, "predict">;
  setNotice: (text: string) => void;
  changeSplit: (next: Split | null) => void;
  setPreview: (next: null) => void;
  setDestination: (next: Destination) => void;
  setMode: (next: "write" | "read") => void;
};

export function useOpenBeside(deps: OpenBesideDeps): {
  openPdfBeside: (sourceId: string) => void;
  refuseThirdPane: (target: PaneContent) => boolean;
} {
  const { splitRef, active, splitRatio, panelWidth, stoodAside, stepAside, bringBack, workspace, setNotice, changeSplit, setPreview, setDestination, setMode } = deps;

  // The panel comes back by itself as soon as three panes leave it room, or are three no longer; not in the middle of a drag.
  const held = useDividerDrag();
  useLayoutEffect(() => {
    if (!stoodAside || held) return;
    const panes = panesOf(splitRef.current);
    if (panes.length < 3 || fullPanes(workspace.predict(panes, panelWidth))) bringBack();
  });

  /** The split with `target` beside, or null: nothing to open, or no room for a third pane (said in a notice). */
  const admit = (target: PaneContent) => {
    const open = splitRef.current;
    const proposed = openBeside(open, active, target, splitRatio);
    if (!proposed) return null;
    const choice = pdfBesideChoice({ open, proposed, target, panelWidth, predict: workspace.predict });
    if (choice === "refuse") setNotice(`A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`);
    if (choice === "aside") {
      stepAside();
      // It would take the focus with it: on to the new pane.
      if (document.activeElement?.closest(".research-aside"))
        requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>(".split-close")].pop()?.focus());
    }
    return choice === "refuse" ? null : proposed;
  };
  const refuseThirdPane = (target: PaneContent) => !!openBeside(splitRef.current, active, target, splitRatio) && !admit(target);
  const openPdfBeside = (sourceId: string) => {
    const opened = admit({ kind: "pdf", sourceId });
    if (!opened) return;
    changeSplit(opened);
    setPreview(null); // as a section opened beside: the pane is behind a version's pages
    setDestination("manuscript");
    setMode("write");
  };

  return { openPdfBeside, refuseThirdPane };
}
