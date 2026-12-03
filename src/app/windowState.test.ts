import { describe, expect, it } from "vitest";
import { placeWindow, savedWindowOf, type Monitor, type SavedWindow } from "./windowState";

const main: Monitor = { x: 0, y: 0, width: 1440, height: 900 };
const side: Monitor = { x: 1440, y: 0, width: 1920, height: 1080 };

describe("savedWindowOf", () => {
  it("saves the inner (content) size that placeWindow restores, not the size with the title bar", () => {
    // Physical pixels at 2x: content 2000x1400 (1000x700 pt). The title bar adds about 28 pt to the outer size,
    // which must not be what gets saved.
    const saved = savedWindowOf({ x: 200, y: 160 }, { width: 2000, height: 1400 }, 2);
    expect(saved).toEqual({ x: 100, y: 80, width: 1000, height: 700 });
    expect(placeWindow(saved, [main])).toEqual({ x: 100, y: 80, width: 1000, height: 700 });
  });

  it("restores the same height after three quit-and-reopen cycles", () => {
    let height = 700;
    for (let launch = 0; launch < 3; launch++) {
      const placed = placeWindow({ x: 100, y: 80, width: 1000, height }, [main])!;
      // The window comes back at the placed inner size; saving it again must not change it.
      height = savedWindowOf({ x: 100, y: 80 }, { width: placed.width, height: placed.height }, 1).height;
    }
    expect(height).toBe(700);
  });
});

describe("placeWindow", () => {
  it("restores size and position when the title bar is on a screen", () => {
    const saved: SavedWindow = { x: 100, y: 80, width: 1000, height: 700 };
    expect(placeWindow(saved, [main])).toEqual({ x: 100, y: 80, width: 1000, height: 700 });
  });

  it("restores a position on a second screen while it is attached", () => {
    const saved: SavedWindow = { x: 1600, y: 100, width: 1000, height: 700 };
    expect(placeWindow(saved, [main, side])).toEqual(saved);
  });

  it("keeps the size but drops the position when that screen is gone", () => {
    const saved: SavedWindow = { x: 1600, y: 100, width: 1000, height: 700 };
    expect(placeWindow(saved, [main])).toEqual({ width: 1000, height: 700 });
  });

  it("drops a position whose title bar is off the top of the screen", () => {
    expect(placeWindow({ x: 100, y: -500, width: 1000, height: 700 }, [main])).toEqual({ width: 1000, height: 700 });
  });

  it("never goes below the smallest window and ignores junk", () => {
    expect(placeWindow({ x: 0, y: 0, width: 100, height: 100 }, [main])).toEqual({ x: 0, y: 0, width: 850, height: 600 });
    expect(placeWindow(null, [main])).toBeNull();
    expect(placeWindow({ x: 1, y: 1, width: NaN, height: 5 }, [main])).toBeNull();
    expect(placeWindow({ x: 100, y: 80, width: 1000, height: 700 }, [])).toEqual({ width: 1000, height: 700 });
  });
});
