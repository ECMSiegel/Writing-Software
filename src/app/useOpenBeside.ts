import type { Split, PaneContent } from "../split";
import { MIN_PANE_WIDTH, openBeside, thirdPaneFits, wouldAddPane } from "../split";
import { pdfBesideChoice, type WorkspaceFit } from "./useWorkspaceFit";
import type { Destination } from "./destinations";

// Everything the two Open beside functions read or change. Moved out of App.tsx unchanged (W9).
export type OpenBesideDeps = {
  splitRef: { readonly current: Split | null };
  workspaceRef: { readonly current: HTMLElement | null };
  appRef: { readonly current: HTMLElement | null };
  active: string;
  splitRatio: number;
  dock: { pinned: boolean; width: number };
  floating: boolean;
  floatFits: boolean;
  asideWidth: number;
  destination: Destination;
  workspace: Pick<WorkspaceFit, "predict">;
  setNotice: (text: string) => void;
  changeSplit: (next: Split | null) => void;
  setDestination: (next: Destination) => void;
  setMode: (next: "write" | "read") => void;
};

export function useOpenBeside(deps: OpenBesideDeps): {
  openPdfBeside: (sourceId: string) => void;
  refuseThirdPane: (target: PaneContent) => boolean;
} {
  const { splitRef, workspaceRef, appRef, active, splitRatio, dock, floating, floatFits, asideWidth, destination, workspace, setNotice, changeSplit, setDestination, setMode } = deps;

  // A third pane needs room: every pane of the new split must be at least MIN_PANE_WIDTH wide,
  // measured as the room the panes will have after the open (no sidebar). Otherwise it is refused with a notice.
  // The workspace is there in every view (Comments and Read too, where .split-panes is not), and both
  // callers close the Research or Fragments aside, so its width and its resizer's count as pane room.
  const refuseThirdPane = (target: PaneContent) => {
    const open = splitRef.current;
    if (!open || open.panes.length < 2 || !wouldAddPane(open, target)) return false;
    const workspace = workspaceRef.current?.getBoundingClientRect();
    const aside = document.querySelector<HTMLElement>(".research-aside")?.getBoundingClientRect();
    const container = workspace ? (aside?.right ?? workspace.right) - workspace.left : window.innerWidth;
    if (thirdPaneFits(open, container)) return false;
    setNotice(`A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`);
    return true;
  };
  // WS-1 step 6 (W17): decide on the split Open beside will open; Research stays only where it fits.
  const openPdfBeside = (sourceId: string) => {
    const target: PaneContent = { kind: "pdf", sourceId };
    const opened = openBeside(splitRef.current, active, target, splitRatio);
    if (!opened) return;
    const research = destination === "research";
    const row = appRef.current?.getBoundingClientRect().width ?? window.innerWidth;
    const room = row - (dock.pinned && !(floating && floatFits) ? dock.width : 0);
    const choice = pdfBesideChoice({ open: splitRef.current, proposed: opened, target, panelWidth: research ? asideWidth : null, room, predict: workspace.predict });
    if (choice === "refuse") return setNotice(`A third pane needs at least ${MIN_PANE_WIDTH} px for each pane.`);
    changeSplit(opened);
    if (!(research && choice === "keep")) setDestination("manuscript");
    setMode("write");
  };

  return { openPdfBeside, refuseThirdPane };
}
