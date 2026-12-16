import { describe, expect, it } from "vitest";
import { openBeside, setDivider, shares, type Split } from "../split";
import { fitWorkspace, type FitPane, type FitResult } from "./workspaceFit";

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
