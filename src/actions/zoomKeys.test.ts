import { afterEach, describe, expect, it } from "vitest";
import { getAction } from "./registry";
import {
  checkOverrides,
  chordFor,
  resolveChord,
  setShortcutOverrides,
  updateShortcutSet,
} from "../shortcuts/store";
import { buildMenuModel } from "./menuModel";
import { hintFor } from "./registry";
import type { AppContext } from "./context";
import "./defs/view";

// MY60f-a (T497): Cmd+= zooms the editor in and Cmd+- zooms it out, by default.
describe("zoom default keys", () => {
  it("zoomIn defaults to Command+=, zoomOut to Command+-", () => {
    expect(getAction("zoomIn")?.defaultChord).toEqual({ key: "=", meta: true });
    expect(getAction("zoomOut")?.defaultChord).toEqual({ key: "-", meta: true });
  });

  it("shows the keys as hints in the palette and the Settings list", () => {
    expect(hintFor("zoomIn")).toBe("⌘=");
    expect(hintFor("zoomOut")).toBe("⌘-");
  });

  it("a press of Command+= resolves to zoomIn and Command+- to zoomOut", () => {
    const press = (key: string) =>
      ({ key, code: key === "=" ? "Equal" : "Minus", metaKey: true, shiftKey: false, altKey: false, ctrlKey: false });
    expect(resolveChord(press("="), {})).toBe("zoomIn");
    expect(resolveChord(press("-"), {})).toBe("zoomOut");
  });

  it("the native menu gets the accelerators Cmd+= and Cmd+-", () => {
    const actions = [getAction("zoomIn")!, getAction("zoomOut")!];
    const model = buildMenuModel(actions, { project: null, activeEntryId: null, editor: null, onProjects: true } as unknown as AppContext, []);
    const view = model.find((group) => group.title === "View")!;
    expect(view.items.find((item) => item.id === "zoomIn")).toMatchObject({ accelerator: "Cmd+=" });
    expect(view.items.find((item) => item.id === "zoomOut")).toMatchObject({ accelerator: "Cmd+-" });
  });
});

// T497 repair (T397 ruling): a default added later gives way to a key the person already saved.
describe("saved keys beat the zoom defaults", () => {
  afterEach(() => setShortcutOverrides({}));
  const cases = [
    { key: "=", code: "Equal", id: "zoomIn" },
    { key: "-", code: "Minus", id: "zoomOut" },
  ];
  for (const { key, code, id } of cases) {
    it(`keeps a saved Command+${key} on another action and leaves ${id} without a key`, () => {
      const saved = { toggleAppearance: { key, meta: true } };
      const { kept, refused } = checkOverrides(saved);
      expect(refused).toEqual([]);
      expect(kept).toEqual(saved);
      expect(chordFor(id, kept)).toBeUndefined();
      expect(
        resolveChord({ key, code, metaKey: true, shiftKey: false, altKey: false, ctrlKey: false }, kept),
      ).toBe("toggleAppearance");
      setShortcutOverrides(kept);
      const model = buildMenuModel([getAction(id)!], { project: null, activeEntryId: null, editor: null, onProjects: true } as unknown as AppContext, []);
      const item = model.find((group) => group.title === "View")!.items.find((i) => i.id === id);
      expect(item).toBeDefined();
      expect(item?.accelerator).toBeUndefined();
    });

    it(`does not refuse a whole key-set file that gives Command+${key} to another action`, () => {
      let written: unknown = null;
      const result = updateShortcutSet(
        { type: "replace", shortcuts: { toggleAppearance: { key, meta: true } } },
        {},
        (next) => { written = next; },
      );
      expect(result.refused).toEqual([]);
      expect(result.applied).toBe(1);
      expect(written).toEqual({ toggleAppearance: { key, meta: true } });
    });
  }
});
