import { describe, expect, it, vi } from "vitest";
import { listedShortcutActions, shortcutActions, updateShortcutSet, checkOverrides } from "./store";

const HIDDEN = [
  "format.alignLeft",
  "format.alignCenter",
  "format.alignRight",
  "format.alignJustify",
  "format.colour.red",
  "format.highlight.yellow",
  "format.clearColour",
  "format.clearHighlight",
];

describe("listedShortcutActions", () => {
  it("leaves out the colour, highlight and align actions but shortcutActions keeps them", () => {
    const listed = listedShortcutActions().map((a) => a.id);
    const all = shortcutActions().map((a) => a.id);
    for (const id of HIDDEN) {
      expect(all, id).toContain(id);
      expect(listed, id).not.toContain(id);
    }
    expect(listed).toContain("bold");
  });

  it("still loads a saved key on a hidden action", () => {
    const chord = { key: "l", meta: true, alt: true };
    const { kept, refused } = checkOverrides({ "format.alignCenter": chord });
    expect(refused).toEqual([]);
    expect(kept["format.alignCenter"]).toEqual(chord);
  });

  it("refuses that same key for another action, naming the hidden one", () => {
    const chord = { key: "l", meta: true, alt: true };
    const result = updateShortcutSet(
      { type: "change", id: "focusMode", chord },
      { "format.alignCenter": chord },
      vi.fn(),
    );
    expect(result.refused).toEqual(["focusMode: That shortcut is taken by Align center."]);
  });
});
