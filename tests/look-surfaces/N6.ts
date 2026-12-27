// N6: the split's left footer says that scrolling through sections is paused. One line at every width: in a narrow
// pane the sentence is cut with an ellipsis, so no edge is shared at every width; nothing overlapping is.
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
      // The paused sentence is cut on purpose (its whole words are in the tip); the counts never are.
      { kind: "inside", items: [left, `${left} > span`], shortened: ".pane-footer-paused" },
    ],
  },
];

export default surfaces;
