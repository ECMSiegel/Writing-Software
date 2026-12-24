// K8: the palette's rows when a search finds them by their words. One row height and pitch, labels on one
// left edge, shortcut hints on one right edge.
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "palette-found-by-words",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await page.getByRole("textbox", { name: "Writing editor" }).click();
      await page.keyboard.press("Meta+Shift+p");
      await page.getByRole("combobox", { name: "Search commands" }).fill("page");
    },
    checks: [
      { kind: "rows", height: "row", items: [".command-palette-option"] },
      { kind: "edge", side: "left", of: "box", items: [".command-palette-label"] },
      { kind: "edge", side: "right", of: "box", items: [".command-palette-hint"] },
    ],
  },
];

export default surfaces;
