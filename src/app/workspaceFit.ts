// The room rule (PLAN "The room rule", CONTRACTS K10): what gives way, and in what order, when the
// sidebar, a side panel, History, the page and its comment cards do not all fit. Worked out from real
// widths only, never from the window's size alone or from which thing was opened first.
import { betweenFloats, CARD_MIN, FLOAT_GAP } from "../components/floating";
import { MIN_PANE_WIDTH } from "../split";
import { pageLeft } from "./pageLeft";

export type FitPane = { share: number; writing: boolean };

export const MIN_SPLIT_PANE = 112;
export const TUCK_BELOW = 0.85;
export const PAGE_INSET_SIDE = 16;
export const RESIZER_ROOM = 3;
/** The page is never drawn smaller than this share of its size. */
export const PAGE_SCALE_MIN = 0.25;
// The comment rail's room is the sidebar rail's gutter: --edge-main + --rail-line + --space-2.
// Typed once, here; a test reads styles.css and scrollspy.css and fails if one of the three moves.
export const RAIL_ROOM = 24 + 16 + 8;
/** The one slim width of a comment card; the wide one is CARD_MIN. */
export const CARD_SLIM = 240;
/** What a card column needs right of the page: the gap, the card and the rail's room. */
export const CARD_NEED = { wide: FLOAT_GAP + CARD_MIN + RAIL_ROOM, slim: FLOAT_GAP + CARD_SLIM + RAIL_ROOM } as const;

export type FitCards = { wide: number; slim: number };
export type FitCardsMode = "off" | "wide" | "slim" | "single";
/** What was drawn when a divider drag began. */
export type FitHeld = {
  dragging: "sidebar" | "panel" | "split";
  tuckSidebar: boolean;
  cards: FitCardsMode;
  panelWidth: number | null;
  /** How far left the page may go, where a floating sidebar stands beside it. */
  from?: number;
};

export type FitInput = {
  rowWidth: number;
  sidebarDocked: boolean;
  sidebarWidth: number;
  /** The panel slot's width as the writer set it, without its divider; null when empty. */
  panelWidth: number | null;
  /** How narrow the panel may be made; its own width when the writer has just set it. */
  panelMin: number;
  panes: FitPane[];
  pageWidth: number;
  zoom: number;
  /** The room a comment card column needs; absent or null: comment view is off. */
  cards?: FitCards | null;
  /** History's drawn width when it is open. */
  historyRoom?: number;
  /** The width of the page scroller's own scroll bar. Counted with one writing pane only. */
  gutter?: number;
  /** Set only while a divider is dragged: nothing but what is dragged changes size. */
  held?: FitHeld | null;
  /** The page's own room on each side, drawn, when it is not 16 px at the zoom. One writing pane only. */
  pageInset?: number;
  /** What floats over the row: the sidebar's width (0: it does not) and whether the citation card shows. */
  floats?: { sidebar: number; card: boolean };
};

export type FitResult = {
  tuckSidebar: boolean;
  panelWidth: number | null;
  fitScale: number;
  paneWidths: number[];
  /** How the comment cards are drawn: "off" with no `cards`, "single" (one at a time) in a split. */
  cards: FitCardsMode;
  /** Extra px beside the page's own inset, or null where centring already puts the page. */
  pagePad: { start: number; end: number } | null;
};

/** The scale at which the page fills `free` px, never under the smallest or over 100%. */
function pageScale(free: number, pageWidth: number, zoom: number): number {
  return Math.min(1, Math.max(PAGE_SCALE_MIN, free / (pageWidth * (zoom / 100))));
}

/** The page's own room on each side in a pane at this zoom. */
function zoomInset(zoom: number): number {
  return PAGE_INSET_SIDE * Math.max(1, zoom / 100);
}

/** A side panel's room: its width and its divider. */
function panelRoom(panelWidth: number | null): number {
  return panelWidth === null ? 0 : panelWidth + RESIZER_ROOM;
}

function computeWidths(
  rowWidth: number,
  sidebarRoom: number,
  panelWidth: number | null,
  panes: FitPane[],
): number[] {
  const room = rowWidth - sidebarRoom - panelRoom(panelWidth);
  return panes.map((p) => p.share * room);
}

function minWritingScale(panes: FitPane[], widths: number[], pageWidth: number, zoom: number): number {
  let min = 1;
  for (let i = 0; i < panes.length; i++) {
    if (panes[i].writing) {
      min = Math.min(min, pageScale(widths[i] - 2 * zoomInset(zoom), pageWidth, zoom));
    }
  }
  return min;
}

/** One writer's rule: the docked sidebar tucks when the page would be under 85%, and then the panel
 * narrows, no further than `least`. */
function oneWriter(
  { sidebarWidth, panelWidth, pageWidth, zoom }: FitInput,
  { room, docked, share, inset, least }: { room: number; docked: boolean; share: number; inset: number; least: number },
) {
  let tuckSidebar = false;
  let sidebarRoom = docked ? sidebarWidth : 0;
  let panel = panelWidth;
  const scaleNow = () => pageScale(share * (room - sidebarRoom - panelRoom(panel)) - 2 * inset, pageWidth, zoom);
  let scale = scaleNow();
  if (scale < TUCK_BELOW - 1e-9) {
    if (docked) {
      tuckSidebar = true;
      sidebarRoom = 0;
      scale = scaleNow();
    }
    if (scale < TUCK_BELOW - 1e-9 && panel !== null) {
      const needed = TUCK_BELOW * pageWidth * (zoom / 100) + 2 * inset;
      panel = Math.max(least, Math.min(panel, Math.floor(room - RESIZER_ROOM - needed / share)));
      scale = scaleNow();
    }
  }
  return { tuckSidebar, panel, scale };
}

/** One writing pane and nothing beside it: the page has a centre to move and room for comment cards. */
function fitPage(input: FitInput): FitResult {
  const { sidebarDocked, sidebarWidth, panelWidth, panelMin, pageWidth, zoom } = input;
  const { cards = null, held = null, historyRoom = 0, gutter = 0, floats = { sidebar: 0, card: false } } = input;
  const room = input.rowWidth - historyRoom - gutter;
  const inset = input.pageInset ?? zoomInset(zoom);
  const from = Math.max(inset, held?.from ?? 0);
  const fullPage = pageWidth * (zoom / 100);
  const sidebar = sidebarDocked ? sidebarWidth : 0;
  const least = panelWidth === null ? 0 : Math.min(panelWidth, panelMin);
  /** What stays free right of the page. */
  const columnFor = (mode: FitCardsMode) =>
    cards && (mode === "wide" || mode === "slim") ? cards[mode] : inset;

  const answer = (tuckSidebar: boolean, panel: number | null, scale: number, mode: FitCardsMode): FitResult => {
    const pane = room - (tuckSidebar ? 0 : sidebar) - panelRoom(panel);
    const column = columnFor(mode);
    const comments = column === inset ? 0 : column;
    const both = (floats.sidebar || (sidebarDocked && !tuckSidebar && !comments)) && (floats.card || panel !== null);
    const between = both ? betweenFloats(floats.sidebar, floats.card, inset, comments) : undefined;
    const at = pageLeft({ pane, page: scale * fullPage, inset, column, from, between });
    return {
      tuckSidebar,
      panelWidth: panel,
      fitScale: scale,
      paneWidths: [input.panes[0].share * pane],
      cards: mode,
      pagePad: at.clipped || Math.abs(at.start - at.end) < 1 ? null : { start: at.start, end: at.end },
    };
  };

  if (held) {
    const mode = cards ? held.cards : "off";
    const panel = held.dragging === "panel" ? panelWidth : held.panelWidth;
    const free = room - (held.tuckSidebar ? 0 : sidebar) - panelRoom(panel) - from - columnFor(mode);
    return answer(held.tuckSidebar, panel, pageScale(free, pageWidth, zoom), mode);
  }

  const fit = (docked: boolean) => oneWriter(input, { room, docked, share: 1, inset, least });
  const plain = fit(sidebarDocked);
  if (!cards) return answer(plain.tuckSidebar, plain.panel, plain.scale, "off");

  // The first of these that fits, and nothing more than it needs.
  const fits = (sidebarRoom: number, panel: number | null, scale: number, column: number) =>
    sidebarRoom + panelRoom(panel) + inset + scale * fullPage + column <= room + 1e-9;
  const plainSidebar = plain.tuckSidebar ? 0 : sidebar;

  // Wide cards: only while nothing at all has given way.
  if (!plain.tuckSidebar && plain.panel === panelWidth && plain.scale >= 1 - 1e-9
    && fits(plainSidebar, plain.panel, plain.scale, cards.wide)) {
    return answer(false, plain.panel, plain.scale, "wide");
  }
  if (fits(plainSidebar, plain.panel, plain.scale, cards.slim)) {
    return answer(plain.tuckSidebar, plain.panel, plain.scale, "slim");
  }
  // The sidebar tucks for the cards, so the page need not stay shrunk to keep it.
  const tuck = sidebar > 0;
  const tucked = fit(false);
  if (fits(0, tucked.panel, tucked.scale, cards.slim)) return answer(tuck, tucked.panel, tucked.scale, "slim");
  if (tucked.panel !== null) {
    // The panel narrows to what the page and the cards leave it.
    const narrowed = Math.floor(room - RESIZER_ROOM - inset - tucked.scale * fullPage - cards.slim + 1e-9);
    if (narrowed >= least) return answer(tuck, Math.min(tucked.panel, narrowed), tucked.scale, "slim");
    // The page shrinks, never under 85%.
    const shrunk = (room - RESIZER_ROOM - least - inset - cards.slim) / fullPage;
    if (shrunk >= TUCK_BELOW - 1e-9) return answer(tuck, least, Math.min(tucked.scale, shrunk), "slim");
  }
  // One card at a time takes no room: everything is as it is without comments.
  return answer(plain.tuckSidebar, plain.panel, plain.scale, "single");
}

/** A split, a PDF beside the writer, or no writing pane: the panes share what is left. */
function fitPanes(input: FitInput): FitResult {
  const { sidebarDocked, sidebarWidth, panelWidth, panelMin, panes, pageWidth, zoom } = input;
  const { cards = null, held = null, historyRoom = 0 } = input;
  const rowWidth = input.rowWidth - historyRoom;
  const writers = panes.filter((p) => p.writing);

  const answer = (tuckSidebar: boolean, panel: number | null): FitResult => {
    const sidebarRoom = sidebarDocked && !tuckSidebar ? sidebarWidth : 0;
    const paneWidths = computeWidths(rowWidth, sidebarRoom, panel, panes);
    return {
      tuckSidebar,
      panelWidth: panel,
      fitScale: minWritingScale(panes, paneWidths, pageWidth, zoom),
      paneWidths,
      cards: !cards ? "off" : held ? held.cards : "single",
      pagePad: null,
    };
  };

  if (held) return answer(held.tuckSidebar, held.dragging === "panel" ? panelWidth : held.panelWidth);

  if (writers.length === 0) return answer(false, panelWidth);

  if (writers.length === 1) {
    // Beside a PDF.
    const fit = oneWriter(input, {
      room: rowWidth, docked: sidebarDocked, share: writers[0].share, inset: zoomInset(zoom), least: panelMin,
    });
    return answer(fit.tuckSidebar, fit.panel);
  }

  const minShare = Math.min(...panes.map((p) => p.share));
  const required = Math.ceil(MIN_SPLIT_PANE / minShare - 1e-6);
  let tuckSidebar = false;
  let sidebarRoom = sidebarDocked ? sidebarWidth : 0;
  let panel = panelWidth;
  const short = () => rowWidth - sidebarRoom - panelRoom(panel) < required;
  if (short() && sidebarDocked) {
    tuckSidebar = true;
    sidebarRoom = 0;
  }
  if (short() && panel !== null) {
    panel = Math.max(panelMin, Math.min(panel, Math.floor(rowWidth - sidebarRoom - RESIZER_ROOM - required)));
  }
  // A third pane opens with 420 px for each: the sidebar gives a panel that room before the panel steps aside (A7).
  const full = Math.ceil(MIN_PANE_WIDTH / minShare - 1e-6);
  const free = rowWidth - panelRoom(panel);
  if (panes.length > 2 && panel !== null && sidebarRoom && free - sidebarRoom < full && free >= full) tuckSidebar = true;
  return answer(tuckSidebar, panel);
}

/**
 * Computes whether the docked sidebar should tuck, whether the side panel should narrow, how large the
 * page is drawn, where it stands and how comment cards fit, without persisting any temporary value.
 */
export function fitWorkspace(input: FitInput): FitResult {
  const onePage = input.panes.length === 1 && input.panes[0].writing;
  return onePage ? fitPage(input) : fitPanes(input);
}
