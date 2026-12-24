import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { openDoor } from "../door";

/** Recently deleted with two projects: the first row asks, the second is at rest. */
async function trashRows(page: Page) {
  await openDoor(page);
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((v) => localStorage.setItem("personal-word.lastSeenVersion", v), version);
  await page.evaluate(async () => {
    const { webHome, newProject } = window.door;
    await webHome.createProject(newProject("Keeper"), []);
    for (const title of ["Tides", "A project with a long name that has to be cut off somewhere in its row"]) {
      const project = newProject(title);
      await webHome.createProject(project, []);
      // A copy made, and changes since: the longest line a row can show.
      localStorage.setItem("folio.web.lastCopy." + project.id,
        JSON.stringify({ at: "2026-09-30T12:00:00.000Z", revision: 9, outcome: "handed" }));
      await webHome.setAside(project.id);
    }
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Recently deleted (2)" }).click();
  await page.getByRole("button", { name: "Delete now" }).first().click();
  await page.getByRole("button", { name: "Save a copy" }).waitFor();
}

const ROW = "[role=dialog] [role=listitem]";

const surfaces: LookSurface[] = [
  {
    name: "trash-row",
    open: trashRows,
    checks: [
      { kind: "edge", side: "left", of: "box", items: [`${ROW} .trash-name`, `${ROW} .quiet-note`] },
      { kind: "centre", items: [`${ROW} .quiet-note`, `${ROW} .settings-text-action`] },
      { kind: "apart", items: [`${ROW} .trash-name`, `${ROW} .trash-question`, `${ROW} .trash-act`, `${ROW} .quiet-note`, `${ROW} .settings-text-action`] },
      { kind: "inside", items: [`${ROW} .trash-question`, `${ROW} .trash-act`, `${ROW} .quiet-note`, `${ROW} .settings-text-action`] },
    ],
  },
];

export default surfaces;
