// F10: the format bar's buttons sit on one line, apart and whole, and the Writing settings groups do not overlap.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const BAR = ".format-bar > .toolbar-group button";
const SECTIONS = '[role="tabpanel"] .settings-section';

const surfaces: LookSurface[] = [
  {
    name: "surface-setup-removed",
    async open(page) {
      await openProjectWithEntry(page, "Look");
    },
    checks: [
      { kind: "centre", items: [BAR] },
      { kind: "apart", items: [BAR] },
      { kind: "inside", items: [BAR], shortened: ".dropdown-button" },
    ],
  },
  {
    name: "surface-setup-removed-settings",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Writing");
    },
    checks: [
      { kind: "apart", items: [SECTIONS] },
      { kind: "inside", items: [`${SECTIONS} h2`] },
    ],
  },
];

export default surfaces;
