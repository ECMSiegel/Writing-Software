import { expect, test, type Page } from "@playwright/test";

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function snapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function openSnapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: new RegExp(name) }).click();
}

// Types into the still-mounted editor from inside the restore's own save: the page's
// localStorage.setItem for the project blob runs while the restore awaits its save.
async function typeDuringNextProjectSave(page: Page, text: string) {
  await page.evaluate((typed) => {
    const original = Storage.prototype.setItem;
    let armed = true;
    Storage.prototype.setItem = function (key: string, value: string) {
      original.call(this, key, value);
      if (armed && key.startsWith("folio.preview.project.")) {
        armed = false;
        const el = document.querySelector<HTMLElement>('[aria-label="Writing editor"], .ProseMirror');
        el?.focus();
        document.execCommand("insertText", false, typed);
      }
    };
    (window as unknown as { __disarm: () => void }).__disarm = () => {
      armed = false;
    };
  }, text);
}

test("restoring a whole version is not overwritten by an old editor typing during the save", async ({ page }) => {
  await createProject(page, "Restore race version");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Original words");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await snapshot(page, "Keep original");
  await editor.fill("Changed words");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await openSnapshot(page, "Keep original");
  await typeDuringNextProjectSave(page, "ZZ");
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(page.getByText("Version restored")).toBeVisible();
  await expect(editor).toContainText("Original words");
  await expect(editor).not.toContainText("Changed");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Restore race version", exact: true }).click();
  await expect(editor).toContainText("Original words");
  await expect(editor).not.toContainText("Changed");
});

test("restoring a passage is not overwritten by an old editor typing during the save", async ({ page }) => {
  await createProject(page, "Restore race passage");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Opening\nOld passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await snapshot(page, "Keep old passage");
  await editor.fill("Opening\nNew passage\nClosing");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await openSnapshot(page, "Keep old passage");
  await typeDuringNextProjectSave(page, "ZZ");
  await page.locator(".preview-dialog").getByRole("button", { name: "Restore paragraph from snapshot" }).click();
  await expect(page.getByText("Restored with a checked safety snapshot")).toBeVisible();
  await expect(editor).toContainText("Old passage");
  await expect(editor).not.toContainText("New passage");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await page.getByRole("button", { name: "Restore race passage", exact: true }).click();
  await expect(editor).toContainText("Old passage");
  await expect(editor).not.toContainText("New passage");
});

test("a footnote inserted with the caret at the end of a block quotation stays inside the quote", async ({ page }) => {
  await createProject(page, "Quote footnote");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("> A quoted line");
  await expect(editor.locator("blockquote")).toContainText("A quoted line");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("blockquote [data-footnote-id], blockquote .footnote-ref, blockquote sup")).toHaveCount(1);
});
