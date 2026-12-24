import { describe, expect, it } from "vitest";
import { newProject } from "../model";
import { copyScreenTypeface, exportTypeface, screenTypeface } from "./defs/documentLook";
import { documentFontStack, onScreenFace } from "../editor/documentFont";

const withFont = (font?: string, screenFont?: string) => {
  const p = newProject("Fonts");
  p.documentSettings = { ...(font ? { font } : {}), ...(screenFont ? { screenFont } : {}) } as never;
  return p;
};
const edited = (p: ReturnType<typeof withFont>) => documentFontStack(p.documentSettings?.font ?? "serif");

describe("on screen and exported typefaces (MY30b)", () => {
  it("defaults reproduce today: nothing stored, export serif, screen 'As before'", () => {
    const p = newProject("Plain");
    expect(screenTypeface.project!.get(p)).toBe("today");
    expect(exportTypeface.project!.get(p)).toBe("serif");
    expect(screenTypeface.default).toBe("today");
    expect(screenTypeface.project!.set(p, "today").documentSettings?.screenFont).toBeUndefined();
  });

  it("an on-screen font moves neither the page nor the export font", () => {
    const p = withFont("Georgia");
    const next = screenTypeface.project!.set(p, "Source Sans 3");
    expect(next.documentSettings?.font).toBe("Georgia");
    expect(edited(next)).toBe(edited(p));
  });

  it("choosing a Document typeface changes the export font and the page with it", () => {
    for (const p of [newProject("None"), withFont("Georgia"), withFont("mono"), withFont("Georgia", "serif")]) {
      const next = exportTypeface.project!.set(p, "Palatino");
      expect(next.documentSettings?.font).toBe("Palatino");
      expect(edited(next)).toContain("Palatino");
    }
  });

  it("'Copy from on screen' never moves the export font: the page already shows it", () => {
    for (const [p, face] of [
      [newProject("None"), "serif"],
      [withFont("Georgia", "Source Sans 3"), "Georgia"],
      [withFont("serif", "mono"), "serif"],
      [withFont("sans"), "sans"],
    ] as const) {
      expect(copyScreenTypeface.project!.set(p, null).documentSettings?.font).toBe(face);
    }
    expect(copyScreenTypeface.buttonsOnly).toBe(true);
  });

  it("a screenplay keeps its tools through every typeface row, and no other project gains them", () => {
    const tools = (p: ReturnType<typeof withFont>) => onScreenFace(p.documentSettings) === "mono";
    for (const start of [withFont("mono"), withFont("serif", "mono"), withFont("Courier Prime", "mono")]) {
      let p: ReturnType<typeof withFont> = { ...start, templateId: "screenplay" };
      for (const face of ["Courier Prime", "serif", "Georgia"]) {
        p = exportTypeface.project!.set(p, face);
        expect(edited(p)).toBe(documentFontStack(face));
        expect(tools(p), `after ${face}`).toBe(true);
        p = copyScreenTypeface.project!.set(p, null);
        expect(tools(p), `after ${face} and Copy`).toBe(true);
      }
    }
    for (const p of [newProject("None"), withFont("sans"), withFont("mono"), withFont("mono", "serif"), withFont("serif", "mono")]) {
      for (const face of ["Georgia", "mono"]) expect(tools(exportTypeface.project!.set(p, face))).toBe(false);
      expect(tools(copyScreenTypeface.project!.set(p, null))).toBe(false);
    }
  });
});
