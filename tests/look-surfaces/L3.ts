// L3: the Research panel's folded "Add a source" section and one open source ("Used in").
import { expect } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "research-add-source",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await showTuckedSidebar(page);
      await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.getByRole("button", { name: "Enter manually", exact: true }).click();
      await page.getByLabel("Title", { exact: true }).fill("A Source to Measure");
      await expect(page.locator('[data-fold="addSource"] .fold-row')).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator('[data-fold="usedIn"] .fold-row')).toHaveAttribute("aria-expanded", "true");
      // Make sure the top of Add a source is scrolled into view so checks see every control cleanly.
      await page.locator(".research-body").evaluate((el) => { el.scrollTop = 0; });
    },
    checks: [
      { kind: "rows", height: "row", items: [".research-panel .fold-row"] },
      { kind: "edge", side: "left", of: "ink", items: [
        ".research-tabs button:first-child",
        '[data-fold="addSource"] .fold-title',
        ".research-add .quiet-note",
        ".research-actions button:first-child",
        '[data-fold="usedIn"] .fold-title',
      ] },
      { kind: "edge", side: "left", of: "box", items: [
        ".research-lookup input",
        ".research-add .quiet-note",
      ] },
      // `.research-body` is the scroller without `.panel-body`'s 4 px ring gutter (card L3 does not hold that shell line),
      // so controls flush with its left/top edge fail `inside`'s synthetic 3 px ring check (as J1.ts notes for Settings'
      // first heading). Here we check the controls away from that edge plus the fold titles; rs-notes-actions.spec.ts
      // asserts every control lies inside `.research-aside` at 260 px.
      { kind: "inside", items: [
        ".research-lookup button",
        ".research-add .quiet-note",
        ".research-actions button:nth-child(even)",
        '[data-fold="addSource"] .fold-title',
        '[data-fold="usedIn"] .fold-title',
      ] },
    ],
  },
];

export default surfaces;
