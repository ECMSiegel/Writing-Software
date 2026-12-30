// J7: the My templates row, in General > New projects.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const GROUP = '.settings-panel [data-group="general:New projects"]';
const ROW = `${GROUP} [data-setting="template.file"]`;
const LIST = `${ROW} .dropdown`;
const BUTTONS = `${ROW} .text-danger`;
const ADD = `${ROW} button:text-is("Make one from this project")`;
const LONG = "A very long template name for a doctoral thesis with many chapters, several appendices and a list of figures";
const TEMPLATES = ["Alpha", LONG, "Averylongtemplatenamewithoutanyspaceatallinit_draft_two_final_really_final_2026", "Delta"].map((name) => ({
  id: name, name, description: "", custom: true, sections: [{ title: "One", content: { type: "doc", content: [{ type: "paragraph" }] } }],
}));

const surfaces: LookSurface[] = [
  {
    name: "settings-templates",
    async open(page) {
      await page.addInitScript((value) => localStorage.setItem("personal-word.templates", value), JSON.stringify(TEMPLATES));
      await openProjectWithEntry(page, "Look");
      const dialog = await openSettings(page, "General");
      await dialog.getByRole("button", { name: "My templates", exact: true }).click();
      await page.getByRole("option", { name: LONG, exact: true }).click();
    },
    checks: [
      // The rows' labels stand under the group's heading; the list stands under Make one.
      { kind: "edge", side: "left", of: "box", items: [`${GROUP} .fold-title`, `${GROUP} .settings-label`] },
      { kind: "edge", side: "left", of: "box", items: [LIST, ADD] },
      { kind: "apart", items: [LIST, BUTTONS, ADD] },
      // Not the list: a name longer than it ends in dots there, and stands whole when it is open.
      { kind: "inside", items: [BUTTONS, ADD] },
    ],
  },
];

export default surfaces;
