// J8: the project's ticks in Appearance > Sidebar stand in the group's own list.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const SIDEBAR = '.settings-panel [data-group="appearance:Sidebar"]';

const surfaces: LookSurface[] = [
  {
    name: "settings-sidebar-ticks",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Appearance");
      await page.locator(`${SIDEBAR} label`, { hasText: "Show Contents" }).waitFor();
    },
    checks: [
      { kind: "rows", height: "control", items: [`${SIDEBAR} [role="listitem"]`] },
      { kind: "edge", side: "left", of: "box", items: [`${SIDEBAR} .fold-title`, `${SIDEBAR} input[type="checkbox"]`] },
      { kind: "edge", side: "right", of: "box", items: [`${SIDEBAR} .settings-reach`] },
      { kind: "apart", items: [`${SIDEBAR} [role="listitem"]`] },
      { kind: "inside", items: [`${SIDEBAR} .tick-label`, `${SIDEBAR} .settings-reach`] },
    ],
  },
];

export default surfaces;
