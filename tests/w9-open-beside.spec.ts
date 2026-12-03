import { test, expect, type Page } from "@playwright/test";

// W9 B4: Open beside replaces the pane last used once three panes are open. With two
// open it adds a third (MY59); with no split open the behaviour is unchanged
// (beside the active entry). test/split.test.ts covers the state
// machine; this spec covers what a user sees in both panes.

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Writing editor", exact: true }),
  ).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

const paneTitle = (page: Page, side: string) =>
  page.locator(`.split-pane[data-side="${side}"] .split-pane-title`);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
});

test("open beside adds a third pane, then replaces the pane last used (W9 B4, MY59)", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto("/");
  await createProject(page, "Beside last used fixture");
  await addSection(page, "One");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await addSection(page, "Four");

  // Open a split: One on the left, Two beside it, right pane focused.
  await row(page, "One").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(paneTitle(page, "right")).toHaveText("Two");

  // With two panes open, Open beside adds a third on the right (MY59): nothing is replaced.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await row(page, "Three").hover();
  await page.getByRole("button", { name: "Open Three beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(paneTitle(page, "left")).toHaveText("One");
  await expect(paneTitle(page, "middle")).toHaveText("Two");
  await expect(paneTitle(page, "right")).toHaveText("Three");
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");

  // With three open the pane last used is replaced and the others keep their entries.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await row(page, "Four").hover();
  await page.getByRole("button", { name: "Open Four beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(paneTitle(page, "left")).toHaveText("Four");
  await expect(paneTitle(page, "middle")).toHaveText("Two");
  await expect(paneTitle(page, "right")).toHaveText("Three");
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Four");

  // The same from the right pane: it is replaced, the others keep theirs.
  await page.getByRole("textbox", { name: "Writing editor, right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
  await row(page, "One").hover();
  await page.getByRole("button", { name: "Open One beside" }).click();
  await expect(paneTitle(page, "right")).toHaveText("One");
  await expect(paneTitle(page, "left")).toHaveText("Four");
  await expect(paneTitle(page, "middle")).toHaveText("Two");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("One");

  // A target already shown in another pane never swaps panes: focus moves.
  await row(page, "Four").hover();
  await page.getByRole("button", { name: "Open Four beside" }).click();
  await expect(paneTitle(page, "left")).toHaveText("Four");
  await expect(paneTitle(page, "right")).toHaveText("One");
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Four");

  // Close two panes: one is left, and with no split open the old rule holds: the entry
  // opens beside the active one and the right pane takes focus.
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await row(page, "Two").hover();
  await page.getByRole("button", { name: "Open Two beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(paneTitle(page, "left")).toHaveText("Four");
  await expect(paneTitle(page, "right")).toHaveText("Two");
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
});
