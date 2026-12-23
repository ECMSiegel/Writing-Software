import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// FP11: a project moved to the Trash keeps its "Moved to Recently deleted" notice and its Undo. The closing tab
// must not try a backup of a project that is being set aside (natively that backup fails and its
// error notice replaced the Undo). The preview's backup never fails, so the test watches the
// "backup made" event: a set-aside project must make none; an ordinarily closed one still does.

async function setUp(page: Page, title: string) {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "backup.folder": "/Backups", "backup.keep": 5 }) }));
    (window as unknown as { __madeBackups: number }).__madeBackups = 0;
    window.addEventListener("personal-word:backup-made", () => { (window as unknown as { __madeBackups: number }).__madeBackups += 1; });
  });
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Changed before trashing.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // An open-time backup may land first; count from after it.
  await page.waitForTimeout(1000);
  await page.evaluate(() => { (window as unknown as { __madeBackups: number }).__madeBackups = 0; });
}

const made = (page: Page) => page.evaluate(() => (window as unknown as { __madeBackups: number }).__madeBackups);

test("Move to Recently deleted keeps the notice and Undo, and makes no close backup", async ({ page }) => {
  await setUp(page, "Set aside notice");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  // Leaving the project can make the due backup; count only what trashing adds.
  await page.waitForTimeout(1000);
  await page.evaluate(() => { (window as unknown as { __madeBackups: number }).__madeBackups = 0; });
  const row = page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Set aside notice", exact: true }) });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await page.waitForTimeout(2000);
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  expect(await made(page)).toBe(0);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row).toHaveCount(1);
  await page.getByRole("button", { name: "Set aside notice", exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Changed before trashing.");
});

test("a tab closed the ordinary way is still backed up, with no error notice", async ({ page }) => {
  await setUp(page, "Closed ordinarily");
  await page.getByRole("button", { name: "Close Closed ordinarily" }).click();
  await expect.poll(() => made(page)).toBeGreaterThan(0);
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("a tab never opened, trashed and brought back with Undo, is still backed up when it closes", async ({ page }) => {
  // Launch "tabs": the reload restores both tabs and opens only the last project, so the first
  // tab's mark is never taken by a close. Opening it again must drop that mark.
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await setUp(page, "Never opened");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Opened last");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".project-tab")).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  // The preview keeps backups in memory, so after the reload "Opened last" makes one as it opens.
  await expect.poll(() => made(page)).toBe(1);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const row = page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Never opened", exact: true }) });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row).toHaveCount(1);
  await page.evaluate(() => { (window as unknown as { __madeBackups: number }).__madeBackups = 0; });
  await page.getByRole("button", { name: "Never opened", exact: true }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Changed before trashing.");
  // Opening it makes its first backup (none in memory since the reload); closing it makes the second.
  await expect.poll(() => made(page)).toBe(1);
  // Closed from the background, the tab is closed once (closing the current tab also runs its own close).
  await page.locator(".project-tab > button:first-child", { hasText: "Opened last" }).click();
  await expect(page.locator(".project-tab.active")).toContainText("Opened last");
  await page.getByRole("button", { name: "Close Never opened" }).click();
  await expect.poll(() => made(page)).toBe(2);
});

test("Recently deleted: a 560 px popover whose Restore and Delete now columns line up", async ({ page }, testInfo) => {
  for (const title of ["Gone one", "Gone two", "Gone three"]) {
    await create(page, title);
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByRole("button", { name: `Delete project ${title}` }).click();
  }
  await page.getByRole("button", { name: /Recently deleted \(3\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox())!.width).toBe(560);
  const lefts = async (name: string) =>
    dialog.getByRole("button", { name, exact: true }).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left)));
  const restore = await lefts("Restore");
  const now = await lefts("Delete now");
  expect(restore).toHaveLength(3);
  expect(new Set(restore).size).toBe(1);
  expect(new Set(now).size).toBe(1);
  const title = await dialog.locator("h2").evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return Math.round(r.getBoundingClientRect().left);
  });
  const firstName = await dialog.locator(".trash-item:not(.trash-head) .trash-name").first().evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return Math.round(r.getBoundingClientRect().left);
  });
  expect(firstName).toBe(title);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`recently-deleted-${scheme}.png`) });
  }
  await expect(dialog.getByText("Trash", { exact: false })).toHaveCount(0);
});

// FP44 FAIL 5: Delete now acted at once, and the rows slid up under the pointer. It now asks in the row first.
test("Recently deleted: Delete now asks in its row first; Cancel or Escape goes back without closing", async ({ page }) => {
  for (const title of ["Ask one", "Ask two"]) {
    await create(page, title);
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByRole("button", { name: `Delete project ${title}` }).click();
  }
  await page.getByRole("button", { name: /Recently deleted \(2\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  const rows = dialog.getByRole("listitem");
  await expect(rows).toHaveCount(2);
  const first = rows.first();
  const before = await first.getByRole("button", { name: "Delete now" }).boundingBox();
  await first.getByRole("button", { name: "Delete now" }).click();
  await expect(first).toContainText("to the Mac's Trash?");
  await expect(first.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  const confirm = first.getByRole("button", { name: "Delete", exact: true });
  // The question takes the same place: the button under the pointer does not move.
  expect(Math.round((await confirm.boundingBox())!.x)).toBe(Math.round(before!.x));
  await expect(rows).toHaveCount(2);
  await page.keyboard.press("Escape");
  // A double-click on Delete now asks; its second click does not answer (Delete is drawn where Delete now was).
  await first.getByRole("button", { name: "Delete now" }).dblclick();
  await expect(first.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(dialog).not.toContainText("only available in the Writing Software app");
  // macOS WebKit leaves focus on the page after the second click: Escape must still only cancel the question.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(first.getByRole("button", { name: "Delete now" })).toBeVisible();
  await first.getByRole("button", { name: "Delete now" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(first.getByRole("button", { name: "Delete now" })).toBeVisible();
  await first.getByRole("button", { name: "Delete now" }).click();
  await first.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Delete now" })).toHaveCount(2);
  await first.getByRole("button", { name: "Delete now" }).click();
  await first.getByRole("button", { name: "Delete", exact: true }).click();
  // The browser preview has no Mac Trash: the action runs and reports that.
  await expect(dialog).toContainText("The Mac's Trash is only available in the Writing Software app.");
});
