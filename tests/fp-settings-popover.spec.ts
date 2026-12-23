import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";

// FP30: Settings is one wide popover, the same over the Projects page and over a project.

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const dialogOf = (page: Page) => page.getByRole("dialog", { name: "Settings" });

test("opening Settings over a project leaves the writing where it was", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await create(page, "Popover keeps place");
  await editor(page).click();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.insertText(`Paragraph ${i} of the manuscript, a line to scroll past.`);
    await page.keyboard.press("Enter");
  }
  await page.keyboard.insertText("MARK");
  // The element that scrolls the writing: the first ancestor of the editor that overflows.
  const scrollTop = (set?: number) => page.evaluate((set) => {
    let el: HTMLElement | null = document.querySelector(".ProseMirror");
    while (el && el.scrollHeight <= el.clientHeight + 1) el = el.parentElement;
    if (!el) return -1;
    if (set !== undefined) el.scrollTop = set;
    return Math.round(el.scrollTop);
  }, set);
  await scrollTop(300);
  const before = await scrollTop();
  expect(before).toBeGreaterThan(100);
  await openSettings(page);
  await expect(editor(page)).toBeAttached();
  await closeSettings(page);
  expect(await scrollTop()).toBe(before);
  await editor(page).focus();
  await page.keyboard.insertText("X");
  await expect(editor(page)).toContainText("MARKX");
});

test("the dialog is the same width over the Projects page and over a project, at 1280 and 900", async ({ page }) => {
  for (const width of [1280, 900]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.evaluate(() => { const kept = localStorage.getItem("folio.workspace.settings"); localStorage.clear(); if (kept) localStorage.setItem("folio.workspace.settings", kept); });
    await page.reload();
    await openSettings(page);
    const onProjects = (await dialogOf(page).boundingBox())!.width;
    await page.keyboard.press("Escape");
    await expect(dialogOf(page)).toHaveCount(0);
    await create(page, `Popover width ${width}`);
    await openSettings(page);
    const inProject = (await dialogOf(page).boundingBox())!.width;
    expect(inProject).toBe(onProjects);
    expect(inProject).toBeCloseTo(Math.min(920, width - 80), 0);
  }
});

test("Escape closes it and focus returns to the Settings button", async ({ page }) => {
  await create(page, "Popover focus");
  await openSettings(page);
  await page.keyboard.press("Escape");
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Settings", exact: true }).first()).toBeFocused();
});

test("the Settings row does not stay lit and the main pane is not replaced", async ({ page }) => {
  await create(page, "Popover row");
  await openSettings(page);
  await closeSettings(page);
  await expect(page.locator(".editor-viewport").first()).toBeVisible();
  await expect(page.locator(".project-settings")).toHaveCount(0);
});

test("the X stays in view while the settings scroll, and search still jumps to a row", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await create(page, "Popover scroll");
  const dialog = await openSettings(page, "Appearance");
  await dialog.locator(".tabs-panel:not([hidden])").first().evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const box = (await close.boundingBox())!;
  const frame = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(frame.y);
  expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
  expect(box.y + box.height).toBeLessThanOrEqual(600);
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("reveal");
  await expect(dialog.getByText("Reveal sidebar on hover").first()).toBeVisible();
});

test("pictures: Settings over the Projects page and over a project, light and dark, at three widths", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.evaluate(() => { const kept = localStorage.getItem("folio.workspace.settings"); localStorage.clear(); if (kept) localStorage.setItem("folio.workspace.settings", kept); });
  await page.reload();
  const shoot = async (where: string) => {
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: testInfo.outputPath(`fp30-${where}-${width}-${scheme}.png`) });
      }
    }
  };
  await openSettings(page, "Appearance");
  await shoot("projects");
  await closeSettings(page);
  await create(page, "Popover pictures");
  await openSettings(page, "Writing");
  await shoot("project");
  await closeSettings(page);
});
