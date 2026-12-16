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

async function previewSnapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: new RegExp(name) }).click();
}

test("word comparison labels changes, navigates them, and restores a changed rich-text paragraph safely", async ({ page }) => {
  await createProject(page, "Revision comparison");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening\nOld passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Before paragraph change");
  await editor.fill("Opening\nNew passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await previewSnapshot(page, "Before paragraph change");

  const dialog = page.locator(".version-pages");
  await expect(dialog.locator("del")).toContainText("Old");
  await expect(dialog.locator("ins")).toContainText("New");
  await expect(dialog.getByRole("button", { name: "Previous change" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Next change" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Restore paragraph from snapshot" })).toHaveCount(1);
  await dialog.screenshot({ path: "node_modules/.cache/personal-word-beta/e3/diff-light.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await dialog.screenshot({ path: "node_modules/.cache/personal-word-beta/e3/diff-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await dialog.getByRole("button", { name: "Restore paragraph from snapshot" }).click();
  await expect(editor).toContainText("Opening");
  await expect(editor).toContainText("Old passage");
  await expect(editor).toContainText("Closing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

  await previewSnapshot(page, "Before restoring passage");
  const safety = page.locator(".version-pages");
  await expect(safety.locator("del")).toContainText("New");
  await expect(safety.locator("ins")).toContainText("Old");
});

test("does not offer a guessed paragraph restore when inserted and edited blocks are ambiguous", async ({ page }) => {
  await createProject(page, "Ambiguous passage alignment");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening\nOld passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Before insertion");
  await editor.fill("Opening\nInserted paragraph\nEdited passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await previewSnapshot(page, "Before insertion");

  const dialog = page.locator(".version-pages");
  await expect(dialog.locator("ins").filter({ hasText: "Inserted paragraph" })).toBeVisible();
  await expect(dialog.locator("del").filter({ hasText: "Old passage" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Restore paragraph from snapshot" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Restore this section" })).toBeVisible();
});

test("oversized comparisons offer a bounded, cancellable selected-passage view", async ({ page }) => {
  await createProject(page, "Oversized revision comparison");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(Array.from({ length: 401 }, (_, index) => `Paragraph ${index + 1}`).join("\n\n"));
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Large snapshot");
  await previewSnapshot(page, "Large snapshot");
  const dialog = page.locator(".version-pages");
  await expect(dialog.getByText(/too many paragraphs/i)).toBeVisible();
  await dialog.getByRole("button", { name: "Compare selected passage" }).click();
  await dialog.getByRole("button", { name: "Use these passages" }).click();
  await expect(dialog.getByLabel("Snapshot passage", { exact: true })).toHaveAttribute("readonly", "");
  await expect(dialog.getByLabel("Current passage", { exact: true })).toHaveAttribute("readonly", "");
  await expect(dialog.getByLabel("Snapshot passage", { exact: true })).toHaveValue("Paragraph 1");
  await dialog.getByRole("button", { name: "Compare selected passage" }).click();
  await expect(dialog.locator(".revision-selected-result").getByRole("status")).toContainText("No changes");
  await expect(dialog.getByRole("button", { name: "Restore paragraph from snapshot" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByRole("button", { name: "Compare selected passage" })).toBeVisible();
});

test("refuses a corrupted safety snapshot and keeps current prose unchanged", async ({ page }) => {
  await page.addInitScript(() => {
    const nativeSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      nativeSet.call(this, key, value);
      if (key.startsWith("folio.preview.snapshots.") && (window as any).__corruptNextSafetySnapshot) {
        (window as any).__corruptNextSafetySnapshot = false;
        const versions = JSON.parse(value);
        versions[0].project.title = "Corrupted safety copy";
        nativeSet.call(this, key, JSON.stringify(versions));
      }
    };
  });
  await createProject(page, "Safety snapshot rejection");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Old saved prose");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Before safety restore");
  await editor.fill("Current prose must stay");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await previewSnapshot(page, "Before safety restore");
  await page.evaluate(() => { (window as any).__corruptNextSafetySnapshot = true; });
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).click();
  await expect(page.getByRole("alert")).toContainText(/safety snapshot/i);
  await page.getByRole("button", { name: "Back to the manuscript" }).click();
  await expect(editor).toContainText("Current prose must stay");
});

test("snapshot page: the restore-section button, its help text and the compare control share one left text edge", async ({ page }) => {
  await createProject(page, "Snapshot page spacing");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening\nOld passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Before spacing check");
  await editor.fill("Opening\nNew passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await previewSnapshot(page, "Before spacing check");

  const dialog = page.locator(".version-pages");
  const textLeft = (selector: string) => dialog.locator(selector).first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  const help = await page.locator(".version-pages > .panel-help").evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().left;
  });
  const edges = {
    "compare label": await textLeft(".revision-comparison > label"),
    "change control button": await textLeft(".revision-change-controls > button"),
    "column heading": await textLeft(".revision-columns section h3"),
    "column paragraph": await textLeft(".revision-columns .revision-block p"),
    "paragraph restore button": await textLeft(".revision-columns .revision-block button"),
    "restore section button": await textLeft(".revision-comparison > button:last-of-type"),
  };
  for (const [name, left] of Object.entries(edges)) {
    expect(Math.abs(left - help), `${name} text vs help text`).toBeLessThan(0.5);
  }
});

// HS-3: "No changes" shows once; a removed section reads "was removed" once and its old text is shown.
test("two identical states show 'No changes' exactly once", async ({ page }) => {
  await createProject(page, "No changes once");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Same words");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Same state");
  await previewSnapshot(page, "Same state");
  const dialog = page.locator(".version-pages");
  await expect(dialog.getByText(/^No changes\.?$/)).toHaveCount(1);
});

test("a section deleted after the snapshot shows its old text and one 'was removed' wording", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Removed section comparison");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Scratch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const row = page.locator('[data-group="manuscript"] .entry-main').filter({ hasText: "Scratch" }).first();
  await expect(row).toBeVisible();
  await row.click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Scratch words that were deleted");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "With scratch");
  const box = (await row.boundingBox())!;
  await page.mouse.click(box.x + 20, box.y + box.height / 2, { button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await previewSnapshot(page, "With scratch");
  const dialog = page.locator(".version-pages");
  await dialog.getByRole("button", { name: /Compare section/ }).click();
  await page.getByRole("option", { name: /^Scratch -- removed$/ }).click();
  await expect(dialog.getByRole("region", { name: "Snapshot version" })).toContainText("Scratch words that were deleted");
  await expect(dialog.getByText(/was removed/)).toHaveCount(1);
  await expect(dialog.getByText(/has been removed/)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("hs3-removed-light.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: test.info().outputPath("hs3-removed-dark.png") });
});

test("pictures: comparison of an unchanged section, 2560 x 1415, light and dark", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Unchanged comparison picture");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Same words");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Same state");
  await previewSnapshot(page, "Same state");
  await expect(page.locator(".version-pages").getByText(/^No changes\.?$/)).toHaveCount(1);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: test.info().outputPath(`hs3-unchanged-${scheme}.png`) });
  }
});
