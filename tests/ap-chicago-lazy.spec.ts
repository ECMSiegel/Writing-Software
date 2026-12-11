import { expect, test, type Page } from "@playwright/test";
import JSZip from "jszip";

// AP-22: a Chicago project never fetches the APA code. The page records every request while a Chicago project is
// opened, typed in, cited, read, listed (Bibliography page) and exported to Word; none of them names the engine, the
// worker or citeproc, and none of the script files that did load holds the engine's code (a static import would hide
// the engine inside a bigger file whose name says nothing). Switching the same project to APA then fetches it.

const APA_URL = /apaEngine|apaWorker|citeproc/;
// Present in the engine and the worker only (citeproc's bibliography call); a property name, so minifying keeps it.
const ENGINE_CODE = "makeBibliography";

async function create(page: Page, title: string, template: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function openResearch(page: Page) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
}

async function citeBook(page: Page, author: string, title: string, year: string) {
  await openResearch(page);
  const manual = page.getByRole("button", { name: "Enter manually" });
  if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
  await manual.click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill(author);
  await page.getByLabel("Year", { exact: true }).fill(year);
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

async function chooseStyle(page: Page, style: "APA 7" | "Chicago") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

const side = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });

test("a Chicago project never fetches the APA engine; switching to APA does", async ({ page }, testInfo) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  const matching = () => urls.filter((url) => APA_URL.test(url));

  await create(page, "Chicago stays light", "Chicago");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Tide pools matter.");
  await citeBook(page, "Tunde Okafor", "Coastal Methods", "2019");
  await expect(editor.locator("[data-footnote-id]")).toHaveText("1");
  await page.getByRole("button", { name: "Close research" }).click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" More typing after the note.");

  // Read, then the Bibliography page.
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const reader = page.locator(".manuscript-read");
  await expect(reader.getByRole("heading", { name: "Bibliography", exact: true })).toBeVisible();
  await expect(reader).toContainText("Okafor");
  await side(page).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bibliography", level: 1 })).toBeVisible();

  // Word export.
  await page.locator(".export-menu-button").click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Word (.docx)", exact: true }).click();
  // The citation check asks about the missing page number: carry on.
  await page.getByRole("dialog", { name: "Check citations before export" }).getByRole("button", { name: "Export anyway", exact: true }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const word = await (await JSZip.loadAsync(Buffer.concat(chunks))).file("word/document.xml")!.async("string");
  expect(word).toContain("Bibliography");
  expect(word).not.toContain("References");

  // The recording works (the app's own scripts are in it) and holds nothing of the APA engine, by name or by content.
  const scripts = urls.filter((url) => /\.js(\?|$)/.test(url));
  expect(scripts.length).toBeGreaterThan(0);
  testInfo.annotations.push({ type: "chicago-requests", description: `${urls.length} requests, ${scripts.length} scripts` });
  expect(matching()).toEqual([]);
  for (const url of scripts) {
    const body = await (await page.request.get(url)).text();
    expect(body.includes(ENGINE_CODE), `${url} holds the APA engine's code`).toBe(false);
  }

  // The same project switched to APA fetches the engine (in a worker, or on the main thread if the worker fails).
  await chooseStyle(page, "APA 7");
  await expect(page.getByRole("heading", { name: "References", level: 1 })).toBeVisible();
  await expect(page.locator(".bibliography-entries p, .bibliography-page > p").first()).toContainText("Okafor, T.", { timeout: 10000 });
  await expect.poll(matching).not.toEqual([]);
  testInfo.annotations.push({ type: "apa-requests", description: matching().join(" , ") });
  console.log("AP-22 APA requests after the switch:", matching().map((url) => url.replace(/^https?:\/\/[^/]+/, "")).join(" , "));
  expect(matching().length).toBeGreaterThanOrEqual(1);
});
