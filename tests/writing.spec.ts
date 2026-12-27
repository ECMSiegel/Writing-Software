import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";
test("writer journey: project, rapid edits, sections, fragments, snapshots, restore, reload", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await create(page, "The shape of a place");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("The first paragraph belongs here.");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("A second place");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("An ending can become a beginning.");
  await page
    .getByRole("button", { name: "Opening", exact: false })
    .first()
    .click();
  await expect(editor).toContainText("The first paragraph belongs here.");
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await expect(editor).not.toContainText("The first paragraph belongs here.");
  await page
    .locator('.sidebar [data-group="fragments"] .entry-main')
    .filter({ hasText: /^The first paragraph belongs here\./ })
    .click();
  await expect(editor).toContainText("The first paragraph belongs here.");
  // Put the text back by hand so the snapshot holds it
  await page.locator('.sidebar [data-group="manuscript"] .entry-main').first().click();
  await editor.fill("The first paragraph belongs here.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Before workshop");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editor.fill("A completely different opening.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(editor).toContainText("A completely different opening.");
  await page.locator(".sidebar .entry-main").filter({ hasText: "A second place" }).focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.locator('[data-group="manuscript"] .entry-main > span').first()).toHaveText("A second place");
  await page
    .getByRole("button", { name: "Snapshots & history", exact: true })
    .click();
  await page
    .locator(".versions")
    .getByRole("button", { name: /Before workshop/ })
    .click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor).toContainText("The first paragraph belongs here.");
  await page.getByRole("button", { name: "Rename section" }).click();
  await page.getByLabel("Title", { exact: true }).fill("The return");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(
    "The return",
  );
  expect(errors).toEqual([]);
});

test("five thousand words survive rapid section changes and drag reordering", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await create(page, "Long essay");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const prose = Array.from(
    { length: 500 },
    (_, i) => `Paragraph ${i} keeps ten words in this long essay draft.`,
  ).join("\n\n");
  await editor.fill(prose);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Ending");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("The last words remain.");
  for (let i = 0; i < 4; i++) {
    await page.locator(".entry-main").filter({ hasText: "Opening" }).click();
    await expect(editor).toContainText("Paragraph 499");
    await page.locator(".entry-main").filter({ hasText: "Ending" }).click();
    await expect(editor).toContainText("The last words remain.");
  }
  await page
    .locator(".entry-row")
    .nth(1)
    .dragTo(page.locator(".entry-row").nth(0));
  await expect(page.locator(".entry-main").first()).toContainText("Ending");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(editor).toContainText("The last words remain.");
  await page.locator(".entry-main").filter({ hasText: "Opening" }).click();
  await expect(editor).toContainText("Paragraph 499");
  await expect(page.locator(".pane-footer")).toContainText(
    "5,000 words",
  );
});
