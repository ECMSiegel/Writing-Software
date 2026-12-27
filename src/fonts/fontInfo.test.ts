import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { readFontInfo } from "./fontInfo";

const root = "/System/Library/Fonts/Supplemental";

describe("readFontInfo", () => {
  it("reads family and style metadata for the available Trebuchet fixtures", async () => {
    const paths = ["Trebuchet MS.ttf", "Trebuchet MS Bold.ttf", "Trebuchet MS Italic.ttf"];
    const files = await Promise.all(paths.map((path) => readFile(`${root}/${path}`)));
    const infos = await Promise.all(files.map((file) => readFontInfo(new Uint8Array(file))));
    expect(infos.map(({ family, style }) => [family, style])).toEqual([
      ["Trebuchet MS", "regular"],
      ["Trebuchet MS", "bold"],
      ["Trebuchet MS", "italic"],
    ]);
    expect(infos.every(({ embedding }) => ["installable", "editable", "preview", "restricted"].includes(embedding))).toBe(true);
  });

  it("reads the licence a font carries: may it go into a file", async () => {
    const file = await readFile(`${root}/Trebuchet MS.ttf`).catch(() => null);
    if (!file) return;
    const view = new DataView(new Uint8Array(file).buffer);
    let os2 = 0;
    for (let at = 12; !os2; at += 16) if (view.getUint32(at) === 0x4f532f32) os2 = view.getUint32(at + 8); // "OS/2"
    const licence = async (fsType: number) => {
      view.setUint16(os2 + 8, fsType);
      return (await readFontInfo(new Uint8Array(view.buffer))).embedding;
    };
    expect([await licence(0), await licence(2), await licence(4), await licence(8)]).toEqual(["installable", "restricted", "preview", "editable"]);
    // Where a font sets several, "no embedding" holds: the rule of the Typst engine (typst_export/fonts.rs) too.
    expect([await licence(6), await licence(12)]).toEqual(["restricted", "preview"]);
  });
});
