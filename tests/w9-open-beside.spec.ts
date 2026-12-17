import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// KB-9: when the only open section is the one shown, its "Open beside" button and menu item are disabled.
// With two panes open, every row's button is enabled again.

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
const beside = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title} beside`, exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("one open section: its Open beside button and menu item are disabled; the other row's button is enabled", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Open beside dim");
  await addSection(page, "Introduction");
  await addSection(page, "Methods");
  await row(page, "Introduction").click();
  await expect(beside(page, "Introduction")).toBeVisible();

  await expect(beside(page, "Introduction")).toBeDisabled();
  await expect(beside(page, "Methods")).toBeEnabled();

  await row(page, "Introduction").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Open beside", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
});

test("two panes open: every row's Open beside button is enabled again", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Open beside both");
  await addSection(page, "Introduction");
  await addSection(page, "Methods");
  await row(page, "Introduction").click();
  await row(page, "Methods").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);

  await expect(beside(page, "Introduction")).toBeEnabled();
  await expect(beside(page, "Methods")).toBeEnabled();
});

test("pictures: the open row with its Open beside button dimmed, Plain and Color, light and dark, four sizes, hover and keyboard focus", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await page.goto("/");
  await createProject(page, "Open beside shots");
  await addSection(page, "Introduction");
  await addSection(page, "Methods");
  await row(page, "Introduction").click();

  const introRow = row(page, "Introduction");
  for (const palette of ["Plain", "Color"] as const) {
    await page.setViewportSize({ width: 1240, height: 840 });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);

    for (const size of [
      { width: 2560, height: 1415 },
      { width: 1240, height: 840 },
      { width: 862, height: 682 },
      { width: 850, height: 600 },
    ]) {
      await page.setViewportSize(size);
      if (size.width < 1000) {
        // WS-17: under about 996 px the workspace fit tucks the sidebar (WS-1), and every resize tucks it again;
        // "Toggle sidebar" brings it back docked for the session (W3), so its rows can be hovered and tabbed to.
        // Tucked while a row has keyboard focus, it stays shown as an overlay (over the top bar's toggle): its own
        // pin button brings it back then.
        const shell = page.locator(".sidebar-shell");
        await expect(shell).toHaveClass(/is-tucked/);
        if (await shell.evaluate((el) => el.classList.contains("is-revealed")))
          await page.locator(".sidebar").getByRole("button", { name: "Pin sidebar", exact: true }).click();
        else await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
        await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
      }
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });

        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await introRow.hover();
        await expect(beside(page, "Introduction")).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(`kb9-${palette.toLowerCase()}-${size.width}x${size.height}-${scheme}-hover.png`),
        });

        await page.mouse.move(Math.floor(size.width * 0.75), Math.floor(size.height * 0.5));
        await page.getByRole("button", { name: "New section", exact: true }).focus();
        // KB-17: a section is one Tab stop, so Down (not Tab) goes from the heading's button to the row.
        for (let step = 0; step < 20; step++) {
          await page.keyboard.press("ArrowDown");
          const onIntro = await introRow.evaluate((el) => el === document.activeElement);
          if (onIntro) break;
        }
        await expect(introRow).toBeFocused();
        const focusVisible = await introRow.evaluate((el) => el.matches(":focus-visible"));
        expect(focusVisible).toBe(true);
        await expect(beside(page, "Introduction")).toBeVisible();
        await page.screenshot({
          path: testInfo.outputPath(`kb9-${palette.toLowerCase()}-${size.width}x${size.height}-${scheme}-focus.png`),
        });
      }
    }
  }
});
