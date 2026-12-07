import { expect, test, type Page } from "@playwright/test";

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function makeSnapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

const storedProject = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  });

test("a version opens as pages in the main area, changes nothing, and restores with a safety snapshot", async ({ page }) => {
  await createProject(page, "Version pages");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First wording");
  await saved(page);
  await makeSnapshot(page, "Keep first");
  await editor.fill("Second wording");
  await saved(page);
  await makeSnapshot(page, "Keep second");
  await editor.fill("Third wording");
  await saved(page);

  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  // The sidebar lists no versions; the History panel does.
  await expect(page.locator(".sidebar").getByRole("button", { name: /Keep first/ })).toHaveCount(0);
  const before = (await storedProject(page)).revision;
  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();

  const pages = page.locator(".version-pages");
  await expect(pages).toBeVisible();
  await expect(page.locator(".preview-dialog")).toHaveCount(0);
  await expect(pages).toContainText("Keep first");
  await expect(pages.locator(".read-prose")).toContainText("First wording");
  await expect(pages.locator(".read-prose")).not.toContainText("Third wording");
  expect((await storedProject(page)).revision).toBe(before);

  await pages.getByRole("button", { name: "Back to the manuscript" }).click();
  await expect(pages).toHaveCount(0);
  await expect(editor).toContainText("Third wording");
  expect((await storedProject(page)).revision).toBe(before);

  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor).toContainText("First wording");
  await expect(pages).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before restoring/ }).first()).toBeVisible();
});

test("a version with a footnote shows its number and note", async ({ page }) => {
  await createProject(page, "Version footnote");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Claim text");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await saved(page);
  await makeSnapshot(page, "With note");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /With note/ }).click();
  const pages = page.locator(".version-pages");
  await expect(pages.locator(".read-prose sup").first()).toHaveText("1");
  await expect(pages.getByRole("heading", { name: "Notes" })).toBeVisible();
});

/** Two snapshots with different text, History open, the first one shown as pages. */
async function versionOpen(page: Page, title: string) {
  await createProject(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First wording");
  await saved(page);
  await makeSnapshot(page, "Keep first");
  await editor.fill("Third wording");
  await saved(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
  await expect(page.locator(".version-pages")).toBeVisible();
  return editor;
}

/** True when a mouse at the button's centre would land on the button. */
const onTop = (page: Page, name: string) =>
  page.locator(".version-pages").getByRole("button", { name }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && el.contains(hit);
  });

for (const width of [900, 1280, 1600]) {
  test(`at ${width} px Back and Restore can be clicked with the mouse`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const editor = await versionOpen(page, `Reach ${width}`);
    const pages = page.locator(".version-pages");
    // Where the History panel lies over the main area, closing it keeps the version on screen.
    if (!(await onTop(page, "Restore this version"))) {
      await page.getByRole("button", { name: "Close versions" }).click();
      await expect(page.locator(".versions")).toHaveCount(0);
      await expect(pages).toBeVisible();
    }
    expect(await onTop(page, "Back to the manuscript"), "Back is on top").toBe(true);
    expect(await onTop(page, "Restore this version"), "Restore is on top").toBe(true);
    await pages.getByRole("button", { name: "Restore this version" }).click();
    await expect(editor).toContainText("First wording");
    await expect(pages).toHaveCount(0);
    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    await expect(page.locator(".versions").getByRole("button", { name: /Before restoring Keep first/ })).toBeVisible();
  });
}

test("two versions with the same name each show their own date", async ({ page }) => {
  await createProject(page, "Same names");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Older wording");
  await saved(page);
  await makeSnapshot(page, "Same name");
  await page.waitForTimeout(1_100); // dates show seconds: keep the two apart
  await editor.fill("Newer wording");
  await saved(page);
  await makeSnapshot(page, "Same name");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  const rows = page.locator(".versions .version-item").filter({ hasText: "Same name" });
  await expect(rows).toHaveCount(2);
  const dates = await rows.locator("small").allTextContents();
  expect(dates[0]).not.toBe(dates[1]);
  for (const i of [0, 1]) {
    await rows.nth(i).click();
    await expect(page.locator(".version-pages-bar small")).toHaveText(dates[i]);
  }
});

test("any sidebar navigation leaves the version page", async ({ page }) => {
  const editor = await versionOpen(page, "Leave by sidebar");
  const pages = page.locator(".version-pages");
  const reopen = async () => {
    await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
    await page.locator(".versions").getByRole("button", { name: /Keep first/ }).click();
    await expect(pages).toBeVisible();
  };
  // The section already open: nothing about the selection changes, yet the version goes.
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Opening/ }).click();
  await expect(pages).toHaveCount(0);
  await expect(editor).toContainText("Third wording");

  await reopen();
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  await expect(pages).toHaveCount(0);
  await expect(page.locator(".manuscript-read")).toContainText("Third wording");

  await reopen();
  await page.getByRole("button", { name: "Comments", exact: true }).click();
  await expect(pages).toHaveCount(0);
});

// SHOTS: a version open at 900 (History closed, as there it covers the bar) and 1280 (History open).
for (const scheme of ["light", "dark"] as const) {
  test(`shots: a version open with Restore in view (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [900, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await versionOpen(page, `Shot ${width} ${scheme}`);
      if (width === 900) await page.getByRole("button", { name: "Close versions" }).click();
      await expect(page.locator(".version-pages").getByRole("button", { name: "Restore this version" })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`version-${width}-${scheme}.png`) });
    }
  });
}
