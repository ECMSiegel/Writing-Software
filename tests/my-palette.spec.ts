import { test, expect, type Page } from "@playwright/test";

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const options = (page: Page) => palette(page).getByRole("option");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });

test("the palette opens on the Projects page and lists the actions that work there", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await expect(options(page).filter({ hasText: "Switch light or dark" })).toHaveCount(1);
  // Actions that need an open project are not offered.
  await expect(options(page).filter({ hasText: "Take snapshot" })).toHaveCount(0);
  await expect(options(page).filter({ hasText: "Bold" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toHaveCount(0);
});

test("a formatting action runs from the palette", async ({ page }) => {
  await createProject(page, "Palette format");
  await editor(page).click();
  await page.keyboard.type("hello");
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("bold");
  await expect(options(page).first()).toContainText("Bold");
  await expect(options(page).first().locator(".command-palette-hint")).toHaveText("⌘B");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(editor(page).locator("strong")).toHaveText("hello");
});

test("a rebound formatting key runs the action and the palette shows it", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await createProject(page, "Palette rebind format");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("region", { name: "Shortcuts" }).getByRole("button", { name: "Format", exact: true }).click();
  const row = page.getByRole("region", { name: "Shortcuts" }).locator('[data-shortcut="strikethrough"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Alt+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌥⌘J");
  await page.keyboard.press("Escape"); // Settings is a dialog now: close it before using the page
  await page.getByRole("button", { name: "Manuscript", exact: true }).first().click();
  await editor(page).click();
  await page.keyboard.type("struck");
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Meta+Alt+j");
  await expect(editor(page).locator("s")).toHaveText("struck");
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("strikethrough");
  await expect(options(page).first().locator(".command-palette-hint")).toHaveText("⌥⌘J");
  await page.keyboard.press("Escape");
  // Bold keeps its own key and name.
  await expect(page.getByRole("button", { name: "Bold (⌘B)", exact: true })).toBeVisible();
});

test("editor actions that need the open writer appear and run from the palette", async ({ page }) => {
  await createProject(page, "Palette writer actions");
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("focus");
  await expect(options(page).filter({ hasText: "Focus mode" })).toHaveCount(1);
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("zoom");
  await expect(options(page).filter({ hasText: "Zoom in" })).toHaveCount(1);
  await expect(options(page).filter({ hasText: "Zoom out" })).toHaveCount(1);
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("focus mode");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page.locator("[data-focus-hidden]").first()).toBeAttached();
});

test("a key whose action is switched off is not swallowed", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  // New section needs an open project, so on the Projects page the key does nothing and is left alone.
  const prevented = await page.evaluate(() => {
    const e = new KeyboardEvent("keydown", { key: "n", metaKey: true, shiftKey: true, cancelable: true, bubbles: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(prevented).toBe(false);
});

test("Move to Fragments is offered in a section, never in a fragment, as on the toolbar", async ({ page }) => {
  await createProject(page, "Palette keep fragment");
  await editor(page).click();
  await page.keyboard.type("a line to keep");
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("move to");
  await expect(options(page).filter({ hasText: "Move to Fragments" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("new fragment");
  await page.keyboard.press("Enter");
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename fragment" })).toHaveText("Loose idea");
  await expect(page.getByRole("button", { name: "Move to Fragments" })).toHaveCount(0);
  await editor(page).click();
  await page.keyboard.type("a fragment line");
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("move to");
  await expect(options(page).filter({ hasText: "Move to Fragments" })).toHaveCount(0);
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("comment on");
  await expect(options(page).filter({ hasText: "Comment on selection" })).toHaveCount(1);
});

test("user-guide: the palette finds \"User guide\" by its word \"help\" and opens the guide's address", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("help");
  await expect(options(page).filter({ hasText: "User guide" })).toHaveCount(1);
  await options(page).filter({ hasText: "User guide" }).click();
  await expect(palette(page)).toHaveCount(0);
  const opened = await page.evaluate(() => (window as unknown as { __previewOpened: { kind: string; target?: string }[] }).__previewOpened);
  expect(opened).toContainEqual({ kind: "external", target: "https://github.com/ECMSiegel/Writing-Software/blob/main/docs/user-guide.md" });
});
