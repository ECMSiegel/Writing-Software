import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { ICON_SOURCE, ICON_VARIANTS, VARIANT_COLOURS, dockIconAction, tintIcon, type TintedVariant } from "./iconTint";

const TINTED = ICON_VARIANTS.filter((v): v is TintedVariant => v !== "default");

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);
const near = (a: number, b: number, tol = 2) => Math.abs(a - b) <= tol;

/** Decodes an 8-bit RGBA, non-interlaced PNG (what `tauri icon` writes) into width and RGBA pixels. */
function readPng(path: string): { width: number; data: Uint8ClampedArray } {
  const file = readFileSync(path);
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20);
  expect([file[24], file[25], file[28]]).toEqual([8, 6, 0]); // 8-bit, RGBA, not interlaced
  const idat: Buffer[] = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const data = new Uint8ClampedArray(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? data[y * stride + x - 4] : 0;
      const b = y > 0 ? data[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? data[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const add = [0, a, b, (a + b) >> 1, paeth][filter];
      data[y * stride + x] = (raw[y * (stride + 1) + 1 + x] + add) & 255; // PNG filters wrap at 256
    }
  }
  return { width, data };
}

describe("the bundled icon", () => {
  const icon = readPng("src-tauri/icons/128x128@2x.png");
  const at = (x: number, y: number) => [...icon.data.subarray((y * icon.width + x) * 4, (y * icon.width + x) * 4 + 4)];
  const TILE = [128, 40]; // above the letters, inside the tile
  const LETTER = [128, 128]; // inside the W

  it("ICON_SOURCE holds the colours of src-tauri/icons/128x128@2x.png", () => {
    expect(at(TILE[0], TILE[1])).toEqual([...ICON_SOURCE.tile, 255]);
    expect(at(LETTER[0], LETTER[1])).toEqual([...ICON_SOURCE.letters, 255]);
  });

  it("each variant paints the real icon's tile in its ground and its letters in its ink", () => {
    // Ruling "Dock icon colours after the rename" (agent-65e4, 2026-12-07).
    const want: Record<TintedVariant, [number[], number[]]> = {
      dark: [[28, 28, 30], [245, 245, 247]],
      cream: [[247, 240, 224], [58, 46, 32]],
      blue: [[22, 78, 170], [255, 255, 255]],
      green: [[36, 92, 60], [244, 250, 244]],
    };
    for (const v of TINTED) {
      const out = tintIcon(icon.data, v);
      const pick = (x: number, y: number) => [...out.subarray((y * icon.width + x) * 4, (y * icon.width + x) * 4 + 3)];
      const [tile, letters] = want[v];
      pick(TILE[0], TILE[1]).forEach((n, i) => expect(near(n, tile[i]), `${v} tile`).toBe(true));
      pick(LETTER[0], LETTER[1]).forEach((n, i) => expect(near(n, letters[i]), `${v} letters`).toBe(true));
    }
  });
});

describe("tintIcon", () => {
  const { tile, letters } = ICON_SOURCE;
  const sample = px(...tile, 255, ...letters, 255);

  it("default returns the same pixels, as a copy", () => {
    const out = tintIcon(sample, "default");
    expect([...out]).toEqual([...sample]);
    expect(out).not.toBe(sample);
  });

  it("each variant repaints the tile and the letters with its own colours", () => {
    for (const v of TINTED) {
      const out = tintIcon(sample, v);
      const want = VARIANT_COLOURS[v];
      for (let i = 0; i < 3; i++) {
        expect(near(out[i], want.tile[i])).toBe(true);
        expect(near(out[4 + i], want.letters[i])).toBe(true);
      }
    }
  });

  it("keeps alpha untouched, including fully transparent corners", () => {
    const out = tintIcon(px(...tile, 0, ...letters, 128, ...tile, 255), "dark");
    expect([out[3], out[7], out[11]]).toEqual([0, 128, 255]);
  });

  it("does not change its input", () => {
    const copy = new Uint8ClampedArray(sample);
    tintIcon(sample, "green");
    expect([...sample]).toEqual([...copy]);
  });

  it("blends an anti-aliased edge between the letters and the tile", () => {
    const mid = px(Math.round((tile[0] + letters[0]) / 2), Math.round((tile[1] + letters[1]) / 2), Math.round((tile[2] + letters[2]) / 2), 255);
    const out = tintIcon(mid, "cream");
    const c = VARIANT_COLOURS.cream;
    for (let i = 0; i < 3; i++) expect(near(out[i], (c.tile[i] + c.letters[i]) / 2, 4)).toBe(true);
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
