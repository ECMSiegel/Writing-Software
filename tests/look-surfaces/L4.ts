// L4: "Citations and notes" and "Citation rules", the last two sections of the Research panel, both open.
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
      const rules = page.getByRole("button", { name: "Citation rules", exact: true });
      if ((await rules.getAttribute("aria-expanded")) === "false") await rules.click();
      await page.getByLabel("Use repeat citation rules", { exact: true }).check();
      await expect(page.locator(`${BLOCK} .fold-row`)).toHaveAttribute("aria-expanded", "true");
    },
    checks: [
      { kind: "rows", height: "row", items: [`${BLOCK} .fold-row`, `${RULES} .fold-row`] },
      { kind: "rows", height: "control", items: [`${BLOCK} .field-row .dropdown-button`, `${RULES} .field-row .dropdown-button`, `${RULES} .tick-row`] },
      { kind: "edge", side: "left", of: "ink", items: [
        ".research-tabs button:first-child",
        `${BLOCK} .fold-title`,
        `${BLOCK} .field-row > span`,
        `${BLOCK} .settings-text-action`,
        `${RULES} .fold-title`,
        `${RULES} .field-row > span`,
      ] },
      { kind: "edge", side: "left", of: "box", items: [`${BLOCK} .field-row`, `${RULES} .tick-row input`, `${BLOCK} .settings-text-action`] },
      { kind: "apart", items: [`${BLOCK} .field-row > *`, `${BLOCK} .settings-text-action`, `${RULES} .tick-row`, `${RULES} .field-row > *`] },
      { kind: "inside", items: [
        `${BLOCK} .fold-title`,
        `${BLOCK} .field-row .dropdown-button`,
        `${BLOCK} .settings-text-action`,
        `${RULES} .fold-title`,
        `${RULES} .tick-row input`,
        `${RULES} .field-row .dropdown-button`,
      ] },
    ],
  },
];

export default surfaces;
