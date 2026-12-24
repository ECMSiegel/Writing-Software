import { expect, type Locator, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./settings";

/**
 * Runs `use` on Research's "Citations and notes" block, and leaves Research open or shut as it was (shut again, so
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
  await use(panel.locator('[data-fold="citations"]'));
  if (!open) {
    await page.getByRole("button", { name: "Close research" }).click();
    await expect(page.locator(".research-aside")).toHaveCount(0);
  }
}

type CitationRow = "Citation style" | "Note placement" | "Note numbering";

/** Picks `option` in one of the block's rows, inside `inCitations`. */
export async function pickInCitations(page: Page, block: Locator, row: CitationRow, option: string) {
  const button = block.getByRole("button", { name: row, exact: true });
  await button.click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Waits for the row to read `shown`: the style picked, unless the test expects the switch to be refused. */
export const chooseCitationStyle = (page: Page, style: "APA 7" | "Chicago", shown = style) =>
  inCitations(page, async (block) => {
    await pickInCitations(page, block, "Citation style", style);
    await expect(block.getByRole("button", { name: "Citation style", exact: true })).toHaveText(shown);
  });
