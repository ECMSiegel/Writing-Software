export type FitPane = { share: number; writing: boolean };

export const MIN_SPLIT_PANE = 112;
export const TUCK_BELOW = 0.85;
export const PAGE_INSET_SIDE = 16;
export const RESIZER_ROOM = 3;

export type FitInput = {
  rowWidth: number;
  sidebarDocked: boolean;
  sidebarWidth: number;
  panelWidth: number | null;
  panelMin: number;
  panes: FitPane[];
  pageWidth: number;
  zoom: number;
};

export type FitResult = {
  tuckSidebar: boolean;
  panelWidth: number | null;
  fitScale: number;
  paneWidths: number[];
};

function paneScale(paneWidth: number, pageWidth: number, zoom: number): number {
  const z = zoom / 100;
  const inset = 2 * PAGE_INSET_SIDE * Math.max(1, z);
  return Math.min(1, Math.max(0.25, (paneWidth - inset) / (pageWidth * z)));
}

function computeWidths(
  rowWidth: number,
  sidebarRoom: number,
  panelWidth: number | null,
  panes: FitPane[],
): number[] {
  const panelRoom = panelWidth === null ? 0 : panelWidth + RESIZER_ROOM;
  const room = rowWidth - sidebarRoom - panelRoom;
  return panes.map((p) => p.share * room);
}

function minWritingScale(panes: FitPane[], widths: number[], pageWidth: number, zoom: number): number {
  let min = 1;
  for (let i = 0; i < panes.length; i++) {
    if (panes[i].writing) {
      min = Math.min(min, paneScale(widths[i], pageWidth, zoom));
    }
  }
  return min;
}

/**
 * Computes whether the docked sidebar should tuck and whether the side panel should
 * narrow to preserve readable writing space, without persisting any temporary value.
 */
export function fitWorkspace(input: FitInput): FitResult {
  const { rowWidth, sidebarDocked, sidebarWidth, panelWidth, panelMin, panes, pageWidth, zoom } = input;
  const initialSidebar = sidebarDocked ? sidebarWidth : 0;
  const writers = panes.filter((p) => p.writing);

  if (writers.length === 0) {
    return {
      tuckSidebar: false,
      panelWidth,
      fitScale: 1,
      paneWidths: computeWidths(rowWidth, initialSidebar, panelWidth, panes),
    };
  }

  if (writers.length >= 2) {
    const minShare = Math.min(...panes.map((p) => p.share));
    const required = Math.ceil(MIN_SPLIT_PANE / minShare - 1e-6);
    let tuckSidebar = false;
    let sidebarRoom = initialSidebar;
    let pWidth = panelWidth;

    const currentRoom = () => rowWidth - sidebarRoom - (pWidth === null ? 0 : pWidth + RESIZER_ROOM);

    if (currentRoom() < required) {
      if (pWidth !== null) {
        pWidth = Math.max(
          panelMin,
          Math.min(pWidth, Math.floor(rowWidth - sidebarRoom - RESIZER_ROOM - required)),
        );
      }
      if (currentRoom() < required && sidebarDocked) {
        tuckSidebar = true;
        sidebarRoom = 0;
      }
    }

    const paneWidths = computeWidths(rowWidth, sidebarRoom, pWidth, panes);
    return {
      tuckSidebar,
      panelWidth: pWidth,
      fitScale: minWritingScale(panes, paneWidths, pageWidth, zoom),
      paneWidths,
    };
  }

  // Exactly one writing pane at share s.
  const writerIndex = panes.findIndex((p) => p.writing);
  const s = panes[writerIndex].share;
  let tuckSidebar = false;
  let sidebarRoom = initialSidebar;
  let pWidth = panelWidth;

  let paneWidths = computeWidths(rowWidth, sidebarRoom, pWidth, panes);
  let scale = paneScale(paneWidths[writerIndex], pageWidth, zoom);

  if (scale < TUCK_BELOW - 1e-9) {
    if (sidebarDocked) {
      tuckSidebar = true;
      sidebarRoom = 0;
      paneWidths = computeWidths(rowWidth, sidebarRoom, pWidth, panes);
      scale = paneScale(paneWidths[writerIndex], pageWidth, zoom);
    }
    if (scale < TUCK_BELOW - 1e-9 && pWidth !== null) {
      const z = zoom / 100;
      const neededPane = TUCK_BELOW * pageWidth * z + 2 * PAGE_INSET_SIDE * Math.max(1, z);
      const targetPanel = Math.floor(rowWidth - RESIZER_ROOM - neededPane / s);
      pWidth = Math.max(panelMin, Math.min(pWidth, targetPanel));
      paneWidths = computeWidths(rowWidth, sidebarRoom, pWidth, panes);
      scale = paneScale(paneWidths[writerIndex], pageWidth, zoom);
    }
  }

  return { tuckSidebar, panelWidth: pWidth, fitScale: scale, paneWidths };
}
