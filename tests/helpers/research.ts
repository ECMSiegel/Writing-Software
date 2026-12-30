import { expect, type Locator, type Page } from "@playwright/test";
import { create } from "../pages-helpers";
import { showTuckedSidebar } from "./settings";

/**
 * Runs `use` on Research's "Citation style" block, and leaves Research open or shut as it was (shut again, so
 * the page a test measures next has the room it had). The Bibliography page has no Research panel: go to the writing
 * first.
 */
export async function inCitations(page: Page, use: (block: Locator) => Promise<void>) {
  // A panel on its way out (`out-of-flow`) is still on screen but counts as shut.
  const panel = page.locator(".research-aside:not(.out-of-flow) .research-panel");
  const open = await panel.isVisible();
  if (!open) {
    await showTuckedSidebar(page);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  }
  const tabs = panel.locator(".research-tabs"), before = await tabs.locator('[aria-pressed="true"]').getAttribute("data-tab");
  await tabs.locator('[data-tab="sources"]').click();
  await use(panel.locator('[data-fold="citations"]'));
  if (open && before !== "sources") await tabs.locator(`[data-tab="${before}"]`).click();
  if (!open) {
    await page.getByRole("button", { name: "Close research" }).click();
    await expect(page.locator(".research-aside")).toHaveCount(0);
  }
}

/** Opens Research by its sidebar row and waits for the panel. */
export async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** The Citation style section, at the foot of the Sources tab, holds the repeat-citation rules. */
export async function openRules(page: Page) {
  const head = page.locator("#citations-heading");
  if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
}

type CitationRow = "Style" | "Note placement" | "Note numbering";

/** Picks `option` in one of the block's rows, inside `inCitations`. */
export async function pickInCitations(page: Page, block: Locator, row: CitationRow, option: string) {
  const button = block.getByRole("button", { name: row, exact: true });
  await button.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Waits for the row to read `shown`: the style picked, unless the test expects the switch to be refused. */
export const chooseCitationStyle = (page: Page, style: "APA 7" | "Chicago", shown = style) =>
  inCitations(page, async (block) => {
    await pickInCitations(page, block, "Style", style);
    await expect(block.getByRole("button", { name: "Style", exact: true })).toHaveText(shown);
  });

/** A project with "Evidence here." and one hand-entered source (Okafor 2019), the Research panel open. */
export async function withSource(page: Page, title: string, apa: boolean) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await chooseCitationStyle(page, "APA 7");
  await openResearch(page);
  const panel = page.locator(".research-panel");
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await panel.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await panel.getByLabel("Year", { exact: true }).fill("2019");
  return panel;
}

/** A book entered by hand in Research (opened when it is shut) and cited where the caret was. */
export async function citeBook(page: Page, author: string, title: string, year: string) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
  const manual = page.getByRole("button", { name: "Enter manually" });
  if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
  await manual.click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill(author);
  await page.getByLabel("Year", { exact: true }).fill(year);
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

/** Fills the sheet of a source entered by hand; returns its row. */
export async function enterSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  return page.locator(".source-item").filter({ hasText: title });
}

/** A Blank project with a hand-entered source's sheet open, titled "A work". */
export async function start(page: Page, title = "Source sheet") {
  await create(page, title);
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A work");
}

export async function pickKind(page: Page, kind: string) {
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: kind, exact: true }).click();
}

/** The first source, as saved. */
export async function savedSource(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved");
  const stored = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((key) => key.startsWith("folio.preview.project."))!;
    return localStorage.getItem(key)!;
  });
  return JSON.parse(stored).research.sources[0];
}

/** Adds `count` sources through the CSL JSON import (Research open); the list then has `rowsAfter` rows. */
export async function addSources(page: Page, count: number, rowsAfter = count) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(rowsAfter);
}

/** Puts a footnote without a source in at the caret (Research open): its button is on the Notes tab. Goes back to the tab that was open. */
export async function insertFootnote(page: Page) {
  const tabs = page.locator(".research-aside:not(.out-of-flow) .research-tabs");
  const before = await tabs.locator('[aria-pressed="true"]').getAttribute("data-tab");
  await tabs.locator('[data-tab="notes"]').click();
  await page.getByRole("button", { name: "Insert footnote at cursor", exact: true }).click();
  if (before !== "notes") await tabs.locator(`[data-tab="${before}"]`).click();
}
