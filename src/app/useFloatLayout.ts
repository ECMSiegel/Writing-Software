import { useMemo, useState, type RefObject } from "react";
import type { Project, Version } from "../model";
import type { Split } from "../split";
import { FLOAT_GAP, useMarginFit } from "../components/floating";

export function useFloatLayout({
  workspaceRef, mode, writing, versions, project, destination, active, focusMode, split, floating, asideWidth, fullResearch, sidebarMax,
}: {
  workspaceRef: RefObject<HTMLElement | null>;
  mode: "write" | "read";
  writing: boolean;
  versions: Version[] | null;
  project: Project | null;
  destination: string;
  active: string;
  focusMode: boolean;
  split: Split | null;
  floating: boolean;
  asideWidth: number;
  fullResearch: boolean;
  sidebarMax: number;
}) {
  // Floating sidebar (wave 5 C2, consumed by C3): measure the room beside the
  // document column with C1's useMarginFit, and pass the left fit + vertical
  // extent down. Read mode, page view and split view feed the context; a
  // destination page or Versions hides the document (no fit), and the key
  // re-measures on changes that resize nothing the hook observes (C3).
  const documentOnScreen = (mode === "read" || writing) && !versions;
  const floatKey = [project?.id, destination, active, project?.pageLayout?.zoom, focusMode].join("|");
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
    const pinned = !!shell && shell.classList.contains("is-pinned");
    const asideOpen = destination === "fragments" || destination === "research";
    return {
      sidebar: pinned && shell ? parseFloat(shell.style.getPropertyValue("--sidebar-width")) || 0 : 0,
      aside: asideOpen ? asideWidth + 3 : 0,
      asideStays: destination === "fragments" || fullResearch,
    };
  };
  const floatFitRaw = useMarginFit(workspaceRef, floatCtx, floating, sidebarMax, dockedRoom);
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
  const showCard = cardFits && !fullResearch && destination === "research";
  // The toast sits left of an aside, and left of the card only when the card reaches down to
  // the toast's corner; otherwise it stays in the corner, clear of the card and the sheet.
  const asideOnScreen = destination === "fragments" || (destination === "research" && !showCard);
  const [cardLow, setCardLow] = useState(false);
  const noticeClear = showCard ? (cardLow ? floatFitRaw.right.width + FLOAT_GAP : 0) : asideOnScreen ? asideWidth : 0;
  return { floatFitRaw, floatFit, cardFits, showCard, asideOnScreen, cardLow, setCardLow, noticeClear };
}
