import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// Guards the editor area: a second pane, typing, focus changes and closing the
// pane must never remount an editor. Helpers copied from split-view.spec.ts.

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Writing editor", exact: true }),
  ).toBeVisible();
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
const leftEditor = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor", exact: true });
const rightEditor = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor, right pane" });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("the left editor node survives a second pane, typing in it, a focus change and closing it", async ({
  page,
}) => {
  await page.goto("/");
  await createProject(page, "Editor area fixture");
  await addSection(page, "Two");
  await row(page, "Opening").click();
  await leftEditor(page).fill("Left words.");

  await page.evaluate(() => {
    document.querySelector(".split-panes")?.setAttribute("data-w0", "panes");
    document
      .querySelector('.split-pane[data-side="left"] .ProseMirror')
      ?.setAttribute("data-w0", "editor");
  });
  const tags = () =>
    page.evaluate(() => ({
      panes: document.querySelector(".split-panes")?.getAttribute("data-w0"),
      editor: document
        .querySelector('.split-pane[data-side="left"] .ProseMirror')
        ?.getAttribute("data-w0"),
    }));
  const kept = { panes: "panes", editor: "editor" };
  expect(await tags()).toEqual(kept);

  await row(page, "Two").hover();
  await page.getByRole("button", { name: "Open Two beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  expect(await tags()).toEqual(kept); // open

  await rightEditor(page).click();
  await page.keyboard.type("Right words here");
  await expect(rightEditor(page)).toContainText("Right words here");
  expect(await tags()).toEqual(kept); // typing in the right pane
  await expect(leftEditor(page)).toHaveText("Left words.");

  await leftEditor(page).click();
  expect(await tags()).toEqual(kept); // focus change
  await expect(leftEditor(page)).toHaveText("Left words.");

  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  expect(await tags()).toEqual(kept); // close

  // The editor's own undo stack survived all of it.
  await leftEditor(page).click();
  await leftEditor(page).press("ControlOrMeta+z");
  await expect(leftEditor(page)).toHaveText("");
});
