// J9: Settings search. Answers by tab, the row that points elsewhere, then what only an explanation says.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const RESULTS = '[role="region"][aria-label="Search results"]';
const HEADINGS = `${RESULTS} h2`;
const DIVIDER = `${RESULTS} .settings-subheading`;
const POINTER = `${RESULTS} [data-pointer] > button`;

const surfaces: LookSurface[] = [
  {
    name: "settings-search-results",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      const dialog = await openSettings(page, "General");
      // A row, a pointer and a mention, all three.
      await dialog.getByRole("searchbox", { name: "Search settings" }).fill("page");
    },
    checks: [
      // One left edge: a tab's name, a row's name, the pointer's words and the heading over the mentions.
      { kind: "edge", side: "left", of: "box", items: [HEADINGS, `${RESULTS} [data-setting="page.colour"] .settings-label`, POINTER, DIVIDER] },
      { kind: "apart", items: [HEADINGS, `${RESULTS} [data-setting]`, POINTER, DIVIDER] },
      { kind: "inside", items: [POINTER, DIVIDER] },
    ],
  },
];

export default surfaces;
