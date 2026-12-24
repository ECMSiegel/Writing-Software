import { describe, expect, it } from "vitest";
import { MIN_PANE_WIDTH, openBeside, setDivider, type PaneContent, type Split } from "../split";
import { panesOf, pdfBesideChoice } from "./useWorkspaceFit";
import { fitWorkspace, type FitPane } from "./workspaceFit";

const pdf = (sourceId: string): PaneContent => ({ kind: "pdf", sourceId });
const writers = openBeside(null, "a", { kind: "entry", id: "b" })!;
const at = (rowWidth: number) => (panes: FitPane[], panelWidth: number | null) =>
  fitWorkspace({ rowWidth, sidebarDocked: true, sidebarWidth: 270, panelWidth, panelMin: 260, panes, pageWidth: 816, zoom: 100, sidebarFirst: true });
const choose = (row: number, open: Split | null, target = pdf("one"), panelWidth: number | null = 390) =>
  pdfBesideChoice({ open, proposed: openBeside(open, "a", target)!, target, panelWidth, predict: at(row) });

describe("pdfBesideChoice", () => {
  it("at 1702, two writers and a PDF: Research stays and the sidebar tucks", () => {
    expect(choose(1702, writers)).toBe("keep");
    const drawn = at(1702)(panesOf(openBeside(writers, "a", pdf("one"))), 390);
    expect(drawn.tuckSidebar).toBe(true);
    expect(drawn.panelWidth).toBe(390);
    expect(Math.min(...drawn.paneWidths)).toBeGreaterThanOrEqual(MIN_PANE_WIDTH);
  });

  it("puts the panel aside where only the layout without one gives every pane 420 px", () => {
    // Three panes of 420 are 1260: with the panel and its divider 1653, without it beside the sidebar 1530.
    expect(choose(1653, writers)).toBe("keep");
    expect(choose(1652, writers)).toBe("aside");
    expect(choose(1530, writers)).toBe("aside");
    expect(choose(1529, writers)).toBe("refuse");
  });

  it("refuses at 1240, with a panel and without one", () => {
    expect(choose(1240, writers)).toBe("refuse");
    expect(choose(1240, writers, pdf("one"), null)).toBe("refuse");
  });

  it("never touches the panel for a second pane, or for a PDF that only replaces one", () => {
    expect(choose(900, null)).toBe("keep");
    const three = openBeside(writers, "a", pdf("one"))!;
    expect(choose(1240, three, pdf("two"))).toBe("keep");
  });

  it("asks for a third writer as it does for a PDF", () => {
    expect(choose(1652, writers, { kind: "entry", id: "c" })).toBe("aside");
  });

  it("the sidebar tucks for three panes and a panel only when that is what gives them 420 px", () => {
    const three = openBeside(writers, "a", pdf("one"))!;
    const tucks = (row: number, split = three, panel: number | null = 390) => at(row)(panesOf(split), panel).tuckSidebar;
    expect([1652, 1653, 1922, 1923].map((row) => tucks(row))).toEqual([false, true, true, false]);
    expect(tucks(1500, three, null)).toBe(false);
    expect(tucks(1702, setDivider(three, 0, 0.2))).toBe(false); // a fifth is under 420 px either way
    expect(tucks(1100, writers)).toBe(false);
  });
});
