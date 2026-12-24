// K1: Insert and Lists are each one 28 px icon button with a menu. Every row is 32 px high,
// every row keeps its 16 px icon column so labels share one left edge, and ticks stand in one line.
import { expect, type Page } from "@playwright/test";
import { create } from "../pages-helpers";
import type { LookSurface } from "./types";

const insertTrigger = 'button[aria-label="Insert"]';
const listsTrigger = 'button[aria-label="Lists"]';
const insertMenu = '[role="menu"][aria-label="Insert"]';
const listsMenu = '[role="menu"][aria-label="Lists"]';

async function openProject(page: Page) {
  await create(page, "Look");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("A sentence for the menus.");
  return editor;
}

/** Ensures the trigger is visible (opens More when the viewport folds Insert/Lists into it). */
async function revealTrigger(page: Page, triggerSelector: string) {
  const trigger = page.locator(triggerSelector);
  if (await trigger.isVisible()) return trigger;
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  await more.click();
  await expect(page.getByRole("dialog", { name: "More formatting" })).toBeVisible();
  await expect(trigger).toBeVisible();
  return trigger;
}

const surfaces: LookSurface[] = [
  {
    name: "Toolbar Insert and Lists menus",
    async open(page) {
      await openProject(page);
      await revealTrigger(page, insertTrigger);
      await expect(page.locator(listsTrigger)).toBeVisible();
    },
    checks: [
      { kind: "rows", height: "control", items: [insertTrigger, listsTrigger] },
      { kind: "apart", items: [insertTrigger, listsTrigger] },
      { kind: "inside", items: [insertTrigger, listsTrigger] },
    ],
  },
  {
    name: "Toolbar Insert menu open",
    async open(page) {
      await openProject(page);
      const trigger = await revealTrigger(page, insertTrigger);
      await trigger.click();
      await expect(page.locator(insertMenu)).toBeVisible();
    },
    checks: [
      { kind: "rows", height: "row", items: [`${insertMenu} [role="menuitem"]`] },
      { kind: "edge", side: "left", of: "ink", items: [`${insertMenu} .context-menu-icon svg`] },
      { kind: "edge", side: "left", of: "ink", items: [`${insertMenu} .row-label`] },
      { kind: "apart", items: [`${insertMenu} [role="menuitem"]`] },
      { kind: "inside", items: [insertMenu, `${insertMenu} .context-menu-icon svg`, `${insertMenu} .row-label`] },
    ],
  },
  {
    name: "Toolbar Lists menu open",
    async open(page) {
      await openProject(page);
      // Put the caret inside both a block quote and a bullet list so two ticks are drawn at once.
      const lists1 = await revealTrigger(page, listsTrigger);
      await lists1.click();
      await page.getByRole("menuitemradio", { name: "Block quote", exact: true }).click();
      const lists2 = await revealTrigger(page, listsTrigger);
      await lists2.click();
      await page.getByRole("menuitemradio", { name: "Bullet list", exact: true }).click();
      const lists3 = await revealTrigger(page, listsTrigger);
      await lists3.click();
      await expect(page.locator(listsMenu)).toBeVisible();
      await expect(page.locator(`${listsMenu} .dropdown-check svg`)).toHaveCount(2);
    },
    checks: [
      { kind: "rows", height: "row", items: [`${listsMenu} [role="menuitemradio"]`] },
      { kind: "edge", side: "left", of: "ink", items: [`${listsMenu} .context-menu-icon svg`] },
      { kind: "edge", side: "left", of: "ink", items: [`${listsMenu} .row-label`] },
      { kind: "edge", side: "left", of: "ink", items: [`${listsMenu} .dropdown-check svg`] },
      { kind: "apart", items: [`${listsMenu} [role="menuitemradio"]`] },
      { kind: "inside", items: [listsMenu, `${listsMenu} .context-menu-icon svg`, `${listsMenu} .row-label`, `${listsMenu} .dropdown-check svg`] },
    ],
  },
];

export default surfaces;
