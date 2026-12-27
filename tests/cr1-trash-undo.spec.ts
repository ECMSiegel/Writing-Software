import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// CR1: the Undo of "Moved to Recently deleted" never outlives what it names. A project restored or erased in the window
// leaves the notice, and the notice goes with the last. And Replace in project says when it was refused.

const row = (page: Page, title: string) =>
  page.locator(".project-row").filter({ has: page.getByRole("button", { name: title, exact: true }) });
const notice = (page: Page) => page.locator(".notice");
const trash = (page: Page) => page.getByRole("dialog", { name: "Recently deleted" });
const trashRow = (page: Page, title: string) => trash(page).getByRole("listitem").filter({ hasText: title });

async function projects(page: Page, ...titles: string[]) {
  for (const title of titles) await create(page, title);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
}

async function inRecentlyDeleted(page: Page, work: () => Promise<void>) {
  await page.getByRole("button", { name: /^Recently deleted \(\d+\)$/ }).click();
  await expect(trash(page)).toBeVisible();
  await work();
  await page.keyboard.press("Escape");
  await expect(trash(page)).toHaveCount(0);
}
async function erase(page: Page, title: string) {
  // The preview has no Mac Trash to hand a project to: its stored copy is taken away first, as the hand-over would.
  await page.evaluate((name) => {
    for (const key of Object.keys(localStorage))
      if (key.startsWith("folio.preview.trash.project.") && JSON.parse(localStorage.getItem(key)!).title === name) localStorage.removeItem(key);
  }, title);
  await trashRow(page, title).getByRole("button", { name: "Delete now", exact: true }).click();
  await trashRow(page, title).getByRole("button", { name: "Delete", exact: true }).click();
  await expect(trashRow(page, title)).toHaveCount(0);
}
async function restore(page: Page, title: string) {
  await trashRow(page, title).getByRole("button", { name: "Restore", exact: true }).click();
  await expect(trashRow(page, title)).toHaveCount(0);
}

// The move has happened even when the list cannot be read again afterwards: its notice and Undo are still owed.
test("one project: the list cannot be read after the move, and Undo is still offered", async ({ page }) => {
  await projects(page, "Moved anyway", "Stays");
  // A stored project that cannot be parsed makes the preview's list fail, as a disk that does would in the app.
  await page.evaluate(() => localStorage.setItem("folio.preview.project.unreadable", "{"));
  await row(page, "Moved anyway").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(notice(page)).toContainText("Moved to Recently deleted");
  await page.evaluate(() => localStorage.removeItem("folio.preview.project.unreadable"));
  await notice(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row(page, "Moved anyway")).toHaveCount(1);
});

test("several projects: the Undo keeps only those still in Recently deleted, and goes with the last", async ({ page }) => {
  const titles = ["Alpha", "Bravo", "Charlie"];
  await projects(page, ...titles);
  const moveAll = async (chosen: string[]) => {
    for (const title of chosen) await row(page, title).locator(".outline-open").click({ modifiers: ["Meta"] });
    await row(page, chosen[0]).click({ button: "right" });
    await page.getByRole("menuitem", { name: `Move ${chosen.length} to Recently deleted`, exact: true }).click();
    await expect(notice(page)).toContainText(`Moved ${chosen.length} projects to Recently deleted`);
  };

  await moveAll(titles);
  await inRecentlyDeleted(page, () => erase(page, "Alpha"));
  await inRecentlyDeleted(page, () => restore(page, "Bravo"));
  await notice(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row(page, "Charlie")).toHaveCount(1);
  await expect(row(page, "Bravo")).toHaveCount(1);
  await expect(row(page, "Alpha")).toHaveCount(0);

  await moveAll(["Bravo", "Charlie"]);
  await inRecentlyDeleted(page, async () => {
    await restore(page, "Bravo");
    await erase(page, "Charlie");
  });
  await page.waitForTimeout(500);
  await expect(notice(page)).toHaveCount(0);
});

test("Replace in project says in its own window that edits are held and nothing was replaced", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __SAVE_GATE_TEST__: boolean }).__SAVE_GATE_TEST__ = true; });
  await create(page, "Held replace");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("alpha beta");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate(() => void window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "edit.replaceInProject" })));
  const dialog = page.getByRole("dialog", { name: "Replace in project" });
  await dialog.getByLabel("Find", { exact: true }).fill("alpha");
  await dialog.getByLabel("Replace with", { exact: true }).fill("gamma");
  await expect(dialog).toContainText("1 match in the project");
  await page.evaluate(async () => {
    const w = window as unknown as { __saveGate: { holdEdits(): Promise<(() => void) | null> }; release: (() => void) | null };
    w.release = await w.__saveGate.holdEdits();
  });
  // A held page takes no pointer; the press is already on its way when the hold comes.
  await dialog.getByRole("button", { name: "Replace all", exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(dialog.getByRole("status")).toHaveText("Your writing was being saved. Nothing was replaced; try again.");
  await expect(editor).toHaveText("alpha beta");
  await page.evaluate(() => (window as unknown as { release: () => void }).release());
});
