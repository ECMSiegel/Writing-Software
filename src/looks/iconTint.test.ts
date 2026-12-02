import { describe, expect, it } from "vitest";
import { ICON_SOURCE, ICON_VARIANTS, VARIANT_COLOURS, dockIconAction, tintIcon, type TintedVariant } from "./iconTint";

const TINTED = ICON_VARIANTS.filter((v): v is TintedVariant => v !== "default");

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);
const near = (a: number, b: number, tol = 2) => Math.abs(a - b) <= tol;

describe("tintIcon", () => {
  const { bg, ink, accent } = ICON_SOURCE;
  const sample = px(...bg, 255, ...ink, 255, ...accent, 255);

  it("default returns the same pixels, as a copy", () => {
    const out = tintIcon(sample, "default");
    expect([...out]).toEqual([...sample]);
    expect(out).not.toBe(sample);
  });

  it("each variant repaints the background, ink and accent with its own colours", () => {
    for (const v of TINTED) {
      const out = tintIcon(sample, v);
      const want = VARIANT_COLOURS[v];
      for (let i = 0; i < 3; i++) {
        expect(near(out[i], want.bg[i])).toBe(true);
        expect(near(out[4 + i], want.ink[i])).toBe(true);
        expect(near(out[8 + i], want.accent[i])).toBe(true);
      }
    }
  });

  it("keeps alpha untouched, including fully transparent corners", () => {
    const out = tintIcon(px(...bg, 0, ...ink, 128, ...accent, 255), "dark");
    expect([out[3], out[7], out[11]]).toEqual([0, 128, 255]);
  });

  it("does not change its input", () => {
    const copy = new Uint8ClampedArray(sample);
    tintIcon(sample, "green");
    expect([...sample]).toEqual([...copy]);
  });

  it("blends an anti-aliased edge between ink and background", () => {
    const mid = px(Math.round((bg[0] + ink[0]) / 2), Math.round((bg[1] + ink[1]) / 2), Math.round((bg[2] + ink[2]) / 2), 255);
    const out = tintIcon(mid, "cream");
    const c = VARIANT_COLOURS.cream;
    for (let i = 0; i < 3; i++) expect(near(out[i], (c.bg[i] + c.ink[i]) / 2, 4)).toBe(true);
  });

  it("the four variants differ from each other and from default", () => {
    const seen = new Set<string>([[...sample].join()]);
    for (const v of TINTED) seen.add([...tintIcon(sample, v)].join());
    expect(seen.size).toBe(5);
  });
});


describe("dockIconAction", () => {
  it("a tinted variant always sends the tint", () => {
    for (const v of TINTED) {
      expect(dockIconAction(false, v)).toBe("tint");
      expect(dockIconAction(true, v)).toBe("tint");
    }
  });

  it("default after a tint this session sends the plain icon at once", () => {
    expect(dockIconAction(true, "default")).toBe("plain");
  });

  it("default with nothing tinted this session sends nothing (launch with Default)", () => {
    expect(dockIconAction(false, "default")).toBe("nothing");
  });
});
