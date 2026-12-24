// A7: the page beside a panel, History and comment cards. Paper and ruler share both edges, nothing covers
// anything, and no control of a bar is cut.
import { expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import { togglePageView } from "../pages-helpers";
import type { LookSurface } from "./types";

async function openPage(page: Page, view: "pages" | "continuous", beside: "research" | "history" | "comments") {
  await page.addInitScript(() => {
    (window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true;
    localStorage.setItem("folio.workspace.ruler", "true");
  });
  await openProjectWithEntry(page, "Look");
  await expect(page.locator(".editor-viewport")).toBeVisible();
  if (((await page.locator(".is-paged").count()) > 0) !== (view === "pages")) await togglePageView(page);
  if (beside === "comments") await page.evaluate(() => (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(true));
  else {
    await showTuckedSidebar(page);
    await page.locator(`.sidebar .group-title[data-row-id="${beside}"]`).click();
    await expect(page.locator(beside === "research" ? ".research-aside" : ".versions")).toBeVisible();
    // One shown as an overlay leaves the page again.
    if (await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) await page.keyboard.press("Escape");
    await expect(page.locator(".sidebar-shell.is-overlay.is-revealed")).toHaveCount(0);
  }
}

const surfaces: LookSurface[] = (["pages", "continuous"] as const).flatMap((view) =>
  (["research", "history", "comments"] as const).map((beside) => {
    const sheet = [".editor-paper", ".ruler-strip .document-ruler"];
    return {
      name: `page-slide ${view} ${beside}`,
      open: (page: Page) => openPage(page, view, beside),
      checks: [
        { kind: "edge", side: "left", of: "box", items: sheet },
        { kind: "edge", side: "right", of: "box", items: sheet },
        ...(beside === "comments" ? [] : [{ kind: "apart" as const, items: [".editor-paper", beside === "research" ? ".research-aside" : ".versions"] }]),
        { kind: "inside", items: [".topbar .icon-button.icon-grow:not(.delete-entry)", ".writer > .format-bar button", ".pane-footer span"] },
      ],
    } satisfies LookSurface;
  }));

export default surfaces;
