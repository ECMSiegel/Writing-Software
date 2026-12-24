// N6: the split's left footer says that scrolling through sections is paused. One row when the pane is wide,
// wrapped when it is narrow, so no edge is shared at every width: nothing cut and nothing overlapping is.
import { expect } from "@playwright/test";
import { seedSections } from "../helpers/sectionScroll";
import { showTuckedSidebar } from "../helpers/settings";
import type { LookSurface } from "./types";

const left = '.split-pane[data-side="left"] .pane-footer';

const surfaces: LookSurface[] = [
  {
    name: "pane-footer-paused",
    async open(page) {
      await seedSections(page, { count: 2, scroll: true });
      await showTuckedSidebar(page);
      await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
    },
    checks: [
      { kind: "apart", items: [`${left} > span`] },
      { kind: "inside", items: [left, `${left} > span`, `${left} > span:has-text("paused while")`] },
    ],
  },
];

export default surfaces;
