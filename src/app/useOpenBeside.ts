import { useLayoutEffect } from "react";
import type { Split, PaneContent } from "../split";
import { MIN_PANE_WIDTH, openBeside } from "../split";
import { paneNames } from "./panes";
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
  /** What a pane is headed: the section's title or the PDF's name. */
  titleOf: (content: PaneContent) => string;
};

export function useOpenBeside(deps: OpenBesideDeps): {
  openPdfBeside: (sourceId: string) => void;
  refuseThirdPane: (target: PaneContent) => boolean;
  describeBeside: (target: PaneContent) => string | null;
} {
  const { splitRef, active, splitRatio, panelWidth, stoodAside, stepAside, bringBack, workspace, setNotice, changeSplit, setPreview, setDestination, titleOf } = deps;

  // The panel comes back by itself as soon as three panes leave it room, or are three no longer; not in the middle of a drag.
  const held = useDividerDrag();
  useLayoutEffect(() => {
    if (!stoodAside || held) return;
    const panes = panesOf(splitRef.current);
    if (panes.length < 3 || fullPanes(workspace.predict(panes, panelWidth))) bringBack();
  });

  const refusal = `A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`;
  /** What opening `target` beside would do. The click and the line that foretells it both ask here. */
  const planBeside = (target: PaneContent) => {
    const open = splitRef.current;
    const opened = openBeside(open, active, target, splitRatio);
    const choice = opened ? pdfBesideChoice({ open, proposed: opened, panelWidth, predict: workspace.predict }) : "keep";
    return { open, opened, choice };
  };
  const describeBeside = (target: PaneContent) => {
    const { open, opened, choice } = planBeside(target);
    if (choice === "refuse") return refusal;
    // Only a replace leaves a different pane where one was.
    const at = open && opened ? open.panes.findIndex((pane, index) => pane !== opened.panes[index]) : -1;
    if (at >= 0) {
      const panes = open!.panes;
      const title = titleOf(panes[at]);
      const side = paneNames(panes.length)[at];
      return title ? `Replaces ${title} ${side === "middle" ? "in" : "on"} the ${side}` : null;
    }
    return choice === "aside" ? "Research steps aside and comes back when there is room" : null;
  };
  /** The split with `target` beside, or null: nothing to open, or no room for a third pane (said in a notice). */
  const admit = (target: PaneContent) => {
    const { opened, choice } = planBeside(target);
    if (choice === "refuse") setNotice(refusal);
    if (choice === "aside") {
      stepAside();
      // It would take the focus with it: on to the new pane.
      if (document.activeElement?.closest(".research-aside"))
        requestAnimationFrame(() => [...document.querySelectorAll<HTMLElement>(".split-close")].pop()?.focus());
    }
    return choice === "refuse" ? null : opened;
  };
  const refuseThirdPane = (target: PaneContent) => !!openBeside(splitRef.current, active, target, splitRatio) && !admit(target);
  const openPdfBeside = (sourceId: string) => {
    const opened = admit({ kind: "pdf", sourceId });
    if (!opened) return;
    changeSplit(opened);
    setPreview(null); // as a section opened beside: the pane is behind a version's pages
    setDestination("manuscript");
    // Touch, in a window with room for one pane only: the PDF is the one shown (useWorkspaceFit).
    window.dispatchEvent(new Event("personal-word:show-pdf"));
  };

  return { openPdfBeside, refuseThirdPane, describeBeside };
}
