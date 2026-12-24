import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { create } from "./pages-helpers";

// O9 on the browser preview (our test home): a complete file is only ever kept as a second project there, and a
// failed import takes back what it wrote. The web version's cases are in tests-web/carry.spec.ts.

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const dialog = (page: Page) => page.getByRole("dialog");
const projects = (page: Page) => page.getByRole("button", { name: "Projects", exact: true }).first().click();

async function type(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.type(text);
  await saved(page);
}

async function exported(page: Page): Promise<Buffer> {
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  const file = await download;
  await expect(page.locator(".notice")).toContainText("A copy was handed to your browser.");
  return readFileSync((await file.path())!);
}

async function bring(page: Page, file: Buffer) {
  if (await editor(page).isVisible()) await projects(page);
  await page.locator("#import-project-json").setInputFiles({ name: "Tides.pwproject", mimeType: "application/zip", buffer: file });
}

/** "Tides" with a PDF among its sources and a named version that says "Words.". */
async function tides(page: Page) {
  await create(page, "Tides");
  await type(page, "Words.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles(
    { name: "paper.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 paper") });
  await source.locator("details.source-more").evaluate((el) => void ((el as HTMLDetailsElement).open = true));
  await expect(source.getByText("paper.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("First draft");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Snapshot name")).toHaveCount(0);
  await type(page, " More.");
}

/** Everything the preview holds: its keys, and the key of every stored file. */
const held = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const request = indexedDB.open("personal-word-browser-assets");
      request.onsuccess = () => done(request.result);
    });
    const files: string[] = await new Promise((done) => {
      const request = db.transaction("assets").objectStore("assets").getAllKeys();
      request.onsuccess = () => done(request.result.map(String));
    });
    db.close();
    const keys = Object.keys(localStorage).filter((k) => /^folio\.preview\.(project|snapshots|history)\./.test(k)).sort();
    return { files: files.sort(), stored: keys.map((k) => [k, localStorage.getItem(k)]) };
  });

/** The preview's project row cannot be written, as when its storage is full. */
const fillStorage = (page: Page) =>
  page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("folio.preview.project.")) throw new DOMException("full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });

/** Another tab erases the project: what is stored of it goes, its journal stays. */
const eraseStored = (page: Page) =>
  page.evaluate(() => {
    for (const key of Object.keys(localStorage))
      if (/^folio\.preview\.(project|snapshots|history)\./.test(key)) localStorage.removeItem(key);
  });

async function elsewhere(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const page = await (await browser.newContext({ baseURL, acceptDownloads: true })).newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  return page;
}

test("a file that would be newer is offered as a second copy only, and its versions restore", async ({ page, browser, baseURL }) => {
  await tides(page);
  const first = await exported(page);
  const other = await elsewhere(browser, baseURL);
  await bring(other, first);
  await expect(editor(other)).toHaveText("Words. More.");
  await type(other, " There.");
  const second = await exported(other);

  // The web version would offer Replace here: nothing changed since the file was made from this.
  await page.reload();
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await projects(page);
  await page.getByRole("button", { name: "Close Tides", exact: true }).click();
  await bring(page, second);
  await expect(dialog(page)).toContainText("This file and what is here differ.");
  expect(await dialog(page).locator(".dialog-actions button").allInnerTexts()).toEqual(["Cancel", "Keep both"]);
  await dialog(page).getByRole("button", { name: "Keep both" }).click();
  await expect(editor(page)).toHaveText("Words. More. There.");
  await expect(page.getByRole("button", { name: "Tides copy", exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /First draft/ }).first().click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor(page)).toHaveText("Words.");
  await saved(page);
});

test("a failed import takes back what it wrote and leaves what was here", async ({ page, browser, baseURL }) => {
  await tides(page);
  const file = await exported(page);
  await type(page, " Later.");
  await page.reload();
  const before = await held(page);
  expect(before.files).toHaveLength(1);
  await fillStorage(page);
  await bring(page, file);
  await dialog(page).getByRole("button", { name: "Keep both" }).click();
  await expect(dialog(page).locator(".dialog-result")).toContainText("Nothing was imported.");
  expect(await held(page)).toEqual(before);
  await page.reload();
  expect(await held(page)).toEqual(before);
  await expect(page.locator("[data-key]", { hasText: "Tides copy" })).toHaveCount(0);

  const other = await elsewhere(browser, baseURL);
  await fillStorage(other);
  await bring(other, file);
  await expect(other.locator(".notice")).toContainText("Nothing was imported.");
  expect(await held(other)).toEqual({ files: [], stored: [] });
});

test("a zip that is not a complete project is refused in plain words and nothing is opened", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-project-json").setInputFiles({ name: "x.pwproject", mimeType: "application/zip", buffer: Buffer.from("PK nothing") });
  await expect(page.locator(".notice")).toContainText("This is not a Writing Software project file.");
  await expect(page.locator("[data-key]")).toHaveCount(0);
});

test("a project that is no longer stored and whose journal holds all of it opens with its words", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await create(page, "Tides");
  await type(page, "Opening.");
  await fillStorage(page);
  await editor(page).fill("Words nobody saved.");
  await expect(page.locator(".save-status")).not.toHaveText("Saved");
  await eraseStored(page);
  await page.reload();
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(editor(page)).toHaveText("Words nobody saved.");
  await expect(page.locator(".notice")).toContainText("Opened a local recovery copy.");
});

test("the words left by a project that is no longer stored can be taken from the Projects page", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await create(page, "Tides");
  await type(page, "Opening.");
  await page.locator('.sidebar-group[data-group="manuscript"] .group-heading').hover();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await saved(page);
  // Its saves are refused from here, so the new words stay in the journal; then another tab erases the project.
  await fillStorage(page);
  await editor(page).fill("Words nobody saved.");
  await expect(page.locator(".save-status")).not.toHaveText("Saved");
  await eraseStored(page);
  await page.reload();
  const attention = page.getByRole("region", { name: "Needs attention" });
  await expect(attention).toContainText("“Tides” is not among your projects.");
  await expect(page.locator("[data-key]", { hasText: "Tides" })).toHaveCount(0);
  const download = page.waitForEvent("download");
  await attention.getByRole("button", { name: "Export" }).click();
  expect(readFileSync((await (await download).path())!, "utf8")).toContain("Words nobody saved.");
  // It can be put away as any other row can, both copies kept first.
  await attention.getByRole("button", { name: "Set aside journal" }).click();
  await expect(attention).toHaveCount(0);
});
