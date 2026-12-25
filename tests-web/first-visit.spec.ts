import JSZip from "jszip";
import { expect, type Page, test } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { bring, dialog, editor, exported, notice, projects, saved, type } from "./carry-pages";

// The code for copies and imports comes after the first screen (src/web/lateParts.ts). Whatever the line does then,
// the writing stays and that code is there once it has arrived. Set PW_BROWSER=webkit for the same cases in WebKit.

const LATE = /\/assets\/(docxImport|manuscript|pack|unpack|recoveryFile|jszip|markdownIt)[-.][^/]+\.js$/;
const NOT_HERE = "This part of Writing Software has not loaded -- check the connection, then reload the page";

async function word(): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    "<w:p><w:r><w:t>From Word.</w:t></w:r></w:p></w:body></w:document>");
  return zip.generateAsync({ type: "nodebuffer" });
}
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const give = (page: Page, name: string, mimeType: string, buffer: Buffer) =>
  page.locator("#import-writing-text").setInputFiles({ name, mimeType, buffer });
async function brought(page: Page, words: string) {
  await dialog(page).getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toHaveText(words);
}
/** Every use of the late code: a complete copy, that copy brought back, a Word file and a Markdown file. */
async function useAll(page: Page) {
  const copy = await exported(page);
  await bring(page, copy);
  await expect(dialog(page)).toContainText("You already have this.");
  await dialog(page).locator(".dialog-actions button").first().click();
  await give(page, "a.docx", DOCX, await word());
  await brought(page, "From Word.");
  await projects(page);
  await give(page, "b.md", "text/markdown", Buffer.from("Plain *words*."));
  await brought(page, "Plain words.");
}

test.describe("before the worker has its copy of the app", () => {
  test.use({ serviceWorkers: "block" });

  test("once the late code has arrived all of it works with no network", async ({ page, context }) => {
    await create(page, "Tides");
    await type(page, "alpha");
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await useAll(page);
  });

  test("a line that drops before it has arrived costs no writing, is told of in plain words, and a reload brings it", async ({ page }) => {
    await page.route(LATE, (route) => route.abort("connectionreset"));
    await create(page, "Tides");
    // What the first screen waited for: 2.67 MB when all of the code came with it.
    const bytes = await page.evaluate(() => performance.getEntriesByType("resource")
      .filter((r) => /\/assets\/[^/]+\.js$/.test(r.name)).reduce((n, r) => n + (r as PerformanceResourceTiming).decodedBodySize, 0));
    expect(bytes).toBeGreaterThan(1_000_000);
    expect(bytes).toBeLessThan(2_200_000);
    // Nobody asked for it yet, so nothing is said.
    await expect(page.getByText(/has not loaded|Reload/)).toHaveCount(0);
    await type(page, "alpha");
    await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
    await expect(notice(page).filter({ hasText: NOT_HERE })).toBeVisible({ timeout: 30_000 });
    await type(page, " beta");
    await projects(page);
    await give(page, "b.md", "text/markdown", Buffer.from("Plain words."));
    await expect(page.getByText(NOT_HERE).first()).toBeVisible();
    await page.unroute(LATE);
    await page.reload();
    await page.locator("[data-key]", { hasText: "Tides" }).first().click();
    await expect(editor(page)).toHaveText("alpha beta");
    await useAll(page);
  });
});

test("once the worker has its copy, a first use works with no network", async ({ page, context }) => {
  await create(page, "Tides");
  await type(page, "alpha");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60_000 });
  await context.setOffline(true);
  await page.reload();
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(editor(page)).toHaveText("alpha");
  await useAll(page);
  await saved(page);
});
