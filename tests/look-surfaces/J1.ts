// J1: the folding group headings of Settings.
import { openProjectWithEntry } from "../layout-helpers";
import { openSettings } from "../helpers/settings";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "settings-group-heading",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Appearance");
      // These checks are of the headings in one column; J2.ts checks the two.
      await page.addStyleTag({ content: ".columns-host { max-width: 991px !important; }" });
    },
    checks: [
      { kind: "rows", height: "row", items: [".settings-panel .fold-row"] },
      // The names stand on the rows' left edge.
      { kind: "edge", side: "left", of: "ink", items: [".settings-panel .fold-title", ".settings-panel .settings-field > .settings-label:not([aria-hidden])"] },
      // The first heading is at the panel's own top edge, where this check's ring room cannot be given; its ring goes
      // round its name, and tests/st-fold.spec.ts measures that.
      { kind: "inside", items: [".settings-panel .columns-2 > .settings-section:not(:first-child) .fold-row"] },
    ],
  },
];

export default surfaces;
