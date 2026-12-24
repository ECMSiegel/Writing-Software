import { expect, test, type Locator, type Page } from "@playwright/test";
import * as path from "path";
import * as fs from "fs";
import { showTuckedSidebar } from "./helpers/settings";

async function start(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await showTuckedSidebar(page);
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
  const dialog = page.getByRole("dialog", { name: "Import sources" });
  await expect(dialog).not.toContainText("Field updates change only the fields you choose");
  const matchSentence = "Review each record before adding. Records that match one you already have by identifier start unchecked; records that only look like one stay checked.";
  await expect(dialog).toContainText(matchSentence);
  await expect(dialog.locator("p.quiet-note")).toHaveText(matchSentence);

  // Add all sources
  await page.getByRole("button", { name: "Add sources", exact: true }).click();

  // Verify modal closes and 5 sources appear in list
  await expect(page.locator(".source-item")).toHaveCount(5);
  await expect(page.locator(".source-item").filter({ hasText: "The TeXbook" })).toBeVisible();
  await expect(page.locator(".source-item").filter({ hasText: "A Mathematical Theory of Communication" })).toBeVisible();
});

test("identifier match starts unchecked and possible match starts checked", async ({ page }) => {
  await start(page, "Import match defaults");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research.sources = [
      { id: "s-doi", kind: "journal", title: "Existing DOI Paper", authors: ["Ada Lovelace"], journal: "Journal A", year: "2020", doi: "10.1000/exact.1" },
      { id: "s-look", kind: "book", title: "Shared Title", authors: ["Grace Hopper"], publisher: "Press", year: "2021" },
    ];
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await page.getByText("Import match defaults").first().click();
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".source-item")).toHaveCount(2);

  const bib = `@article{exactdoi,
  author = {Ada Lovelace},
  title = {Existing DOI Paper},
  journal = {Journal A},
  year = {2020},
  doi = {10.1000/exact.1}
}

@book{possiblelook,
  author = {Grace Hopper},
  title = {Shared Title},
  year = {2021},
  publisher = {Other Press}
}`;
  await page.getByLabel(/Zotero CSL JSON file/).setInputFiles({
    name: "matches.bib",
    mimeType: "text/x-bibtex",
    buffer: Buffer.from(bib),
  });
  const dialog = page.getByRole("dialog", { name: "Import sources" });
  await expect(dialog).toBeVisible();
  const matchSentence = "Review each record before adding. Records that match one you already have by identifier start unchecked; records that only look like one stay checked.";
  await expect(dialog.locator("p.quiet-note")).toHaveText(matchSentence);
  const records = dialog.locator('ol[aria-label="Source preview"] > li');
  await expect(records).toHaveCount(2);
  await expect(records.nth(0)).toContainText("Identifier match");
  await expect(records.nth(0).getByRole("checkbox").first()).not.toBeChecked();
  await expect(records.nth(1)).toContainText("Possible match");
  await expect(records.nth(1).getByRole("checkbox").first()).toBeChecked();
});

const bibSizes = [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }];
for (const size of bibSizes) test(`import records at ${size.width} x ${size.height}: checkboxes form one column and every line starts under the title`, async ({ page }, testInfo) => {
  const longTitle = `A very long title ${"about the shape of wrapped lines ".repeat(6)}`.slice(0, 200);
  const bib = `@article{long2020,
  author = {Ada Lovelace and Charles Babbage and Grace Hopper},
  title = {${longTitle}},
  journal = {Journal of Tests},
  year = {2020},
  doi = {10.1000/long.2020}
}

@book{short2021,
  author = {Donald E. Knuth},
  title = {A short title},
  year = {2021},
  publisher = {Addison-Wesley}
}
${[3, 4, 5].map((n) => `
@book{extra${n},
  author = {Author ${n}},
  title = {Another source ${n}},
  year = {${2000 + n}},
  publisher = {Press}
}
`).join("")}`;
  {
    await page.setViewportSize(size);
    await start(page, `Import column ${size.width}`);
    await page.getByLabel(/Zotero CSL JSON file/).setInputFiles({ name: "long.bib", mimeType: "text/x-bibtex", buffer: Buffer.from(bib) });
    const dialog = page.getByRole("dialog", { name: "Import sources" });
    await expect(dialog).toBeVisible();
    const records = dialog.locator('ol[aria-label="Source preview"] > li');
    await expect(records).toHaveCount(5);
    const left = async (locator: Locator) => (await locator.boundingBox())!.x;
    const boxes = [];
    for (const i of [0, 1]) {
      const record = records.nth(i);
      const box = record.getByRole("checkbox").first();
      const title = record.locator("label").first();
      boxes.push(await left(box));
      const boxEdge = (await box.boundingBox())!;
      expect(boxEdge.x + boxEdge.width).toBeLessThanOrEqual((await left(title)) + 0.5);
      const titleLeft = await left(title);
      for (const line of [record.locator("p").first(), ...(i === 0 ? [record.getByText(/^DOI:/)] : [])])
        expect(Math.abs((await left(line)) - titleLeft)).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(boxes[0] - boxes[1])).toBeLessThanOrEqual(1);
    // Question: do the checkboxes form one column, and do wrapped title, author and DOI lines start under the title's first letter?
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await dialog.screenshot({ path: testInfo.outputPath(`import-records-${size.width}x${size.height}-${scheme}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });

    // The keyboard and the title both toggle the record; the count and the result follow.
    await expect(dialog.getByText("5 sources to add")).toBeVisible();
    await records.nth(1).getByRole("checkbox").first().focus();
    await page.keyboard.press("Space");
    await expect(dialog.getByText("4 sources to add")).toBeVisible();
    await records.nth(1).locator("label").first().click();
    await expect(dialog.getByText("5 sources to add")).toBeVisible();
    await records.nth(1).locator("label").first().click();
    await dialog.getByRole("button", { name: "Add sources", exact: true }).click();
    await expect(page.locator(".source-item")).toHaveCount(4);
  }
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
