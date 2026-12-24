import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { openSettings } from "../../tests/helpers/settings";
import { openDoor } from "../door";

/** One name of 80 wide letters without a space, which has to wrap beside its button. */
const LONG = "W".repeat(80);
const DIALOG = "[role=dialog]:has(> p.dialog-body)";

/** Settings > Storage over the Projects page, with three projects and writing that was never saved. */
async function storageTab(page: Page) {
  await openDoor(page);
  // Projects made before the app first starts would otherwise open it on "What's new", over everything.
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((v) => localStorage.setItem("personal-word.lastSeenVersion", v), version);
  await page.evaluate(async (titles) => {
    const { webHome, newProject } = window.door;
    for (const title of titles) {
      const project = newProject(title);
      await webHome.createProject(project, []);
      if (title === "Shore") localStorage.setItem("folio.recovery-entry." + project.id + ".a", "{}");
    }
  }, ["Tides", "Shore", LONG]);
  await page.goto("/");
  await openSettings(page, "Storage");
  // Both values come a moment after the rows.
  await page.locator(`${ROWS} .row-value`).filter({ hasText: /./ }).nth(1).waitFor();
}

const ROWS = ".settings-field[data-setting='storage.browser'] .stack > .row";

const surfaces: LookSurface[] = [
  {
    name: "storage-block",
    open: storageTab,
    checks: [
      { kind: "rows", items: [ROWS], height: "row" },
      { kind: "edge", side: "left", of: "box", items: [ROWS] },
      { kind: "edge", side: "right", of: "box", items: [`${ROWS} .row-value`] },
      { kind: "apart", items: [ROWS] },
      { kind: "inside", items: [`${ROWS} > *`] },
    ],
  },
  {
    name: "storage-remove",
    async open(page) {
      await storageTab(page);
      await page.getByRole("button", { name: "Remove everything from this browser..." }).click();
      await page.locator(`${DIALOG} .choice-row`).nth(3).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [`${DIALOG} > h2`, `${DIALOG} > .dialog-body`, `${DIALOG} .choice-text`] },
      { kind: "edge", side: "right", of: "box", items: [`${DIALOG} .choice-actions button`, `${DIALOG} .dialog-actions button.primary`] },
      // A project's row is two lines, its name and its last copy; the one with a name alone is a plain row.
      { kind: "rows", items: [`${DIALOG} .choice-row:has-text('Recovery copies')`], height: "row" },
      { kind: "apart", items: [`${DIALOG} .dialog-body`, `${DIALOG} .choice-text`, `${DIALOG} .choice-actions`, `${DIALOG} .dialog-actions button`] },
      { kind: "inside", items: [`${DIALOG} .dialog-body`, `${DIALOG} .choice-text`, `${DIALOG} .choice-actions button`, `${DIALOG} .dialog-actions button`] },
    ],
  },
];

export default surfaces;
