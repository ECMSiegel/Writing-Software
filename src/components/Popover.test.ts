import { describe, expect, it } from "vitest";
import { cappedHeight, placePopover, type RectLike } from "./Popover";

// Placement rules (docs/design-system.md, Popover): window logic when no
// scroll container is found, boundary logic otherwise, never moving a
// toolbar popover. All numbers come from the plan's ### B2 examples.

const rect = (left: number, top: number, width: number, height: number): RectLike => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

const VIEWPORT = { width: 1440, height: 900 };

describe("placePopover without a boundary (today's window rules)", () => {
  it("keeps a mid-screen menu start-aligned and open downward", () => {
    const out = placePopover({
      trigger: rect(100, 400, 200, 30),
      popupWidth: 250,
      popupHeight: 120,
      viewport: VIEWPORT,
      boundary: null,
      align: "start",
    });
    expect(out).toEqual({ end: false, up: false, maxWidth: null, maxHeight: 120, shift: 0 });
  });

  it("flips to the end at the window's right edge", () => {
    const out = placePopover({
      trigger: rect(1250, 400, 100, 30),
      popupWidth: 250,
      popupHeight: 120,
      viewport: VIEWPORT,
      boundary: null,
      align: "start",
    });
    expect(out.end).toBe(true);
    expect(out.up).toBe(false);
    expect(out.maxWidth).toBeNull();
  });

  it("honours align end unconditionally", () => {
    const out = placePopover({
      trigger: rect(100, 400, 200, 30),
      popupWidth: 250,
      popupHeight: 120,
      viewport: VIEWPORT,
      boundary: null,
      align: "end",
    });
    expect(out.end).toBe(true);
  });

  it("flips up and clamps the height near the window's bottom", () => {
    const out = placePopover({
      trigger: rect(100, 700, 200, 30),
      popupWidth: 250,
      popupHeight: 800,
      viewport: VIEWPORT,
      boundary: null,
      align: "start",
    });
    expect(out.up).toBe(true);
    expect(out.maxHeight).toBe(692); // trigger.top - 8
  });

  it("keeps the natural height when the below-space is larger", () => {
    const out = placePopover({
      trigger: rect(100, 700, 200, 30),
      popupWidth: 250,
      popupHeight: 120,
      viewport: VIEWPORT,
      boundary: null,
      align: "start",
    });
    expect(out.up).toBe(false);
    expect(out.maxHeight).toBe(120); // min(popupHeight, below = 162)
  });
});

describe("placePopover with a scroll-container boundary", () => {
  // The research aside: 390 px wide, flush with the window's right edge.
  const ASIDE = rect(1050, 34, 390, 866);

  it("flips to the end when start would cross the boundary's right edge", () => {
    const out = placePopover({
      trigger: rect(1311.8, 640, 112.2, 23),
      popupWidth: 156.6,
      popupHeight: 113,
      viewport: VIEWPORT,
      boundary: ASIDE,
      align: "start",
    });
    expect(out.end).toBe(true);
    expect(out.up).toBe(false);
    expect(out.maxWidth).toBe(390 - 16);
  });

  it("keeps start alignment when it fits inside the boundary", () => {
    const out = placePopover({
      trigger: rect(25, 200, 219, 23),
      popupWidth: 227,
      popupHeight: 102,
      viewport: VIEWPORT,
      boundary: rect(0, 137, 270, 615),
      align: "start",
    });
    expect(out.end).toBe(false); // 25 + 227 = 252 fits inside 270 - 8
    expect(out.up).toBe(false); // below-space 521 fits the 102 px menu
    expect(out.maxWidth).toBe(270 - 16);
  });

  it("is no wider than the wider side when neither side fits, so it never leaves the boundary", () => {
    const out = placePopover({
      trigger: rect(20, 100, 140, 20),
      popupWidth: 227,
      popupHeight: 102,
      viewport: VIEWPORT,
      boundary: rect(0, 0, 174, 600),
      align: "start",
    });
    expect(out.end).toBe(true); // 146 px to the right of its start, 152 to the left of its end
    expect(out.maxWidth).toBe(160 - 8);
    expect(out.shift).toBe(0); // as capped it lies inside: from 8 to 160
  });

  it("flips up when the menu would cross the boundary's bottom edge", () => {
    const out = placePopover({
      trigger: rect(25, 640, 219, 23),
      popupWidth: 227,
      popupHeight: 102,
      viewport: VIEWPORT,
      boundary: rect(0, 137, 270, 615),
      align: "start",
    });
    expect(out.up).toBe(true);
    expect(out.maxHeight).toBe(102);
  });

  it("clamps maxHeight to the above-space when flipping up inside the boundary", () => {
    const out = placePopover({
      trigger: rect(25, 640, 219, 23),
      popupWidth: 227,
      popupHeight: 700,
      viewport: VIEWPORT,
      boundary: rect(0, 137, 270, 615),
      align: "start",
    });
    expect(out.up).toBe(true);
    expect(out.maxHeight).toBe(640 - 137 - 8); // trigger.top - boundary.top - 8
  });

  it("still honours align end inside a boundary (maxWidth does the capping)", () => {
    const out = placePopover({
      trigger: rect(40, 100, 100, 23),
      popupWidth: 227,
      popupHeight: 102,
      viewport: VIEWPORT,
      boundary: rect(0, 0, 174, 600),
      align: "end",
    });
    expect(out.end).toBe(true);
    expect(out.maxWidth).toBe(174 - 16);
    expect(out.shift).toBe(26); // ending at 140 it would start at -18: the room starts at 8
  });

  it("falls back to window rules when the boundary is outside the viewport", () => {
    const out = placePopover({
      trigger: rect(100, 400, 200, 30),
      popupWidth: 250,
      popupHeight: 120,
      viewport: VIEWPORT,
      boundary: rect(2000, 0, 100, 100),
      align: "start",
    });
    expect(out).toEqual({ end: false, up: false, maxWidth: null, maxHeight: 120, shift: 0 });
  });
});

describe("a menu the stylesheet caps at 320 px", () => {
  // Window 940 high; the trigger (500 to 530) leaves 410 px below and 500 above.
  const trigger = rect(100, 500, 200, 30);
  const input = { trigger, popupWidth: 250, viewport: { width: 1440, height: 940 }, boundary: null, align: "start" as const };

  it("uses its capped height, so it opens downward when 320 px fit below", () => {
    const out = placePopover({ ...input, popupHeight: cappedHeight(600, 320) });
    expect(out.up).toBe(false);
  });

  it("without the cap the same menu would flip up (what the old code did)", () => {
    expect(placePopover({ ...input, popupHeight: 600 }).up).toBe(true);
  });

  it("a menu with no stylesheet cap keeps its natural height and still flips", () => {
    expect(cappedHeight(600, NaN)).toBe(600);
    expect(placePopover({ ...input, popupHeight: cappedHeight(600, NaN) }).up).toBe(true);
  });
});

describe("how far a popup must go sideways to lie inside its room", () => {
  // A pane 112 px wide and words from 50 to 60: a card 96 wide fits neither from their left edge nor to their right.
  const input = { trigger: rect(50, 100, 10, 20), popupHeight: 102, viewport: VIEWPORT, boundary: rect(0, 0, 112, 600), align: "end" as const };

  it("moves it between the room's two edges: from 8 to 104", () => {
    const out = placePopover({ ...input, popupWidth: 96 });
    expect(out.maxWidth).toBe(96);
    expect(60 - 96 + out.shift).toBe(8);
    expect(60 + out.shift).toBe(104);
  });

  it("is 0 for a popup that fits", () => {
    expect(placePopover({ ...input, popupWidth: 40 }).shift).toBe(0);
  });

  it("is 0 for a popup that is inside, however near the edge its button stands (the Research panel's lists)", () => {
    expect(placePopover({ ...input, align: "start", trigger: rect(4, 100, 90, 20), popupWidth: 90 }).shift).toBe(0);
  });

  it("is a whole number of pixels, so the popup's edges stay sharp", () => {
    expect(placePopover({ ...input, trigger: rect(50.3, 100, 10, 20), popupWidth: 96 }).shift).toBe(44);
  });

  it("is 0 without a scrolling box, so no toolbar menu moves", () => {
    expect(placePopover({ ...input, popupWidth: 96, boundary: null }).shift).toBe(0);
  });

  it("moves it back when it would run out of the right edge", () => {
    expect(placePopover({ ...input, trigger: rect(100, 100, 40, 20), popupWidth: 96 }).shift).toBe(104 - 140);
  });
});
