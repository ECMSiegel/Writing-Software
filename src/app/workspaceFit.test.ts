import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CARD_MIN, FLOAT_GAP, SIDEBAR_MIN } from "../components/floating";
import { openBeside, setDivider, shares, type Split } from "../split";
import {
  CARD_NEED, CARD_SLIM, fitWorkspace, MIN_SPLIT_PANE, PAGE_INSET_SIDE, PAGE_SCALE_MIN, RAIL_ROOM, RESIZER_ROOM, TUCK_BELOW,
  type FitHeld, type FitInput, type FitPane, type FitResult,
} from "./workspaceFit";

const LETTER = 816;
const A4 = 794;
const SIDEBAR = 270;
const PANEL = 390;
const PANEL_MIN = 260;

function panesFromSplit(split: Split, pdfIndices: number[] = []): FitPane[] {
  const s = shares(split);
  return split.panes.map((p, i) => ({
    share: s[i],
    writing: !pdfIndices.includes(i) && p.kind === "entry",
  }));
}

function single(): FitPane[] {
  return [{ share: 1, writing: true }];
}

function twoWriters(ratio = 0.5): FitPane[] {
  const split = openBeside(null, "e1", { kind: "entry", id: "e2" }, ratio)!;
  return panesFromSplit(split);
}

function threeWriters(): FitPane[] {
  const s2 = openBeside(null, "e1", { kind: "entry", id: "e2" }, 0.5)!;
  const s3 = openBeside(s2, "e1", { kind: "entry", id: "e3" }, 0.5)!;
  return panesFromSplit(s3);
}

function fifthShareThreeWriters(): FitPane[] {
  const s2 = openBeside(null, "e1", { kind: "entry", id: "e2" }, 0.5)!;
  const s3 = openBeside(s2, "e1", { kind: "entry", id: "e3" }, 0.5)!;
  const adjusted = setDivider(setDivider(s3, 0, 0.2), 1, 0.6);
  return panesFromSplit(adjusted);
}

function writerAndPdf(ratio = 0.5): FitPane[] {
  const split = openBeside(null, "e1", { kind: "pdf", sourceId: "s1" }, ratio)!;
  return panesFromSplit(split);
}

function twoWritersAndPdf(): FitPane[] {
  const s2 = openBeside(null, "e1", { kind: "entry", id: "e2" }, 0.5)!;
  const s3 = openBeside(s2, "e1", { kind: "pdf", sourceId: "s1" }, 0.5)!;
  return panesFromSplit(s3);
}

const base = (overrides: Partial<Parameters<typeof fitWorkspace>[0]> = {}) => ({
  rowWidth: 1440,
  sidebarDocked: true,
  sidebarWidth: SIDEBAR,
  panelWidth: PANEL as number | null,
  panelMin: PANEL_MIN,
  panes: single(),
  pageWidth: LETTER,
  zoom: 100,
  ...overrides,
});

function expectFit(
  r: FitResult,
  expected: { tuck: boolean; panel: number | null; scale: number; widths: number[] },
) {
  expect(r.tuckSidebar).toBe(expected.tuck);
  if (expected.panel === null) {
    expect(r.panelWidth).toBeNull();
  } else {
    expect(r.panelWidth).toBe(expected.panel);
  }
  expect(r.fitScale).toBeCloseTo(expected.scale, 3);
  expect(r.paneWidths).toHaveLength(expected.widths.length);
  expected.widths.forEach((w, i) => {
    expect(r.paneWidths[i]).toBeCloseTo(w, 0.5);
  });
}

describe("WS-16: fitWorkspace", () => {
  it("single writer with docked sidebar and Research panel across Context widths and 1 px thresholds", () => {
    expectFit(fitWorkspace(base({ rowWidth: 2560 })), { tuck: false, panel: PANEL, scale: 1, widths: [1897] });
    expectFit(fitWorkspace(base({ rowWidth: 1600 })), { tuck: false, panel: PANEL, scale: 1, widths: [937] });
    expectFit(fitWorkspace(base({ rowWidth: 1440 })), { tuck: false, panel: PANEL, scale: 745 / 816, widths: [777] });

    // 1389 stays at 85.0% without tucking; 1388 tucks sidebar.
    expectFit(fitWorkspace(base({ rowWidth: 1389 })), { tuck: false, panel: PANEL, scale: 694 / 816, widths: [726] });
    expectFit(fitWorkspace(base({ rowWidth: 1388 })), { tuck: true, panel: PANEL, scale: 1, widths: [995] });

    expectFit(fitWorkspace(base({ rowWidth: 1280 })), { tuck: true, panel: PANEL, scale: 1, widths: [887] });
    expectFit(fitWorkspace(base({ rowWidth: 1240 })), { tuck: true, panel: PANEL, scale: 815 / 816, widths: [847] });

    // Panel narrowing starts after tuck: 1119 keeps 390, 1118 narrows to 389.
    expectFit(fitWorkspace(base({ rowWidth: 1119 })), { tuck: true, panel: 390, scale: 694 / 816, widths: [726] });
    expectFit(fitWorkspace(base({ rowWidth: 1118 })), { tuck: true, panel: 389, scale: 694 / 816, widths: [726] });

    expectFit(fitWorkspace(base({ rowWidth: 1100 })), { tuck: true, panel: 371, scale: 694 / 816, widths: [726] });

    // Panel hits panelMin (260): 989 stays at 85.0%, 988 narrows below 85.0%.
    expectFit(fitWorkspace(base({ rowWidth: 989 })), { tuck: true, panel: 260, scale: 694 / 816, widths: [726] });
    expectFit(fitWorkspace(base({ rowWidth: 988 })), { tuck: true, panel: 260, scale: 693 / 816, widths: [725] });

    expectFit(fitWorkspace(base({ rowWidth: 900 })), { tuck: true, panel: 260, scale: 605 / 816, widths: [637] });
    expectFit(fitWorkspace(base({ rowWidth: 850 })), { tuck: true, panel: 260, scale: 555 / 816, widths: [587] });
  });

  it("single writer with docked sidebar and no panel across Context widths and tuck threshold", () => {
    expectFit(fitWorkspace(base({ rowWidth: 1240, panelWidth: null })), { tuck: false, panel: null, scale: 1, widths: [970] });
    expectFit(fitWorkspace(base({ rowWidth: 996, panelWidth: null })), { tuck: false, panel: null, scale: 694 / 816, widths: [726] });
    expectFit(fitWorkspace(base({ rowWidth: 995, panelWidth: null })), { tuck: true, panel: null, scale: 1, widths: [995] });
    expectFit(fitWorkspace(base({ rowWidth: 900, panelWidth: null })), { tuck: true, panel: null, scale: 1, widths: [900] });
    expectFit(fitWorkspace(base({ rowWidth: 850, panelWidth: null })), { tuck: true, panel: null, scale: 1, widths: [850] });
  });

  it("single writer with zoom 150, A4 page width, unpinned sidebar, and panel min/max clamps", () => {
    expectFit(fitWorkspace(base({ rowWidth: 1240, panelWidth: null, zoom: 150 })), {
      tuck: true,
      panel: null,
      scale: 1192 / 1224,
      widths: [1240],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1240, pageWidth: A4 })), {
      tuck: true,
      panel: PANEL,
      scale: 1,
      widths: [847],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1240, sidebarDocked: false })), {
      tuck: false,
      panel: PANEL,
      scale: 815 / 816,
      widths: [847],
    });

    // Never below panelMin, never above requested panelWidth.
    expectFit(fitWorkspace(base({ rowWidth: 850, panelWidth: 390, panelMin: 260 })), {
      tuck: true,
      panel: 260,
      scale: 555 / 816,
      widths: [587],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1100, panelWidth: 300, panelMin: 260 })), {
      tuck: true,
      panel: 300,
      scale: 765 / 816,
      widths: [797],
    });
  });

  it("two writing panes at 2560/1440/1280 (even and 0.25/0.75, with and without panel) and 850 W25 floor", () => {
    expectFit(fitWorkspace(base({ rowWidth: 2560, panelWidth: null, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: null,
      scale: 1,
      widths: [1145, 1145],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1440, panelWidth: null, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: null,
      scale: 553 / 816,
      widths: [585, 585],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1440, panelWidth: PANEL, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: PANEL,
      scale: 356.5 / 816,
      widths: [388.5, 388.5],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1280, panelWidth: null, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: null,
      scale: 473 / 816,
      widths: [505, 505],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1280, panelWidth: PANEL, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: PANEL,
      scale: 276.5 / 816,
      widths: [308.5, 308.5],
    });

    // 0.25 / 0.75 at 1440 and 1280, with and without panel.
    expectFit(fitWorkspace(base({ rowWidth: 1440, panelWidth: null, panes: twoWriters(0.25) })), {
      tuck: false,
      panel: null,
      scale: 260.5 / 816,
      widths: [292.5, 877.5],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1440, panelWidth: PANEL, panes: twoWriters(0.25) })), {
      tuck: false,
      panel: PANEL,
      scale: 0.25,
      widths: [194.25, 582.75],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1280, panelWidth: null, panes: twoWriters(0.25) })), {
      tuck: false,
      panel: null,
      scale: 220.5 / 816,
      widths: [252.5, 757.5],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1280, panelWidth: PANEL, panes: twoWriters(0.25) })), {
      tuck: false,
      panel: PANEL,
      scale: 0.25,
      widths: [154.25, 462.75],
    });

    // 850 with two even writers and Research at 390, 577, 720 -> panel 353, sidebar kept, two 112 px panes, fitScale 0.25.
    for (const pw of [390, 577, 720]) {
      expectFit(fitWorkspace(base({ rowWidth: 850, panelWidth: pw, panes: twoWriters(0.5) })), {
        tuck: false,
        panel: 353,
        scale: 0.25,
        widths: [112, 112],
      });
    }

    // 850 with 0.25 / 0.75 writers and Research at 390, 577, 720 -> tucks sidebar, panel 260, fitScale 0.25, smallest 146.75 px.
    for (const pw of [390, 577, 720]) {
      expectFit(fitWorkspace(base({ rowWidth: 850, panelWidth: pw, panes: twoWriters(0.25) })), {
        tuck: true,
        panel: 260,
        scale: 0.25,
        widths: [146.75, 440.25],
      });
    }

    // Threshold +/- 1 px for two even writers with panel 390: panel narrowing starts at 887 vs 886.
    expectFit(fitWorkspace(base({ rowWidth: 887, panelWidth: 390, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: 390,
      scale: 0.25,
      widths: [112, 112],
    });
    expectFit(fitWorkspace(base({ rowWidth: 886, panelWidth: 390, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: 389,
      scale: 0.25,
      widths: [112, 112],
    });

    // W25 tuck threshold for two even writers with panel 390: 757 keeps sidebar (panel 260, 112/112), 756 tucks.
    expectFit(fitWorkspace(base({ rowWidth: 757, panelWidth: 390, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: 260,
      scale: 0.25,
      widths: [112, 112],
    });
    expectFit(fitWorkspace(base({ rowWidth: 756, panelWidth: 390, panes: twoWriters(0.5) })), {
      tuck: true,
      panel: 260,
      scale: 214.5 / 816,
      widths: [246.5, 246.5],
    });

    // Unpinned and no-panel two-writer cases.
    expectFit(fitWorkspace(base({ rowWidth: 850, sidebarDocked: false, panelWidth: 390, panes: twoWriters(0.5) })), {
      tuck: false,
      panel: 390,
      scale: 0.25,
      widths: [228.5, 228.5],
    });
    expectFit(fitWorkspace(base({ rowWidth: 493, panelWidth: null, panes: twoWriters(0.5) })), {
      tuck: true,
      panel: null,
      scale: 214.5 / 816,
      widths: [246.5, 246.5],
    });
  });

  it("three writing panes (even and 0.2/0.4/0.4 fifth share) and two writers + PDF at 1702 and 850", () => {
    // Three equal writers at 1702: unchanged above W25 floor.
    expectFit(fitWorkspace(base({ rowWidth: 1702, panelWidth: null, panes: threeWriters() })), {
      tuck: false,
      panel: null,
      scale: 445.33 / 816,
      widths: [477.33, 477.33, 477.33],
    });

    // Two writers + PDF at 1702: unchanged above W25 floor (same share geometry, PDF is non-writing).
    expectFit(fitWorkspace(base({ rowWidth: 1702, panelWidth: null, panes: twoWritersAndPdf() })), {
      tuck: false,
      panel: null,
      scale: 445.33 / 816,
      widths: [477.33, 477.33, 477.33],
    });

    // Real fifth share [0.2, 0.4, 0.4] via setDivider (required = 560).
    expectFit(fitWorkspace(base({ rowWidth: 1702, panelWidth: null, panes: fifthShareThreeWriters() })), {
      tuck: false,
      panel: null,
      scale: 0.312,
      widths: [286.4, 572.8, 572.8],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1702, panelWidth: 390, panes: fifthShareThreeWriters() })), {
      tuck: false,
      panel: 390,
      scale: 0.25,
      widths: [207.8, 415.6, 415.6],
    });
    expectFit(fitWorkspace(base({ rowWidth: 850, panelWidth: 390, panes: fifthShareThreeWriters() })), {
      tuck: true,
      panel: 260,
      scale: 0.25,
      widths: [117.4, 234.8, 234.8],
    });

    // Fifth-share W25 panel narrowing threshold: 1223 keeps panel 390, 1222 narrows to 389.
    expectFit(fitWorkspace(base({ rowWidth: 1223, panelWidth: 390, panes: fifthShareThreeWriters() })), {
      tuck: false,
      panel: 390,
      scale: 0.25,
      widths: [112, 224, 224],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1222, panelWidth: 390, panes: fifthShareThreeWriters() })), {
      tuck: false,
      panel: 389,
      scale: 0.25,
      widths: [112, 224, 224],
    });
  });

  it("one writer beside a PDF using real shares (including replacing a PDF at 0.25)", () => {
    expectFit(fitWorkspace(base({ rowWidth: 2560, panes: writerAndPdf(0.5) })), {
      tuck: false,
      panel: PANEL,
      scale: 1,
      widths: [948.5, 948.5],
    });

    // 2560 with writer at 0.25 and PDF at 0.75 (and replacing that PDF keeps 0.25).
    const split1 = openBeside(null, "e1", { kind: "pdf", sourceId: "s1" }, 0.25)!;
    const split2 = openBeside(split1, "e1", { kind: "pdf", sourceId: "s2" }, 0.5)!;
    expectFit(fitWorkspace(base({ rowWidth: 2560, panes: panesFromSplit(split2) })), {
      tuck: true,
      panel: 260,
      scale: 542.25 / 816,
      widths: [574.25, 1722.75],
    });

    expectFit(fitWorkspace(base({ rowWidth: 1440, panes: writerAndPdf(0.5) })), {
      tuck: true,
      panel: 260,
      scale: 556.5 / 816,
      widths: [588.5, 588.5],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1440, panelWidth: null, panes: writerAndPdf(0.5) })), {
      tuck: true,
      panel: null,
      scale: 688 / 816,
      widths: [720, 720],
    });
    expectFit(fitWorkspace(base({ rowWidth: 1280, panelWidth: null, panes: writerAndPdf(0.5) })), {
      tuck: true,
      panel: null,
      scale: 608 / 816,
      widths: [640, 640],
    });
  });

  it("non-writing panes return input unchanged with fitScale 1", () => {
    expectFit(fitWorkspace(base({ rowWidth: 850, panes: [{ share: 1, writing: false }] })), {
      tuck: false,
      panel: PANEL,
      scale: 1,
      widths: [187],
    });
  });
});

// ---------------------------------------------------------------------------------------------
// A6 (0.8.0): the room rule (PLAN "The room rule", CONTRACTS K10). The model is the plan folder's
// notes/room-sums.py; this file holds its printed table, its sweeps and the old function.

const HISTORY = 290; // History's drawn width when it is open
const SCROLL_BAR = 15; // a classic scroll bar on the page's scroller
const EPS = 1e-9;
const CARD_RANK = { off: -1, wide: 0, slim: 1, single: 2 } as const;

// Today's fitWorkspace as it stood before A6, copied and frozen. Never edit it to make a test pass.
function legacyFitWorkspace(input: FitInput) {
  const { rowWidth, sidebarDocked, sidebarWidth, panelWidth, panelMin, panes, pageWidth, zoom } = input;
  const paneScale = (paneWidth: number) => {
    const z = zoom / 100;
    const inset = 2 * 16 * Math.max(1, z);
    return Math.min(1, Math.max(0.25, (paneWidth - inset) / (pageWidth * z)));
  };
  const computeWidths = (sidebarRoom: number, panel: number | null) => {
    const panelRoom = panel === null ? 0 : panel + 3;
    const room = rowWidth - sidebarRoom - panelRoom;
    return panes.map((p) => p.share * room);
  };
  const minWritingScale = (widths: number[]) => {
    let min = 1;
    for (let i = 0; i < panes.length; i++) {
      if (panes[i].writing) min = Math.min(min, paneScale(widths[i]));
    }
    return min;
  };
  const initialSidebar = sidebarDocked ? sidebarWidth : 0;
  const writers = panes.filter((p) => p.writing);

  if (writers.length === 0) {
    return { tuckSidebar: false, panelWidth, fitScale: 1, paneWidths: computeWidths(initialSidebar, panelWidth) };
  }

  if (writers.length >= 2) {
    const minShare = Math.min(...panes.map((p) => p.share));
    const required = Math.ceil(112 / minShare - 1e-6);
    let tuckSidebar = false;
    let sidebarRoom = initialSidebar;
    let pWidth = panelWidth;
    const currentRoom = () => rowWidth - sidebarRoom - (pWidth === null ? 0 : pWidth + 3);
    if (currentRoom() < required) {
      if (pWidth !== null) {
        pWidth = Math.max(panelMin, Math.min(pWidth, Math.floor(rowWidth - sidebarRoom - 3 - required)));
      }
      if (currentRoom() < required && sidebarDocked) {
        tuckSidebar = true;
        sidebarRoom = 0;
      }
    }
    const paneWidths = computeWidths(sidebarRoom, pWidth);
    return { tuckSidebar, panelWidth: pWidth, fitScale: minWritingScale(paneWidths), paneWidths };
  }

  const writerIndex = panes.findIndex((p) => p.writing);
  const s = panes[writerIndex].share;
  let tuckSidebar = false;
  let sidebarRoom = initialSidebar;
  let pWidth = panelWidth;
  let paneWidths = computeWidths(sidebarRoom, pWidth);
  let scale = paneScale(paneWidths[writerIndex]);
  if (scale < 0.85 - 1e-9) {
    if (sidebarDocked) {
      tuckSidebar = true;
      sidebarRoom = 0;
      paneWidths = computeWidths(sidebarRoom, pWidth);
      scale = paneScale(paneWidths[writerIndex]);
    }
    if (scale < 0.85 - 1e-9 && pWidth !== null) {
      const z = zoom / 100;
      const neededPane = 0.85 * pageWidth * z + 2 * 16 * Math.max(1, z);
      const targetPanel = Math.floor(rowWidth - 3 - neededPane / s);
      pWidth = Math.max(panelMin, Math.min(pWidth, targetPanel));
      paneWidths = computeWidths(sidebarRoom, pWidth);
      scale = paneScale(paneWidths[writerIndex]);
    }
  }
  return { tuckSidebar, panelWidth: pWidth, fitScale: scale, paneWidths };
}

/** The fields the old function had, as one string, for exact comparison. */
const oldFour = (r: Pick<FitResult, "tuckSidebar" | "panelWidth" | "fitScale" | "paneWidths">) =>
  `${r.tuckSidebar} ${r.panelWidth} ${r.fitScale} ${r.paneWidths.join("/")}`;

/** The default layout with the comment view on: what a row of the model's table starts from. */
const withCards = (overrides: Partial<FitInput> = {}): FitInput => base({ cards: CARD_NEED, ...overrides });

/** One writing pane: where the page stands, worked out from the answer alone, as CSS would draw it. */
function drawn(input: FitInput, r: FitResult) {
  const z = input.zoom / 100;
  const inset = input.pageInset ?? PAGE_INSET_SIDE * Math.max(1, z);
  const page = r.fitScale * input.pageWidth * z;
  const pane = r.paneWidths[0];
  const clipped = page + 2 * inset > pane + EPS;
  const start = r.pagePad ? r.pagePad.start : clipped ? 0 : (pane - 2 * inset - page) / 2;
  const end = r.pagePad ? r.pagePad.end : start;
  return { inset, page, pane, clipped, start, end, left: inset + start };
}

// The model's own output, pasted whole: `python3 notes/room-sums.py --table`.
const MODEL_TABLE: string[] = [
  "| Case | row | tuck | cards | panel | page | paper left | pagePad |",
  "| --- | --- | --- | --- | --- | --- | --- | --- |",
  "| Research | 2560 | no | off | 390 | 1.0000 | 737.0 | {721, 328} |",
  "| Research | 1904 | no | off | 390 | 1.0000 | 409.0 | {393, 0} |",
  "| Research | 1903 | no | off | 390 | 1.0000 | 408.0 | {392, 0} |",
  "| Research | 1511 | no | off | 390 | 1.0000 | 16.0 | null |",
  "| Research | 1389 | no | off | 390 | 0.8505 | 16.0 | null |",
  "| Research | 1388 | yes | off | 390 | 1.0000 | 163.0 | {147, 0} |",
  "| Research | 1119 | yes | off | 390 | 0.8505 | 16.0 | null |",
  "| Research | 1118 | yes | off | 389 | 0.8505 | 16.0 | null |",
  "| Research | 989 | yes | off | 260 | 0.8505 | 16.0 | null |",
  "| Research | 988 | yes | off | 260 | 0.8493 | 16.0 | null |",
  "| Research, sidebar 190, panel 260 | 1301 | no | off | 260 | 1.0000 | 16.0 | null |",
  "| Research, sidebar 190, panel 260 | 1179 | no | off | 260 | 0.8505 | 16.0 | null |",
  "| Research, sidebar 190, panel 260 | 1178 | yes | off | 260 | 1.0000 | 83.0 | {67, 0} |",
  "| Comments | 1446 | no | wide | none | 1.0000 | 16.0 | {0, 328} |",
  "| Comments | 1445 | no | slim | none | 1.0000 | 55.0 | {39, 288} |",
  "| Comments | 1406 | no | slim | none | 1.0000 | 16.0 | {0, 288} |",
  "| Comments | 1405 | yes | slim | none | 1.0000 | 285.0 | {269, 288} |",
  "| Comments | 1136 | yes | slim | none | 1.0000 | 16.0 | {0, 288} |",
  "| Comments | 1135 | no | single | none | 1.0000 | 24.5 | null |",
  "| Comments, sidebar 190 | 1366 | no | wide | none | 1.0000 | 16.0 | {0, 328} |",
  "| Comments, sidebar 190 | 1365 | no | slim | none | 1.0000 | 55.0 | {39, 288} |",
  "| Comments, sidebar 190 | 1325 | yes | slim | none | 1.0000 | 205.0 | {189, 288} |",
  "| Research and comments | 1839 | no | wide | 390 | 1.0000 | 16.0 | {0, 328} |",
  "| Research and comments | 1838 | no | slim | 390 | 1.0000 | 55.0 | {39, 288} |",
  "| Research and comments | 1799 | no | slim | 390 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1798 | yes | slim | 390 | 1.0000 | 285.0 | {269, 288} |",
  "| Research and comments | 1529 | yes | slim | 390 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1528 | yes | slim | 389 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1511 | yes | slim | 372 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1440 | yes | slim | 301 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1399 | yes | slim | 260 | 1.0000 | 16.0 | {0, 288} |",
  "| Research and comments | 1398 | yes | slim | 260 | 0.9988 | 16.0 | {0, 288} |",
  "| Research and comments | 1277 | yes | slim | 260 | 0.8505 | 16.0 | {0, 288} |",
  "| Research and comments | 1276 | yes | single | 390 | 1.0000 | 51.0 | {35, 0} |",
  "| Research and comments | 988 | yes | single | 260 | 0.8493 | 16.0 | null |",
  "| Both, sidebar 190, panel 260 | 1629 | no | wide | 260 | 1.0000 | 16.0 | {0, 328} |",
  "| Both, sidebar 190, panel 260 | 1628 | no | slim | 260 | 1.0000 | 55.0 | {39, 288} |",
  "| Both, sidebar 190, panel 260 | 1588 | yes | slim | 260 | 1.0000 | 205.0 | {189, 288} |",
  "| Both, sidebar 190, panel 260 | 1399 | yes | slim | 260 | 1.0000 | 16.0 | {0, 288} |",
  "| Both, sidebar 190, panel 260 | 1277 | yes | slim | 260 | 0.8505 | 16.0 | {0, 288} |",
  "| Both, sidebar 190, panel 260 | 1276 | no | single | 260 | 0.9694 | 16.0 | null |",
  "| Both, width just set (`panelMin` 390) | 1798 | yes | slim | 390 | 1.0000 | 285.0 | {269, 288} |",
  "| Both, width just set (`panelMin` 390) | 1529 | yes | slim | 390 | 1.0000 | 16.0 | {0, 288} |",
  "| Both, width just set (`panelMin` 390) | 1528 | yes | slim | 390 | 0.9988 | 16.0 | {0, 288} |",
  "| Both, width just set (`panelMin` 390) | 1407 | yes | slim | 390 | 0.8505 | 16.0 | {0, 288} |",
  "| Both, width just set (`panelMin` 390) | 1406 | no | single | 390 | 0.8713 | 16.0 | null |",
  "| Comments, History 290 | 1736 | no | wide | none | 1.0000 | 16.0 | {0, 328} |",
  "| Comments, History 290 | 1735 | no | slim | none | 1.0000 | 55.0 | {39, 288} |",
  "| Comments, History 290 | 1695 | yes | slim | none | 1.0000 | 285.0 | {269, 288} |",
  "| Comments, History 290 | 1425 | no | single | none | 1.0000 | 24.5 | null |",
  "| Research, History 290 | 1678 | yes | off | 390 | 1.0000 | 163.0 | {147, 0} |",
  "| Research, History 290 | 1408 | yes | off | 389 | 0.8505 | 16.0 | null |",
  "| Both, History 290 | 2128 | no | slim | 390 | 1.0000 | 55.0 | {39, 288} |",
  "| Both, History 290 | 2088 | yes | slim | 390 | 1.0000 | 285.0 | {269, 288} |",
  "| Both, History 290 | 1689 | yes | slim | 260 | 1.0000 | 16.0 | {0, 288} |",
  "| Both, History 290 | 1567 | yes | slim | 260 | 0.8505 | 16.0 | {0, 288} |",
  "| Both, History 290 | 1566 | yes | single | 390 | 1.0000 | 51.0 | {35, 0} |",
  "| Both, zoom 75 | 1635 | no | wide | 390 | 1.0000 | 16.0 | {0, 328} |",
  "| Both, zoom 75 | 1634 | no | slim | 390 | 1.0000 | 55.0 | {39, 288} |",
  "| Both, zoom 75 | 1594 | yes | slim | 390 | 1.0000 | 285.0 | {269, 288} |",
  "| Both, zoom 75 | 1195 | yes | slim | 260 | 1.0000 | 16.0 | {0, 288} |",
  "| Both, zoom 75 | 1103 | yes | single | 390 | 1.0000 | 82.0 | {66, 0} |",
  "| Both, zoom 150 | 2254 | no | slim | 390 | 1.0000 | 63.0 | {39, 280} |",
  "| Both, zoom 150 | 2214 | yes | slim | 390 | 1.0000 | 293.0 | {269, 280} |",
  "| Both, zoom 150 | 1815 | yes | slim | 260 | 1.0000 | 24.0 | {0, 280} |",
  "| Both, zoom 150 | 1631 | yes | single | 390 | 0.9722 | 24.0 | null |",
  "| Comments, zoom 150 | 1862 | no | wide | none | 1.0000 | 24.0 | {0, 320} |",
  "| Comments, zoom 150 | 1861 | no | slim | none | 1.0000 | 63.0 | {39, 280} |",
  "| Comments, zoom 150 | 1821 | yes | slim | none | 1.0000 | 293.0 | {269, 280} |",
  "| Comments, zoom 150 | 1551 | no | single | none | 1.0000 | 28.5 | null |",
  "| Research, zoom 150 | 1935 | no | off | 390 | 1.0000 | 24.0 | null |",
  "| Research, zoom 150 | 1751 | yes | off | 390 | 1.0000 | 110.0 | {86, 0} |",
  "| Comments, Continuous (`pageInset` 2) | 1432 | no | wide | none | 1.0000 | 2.0 | {0, 342} |",
  "| Comments, Continuous (`pageInset` 2) | 1392 | no | slim | none | 1.0000 | 2.0 | {0, 302} |",
  "| Both, Continuous (`pageInset` 2, `pageWidth` 600) | 1590 | no | slim | 390 | 1.0000 | 23.0 | {21, 302} |",
  "| Both, Continuous (`pageInset` 2, `pageWidth` 600) | 1550 | yes | slim | 390 | 1.0000 | 253.0 | {251, 302} |",
  "| Both, Continuous (`pageInset` 2, `pageWidth` 600) | 1100 | yes | slim | 260 | 0.8850 | 2.0 | {0, 302} |",
  "| Smallest page does not fit: History 290, panel 260, zoom 150 | 850 | yes | off | 260 | 0.2500 | 24.0 | clipped: null |",
  "held from R=1500, sidebar 270, panel 390: tuck=True cards=slim panel=361",
  "| drag panel to 500 | 1500 | yes | slim | 500 | 0.8297 | 16.0 | {0, 288} |",
  "| drag panel, still 361 | 1100 | yes | slim | 361 | 0.5098 | 16.0 | {0, 288} |",
  "| drag sidebar to 400, held no tuck, slim, 390 | 1900 | no | slim | 390 | 0.9645 | 16.0 | {0, 288} |",
  "| drag sidebar to 480, no cards or panel | 1300 | no | off | none | 0.9657 | 16.0 | null |",
  "| drag panel to 720, page at its floor | 1000 | yes | slim | 720 | 0.2500 | 16.0 | {0, 41} |",
  "| drag panel to 720, the smallest page does not fit | 900 | yes | slim | 720 | 0.2500 | 16.0 | clipped: null |",
];

type Row = {
  label: string; row: number; tuck: boolean; cards: string; panel: number | null;
  page: number; left: number; pad: { start: number; end: number } | null;
};

const tableRows: Row[] = MODEL_TABLE
  .filter((line) => line.startsWith("| ") && !line.startsWith("| Case ") && !line.startsWith("| --- "))
  .map((line) => {
    const [label, row, tuck, cards, panel, page, left, pad] = line.split("|").slice(1, -1).map((c) => c.trim());
    const sides = /^\{(.+), (.+)\}$/.exec(pad);
    return {
      label, row: Number(row), tuck: tuck === "yes", cards, panel: panel === "none" ? null : Number(panel),
      page: Number(page), left: Number(left), pad: sides ? { start: Number(sides[1]), end: Number(sides[2]) } : null,
    };
  });

// What each row's name says about its inputs (the model's `groups` list). Inputs only, no results.
const CASES: Record<string, Partial<FitInput>> = {
  "Research": { cards: null },
  "Research, sidebar 190, panel 260": { cards: null, sidebarWidth: 190, panelWidth: 260 },
  "Comments": { panelWidth: null },
  "Comments, sidebar 190": { panelWidth: null, sidebarWidth: 190 },
  "Research and comments": {},
  "Both, sidebar 190, panel 260": { sidebarWidth: 190, panelWidth: 260 },
  "Both, width just set (`panelMin` 390)": { panelMin: 390 },
  "Comments, History 290": { panelWidth: null, historyRoom: 290 },
  "Research, History 290": { cards: null, historyRoom: 290 },
  "Both, History 290": { historyRoom: 290 },
  "Both, zoom 75": { zoom: 75 },
  "Both, zoom 150": { zoom: 150 },
  "Comments, zoom 150": { panelWidth: null, zoom: 150 },
  "Research, zoom 150": { cards: null, zoom: 150 },
  "Comments, Continuous (`pageInset` 2)": { panelWidth: null, pageInset: 2 },
  "Both, Continuous (`pageInset` 2, `pageWidth` 600)": { pageInset: 2, pageWidth: 600 },
  "Smallest page does not fit: History 290, panel 260, zoom 150": { cards: null, panelWidth: 260, historyRoom: 290, zoom: 150 },
};

// The rows that are a divider being dragged (the model's drag list): the live sizes, and what was
// held. With no `held` here, it is what the default layout draws in a HELD_FROM row.
const HELD_FROM = 1500;
type Drag = { kind: FitHeld["dragging"]; live: Partial<FitInput>; held?: Omit<FitHeld, "dragging"> };
const DRAGS: Record<string, Drag> = {
  "drag panel to 500": { kind: "panel", live: { panelWidth: 500 } },
  "drag panel, still 361": { kind: "panel", live: { panelWidth: 361 } },
  "drag sidebar to 400, held no tuck, slim, 390": {
    kind: "sidebar", live: { sidebarWidth: 400 }, held: { tuckSidebar: false, cards: "slim", panelWidth: 390 },
  },
  "drag sidebar to 480, no cards or panel": {
    kind: "sidebar", live: { sidebarWidth: 480, panelWidth: null, cards: null },
    held: { tuckSidebar: false, cards: "off", panelWidth: null },
  },
  "drag panel to 720, page at its floor": { kind: "panel", live: { panelWidth: 720 } },
  "drag panel to 720, the smallest page does not fit": { kind: "panel", live: { panelWidth: 720 } },
};

function heldAt(kind: FitHeld["dragging"], input: FitInput): FitHeld {
  const r = fitWorkspace({ ...input, held: null });
  return { dragging: kind, tuckSidebar: r.tuckSidebar, cards: r.cards, panelWidth: r.panelWidth };
}

function inputFor(want: Row): FitInput {
  const drag = DRAGS[want.label];
  if (!drag) {
    expect(CASES[want.label], `no inputs for "${want.label}"`).toBeDefined();
    return withCards({ rowWidth: want.row, ...CASES[want.label] });
  }
  const held = drag.held ? { dragging: drag.kind, ...drag.held } : heldAt(drag.kind, withCards({ rowWidth: HELD_FROM }));
  return withCards({ rowWidth: want.row, ...drag.live, held });
}

describe("A6: the model's table", () => {
  it("has all its rows, and the layout the drag rows are held from", () => {
    expect(tableRows).toHaveLength(84);
    const line = MODEL_TABLE.find((l) => l.startsWith("held from"))!;
    const [, row, , panel, tuck, cards, drawnPanel] =
      /R=(\d+), sidebar (\d+), panel (\d+): tuck=(\w+) cards=(\w+) panel=(\d+)/.exec(line)!;
    expect(Number(row)).toBe(HELD_FROM);
    expect(heldAt("panel", withCards({ rowWidth: HELD_FROM, panelWidth: Number(panel) }))).toEqual({
      dragging: "panel", tuckSidebar: tuck === "True", cards, panelWidth: Number(drawnPanel),
    });
  });

  it.each(tableRows)("$label $row", (want) => {
    const input = inputFor(want);
    const r = fitWorkspace(input);
    expect({ tuck: r.tuckSidebar, cards: r.cards, panel: r.panelWidth })
      .toEqual({ tuck: want.tuck, cards: want.cards, panel: want.panel });
    expect(Math.abs(r.fitScale - want.page), `page ${r.fitScale}`).toBeLessThanOrEqual(1e-4);
    expect(Math.abs(drawn(input, r).left - want.left), `paper left ${drawn(input, r).left}`).toBeLessThanOrEqual(0.5);
    if (!want.pad) {
      expect(r.pagePad).toBeNull();
    } else {
      expect(r.pagePad).not.toBeNull();
      expect(Math.abs(r.pagePad!.start - want.pad.start), `start ${r.pagePad!.start}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(r.pagePad!.end - want.pad.end), `end ${r.pagePad!.end}`).toBeLessThanOrEqual(0.5);
    }
  });
});

describe("A6: each threshold, one pixel under, exactly at and one pixel over", () => {
  // Every width below is a sum of named numbers. `plan` is the figure in PLAN's table, so that the
  // sum and the owner's figure cannot drift apart.
  const inset = PAGE_INSET_SIDE;
  const page = LETTER;
  const page85 = () => TUCK_BELOW * LETTER;
  type Layout = { sidebar: number; panel: number };
  type Edge = {
    name: string; plan: [asShipped: number, setNarrow: number]; input: (l: Layout) => Partial<FitInput>;
    width: (l: Layout) => number; holds: (r: FitResult, l: Layout) => boolean;
  };
  const research = (l: Layout) => ({ sidebarWidth: l.sidebar, panelWidth: l.panel, cards: null });
  const comments = (l: Layout) => ({ sidebarWidth: l.sidebar, panelWidth: null });
  const both = (l: Layout) => ({ sidebarWidth: l.sidebar, panelWidth: l.panel });
  const EDGES: Edge[] = [
    {
      name: "Research, nothing gives way", plan: [1511, 1301], input: research,
      width: (l) => l.sidebar + l.panel + RESIZER_ROOM + inset + page + inset,
      holds: (r, l) => !r.tuckSidebar && r.panelWidth === l.panel && r.fitScale === 1,
    },
    {
      name: "Research, page down to 85%, sidebar still open", plan: [1389, 1179], input: research,
      width: (l) => Math.ceil(l.sidebar + l.panel + RESIZER_ROOM + inset + page85() + inset),
      holds: (r) => !r.tuckSidebar,
    },
    {
      name: "Comments, wide cards", plan: [1446, 1366], input: comments,
      width: (l) => l.sidebar + inset + page + CARD_NEED.wide,
      holds: (r) => r.cards === "wide",
    },
    {
      name: "Comments, slim cards, sidebar still open", plan: [1406, 1326], input: comments,
      width: (l) => l.sidebar + inset + page + CARD_NEED.slim,
      holds: (r) => r.cards === "slim" && !r.tuckSidebar,
    },
    {
      name: "Comments, slim cards, sidebar tucked", plan: [1136, 1136], input: comments,
      width: () => inset + page + CARD_NEED.slim,
      holds: (r) => r.cards === "slim",
    },
    {
      name: "Both, wide cards, nothing gives way", plan: [1839, 1629], input: both,
      width: (l) => l.sidebar + l.panel + RESIZER_ROOM + inset + page + CARD_NEED.wide,
      holds: (r, l) => r.cards === "wide" && !r.tuckSidebar && r.panelWidth === l.panel && r.fitScale === 1,
    },
    {
      name: "Both, slim cards, sidebar still open", plan: [1799, 1589], input: both,
      width: (l) => l.sidebar + l.panel + RESIZER_ROOM + inset + page + CARD_NEED.slim,
      holds: (r) => r.cards === "slim" && !r.tuckSidebar,
    },
    {
      name: "Both, slim cards, sidebar tucked, Research at its full width", plan: [1529, 1399], input: both,
      width: (l) => l.panel + RESIZER_ROOM + inset + page + CARD_NEED.slim,
      holds: (r, l) => r.cards === "slim" && r.panelWidth === l.panel && r.fitScale === 1,
    },
    {
      name: "Both, slim cards, Research at 260, page still full size", plan: [1399, 1399], input: both,
      width: () => PANEL_MIN + RESIZER_ROOM + inset + page + CARD_NEED.slim,
      holds: (r) => r.cards === "slim" && r.fitScale === 1,
    },
    {
      name: "Both, slim cards, everything at its least", plan: [1277, 1277], input: both,
      width: () => Math.ceil(PANEL_MIN + RESIZER_ROOM + inset + page85() + CARD_NEED.slim),
      holds: (r) => r.cards === "slim",
    },
  ];
  const LAYOUTS: { layout: Layout; column: 0 | 1 }[] = [
    { layout: { sidebar: SIDEBAR, panel: PANEL }, column: 0 },
    { layout: { sidebar: SIDEBAR_MIN, panel: PANEL_MIN }, column: 1 },
  ];
  // History and the page's scroll bar each move every threshold by exactly their own width.
  const AROUND: { name: string; extra: Partial<FitInput>; add: number }[] = [
    { name: "nothing else", extra: {}, add: 0 },
    { name: "History open", extra: { historyRoom: HISTORY }, add: HISTORY },
    { name: "a scroll bar", extra: { gutter: SCROLL_BAR }, add: SCROLL_BAR },
  ];

  it.each(EDGES)("$name", (edge) => {
    for (const { layout, column } of LAYOUTS) {
      expect(edge.width(layout)).toBe(edge.plan[column]);
      for (const around of AROUND) {
        const holds = [-1, 0, 1].map((step) => edge.holds(fitWorkspace(withCards({
          rowWidth: edge.width(layout) + around.add + step, ...edge.input(layout), ...around.extra,
        })), layout));
        expect(holds, `${around.name}, sidebar ${layout.sidebar}, panel ${layout.panel}`).toEqual([false, true, true]);
      }
    }
  });

  const three = (width: number, overrides: Partial<FitInput>) =>
    [-1, 0, 1].map((step) => fitWorkspace(withCards({ rowWidth: width + step, ...overrides })));

  it("a width the writer just set: cards go single one px before the page would pass 85%", () => {
    const width = Math.ceil(PANEL + RESIZER_ROOM + inset + page85() + CARD_NEED.slim);
    const got = three(width, { panelMin: PANEL });
    expect(got.map((r) => r.cards)).toEqual(["single", "slim", "slim"]);
    expect(got.map((r) => r.panelWidth)).toEqual([PANEL, PANEL, PANEL]);
  });

  it("the smallest page stops fitting one px under 25% of a page and its two insets", () => {
    const width = PANEL_MIN + RESIZER_ROOM + inset + PAGE_SCALE_MIN * page + inset;
    const input = (rowWidth: number) => base({ rowWidth, cards: null });
    const got = [-1, 0, 1].map((step) => drawn(input(width + step), fitWorkspace(input(width + step))));
    expect(got.map((d) => d.clipped)).toEqual([true, false, false]);
    expect(got.map((d) => d.left)).toEqual([inset, inset, inset]);
    // No pads on either side of the edge: clipped there are none, and above it the page fills the pane.
    expect([-1, 0, 1].map((step) => fitWorkspace(input(width + step)).pagePad)).toEqual([null, null, null]);
  });

  it("the pads appear only when the page stands a whole px off where centring puts it", () => {
    const width = SIDEBAR + PANEL + RESIZER_ROOM + inset + page + inset;
    const pads = [width - 1, width, width + 0.5, width + 1].map((rowWidth) => fitWorkspace(base({ rowWidth })).pagePad);
    expect(pads).toEqual([null, null, null, { start: 1, end: 0 }]);
  });

  it("History and the scroll bar are not counted when the pane is split", () => {
    const panes = twoWriters(0.5);
    const at = (o: Partial<FitInput>) => oldFour(fitWorkspace(base({ rowWidth: 887, panes, ...o })));
    expect(at({ gutter: SCROLL_BAR })).toBe(at({}));
    expect(at({ historyRoom: 1 })).toBe(at({ rowWidth: 886 }));
  });

  it("splits with the sidebar first: it tucks where today narrows the panel, which narrows later", () => {
    const required = MIN_SPLIT_PANE / 0.5;
    const panes = twoWriters(0.5);
    const at = (rowWidth: number) => {
      const r = fitWorkspace(base({ rowWidth, panes, sidebarFirst: true }));
      return [r.tuckSidebar, r.panelWidth];
    };
    const tuckEdge = SIDEBAR + PANEL + RESIZER_ROOM + required;
    const panelEdge = PANEL + RESIZER_ROOM + required;
    expect([-1, 0, 1].map((s) => at(tuckEdge + s))).toEqual([[true, PANEL], [false, PANEL], [false, PANEL]]);
    expect([-1, 0, 1].map((s) => at(panelEdge + s))).toEqual([[true, PANEL - 1], [true, PANEL], [true, PANEL]]);
  });

  it("a drag with the page at its floor: the cards run past the pane, never over the panel", () => {
    const held = heldAt("panel", withCards({ rowWidth: HELD_FROM }));
    expect(held).toMatchObject({ tuckSidebar: true, cards: "slim" });
    const floor = PAGE_SCALE_MIN * page;
    // The row where the floor-sized page and the held slim cards exactly fill the pane.
    const fits = 720 + RESIZER_ROOM + inset + floor + CARD_NEED.slim;
    const cards = three(fits, { panelWidth: 720, held });
    expect(cards.map((r) => r.pagePad)).toEqual([
      { start: 0, end: CARD_NEED.slim - inset - 1 },
      { start: 0, end: CARD_NEED.slim - inset },
      { start: 0, end: CARD_NEED.slim - inset },
    ]);
    expect([cards[0].fitScale, cards[1].fitScale]).toEqual([PAGE_SCALE_MIN, PAGE_SCALE_MIN]);
    // The same drag, narrower still: the smallest page itself stops fitting. Both sides of that edge
    // answer with no pads until the pane has a whole px to spare.
    const smallest = 720 + RESIZER_ROOM + inset + floor + inset;
    const clip = three(smallest, { panelWidth: 720, held });
    expect(clip.map((r, n) => drawn(withCards({ rowWidth: smallest + n - 1, panelWidth: 720, held }), r).clipped))
      .toEqual([true, false, false]);
    expect(clip.map((r) => r.pagePad)).toEqual([null, null, { start: 0, end: 1 }]);
  });

  it("pageLeft: the clip edge, and where the right-hand column starts to push the page", async () => {
    const { pageLeft } = await import("./pageLeft");
    const smallest = { alone: 1000, page: 204, inset, column: inset };
    const clip = [235, 236, 237].map((pane) => pageLeft({ ...smallest, pane }).clipped);
    expect(clip).toEqual([true, false, false]);
    const pushed = (pane: number) => pageLeft({ alone: 2000, pane, page: 800, inset, column: 300 });
    expect([1699, 1700, 1701].map((pane) => pushed(pane).centre)).toEqual([999, 1000, 1000]);
    expect(pushed(1699)).toEqual({ centre: 999, left: 599, start: 583, end: 284, clipped: false });
  });
});

describe("A6: the two widths a card column needs", () => {
  it("RAIL_ROOM is the sidebar rail's gutter as the style sheets draw it", () => {
    const css = ["src/styles.css", "src/components/scrollspy.css"].map((f) => readFileSync(f, "utf8")).join("\n");
    const px = (token: string): number => {
      const found = [...css.matchAll(new RegExp(`(?<![\\w-])${token}:\\s*([^;]+);`, "g"))].map((m) => m[1].trim());
      expect(found, `definitions of ${token}`).toHaveLength(1);
      const other = /^var\((--[\w-]+)\)$/.exec(found[0]);
      if (other) return px(other[1]);
      expect(found[0]).toMatch(/^\d+px$/);
      return Number.parseFloat(found[0]);
    };
    expect(px("--edge-main") + px("--rail-line") + px("--space-2")).toBe(RAIL_ROOM);
    expect(css).toContain("padding-right: calc(var(--edge) + var(--rail-line) + var(--space-2))");
  });

  it("CARD_NEED is the gap, the card and the rail's room", () => {
    expect(CARD_SLIM).toBe(240);
    expect(CARD_NEED).toEqual({ wide: FLOAT_GAP + CARD_MIN + RAIL_ROOM, slim: FLOAT_GAP + CARD_SLIM + RAIL_ROOM });
    expect(CARD_NEED).toEqual({ wide: 344, slim: 304 });
  });
});

describe("A6: the room rule over whole ranges", () => {
  const SLOW = 180_000; // millions of sums, on a machine that may be busy
  /** Runs a sweep, says how many inputs it covered, and fails with the first faults it met. */
  function sweep(name: string, run: (fault: (why: string, what: unknown) => void) => number) {
    const faults: unknown[] = [];
    const kinds: Record<string, number> = {};
    const inputs = run((why, what) => {
      kinds[why] = (kinds[why] ?? 0) + 1;
      if (faults.length < 4) faults.push({ why, what });
    });
    console.log(`A6 ${name}: ${inputs} inputs`);
    expect(inputs).toBeGreaterThan(0);
    expect({ kinds, faults }).toEqual({ kinds: {}, faults: [] });
  }

  type Mix = Omit<FitInput, "rowWidth">;
  const mix = (sidebar: number, panel: number | null, overrides: Partial<FitInput> = {}): Mix =>
    base({ sidebarDocked: sidebar > 0, sidebarWidth: sidebar, panelWidth: panel, ...overrides });
  /** A panel as it was left (it may narrow to 260) and, above that, just set (it may not). */
  const mins = (panel: number | null) => (panel === null || panel === PANEL_MIN ? [PANEL_MIN] : [PANEL_MIN, panel]);

  /** The model's second grid: paper and Continuous, zoom, History, both sidebars and panels. */
  function* mixes(): Generator<Mix> {
    for (const [pageWidth, pageInset] of [[LETTER, undefined], [600, 2]] as const)
      for (const zoom of [75, 100, 150])
        for (const historyRoom of [0, HISTORY, HISTORY + SCROLL_BAR])
          for (const sidebar of [0, SIDEBAR, 520])
            for (const panel of [null, PANEL_MIN, PANEL, 720])
              for (const panelMin of mins(panel))
                for (const cards of [CARD_NEED, null])
                  yield mix(sidebar, panel, { pageWidth, pageInset, zoom, historyRoom, panelMin, cards });
  }

  /** Every drag of the model: held from a HELD_FROM row, then other rows and other live sizes. */
  function* drags(step: number): Generator<FitInput> {
    for (const zoom of [75, 100, 150])
      for (const historyRoom of [0, HISTORY])
        for (const [sidebar, panel] of [[SIDEBAR, PANEL], [SIDEBAR_MIN, PANEL_MIN], [SIDEBAR, null]] as const)
          for (const cards of [CARD_NEED, null]) {
            const start = mix(sidebar, panel, { zoom, historyRoom, cards });
            const kinds: [FitHeld["dragging"], number[]][] = [["sidebar", [SIDEBAR_MIN, SIDEBAR, 400, 520]], ["split", [0]]];
            if (panel !== null) kinds.push(["panel", [PANEL_MIN, PANEL, 500, 720]]);
            for (const [kind, sizes] of kinds) {
              const held = heldAt(kind, { ...start, rowWidth: HELD_FROM });
              for (const size of sizes) {
                const live = kind === "sidebar" ? { sidebarWidth: size } : kind === "panel" ? { panelWidth: size } : {};
                for (let rowWidth = 700; rowWidth <= 2600; rowWidth += step) yield { ...start, ...live, rowWidth, held };
              }
            }
          }
  }

  function* fitted(step: number): Generator<FitInput> {
    for (const m of mixes())
      for (let rowWidth = 560; rowWidth <= 2800; rowWidth += step) yield { ...m, rowWidth };
  }

  it("one px of row never moves the panel more than 2 px or the page more than 0.01", () => {
    sweep("one px", (fault) => {
      let n = 0;
      for (const m of mixes()) {
        for (const gutter of [0, SCROLL_BAR]) {
          let last = fitWorkspace({ ...m, gutter, rowWidth: 560 });
          for (let rowWidth = 561; rowWidth <= 2800; rowWidth++) {
            const next = fitWorkspace({ ...m, gutter, rowWidth });
            n++;
            if (next.tuckSidebar === last.tuckSidebar && next.cards === last.cards) {
              if (Math.abs((next.panelWidth ?? 0) - (last.panelWidth ?? 0)) > 2) fault("panel jumps", { ...m, gutter, rowWidth });
              if (Math.abs(next.fitScale - last.fitScale) > 0.01) fault("page jumps", { ...m, gutter, rowWidth });
            }
            last = next;
          }
        }
      }
      return n;
    });
  }, SLOW);

  it("a narrower sidebar or panel, or a wider row, never makes the cards worse", () => {
    sweep("never worse", (fault) => {
      let n = 0;
      for (const zoom of [50, 75, 100, 150])
        for (const historyRoom of [0, HISTORY])
          for (const sidebar of [0, SIDEBAR_MIN, SIDEBAR, 400, 520])
            for (const panel of [null, PANEL_MIN, 300, PANEL, 500, 720]) {
              const at = (rowWidth: number, s = sidebar, q = panel) =>
                fitWorkspace({ ...mix(s, q, { zoom, historyRoom, cards: CARD_NEED }), rowWidth });
              const narrower: [number, number | null][] = [];
              if (sidebar >= SIDEBAR_MIN) narrower.push([sidebar - 60, panel]);
              if (panel !== null && panel >= 300) narrower.push([sidebar, panel - 40]);
              for (let rowWidth = 850; rowWidth <= 2800; rowWidth++) {
                const here = at(rowWidth);
                const others = narrower.map(([s, q]) => ({ name: `sidebar ${s}, panel ${q}`, r: at(rowWidth, s, q) }));
                others.push({ name: "7 px wider", r: at(rowWidth + 7) });
                for (const { name, r } of others) {
                  n++;
                  const what = { zoom, historyRoom, sidebar, panel, rowWidth, against: name };
                  if (CARD_RANK[r.cards] > CARD_RANK[here.cards]) fault("cards worse", what);
                  if (r.cards === here.cards && r.tuckSidebar && !here.tuckSidebar) fault("tuck turned on", what);
                }
              }
            }
      return n;
    });
  }, SLOW);

  it("one card at a time changes nothing else, and wide cards only when nothing gives way", () => {
    sweep("single and wide", (fault) => {
      let n = 0;
      for (const input of fitted(3)) {
        if (!input.cards) continue;
        const r = fitWorkspace(input);
        n++;
        if (r.cards === "single" && oldFour(r) !== oldFour(fitWorkspace({ ...input, cards: null }))) fault("single moved something", input);
        if (r.cards === "wide" && (r.tuckSidebar || r.panelWidth !== input.panelWidth || r.fitScale < 1 - EPS)) fault("wide with something given", input);
      }
      return n;
    });
  }, SLOW);

  it("cards shrink the page only with the sidebar tucked and the panel at its least; the panel never grows", () => {
    sweep("shrink last", (fault) => {
      let n = 0;
      for (const input of fitted(3)) {
        const r = fitWorkspace(input);
        n++;
        if (r.panelWidth !== null && r.panelWidth > input.panelWidth!) fault("panel wider than set", input);
        if (!input.cards || r.fitScale >= fitWorkspace({ ...input, cards: null }).fitScale - EPS) continue;
        const tucked = r.tuckSidebar || !input.sidebarDocked;
        const least = input.panelWidth === null ? null : Math.min(input.panelWidth, input.panelMin);
        if (!tucked || least === null || r.panelWidth !== least) fault("page shrunk too soon", input);
      }
      return n;
    });
  }, SLOW);

  it("the page is cut off only at its smallest, and never for cards outside a drag", () => {
    sweep("clipped", (fault) => {
      let n = 0;
      for (const inputs of [fitted(3), drags(7)])
        for (const input of inputs) {
          const r = fitWorkspace(input);
          n++;
          if (!drawn(input, r).clipped) continue;
          if (r.pagePad !== null) fault("clipped with pads", input);
          if (r.fitScale > PAGE_SCALE_MIN + EPS) fault("clipped above the smallest page", input);
          if (!input.held && (r.cards === "wide" || r.cards === "slim")) fault("clipped with cards", input);
        }
      return n;
    });
  }, SLOW);

  it("the pads: never negative, add up, keep the card room (end >= column - inset) and the one centre", () => {
    sweep("pads", (fault) => {
      let n = 0;
      for (const inputs of [fitted(3), drags(7)])
        for (const input of inputs) {
          const r = fitWorkspace(input);
          const d = drawn(input, r);
          n++;
          if (d.clipped) continue;
          const sidebar = r.tuckSidebar || !input.sidebarDocked ? 0 : input.sidebarWidth;
          const alone = input.rowWidth - (input.historyRoom ?? 0) - (input.gutter ?? 0) - sidebar;
          const column = r.cards === "wide" ? CARD_NEED.wide : r.cards === "slim" ? CARD_NEED.slim : d.inset;
          const off = r.pagePad ? 1e-6 : 0.5; // with no pads the page is centred, within half a px of the model
          if (d.start < -1e-6 || d.end < -1e-6) fault("negative", input);
          if (Math.abs(d.start + d.end + 2 * d.inset + d.page - d.pane) > 1e-6) fault("sum", input);
          if (d.end < column - d.inset - off) {
            const floorDrag = !!input.held && r.fitScale <= PAGE_SCALE_MIN + EPS && Math.abs(d.start) < 1e-6;
            if (!floorDrag) fault("end >= column - inset", input);
          }
          if (r.pagePad && input.panelWidth === null && (r.cards === "off" || r.cards === "single")) fault("moved with nothing beside", input);
          const free = alone / 2;
          if (d.inset + d.page / 2 <= free && free <= d.pane - column - d.page / 2 && Math.abs(d.left + d.page / 2 - free) > 0.5)
            fault("moved though there was room", input);
          if (!r.pagePad) {
            const P = (input.pageWidth * input.zoom) / 100;
            if (Math.abs(d.page - P * Math.min(1, Math.max(PAGE_SCALE_MIN, (d.pane - 2 * d.inset) / P))) > 1e-6) fault("no pads, another scale", input);
          }
        }
      return n;
    });
  }, SLOW);

  it("History or the scroll bar beside one writer is the same as a narrower row", () => {
    sweep("History and gutter", (fault) => {
      let n = 0;
      for (const input of fitted(11)) {
        if (input.historyRoom) continue;
        for (const taken of [SCROLL_BAR, HISTORY, HISTORY + SCROLL_BAR]) {
          const narrower = JSON.stringify(fitWorkspace({ ...input, rowWidth: input.rowWidth - taken }));
          n += 2;
          if (JSON.stringify(fitWorkspace({ ...input, historyRoom: taken })) !== narrower) fault("History", { input, taken });
          if (JSON.stringify(fitWorkspace({ ...input, gutter: taken })) !== narrower) fault("gutter", { input, taken });
        }
      }
      return n;
    });
  }, SLOW);

  const splits = () => [twoWriters(0.5), twoWriters(0.25), threeWriters(), fifthShareThreeWriters(), writerAndPdf(0.5), twoWritersAndPdf()];

  it("during a drag, tuck, cards and everything not dragged stay as held", () => {
    sweep("dragging", (fault) => {
      let n = 0;
      for (const input of drags(1)) {
        const r = fitWorkspace(input);
        const held = input.held!;
        n++;
        const panel = held.dragging === "panel" ? input.panelWidth : held.panelWidth;
        if (r.tuckSidebar !== held.tuckSidebar) fault("tuck changed", input);
        if (r.cards !== held.cards) fault("cards changed", input);
        if (r.panelWidth !== panel) fault("panel changed", input);
        if (r.fitScale < PAGE_SCALE_MIN || r.fitScale > 1) fault("page out of range", input);
      }
      // Splits: held tuck and panel, shares and live sizes as given, no pads.
      for (const panes of splits())
        for (const panel of [null, PANEL]) {
          const start = mix(SIDEBAR, panel, { panes, cards: CARD_NEED });
          for (const kind of ["sidebar", "panel", "split"] as const) {
            if (kind === "panel" && panel === null) continue;
            const held = heldAt(kind, { ...start, rowWidth: HELD_FROM });
            for (const live of kind === "panel" ? [PANEL_MIN, 500, 720] : [panel])
              for (let rowWidth = 700; rowWidth <= 2600; rowWidth++) {
                const q = kind === "panel" ? live : held.panelWidth;
                const r = fitWorkspace({ ...start, panelWidth: live, rowWidth, held });
                const room = rowWidth - (held.tuckSidebar ? 0 : SIDEBAR) - (q === null ? 0 : q + RESIZER_ROOM);
                n++;
                if (r.tuckSidebar !== held.tuckSidebar || r.cards !== held.cards || r.panelWidth !== q) fault("split changed", { kind, panel, live, rowWidth });
                if (r.pagePad !== null || r.paneWidths.join() !== panes.map((p) => p.share * room).join()) fault("split widths", { kind, panel, live, rowWidth });
              }
          }
        }
      return n;
    });
  }, SLOW);

  it("splits with the sidebar first: a panel narrower than set means the sidebar is tucked or was not docked", () => {
    sweep("sidebar first", (fault) => {
      let n = 0;
      for (const panes of splits())
        for (const sidebar of [0, SIDEBAR])
          for (const panel of [PANEL_MIN, PANEL, 720])
            for (let rowWidth = 400; rowWidth <= 2800; rowWidth++) {
              const r = fitWorkspace({ ...mix(sidebar, panel, { panes, sidebarFirst: true }), rowWidth });
              n++;
              if (r.panelWidth! < panel && sidebar > 0 && !r.tuckSidebar) fault("panel narrowed first", { sidebar, panel, rowWidth });
              if (r.pagePad !== null || r.cards !== "off") fault("split result", { sidebar, panel, rowWidth });
            }
      return n;
    });
  }, SLOW);

  const SHAPES = () => [single(), twoWriters(0.5), threeWriters(), writerAndPdf(0.5)];

  /** The old four fields against the frozen copy of the old function, to the last bit. */
  function againstLegacy(name: string, zooms: number[], pages: number[], sidebars: number[], shapes: () => FitPane[][], step: number) {
    sweep(name, (fault) => {
      let n = 0;
      for (const zoom of zooms)
        for (const pageWidth of pages)
          for (const sidebar of sidebars)
            for (const sidebarDocked of [true, false])
              for (const panelWidth of [null, PANEL_MIN, PANEL, 720])
                for (const panelMin of mins(panelWidth))
                  for (const panes of shapes())
                    for (let rowWidth = 400; rowWidth <= 2800; rowWidth += step) {
                      const input = base({ rowWidth, sidebarDocked, sidebarWidth: sidebar, panelWidth, panelMin, panes, pageWidth, zoom });
                      n++;
                      if (oldFour(fitWorkspace(input)) !== oldFour(legacyFitWorkspace(input))) fault("differs from today", input);
                    }
      return n;
    });
  }

  it("with none of the new inputs, the old four fields are today's", () => {
    againstLegacy("old equals new", [50, 100, 150], [A4, LETTER], [SIDEBAR], SHAPES, 1);
  }, SLOW);

  it("and at every zoom step's size, a landscape page, other sidebar widths and other panes", () => {
    againstLegacy("old equals new, wider", [25, 75, 85, 90, 110, 125, 175, 200], [A4, LETTER, 1056], [SIDEBAR_MIN, 520],
      () => [...splits(), single(), [{ share: 1, writing: false }]], 7);
  }, SLOW);
});
