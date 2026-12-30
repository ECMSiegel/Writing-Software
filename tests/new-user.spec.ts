import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// What somebody who has never opened the app before gets: the owner's own toolbar and sidebar (30 Dec 2026).
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1600, height: 900 } });

const floating = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}").floating);

test("a new user's toolbar has Text colour and Spacing after Alignment, and no Indent, Headings or Comment view", async ({ page }) => {
  await create(page, "First");
  const bar = page.locator(".format-bar").first();
  const left = async (name: string) => (await bar.getByRole("button", { name, exact: true }).boundingBox())!.x;
  const [colour, spacing, list] = [await left("Text colour and highlight"), await left("Line and paragraph spacing"), await left("Lists")];
  expect(colour).toBeLessThan(spacing);
  expect(spacing).toBeLessThan(list);
  await expect(bar.getByRole("button", { name: /indent/i })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: /^(Headings|Outline|Comment view)/ })).toHaveCount(0);
});

test("a new user's sidebar floats, still after a reload, with every row but Contents", async ({ page }) => {
  await create(page, "First");
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  expect(await floating(page)).toBe(true);
  await page.getByRole("button", { name: /First/ }).first().click();
  const dialog = await openSettings(page, "Appearance");
  const ticks = await dialog.locator('[data-group="appearance:Sidebar"]').getByRole("checkbox")
    .evaluateAll((all) => all.map((box) => [box.closest("label")!.textContent, (box as HTMLInputElement).checked]));
  expect(ticks).toEqual([
    ["Reveal sidebar on hover", true], ["Floating sidebar and research", true], ["Show Contents", false], ["Show Fragments", true],
    ["Show Research", true], ["Show Comments", true], ["Show Snapshots & history", true],
  ]);
});

test("somebody who used the app before keeps the docked sidebar", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("folio.workspace.sidebar", '{"width":270,"pinned":true}'));
  await create(page, "Older");
  const dialog = await openSettings(page, "Appearance");
  await expect(dialog.getByRole("checkbox", { name: "Floating sidebar and research" })).not.toBeChecked();
});
