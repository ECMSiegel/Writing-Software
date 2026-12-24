// E2: Settings > Storage with a backup folder set. Choose... and Turn off are the quiet text button in the
// backup row's first line, over the boxed buttons that do a job at once.
import { expect } from "@playwright/test";
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const row = '.settings-page [data-setting="backup.folder"]';
const first = `${row} .stack > :first-child`;

const surfaces: LookSurface[] = [
  {
    name: "storage-backup-row",
    async open(page) {
      await page.addInitScript(() => {
        localStorage.setItem("folio.workspace.settings", JSON.stringify({ "backup.folder": "/Users/someone/Documents/Writing Software Backups" }));
      });
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Storage");
      await expect(page.locator(`${first} button`)).toHaveText(["Choose...", "Turn off"]);
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [`${first} button:first-child`, `${row} .stack > .cluster button:first-child`] },
      { kind: "centre", items: [`${row} > .settings-label`, `${first} button`] },
      { kind: "apart", items: [`${first} button`, `${first} > span`] },
      { kind: "inside", items: [`${first} button`, `${first} > span`] },
    ],
  },
];

export default surfaces;
