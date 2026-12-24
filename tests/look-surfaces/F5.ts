// F5: Document setup in the side panel's slot, and the top bar's right group with its icon.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const panel = ".research-aside[aria-label='Document setup']";
const bar = ".topbar .cluster.flush-end";
const fourth = [`${bar} .save-status`, `${bar} .snapshot-button`, `${bar} .document-setup-button`, `${bar} .export-menu-button`];

/** One left edge (title, sentence, labels and section names), even headings, and nothing cut. */
const checks: LookSurface["checks"] = [
  { kind: "edge", side: "left", of: "ink", items: [`${panel} .panel-title`, `${panel} .quiet-note`, `${panel} .fold-row`] },
  { kind: "rows", items: [`${panel} .fold-row`], height: "row" },
  { kind: "centre", items: [`${panel} .panel-title`, `${panel} header button svg`] },
  { kind: "inside", items: [`${panel} .panel-title`, `${panel} header button`, `${panel} .fold-row`] },
];
const rows: LookSurface["checks"] = [
  { kind: "edge", side: "left", of: "ink", items: [`${panel} .panel-title`, `${panel} .row-label`] },
  { kind: "inside", items: [`${panel} .field-row`, `${panel} .field-row input`, `${panel} .field-row button`] },
];

async function open(page: Page, width?: number) {
  await openProjectWithEntry(page, "Look");
  if (width) {
    await page.evaluate((px) => localStorage.setItem("personal-word.asidePanelWidth", String(px)), width);
    await page.reload();
  }
  await page.getByRole("button", { name: "Document setup", exact: true }).click();
  await expect(page.locator(panel)).toBeVisible();
  if (width) await expect.poll(async () => Math.round((await page.locator(panel).boundingBox())!.width)).toBe(width);
}

const surfaces: LookSurface[] = [
  { name: "Document setup", open: (page) => open(page), checks: [...checks, ...rows] },
  { name: "Document setup at 260 px", open: (page) => open(page, 260), checks: [...checks, ...rows] },
  {
    name: "Document setup, folded",
    async open(page) {
      await open(page);
      for (const fold of await page.locator(`${panel} .fold-row`).all()) await fold.click();
      await expect(page.locator(`${panel} .field-row`).filter({ visible: true })).toHaveCount(0);
      await page.mouse.move(0, 0);
    },
    checks,
  },
  {
    name: "Top bar with Document setup",
    async open(page) {
      await openProjectWithEntry(page, "Look");
    },
    checks: [
      { kind: "centre", items: [`${bar} .save-status svg`, `${bar} .snapshot-button svg`, `${bar} .document-setup-button svg`, `${bar} .export-menu-button svg`] },
      { kind: "apart", items: fourth },
      { kind: "inside", items: fourth },
    ],
  },
];

export default surfaces;
