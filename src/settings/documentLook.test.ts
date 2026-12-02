import { describe, expect, it } from "vitest";
import { newProject } from "../model";
import { copyScreenTypeface, exportTypeface, screenTypeface } from "./defs/documentLook";
import { documentFontStack } from "../editor/documentFont";

const withFont = (font?: string, screenFont?: string) => {
  const p = newProject("Fonts");
  p.documentSettings = { ...(font ? { font } : {}), ...(screenFont ? { screenFont } : {}) } as never;
  return p;
};
const edited = (p: ReturnType<typeof withFont>) => {
  const d = p.documentSettings;
  return documentFontStack(d?.font ?? "sans", "Verdana", d?.screenFont);
};

describe("on screen and exported typefaces (MY30b)", () => {
  it("defaults reproduce today: nothing stored, export serif, screen 'As before'", () => {
    const p = newProject("Plain");
    expect(screenTypeface.project!.get(p)).toBe("today");
    expect(exportTypeface.project!.get(p)).toBe("serif");
    expect(screenTypeface.default).toBe("today");
    expect(screenTypeface.project!.set(p, "today").documentSettings?.screenFont).toBeUndefined();
  });

  it("choosing an on-screen font changes the editor and not the export font", () => {
    const p = withFont("Georgia");
    const next = screenTypeface.project!.set(p, "Source Sans 3");
    expect(next.documentSettings?.font).toBe("Georgia");
    expect(edited(next)).not.toBe(edited(p));
  });

  it("choosing an export font changes the export font and leaves the editor as it was", () => {
    for (const p of [newProject("None"), withFont("Georgia"), withFont("mono"), withFont("Georgia", "serif")]) {
      const next = exportTypeface.project!.set(p, "Palatino");
      expect(next.documentSettings?.font).toBe("Palatino");
      expect(edited(next)).toBe(edited(p));
    }
  });

  it("'Copy from on screen' makes the export font the one shown on screen", () => {
    const shown = copyScreenTypeface.project!.set(withFont("Georgia", "Source Sans 3"), null);
    expect(shown.documentSettings?.font).toBe("Source Sans 3");
    // With no on-screen font the editor shows the interface font for a custom export font, so that is what is copied.
    const unset = copyScreenTypeface.project!.set(withFont("Georgia"), null);
    expect(unset.documentSettings?.font).toBe("sans");
    expect(copyScreenTypeface.project!.set(withFont("mono"), null).documentSettings?.font).toBe("mono");
    expect(copyScreenTypeface.buttonsOnly).toBe(true);
  });
});
