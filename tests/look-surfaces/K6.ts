// K6: the menu of selected words. The icons row starts in the rows' icon column, keys end in one column, and the
// menu stays whole and in the window.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import { showTuckedSidebar } from "../helpers/settings";
import type { LookSurface } from "./types";

const menu = '[role="menu"][aria-label="Selection actions"]';
const rows = `${menu} [role="menuitem"]`;
const icons = `${menu} [role="group"] .icon-button`;

const writing = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ });

/** Selects "opening" in the seeded sentence, makes it bold and right-clicks it. */
async function openOnWords(page: Page) {
  await writing(page).evaluate((el: any) => el.editor.chain().focus().setTextSelection({ from: 5, to: 12 }).setBold().run());
  await writing(page).locator("strong").click({ button: "right" });
  await expect(page.locator(menu)).toBeVisible();
}

const checks: LookSurface["checks"] = [
  { kind: "rows", height: "row", items: [rows, `${menu} [role="group"]`] },
  { kind: "edge", side: "left", of: "box", items: [`${icons}:first-child svg`, `${menu} .context-menu-icon svg`] },
  { kind: "edge", side: "left", of: "box", items: [`${menu} .row-label`] },
  { kind: "edge", side: "right", of: "box", items: [`${menu} .popover-shortcut`] },
  { kind: "apart", items: [rows, icons, `${menu} .menu-rule`] },
  { kind: "inside", items: [menu, rows, `${menu} .row-label`, icons] },
];

const surfaces: LookSurface[] = [
  {
    name: "Selection context menu",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openOnWords(page);
      await expect(page.locator(`${icons}[aria-pressed="true"]`)).toHaveCount(1);
    },
    checks,
  },
  {
    // A fragment open in the writer cannot be moved to Fragments: the row is off.
    name: "Selection context menu with a row off",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openOnWords(page);
      await page.locator(rows).filter({ hasText: "Move to Fragments" }).click();
      await showTuckedSidebar(page);
      await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
      await page.locator(".fragment-library .fragment-item .fragment-title").first().click();
      await page.getByRole("button", { name: "Open in editor" }).click();
      await expect(writing(page)).toHaveText("opening");
      await writing(page).evaluate((el: any) => el.editor.chain().focus().selectAll().run());
      await writing(page).locator("strong").click({ button: "right" });
      await expect(page.locator(`${menu} [aria-disabled="true"]`)).toHaveCount(1);
    },
    checks,
  },
];

export default surfaces;
