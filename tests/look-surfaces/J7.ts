// J7: the person's own templates, in General > My setup.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const GROUP = '.settings-panel [data-group="general:My setup"]';
const NAMES = `${GROUP} .choice-text`;
const DELETE = `${GROUP} [aria-label^="Delete template "]`;
const SAVE = `${GROUP} button:text-is("Save current project as template")`;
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
      await openSettings(page, "General");
    },
    checks: [
      // One left edge: the group's heading, the sub-heading, every name and Save.
      { kind: "edge", side: "left", of: "box", items: [`${GROUP} .fold-title`, `${GROUP} .settings-subheading`, NAMES, SAVE] },
      // Every Delete ends on one line.
      { kind: "edge", side: "right", of: "box", items: [DELETE] },
      { kind: "apart", items: [NAMES, DELETE, SAVE] },
      { kind: "inside", items: [NAMES, DELETE, SAVE] },
    ],
  },
];

export default surfaces;
