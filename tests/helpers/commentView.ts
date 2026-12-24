import { expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./settings";

/** Comment view on, by the sidebar's Comments row. */
export async function showComments(page: Page) {
  await showTuckedSidebar(page);
  const row = page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .group-title');
  if ((await row.getAttribute("aria-pressed")) !== "true") await row.click();
  await expect(row).toHaveAttribute("aria-pressed", "true");
}

/** A comment's card, beside the page or in the one card, by words on it. */
export const commentCard = (page: Page, words: string) =>
  page.locator('.comment-layer article:not(.comment-measure *), .comment-single-card:not([data-state="closing"]) article').filter({ hasText: words });

/** To a comment's words: its dash on the rail (a split has one rail a pane), named by what the comment says. */
export async function goToPassage(page: Page, text: string) {
  await showComments(page);
  await page.locator(".comment-rail").getByRole("button", { name: `Go to ${text}` }).first().click();
}

/** How many comments are open, as the sidebar's row says it (also while the sidebar is tucked away). */
export const openCount = (page: Page) => page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .row-value');

/** The comments as the browser version has saved them. */
export const savedComments = (page: Page): Promise<{ text: string; quote: string; entryId: string; anchor?: { from: number; to: number; status: string; lost?: true } }[]> =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))
    .flatMap((k) => JSON.parse(localStorage.getItem(k)!).annotations ?? []));
