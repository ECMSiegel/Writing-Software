import { useMemo, useRef, useState, type RefObject } from "react";
import type { Project } from "../model";
import type { Split } from "../split";
import { FLOAT_GAP, useMarginFit, type Room } from "../components/floating";
import { isAside } from "./destinations";
import type { DividerKind } from "./asideResizer";

export function useFloatLayout({
  workspaceRef, mode, writing, preview, historyOpen, project, shown, setupOpen, stoodAside, active, focusMode, split, floating, asideWidth, fullResearch, sidebarMax, sidebarPinned, comments, cardRoom, held,
}: {
  workspaceRef: RefObject<HTMLElement | null>;
  mode: "write" | "read";
  writing: boolean;
  /** A saved version's pages are in front of the text. */
  preview: boolean;
  historyOpen: boolean;
  project: Project | null;
  /** The page or panel on screen, and whether the panel steps aside for three panes. */
  shown: string;
  /** Document setup has the side panel's slot, whatever was asked for there. */
  setupOpen: boolean;
  stoodAside: boolean;
  active: string;
  focusMode: boolean;
  split: Split | null;
  floating: boolean;
  asideWidth: number;
  fullResearch: boolean;
  sidebarMax: number;
  /** WS-1: the stored pin, not the drawn class (a tucked sidebar is drawn unpinned). */
  sidebarPinned: boolean;
  /** The comment view is on: its cards take room, which `cardRoom` answers for each state the fit tries. */
  comments: boolean;
  cardRoom: RefObject<Room["cards"]>;
  /** The divider being dragged: until it is let go, what floats stays as it is. */
  held: DividerKind | null;
}) {
  // Floating sidebar (wave 5 C2, consumed by C3): measure the room beside the
  // document column with C1's useMarginFit, and pass the left fit + vertical
  // extent down. Read mode, page view and split view feed the context; a
  // destination page or a saved version hides the document (no fit), and the key
  // re-measures on changes that resize nothing the hook observes (C3).
  const documentOnScreen = (mode === "read" || writing) && !preview;
  // The stored pin is in the key (WS-1): dockedRoom reads it, and a pin change may resize nothing observed.
  const floatKey = [project?.id, shown, active, project?.pageLayout?.zoom, focusMode, sidebarPinned, historyOpen, comments, setupOpen].join("|");
  const floatCtx = useMemo(
    () => ({
      mode,
      paged: project?.pageLayout?.mode === "pages",
      split: !!split,
      documentOnScreen,
      key: floatKey,
      zoom: project?.pageLayout?.zoom,
    }),
    [mode, project?.pageLayout?.mode, split, documentOnScreen, floatKey, project?.pageLayout?.zoom],
  );
  // Room the pinned sidebar takes when docked (its --sidebar-width, whether it floats now or
  // not) and the room an open aside takes (panel + the resizer's 3 px: 6 px less its -3 px
  // margin). The fit lays out each floating/docked combination from these, so it never depends
  // on which one is on screen now. Only the research panel gives way to the card.
  const dockedRoom = () => {
    const shell = document.querySelector<HTMLElement>(".sidebar-shell");
    const pinned = !!shell && sidebarPinned;
    return {
      sidebar: pinned && shell ? parseFloat(shell.style.getPropertyValue("--sidebar-width")) || 0 : 0,
      aside: setupOpen || isAside(shown) ? asideWidth + 3 : 0,
      asideStays: setupOpen || shown === "fragments" || fullResearch,
      history: document.querySelector<HTMLElement>(".versions")?.offsetWidth,
      cards: cardRoom.current,
    };
  };
  const live = useMarginFit(workspaceRef, floatCtx, floating, sidebarMax, dockedRoom);
  const still = useRef(live);
  // While setup has the slot, and until the fit is measured again after it, the card's side stays as last
  // measured without setup: the card comes back as a card, with no docked panel in between.
  const setupFit = useRef<typeof live>(undefined);
  if (setupOpen) setupFit.current = live;
  if (!held) still.current = setupOpen || live === setupFit.current ? { ...live, right: still.current.right } : live;
  const floatFitRaw = still.current;
  const floatFit = {
    fits: floatFitRaw.left.fits,
    width: floatFitRaw.left.width,
    top: floatFitRaw.top,
    bottom: floatFitRaw.bottom,
  };
  // Citation card (C5): shown instead of the research panel while floating is
  // on, the right margin has room and there is one pane. Otherwise the panel
  // renders exactly as before, so the fallback is automatic.
  const cardFits = floating && floatFitRaw.right.fits && !split;
  // Whether Research's face is the card. Setup hides it without changing that.
  const cardFace = cardFits && !fullResearch && shown === "research";
  const showCard = cardFace && !setupOpen;
  // The toast sits left of an aside, and left of the card only when the card reaches down to
  // the toast's corner; otherwise it stays in the corner, clear of the card and the sheet.
  const asideOnScreen = setupOpen || (isAside(shown) && !showCard && !stoodAside);
  const [cardLow, setCardLow] = useState(false);
  // WS-1: the room an aside takes is the width it is drawn at (the fit may narrow it), so App passes it in.
  const noticeClear = (panelWidth: number) =>
    showCard ? (cardLow ? floatFitRaw.right.width + FLOAT_GAP : 0) : asideOnScreen ? panelWidth : 0;
  return { floatFitRaw, floatFit, cardFits, cardFace, showCard, asideOnScreen, cardLow, setCardLow, noticeClear };
}
