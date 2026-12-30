// L4: "Citation style", the last section of Research's Sources tab, the repeat rules on.
import { expect } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const BLOCK = '[data-fold="citations"]';
const RULES = ".citation-rules";

const surfaces: LookSurface[] = [
  {
    name: "research-citations-block",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await showTuckedSidebar(page);
      await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.getByLabel("Use repeat citation rules", { exact: true }).check();
      await expect(page.locator(`${BLOCK} .fold-row`)).toHaveAttribute("aria-expanded", "true");
    },
    checks: [
      { kind: "rows", height: "row", items: [`${BLOCK} .fold-row`] },
      { kind: "rows", height: "control", items: [`${BLOCK} .field-row .dropdown-button`, `${RULES} .field-row .dropdown-button`, `${RULES} .tick-row`] },
      { kind: "edge", side: "left", of: "ink", items: [
        ".research-tabs button:first-child",
        `${BLOCK} .fold-title`,
        `${BLOCK} .field-row > span`,
        `${RULES} .field-row > span`,
      ] },
      { kind: "edge", side: "left", of: "box", items: [`${BLOCK} .field-row`, `${RULES} .tick-row input`] },
      { kind: "apart", items: [`${BLOCK} .field-row > *`, `${RULES} .tick-row`] },
      { kind: "inside", items: [
        `${BLOCK} .fold-title`,
        `${BLOCK} .field-row .dropdown-button`,
        `${RULES} .tick-row input`,
        `${RULES} .field-row .dropdown-button`,
      ] },
    ],
  },
];

export default surfaces;
