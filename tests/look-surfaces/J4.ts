// J4: the tick rows of Settings, the app's one tick row.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const ROWS = '.settings-panel [role="listitem"]';
const group = (name: string) => `.settings-panel [data-group="appearance:${name}"]`;

const surfaces: LookSurface[] = [
  {
    name: "settings-tick-rows",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Appearance");
      await page.locator(`${group("Sidebar")} label`, { hasText: "Show Contents" }).waitFor();
    },
    checks: [
      { kind: "rows", height: "control", items: [ROWS] },
      // In each group the boxes stand on the heading's left edge (one group per check: two columns have two edges).
      { kind: "edge", side: "left", of: "box", items: [`${group("Sidebar")} .fold-title`, `${group("Sidebar")} input[type="checkbox"]`] },
      { kind: "apart", items: [ROWS] },
      // Every "This project" mark is whole, and they end on one line.
      { kind: "edge", side: "right", of: "box", items: [`${group("Sidebar")} .settings-reach`] },
      { kind: "inside", items: [`${group("Sidebar")} .tick-label`, `${ROWS} .settings-reach`, `${ROWS} input[type="checkbox"]`] },
    ],
  },
];

export default surfaces;
