// K3: the top bar's right group, icons only, saved, unsaved and after a failed save.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const bar = ".topbar .cluster.flush-end";
const mark = `${bar} .save-status`;

/** The Export icon's right ink stands on the format bar's last icon's, and the four icons sit on one line. */
const checks = (saveIcon: string): LookSurface["checks"] => [
  { kind: "edge", side: "right", of: "ink", items: [
    `${bar} .export-menu-button svg`, ".format-bar .toolbar-group.flush-end > button:last-child svg",
  ] },
  { kind: "centre", items: [`${mark} ${saveIcon}`, `${bar} .snapshot-button svg`, `${bar} .document-setup-button svg`, `${bar} .export-menu-button svg`] },
  { kind: "apart", items: [mark, `${bar} .snapshot-button`, `${bar} .document-setup-button`, `${bar} .export-menu-button`] },
  { kind: "inside", items: [mark, `${bar} .snapshot-button`, `${bar} .document-setup-button`, `${bar} .export-menu-button`] },
];

async function type(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("more");
}

const surfaces: LookSurface[] = [
  {
    name: "Top bar right group",
    async open(page) {
      await openProjectWithEntry(page, "Look");
    },
    checks: checks("svg"),
  },
  {
    name: "Top bar right group, unsaved",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      // The page's clock stands still, so the autosave does not run.
      await page.clock.install();
      await page.clock.pauseAt(new Date(Date.now() + 60_000));
      await type(page);
      await expect(page.locator(mark)).toHaveAccessibleName("Unsaved edits");
    },
    checks: checks(".save-dot"),
  },
  {
    name: "Top bar right group, save failed",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith("folio.preview.project.")) throw new Error("the disk is full");
          original.call(this, key, value);
        };
      });
      await type(page);
      await expect(page.locator(mark)).toHaveAccessibleName("Save failed");
    },
    checks: checks("svg"),
  },
];

export default surfaces;
