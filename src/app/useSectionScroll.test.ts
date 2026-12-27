import { afterEach, describe, expect, it, vi } from "vitest";
import { showJumpSelection } from "./useSectionScroll";

// An older WebKit gives the rectangles of a zoomed page unzoomed (drawn / zoom), the window's own drawn.
vi.mock("../components/floating", async (original) => ({
  ...(await original<typeof import("../components/floating")>()),
  totalZoom: () => 2,
  reportsUnzoomedRects: () => true,
}));

afterEach(() => vi.unstubAllGlobals());

describe("showJumpSelection on a zoomed page", () => {
  it("scrolls to where the passage is drawn, not to its unzoomed rectangle (NOTE12)", () => {
    vi.stubGlobal("Element", class {});
    const scroller = { scrollTop: 0, getBoundingClientRect: () => ({ top: 100, bottom: 900, height: 800 }) };
    const editor = {
      view: {
        dom: { closest: () => scroller },
        state: { selection: { from: 1 } },
        // Drawn at 1200 to 1240: below the window.
        coordsAtPos: () => ({ top: 600, bottom: 620, left: 0, right: 0 }),
      },
    };
    const scrollBy = vi.fn();
    showJumpSelection(editor as never, () => {}, scrollBy);
    // The foot of the line goes to the middle of the window: 1240 - (100 + 400).
    expect(scrollBy.mock.calls).toEqual([[740]]);
  });
});
