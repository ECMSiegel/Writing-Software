import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { Editor } from "@tiptap/react";
import type { Transaction } from "@tiptap/pm/state";
import { findKey } from "../editor/find";
import { MIN_PANE_WIDTH, shares, type Split } from "../split";
import { setCardsMode } from "../comments/commentViewStore";
import { FLOAT_GAP, pagePad, scrollBarWidth } from "../components/floating";
import { fitWorkspace, MIN_SPLIT_PANE, PAGE_SCALE_MIN, RESIZER_ROOM, type FitCards, type FitHeld, type FitPane } from "./workspaceFit";
import { ASIDE_MIN, type DividerKind } from "./asideResizer";

/** On a touch screen, what is still read. Narrower continuous writing, or a smaller page, and what stands beside it
 *  lies over it; halves of a PDF split narrower than this, and one of them takes the whole room (shell-touch.css). */
export const READABLE_WIDTH = 480;
/** The share of its size a page is drawn at: under this, 12 pt type is under 12 px. */
export const READABLE_PAGE = 0.75;
const touch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export type WorkspaceFit = {
  tucked: boolean;
  panelWidth: number | null;
  bringBack: () => void;
  /** The writer has just set the panel's width, so it is not narrowed. */
  panelChosen: boolean;
  choosePanel: (chosen: boolean) => void;
  /** How far the panel's and the docked sidebar's edge may be dragged. */
  panelMax: number;
  sidebarMax: number;
  /** For `main.workspace`: the room beside the page, `--page-pad-start` and `--page-pad-end`. */
  style: CSSProperties | undefined;
  /** Touch: the panel, History and a sidebar brought back take no room here, and are drawn over the writing. */
  over: boolean;
  predict: (panes: FitPane[], panelWidth: number | null, docked?: boolean) => ReturnType<typeof fitWorkspace>;
};

/** The panes of a split as the fit sees them: real shares, a PDF pane is not a writer. */
export function panesOf(split: Split | null): FitPane[] {
  if (!split) return [{ share: 1, writing: true }];
  const all = shares(split);
  return split.panes.map((pane, i) => ({ share: all[i], writing: pane.kind === "entry" }));
}

type Room = {
  row: number | null; history: number; gutter: number; inset?: number; column?: number;
  /** A saved version is open beside History, so History never lies over it (shell-touch.css). */
  historyStays?: boolean;
};

/**
 * The real widths the rule works from. Nothing is read back that the rule itself decides: the pads it set are taken
 * off the page's inset, and the scroll bar counts whether it shows or not. What is measured comes and goes with
 * other things' state, so each commit looks whether it is still the same, and measures only when it is not.
 */
function useRoom(rowRef: RefObject<HTMLElement | null>, workspaceRef: RefObject<HTMLElement | null>, zoom: number): Room {
  const [room, setRoom] = useState<Room>({ row: null, history: 0, gutter: 0 });
  const seen = useRef<unknown[]>([]);
  const observer = useRef<ResizeObserver | null>(null);
  useLayoutEffect(() => {
    const row = rowRef.current;
    const main = workspaceRef.current;
    const history = row?.querySelector<HTMLElement>(".versions");
    const version = row?.querySelector(".version-pages");
    const viewport = main?.querySelector<HTMLElement>(".page-slide");
    const paper = viewport?.querySelector(".editor-paper");
    const column = paper && viewport!.matches(".is-continuous") ? parseFloat(getComputedStyle(paper).maxWidth) : undefined;
    const now = [row, history, version, viewport, column, zoom];
    if (now.every((part, i) => part === seen.current[i])) return;
    seen.current = now;
    observer.current?.disconnect();
    if (!row) return;
    const read = () => {
      const next: Room = {
        row: row.getBoundingClientRect().width,
        history: history?.offsetWidth ?? 0,
        historyStays: !!version,
        gutter: viewport ? scrollBarWidth() : 0,
        inset: viewport ? parseFloat(getComputedStyle(viewport).paddingLeft) - pagePad(main!) : undefined,
        column,
      };
      setRoom((old) => ((Object.keys(next) as (keyof Room)[]).every((key) => next[key] === old[key]) ? old : next));
    };
    observer.current = new ResizeObserver(read);
    for (const part of [row, history, viewport]) if (part) observer.current.observe(part);
    read();
  });
  useEffect(() => () => observer.current?.disconnect(), []);
  return room;
}

/**
 * WS-1, A7: the room rule on screen (CONTRACTS K10; the sums are fitWorkspace's). It takes the stored sidebar dock
 * and panel width and the real widths, never what it drew itself. Nothing here writes a preference: a tuck, a
 * narrowed panel and a hand override last for the session and end on the next window resize.
 */
export function useWorkspaceFit({
  rowRef, workspaceRef, dock, floatFits, card, panes, pageWidth, zoom, panelWidth, stoodAside, onPage, cards, held: dragging,
}: {
  rowRef: RefObject<HTMLElement | null>;
  workspaceRef: RefObject<HTMLElement | null>;
  dock: { pinned: boolean; width: number };
  /** The floating sidebar is in its margin, so it takes no room in the row. */
  floatFits: boolean;
  /** The floating citation card shows. */
  card: boolean;
  panes: FitPane[];
  pageWidth: number;
  zoom: number;
  /** The stored width of the Research or Fragments panel drawn in the row; null when there is none. */
  panelWidth: number | null;
  /** The panel asked for steps aside. */
  stoodAside: boolean;
  /** The text is on screen, not a page like Bibliography or a saved version. */
  onPage: boolean;
  /** The room comment cards need; null when the comment view is off. */
  cards: FitCards | null;
  /** The divider being dragged. */
  held: DividerKind | null;
}): WorkspaceFit {
  const room = useRoom(rowRef, workspaceRef, zoom);
  // Session-only choices (W3, W4, W22): the hand "bring it back" and a deliberate panel width.
  const [override, setOverride] = useState(false);
  const [panelChosen, choosePanel] = useState(false);
  useEffect(() => {
    const clear = () => {
      setOverride(false);
      choosePanel(false);
    };
    window.addEventListener("resize", clear);
    return () => window.removeEventListener("resize", clear);
  }, []);
  const sidebarDocked = dock.pinned && !floatFits;
  const fullPage = (room.column ?? pageWidth) * (zoom / 100);
  /** What is left beside the least the panes may have: 112 px for each of a split, the smallest page and its room for one. */
  const spare = (row: number, fitPanes: FitPane[], from = 0) => {
    const { inset = 0 } = room;
    const least = fitPanes.length > 1 ? Math.ceil(MIN_SPLIT_PANE / Math.min(...fitPanes.map((p) => p.share)) - 1e-6)
      : Math.ceil(PAGE_SCALE_MIN * fullPage + Math.max(inset, from) + inset) + room.gutter;
    return row - room.history - least;
  };
  const fit = (row: number, fitPanes: FitPane[], panel: number | null, docked = sidebarDocked, held: FitHeld | null = null, history = room.history) => {
    // W22: a chosen panel keeps its width, except with two or more writers (W25 comes first), and never takes the
    // last of the page: the stored width comes back when there is room.
    const chosen = panelChosen && panel !== null && fitPanes.filter((p) => p.writing).length < 2;
    return fitWorkspace({
      rowWidth: row, sidebarDocked: docked, sidebarWidth: dock.width, panelWidth: panel,
      panelMin: chosen ? Math.max(ASIDE_MIN, Math.min(panel, spare(row, fitPanes) - RESIZER_ROOM)) : ASIDE_MIN, panes: fitPanes, pageWidth: room.column ?? pageWidth, zoom,
      cards: onPage ? cards : null, historyRoom: history, gutter: room.gutter, pageInset: room.inset, held,
      floats: { sidebar: dock.pinned && floatFits ? dock.width : 0, card },
    });
  };
  // Page view draws the page to the room, so its drawn size decides, and only where what stands beside it is what
  // makes it small: a zoom the writer chose does not count.
  const paged = onPage && room.column === undefined && room.inset !== undefined;
  /** Touch: the writing this fit leaves is too narrow, or its page too small, to be read. */
  const narrow = (row: number, fitPanes: FitPane[], r: ReturnType<typeof fitWorkspace>) => {
    if (!touch()) return false;
    if (!paged) return r.paneWidths.some((width, i) => fitPanes[i].writing && width < READABLE_WIDTH);
    const alone = fit(row, fitPanes, null, false, null, room.historyStays ? room.history : 0).fitScale;
    return r.fitScale < Math.min((READABLE_PAGE * 100) / zoom, alone) - 1e-9;
  };
  /** The widest a panel of `most` may be drawn with the writing still read beside it; `most` itself where no width of
   *  it would do, and it lies over. */
  const readableWidth = (row: number, fitPanes: FitPane[], most: number, docked: boolean, held: FitHeld | null) => {
    const read = (width: number) => !narrow(row, fitPanes, fit(row, fitPanes, width, docked, held));
    if (most <= ASIDE_MIN || read(most) || !read(ASIDE_MIN)) return most;
    let [low, high] = [ASIDE_MIN, Math.ceil(most)];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (read(middle)) low = middle;
      else high = middle;
    }
    return low;
  };
  /** The fit with the hand "bring it back" in it. */
  const settle = (row: number, fitPanes: FitPane[], stored: number | null, docked = sidebarDocked, held: FitHeld | null = null) => {
    // Shown narrower, never stored so: the width the writer set is kept for where there is room for it.
    const panel = stored === null ? null : readableWidth(row, fitPanes, stored, docked, held);
    let base = fit(row, fitPanes, panel, docked, held);
    const lying = room.historyStays ? 0 : room.history;
    const over = (panel !== null || lying > 0) && narrow(row, fitPanes, base);
    const [aside, history] = over ? [null, room.history - lying] : [panel, room.history];
    if (over) base = fit(row, fitPanes, null, docked, held, history);
    // A split's writers keep the docked sidebar until a pane is under 112 px; on touch, until one is too narrow to read.
    if (!held && docked && !base.tuckSidebar && narrow(row, fitPanes, base)) base = { ...fit(row, fitPanes, aside, false, null, history), tuckSidebar: true };
    if (!override || !base.tuckSidebar) return { base, result: base, over };
    // Brought back by hand: the sidebar docks at its stored width and the rest is fitted beside it.
    const beside = fit(row - dock.width, fitPanes, aside, false, null, history);
    // W25: with several writers a dock that leaves a pane under 112 px stays an overlay, as on touch one that leaves
    // the writing too narrow to read does.
    const fits = (fitPanes.filter((p) => p.writing).length < 2 || Math.min(...beside.paneWidths) >= MIN_SPLIT_PANE) && !narrow(row, fitPanes, beside);
    return { base, result: fits ? { ...beside, tuckSidebar: false } : base, over };
  };
  // While a divider is dragged the rest stays as it was last drawn. A panel or History that opens or closes in the
  // middle of it ends that: the rule runs once, and the drag goes on from there.
  const things = [panelWidth !== null, room.history > 0, panes.length, onPage && !!cards].join();
  const last = useRef<(Omit<FitHeld, "dragging"> & { things: string; asked: number | null; chosen: boolean; moved: boolean }) | null>(null);
  const before = dragging && last.current?.things === things ? last.current : null;
  const moved = !!before && (before.moved || panelWidth !== before.asked || panelChosen !== before.chosen);
  // Until the first move the panel is as wide as it is drawn, not as it is stored.
  const livePanel = before && !moved ? before.panelWidth : panelWidth;
  const { row } = room;
  // Touch, a PDF beside, and too narrow for every pane to be read: one is shown, the whole room wide, the others
  // lying under it. Which one is not kept: it is the one last opened or touched, so turning the iPad shows that one.
  const onePane = touch() && panes.length > 1 && panes.some((p) => !p.writing) && row !== null && row < panes.length * READABLE_WIDTH;
  const [front, setFront] = useState<"writing" | "pdf">("writing");
  const coarse = touch(); // asked at each drawing: a laptop can be folded into a tablet
  useEffect(() => {
    if (!coarse) return;
    const pdf = () => setFront("pdf");
    const writing = () => {
      // At once, not at the next drawing: what asked for the writing may give it the keyboard straight away.
      if (rowRef.current?.hasAttribute("data-one-pane")) rowRef.current.setAttribute("data-one-pane", "writing");
      setFront("writing");
    };
    const touched = (event: Event) => {
      const pane = (event.target as Element).closest?.(".split-pane");
      if (pane) setFront(pane.querySelector(".pdf-viewer, .pdf-empty") ? "pdf" : "writing");
    };
    window.addEventListener("personal-word:show-pdf", pdf);
    window.addEventListener("personal-word:show-writing", writing);
    window.addEventListener("pointerdown", touched, true);
    return () => {
      window.removeEventListener("pointerdown", touched, true);
      window.removeEventListener("personal-word:show-pdf", pdf);
      window.removeEventListener("personal-word:show-writing", writing);
    };
  }, [coarse]);
  useEffect(() => {
    if (panes.length < 2) setFront("writing");
  }, [panes.length]);
  // Nothing changes or searches writing that is not seen: whatever does (typing with the PDF in front, Undo, a
  // Research or Fragments button) brings it to the front.
  useEffect(() => {
    if (!onePane || front !== "pdf") return;
    const seen = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged || transaction.getMeta(findKey)) window.dispatchEvent(new Event("personal-word:show-writing"));
    };
    const hidden = [...rowRef.current!.querySelectorAll<HTMLElement & { editor?: Editor }>(".split-pane .ProseMirror")]
      .flatMap((element) => element.editor ?? []);
    for (const editor of hidden) editor.on("transaction", seen);
    return () => {
      for (const editor of hidden) editor.off("transaction", seen);
    };
  });
  const drawnPanes = onePane ? [{ share: 1, writing: true }, { share: 1, writing: false }] : panes;
  const heldNow = before && { ...before, dragging: dragging! };
  const { base, result, over } = row === null ? { base: null, result: null, over: false }
    : settle(row, drawnPanes, livePanel, sidebarDocked, heldNow);
  useLayoutEffect(() => {
    rowRef.current?.toggleAttribute("data-panels-over", over);
    if (onePane) rowRef.current?.setAttribute("data-one-pane", front);
    else rowRef.current?.removeAttribute("data-one-pane");
  });
  // A floating sidebar stands still too, so a panel that widens never pushes the page under it (or, in Continuous,
  // further under it than the page's own margin was).
  const left = !result ? 0 : (result.paneWidths[0] - result.fitScale * fullPage + (result.pagePad ? result.pagePad.start - result.pagePad.end : 0)) / 2;
  const from = before ? before.from : floatFits ? Math.min(left, dock.width + 2 * FLOAT_GAP) : 0;
  useLayoutEffect(() => {
    if (before) before.moved = moved;
    else if (result) last.current = { ...result, from, things, asked: panelWidth, chosen: panelChosen, moved: false };
  });
  const keepOverride = !!base?.tuckSidebar || !!before || stoodAside; // it may be what the panel stepped aside for
  useEffect(() => {
    if (!keepOverride) setOverride(false); // W4: once no tuck is needed, a later one applies again
  }, [keepOverride]);
  const cardsMode = result?.cards ?? "off";
  useLayoutEffect(() => setCardsMode(cardsMode), [cardsMode]);
  const bringBack = useCallback(() => setOverride(true), []);
  const predict: WorkspaceFit["predict"] = (fitPanes, panel, docked) =>
    settle(rowRef.current?.getBoundingClientRect().width ?? row ?? window.innerWidth, fitPanes, panel, docked).result;
  // A dragged edge stops where the narrowest pane of a split would fall under 112 px, or the page under its smallest.
  const drawnPanel = result ? result.panelWidth : panelWidth;
  const sidebar = sidebarDocked && !result?.tuckSidebar ? dock.width : 0;
  const free = row === null ? Infinity : spare(row, panes, from);
  // On touch a panel's edge stops where the writing beside it would stop being read: past that it would go over the
  // writing, and there it has no divider to drag back.
  const widest = row === null || drawnPanel === null || !touch() ? Infinity
    : readableWidth(row, drawnPanes, free - RESIZER_ROOM - sidebar, sidebarDocked, heldNow);
  const pad = onPage ? result?.pagePad : null;
  return {
    tucked: !!result?.tuckSidebar,
    panelWidth: drawnPanel,
    bringBack,
    panelChosen,
    choosePanel,
    panelMax: Math.max(drawnPanel ?? 0, Math.min(widest, free - RESIZER_ROOM - sidebar)),
    sidebarMax: sidebar ? Math.max(sidebar, free - (drawnPanel === null ? 0 : drawnPanel + RESIZER_ROOM)) : Infinity,
    style: pad ? ({ "--page-pad-start": pad.start + "px", "--page-pad-end": pad.end + "px" } as CSSProperties) : undefined,
    over,
    predict,
  };
}

/** Every pane has the width a third one is opened with. */
export const fullPanes = (fit: { paneWidths: number[] }) => fit.paneWidths.every((width) => width >= MIN_PANE_WIDTH - 1e-6);

/**
 * What a new pane does to the open panel (W17, A7). Only a third pane asks: the panel stays when every pane still
 * gets 420 px beside it, steps aside when they do only without it, and the pane is refused when neither is so.
 */
export function pdfBesideChoice({
  open, proposed, panelWidth, predict,
}: {
  open: Split | null;
  proposed: Split;
  /** The width of the panel asked for, as the writer set it; null when there is none. */
  panelWidth: number | null;
  predict: WorkspaceFit["predict"];
}): "keep" | "aside" | "refuse" {
  const panes = panesOf(proposed);
  if (panes.length < 3 || panes.length === open?.panes.length) return "keep";
  if (fullPanes(predict(panes, panelWidth))) return "keep";
  return fullPanes(predict(panes, null)) ? "aside" : "refuse";
}
