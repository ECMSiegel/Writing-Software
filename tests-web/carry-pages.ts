import { readFileSync } from "node:fs";
import { type Browser, expect, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

// O9's steps through the page, for its spec and its look surfaces: nothing here reaches into a profile's storage
// but `clearAssets`.

export const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
export const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
export const dialog = (page: Page) => page.getByRole("dialog");
export const notice = (page: Page) => page.locator(".notice");

export async function profile(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const page = await (await browser.newContext({ baseURL, acceptDownloads: true })).newPage();
  // Loaded once while it holds nothing: "What's new" is then never shown over what is brought in.
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  return page;
}

export async function type(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+ArrowDown");
  await page.keyboard.press("End");
  await page.keyboard.type(text);
  await saved(page);
}

export async function snapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Snapshot name")).toHaveCount(0);
}

export async function exported(page: Page): Promise<Buffer> {
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  const file = await download;
  await expect(notice(page)).toContainText("A copy was handed to your browser.", { timeout: 25_000 });
  return readFileSync((await file.path())!);
}

export const projects = (page: Page) => page.getByRole("button", { name: "Projects", exact: true }).first().click();
/** From the Projects page, with a project that may or may not be open in a tab. */
export async function bring(page: Page, file: Buffer) {
  if (await editor(page).isVisible()) await projects(page);
  await page.locator("#import-project-json").setInputFiles({ name: "Tides.pwproject", mimeType: "application/zip", buffer: file });
}
export async function closeTab(page: Page, title = "Tides") {
  if (await editor(page).isVisible()) await projects(page);
  await page.getByRole("button", { name: `Close ${title}`, exact: true }).click();
}
export async function offered(page: Page) {
  await expect(dialog(page)).toBeVisible();
  return dialog(page).locator(".dialog-actions button").allInnerTexts();
}

/** A source with a PDF, typed into Research. */
export async function addPdf(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles(
    { name: "paper.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["A page."]])) });
  await source.locator("details.source-more").evaluate((el) => void ((el as HTMLDetailsElement).open = true));
  await expect(source.getByText("paper.pdf", { exact: true })).toBeVisible();
  await saved(page);
}

/** The browser loses its projects' files and keeps their writing. */
export const clearAssets = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done) => {
      const request = indexedDB.open("folio-web");
      request.onsuccess = () => done(request.result);
    });
    await new Promise((done) => {
      const t = db.transaction("assets", "readwrite");
      t.objectStore("assets").clear();
      t.oncomplete = done;
    });
    db.close();
  });

/** The browser loses a project's files and keeps its writing; then the project is opened again. */
export async function losePdf(page: Page, title = "Tides") {
  await clearAssets(page);
  await projects(page);
  await page.locator("[data-key]", { hasText: title }).first().click();
  await expect(editor(page)).toBeVisible();
}

/** What the browser says of its storage; `file` is how it answers when asked for its file system. */
export const answers = (page: Page, says: { used: number; persisted: boolean; quota?: number; file?: string }) =>
  page.addInitScript(({ used, persisted, quota = 100, file }) => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: {
        estimate: async () => ({ usage: used, quota }),
        persisted: async () => persisted,
        persist: async () => persisted,
        getDirectory: async () => {
          if (file) throw new DOMException("Refused", file);
        },
      },
    });
  }, says);
