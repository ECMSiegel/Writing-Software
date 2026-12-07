import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// One Trash path: an open project with a fresh edit is saved first, never erased, closes its tab,
// and comes back with its last edit after Undo.

async function typeThenGoToProjects(page: Page, title: string, text: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type(text);
  // No wait for "Saved": the point is that trashing right away still keeps the edit.
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
}

const rowOf = (page: Page, title: string) =>
  page.locator(".project-row").filter({ has: page.getByRole("button", { name: title, exact: true }) });

async function undoAndReopen(page: Page, title: string, text: string) {
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(rowOf(page, title)).toHaveCount(1);
  await page.getByRole("button", { name: title, exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText(text);
}

test("Move to Recently deleted on an open project keeps its fresh edit through Undo", async ({ page }) => {
  await typeThenGoToProjects(page, "Trash open menu", "Edit made just before trashing.");
  await rowOf(page, "Trash open menu").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(rowOf(page, "Trash open menu")).toHaveCount(0);
  await expect(page.locator(".project-tab")).toHaveCount(0);
  // It is set aside, never erased: the preview keeps it under the trash keys.
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.trash.project.")).length)).toBe(1);
  await undoAndReopen(page, "Trash open menu", "Edit made just before trashing.");
});

test("the row's trash button does the same, with no confirm dialog", async ({ page }) => {
  await typeThenGoToProjects(page, "Trash open button", "Edit before the trash button.");
  await page.getByRole("button", { name: "Delete project Trash open button" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(rowOf(page, "Trash open button")).toHaveCount(0);
  await expect(page.locator(".project-tab")).toHaveCount(0);
  const items = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.trash") ?? "[]"));
  expect(items).toHaveLength(1);
  expect(Date.parse(items[0].deletedAt)).not.toBeNaN();
  await undoAndReopen(page, "Trash open button", "Edit before the trash button.");
});

test("the project menu has no Delete item", async ({ page }) => {
  await create(page, "Menu check");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await rowOf(page, "Menu check").click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete", exact: true })).toHaveCount(0);
});

// MY58e: Undo on a single-project Trash closes its notice, so a second click cannot run the restore again.
test("Undo of a single Trash closes its notice and brings the project back", async ({ page }) => {
  await create(page, "Trash undo notice");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
  await rowOf(page, "Trash undo notice").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(rowOf(page, "Trash undo notice")).toHaveCount(1);
});
