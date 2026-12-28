import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { app, google, seed, settings, signedIn } from "./SHOW";

// Where Google Drive stands in the browser version: the menu that took "Import writing", and the folder row in Storage.

const ROW = "[data-setting='storage.driveFolder']";
const rowChecks = (items: string[]): LookSurface["checks"] => [
  { kind: "edge", side: "left", of: "box", items },
  { kind: "apart", items },
  { kind: "inside", items: [...items, `${ROW} .settings-label`] },
];
const storage = async (page: Page) => {
  await settings(page, "Storage");
  await page.locator(ROW).scrollIntoViewIfNeeded();
};
/** Another folder of this Drive, picked as Google's window would answer: the window itself is not opened here. */
async function pick(page: Page, drive: Awaited<ReturnType<typeof google>>, readOnly: boolean) {
  const folder = drive.addFolder("writer@example.com", "Novel drafts of this year, the long ones and the short ones");
  folder.readOnly = readOnly;
  await page.evaluate(() => void (window.open = () => ({ closed: false }) as Window));
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await page.evaluate((id) => new BroadcastChannel("folio.drive.auth").postMessage({ kind: "folder", id }), folder.id);
}

const surfaces: LookSurface[] = [
  {
    name: "places-menu",
    async open(page) {
      await google(page, { signedOut: true });
      await seed(page, ["Tides"], false);
      await app(page);
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Import writing…" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "ink", items: ["#create-panel button"] },
      { kind: "apart", items: ["#create-panel button"] },
      // The rows themselves reach 3 px past the menu on every build: the menu as a whole is what must be on screen.
      { kind: "inside", items: ["#create-panel"] },
    ],
  },
  {
    name: "places-storage-off",
    async open(page) {
      await google(page, { signedOut: true });
      await seed(page, ["Tides"], false);
      await app(page);
      await storage(page);
    },
    checks: rowChecks([`${ROW} .quiet-note`]),
  },
  {
    name: "places-storage-folder",
    async open(page) {
      await signedIn(page, ["Tides"]);
      await storage(page);
      await page.getByRole("button", { name: "Choose folder…" }).waitFor();
    },
    checks: rowChecks([`${ROW} .stack > .row:first-child`, `${ROW} .settings-text-action`]),
  },
  {
    name: "places-storage-no-chooser",
    async open(page) {
      await signedIn(page, ["Tides"], [], { chooser: false });
      await storage(page);
      await page.locator(ROW, { hasText: "Writing Software" }).waitFor();
    },
    checks: rowChecks([`${ROW} .stack > .row:first-child`]),
  },
  {
    name: "places-storage-refused",
    async open(page) {
      const drive = await signedIn(page, ["Tides"]);
      await storage(page);
      await pick(page, drive, true);
      await page.getByText("Google Drive did not allow writing into").waitFor();
    },
    checks: rowChecks([`${ROW} .stack > .row:first-child`, `${ROW} .quiet-note`, `${ROW} .settings-text-action`]),
  },
];

export default surfaces;
