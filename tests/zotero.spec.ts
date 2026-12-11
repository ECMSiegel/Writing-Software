import { expect, test, type Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";

async function start(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

test("BibTeX file import displays 'Import sources' and loads sources cleanly", async ({ page }) => {
  await start(page, "BibTeX Import Test");

  const sampleBibPath = path.resolve(process.cwd(), "tests/fixtures/sample.bib");
  const sampleBibContent = fs.readFileSync(sampleBibPath, "utf-8");

  const fileInput = page.getByLabel(/Zotero CSL JSON file/);
  await fileInput.setInputFiles({
    name: "sample.bib",
    mimeType: "text/x-bibtex",
    buffer: Buffer.from(sampleBibContent),
  });

  // Verify modal title is "Import sources" (NOT "Import Zotero sources")
  await expect(page.getByRole("dialog", { name: "Import sources" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Import Zotero sources" })).not.toBeVisible();

  // Verify review text shows 5 sources to add
  await expect(page.getByText("5 sources to add")).toBeVisible();

  // Add all sources
  await page.getByRole("button", { name: "Add sources", exact: true }).click();

  // Verify modal closes and 5 sources appear in list
  await expect(page.locator(".source-item")).toHaveCount(5);
  await expect(page.locator(".source-item").filter({ hasText: "The TeXbook" })).toBeVisible();
  await expect(page.locator(".source-item").filter({ hasText: "A Mathematical Theory of Communication" })).toBeVisible();
});

test("Zotero refresh in the browser preview says it is desktop-only and never contacts Zotero", async ({ page }) => {
  const zoteroRequests: string[] = [];
  // Strictly offline: any request to the local Zotero address is recorded, then answered with an error.
  await page.route("http://127.0.0.1:23119/**", async (route) => {
    zoteroRequests.push(route.request().url());
    await route.abort();
  });

  await start(page, "Zotero Browser Preview");

  const statusEl = page.locator(".zotero-status");
  await expect(statusEl).toHaveText("Zotero refresh: disabled");

  await page.getByRole("button", { name: "Connect local Zotero" }).click();
  await expect(statusEl).toHaveText("Local Zotero refresh enabled -- not yet contacted.");

  await page.getByRole("button", { name: "Refresh from Zotero" }).click();
  await expect(statusEl).toHaveText("Zotero refresh works in the desktop app only.");
  await expect(page.getByRole("dialog", { name: "Import Zotero sources" })).toHaveCount(0);
  await expect(page.locator(".source-item")).toHaveCount(0);
  expect(zoteroRequests).toEqual([]);

  // Refresh can be tried again and still says the same thing; Disconnect still works.
  await page.getByRole("button", { name: "Refresh from Zotero" }).click();
  await expect(statusEl).toHaveText("Zotero refresh works in the desktop app only.");
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(statusEl).toHaveText("Disconnected from local Zotero.");
  expect(zoteroRequests).toEqual([]);
});

test("Zotero local refresh explains the required desktop setting", async ({ page }) => {
  await start(page, "Zotero API hint");
  const hint = "In Zotero, enable the local API in Settings > Advanced before refreshing.";
  // No visible helper caption under the control; the hint lives in the button's tooltip.
  await expect(page.locator("p.research-hint").filter({ hasText: "local API" })).toHaveCount(0);
  const connect = page.getByRole("button", { name: "Connect local Zotero" });
  await expect(connect).toHaveAttribute("title", hint);
  const tipId = await connect.getAttribute("aria-describedby");
  expect(tipId).toBeTruthy();
  await expect(page.locator(`[id="${tipId}"]`)).toHaveText(hint);
  await connect.focus();
  await expect(page.locator(`[id="${tipId}"]`)).toBeVisible();
  // Status text meets the 12 px UI floor.
  const size = await page.locator(".zotero-status").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(size).toBeGreaterThanOrEqual(12);
});

test("Zotero panel: both refresh buttons, desktop-only text for each, and the removed-item tag", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await page.route("http://127.0.0.1:23119/**", (route) => route.abort());
  await start(page, "Zotero refresh buttons");
  const status = page.locator(".zotero-status");
  await expect(status).toHaveText("Zotero refresh: disabled");
  await page.getByRole("button", { name: "Connect local Zotero" }).click();
  await expect(page.getByRole("button", { name: "Refresh from Zotero", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh everything", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Refresh everything", exact: true }).click();
  await expect(status).toHaveText("Zotero refresh works in the desktop app only.");
  await page.getByRole("button", { name: "Refresh from Zotero", exact: true }).click();
  await expect(status).toHaveText("Zotero refresh works in the desktop app only.");
  await expect(page.locator(".source-not-in-zotero")).toHaveCount(0);

  // A source Zotero no longer lists shows a muted tag.
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research.sources = [{ id: "gone-1", kind: "book", title: "A vanished book", authors: ["Ada Lin"], year: "2001", notInZotero: true }];
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  });
  await page.reload();
  if (!(await page.locator(".research-panel").isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".source-item")).toHaveCount(1);
  await expect(page.locator(".source-not-in-zotero")).toHaveText("No longer in Zotero");
  await page.getByRole("button", { name: "Connect local Zotero" }).click();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator(".zotero-refresh-section").scrollIntoViewIfNeeded();
      await page.locator(".research-panel").screenshot({ path: testInfo.outputPath(`zotero-${scheme}-${width}.png`) });
    }
  }
  await page.getByRole("button", { name: "Refresh everything", exact: true }).focus();
  await page.screenshot({ path: testInfo.outputPath("refresh-everything-focus.png") });
});
