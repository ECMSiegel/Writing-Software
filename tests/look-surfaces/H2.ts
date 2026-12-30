// H2: the Contents row in the sidebar and the Contents page.
import { expect, type Page } from "@playwright/test";
import { showContentsRow, showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

async function withHeadings(page: Page) {
  const editor = await openProjectWithEntry(page, "Look contents");
  await showContentsRow(page);
  await editor.click();
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Meta+Alt+1");
  await page.keyboard.type("A first heading");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Meta+Alt+1");
  await page.keyboard.type("A heading long enough that it has to go on to a second line of the sheet, and then a little further still");
  await showTuckedSidebar(page);
  const row = page.getByRole("button", { name: "Contents", exact: true });
  await expect(row).toBeVisible();
  return row;
}

const surfaces: LookSurface[] = [
  {
    name: "contents-row",
    async open(page) {
      await withHeadings(page);
    },
    checks: [
      { kind: "edge", side: "left", of: "ink", items: [".sidebar-groups > .sidebar-entry .entry-main > svg", ".sidebar .group-title > svg"] },
      { kind: "rows", height: "row", items: [".sidebar-groups > .sidebar-entry .entry-main", ".sidebar-groups .group-heading"] },
      // Not the button: a sidebar row's focus ring is drawn inside it, and this check adds one outside.
      { kind: "inside", items: [".sidebar-groups > .sidebar-entry .entry-main > svg", ".sidebar-groups > .sidebar-entry .entry-main > .row-label"] },
    ],
  },
  {
    name: "contents-page",
    async open(page) {
      await (await withHeadings(page)).click();
      await expect(page.getByRole("region", { name: "Contents" })).toBeVisible();
    },
    checks: [
      { kind: "edge", side: "left", of: "ink", items: [".bibliography-entries h1", ".contents-line > button"] },
      { kind: "apart", items: [".bibliography-entries h1", ".contents-line"] },
      { kind: "inside", items: [".contents-line > button"] },
    ],
  },
];

export default surfaces;
