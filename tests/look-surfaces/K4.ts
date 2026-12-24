// K4: Comment and Move to Fragments are two icon buttons at the end of the toolbar. In a fragment only Comment
// is drawn. The last one stands on the same ink edge as the top bar's last control.
import { expect, type Page } from "@playwright/test";
import { create } from "../pages-helpers";
import type { LookSurface } from "./types";

const comment = '.format-bar button[aria-label="Comment on selection"]';
const move = '.format-bar button[data-toolbar-button="fragments"]';
const undo = '.format-bar button[aria-label="Undo"]';
const topLast = ".topbar > div:last-child > :last-child";

async function section(page: Page) {
  await create(page, "Look");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("A line to comment on.");
}

const surfaces: LookSurface[] = [
  {
    name: "Toolbar Comment and Move to Fragments",
    async open(page) {
      await section(page);
      await expect(page.locator(move)).toBeEnabled();
    },
    checks: [
      { kind: "edge", side: "right", of: "ink", items: [topLast, move] },
      { kind: "centre", items: [undo, comment, move] },
      { kind: "rows", height: "control", items: [comment, move] },
      { kind: "apart", items: [comment, move] },
      { kind: "inside", items: [comment, move] },
    ],
  },
  {
    name: "Toolbar Comment and Move to Fragments, in a fragment",
    async open(page) {
      await section(page);
      await page.keyboard.press("Meta+Shift+p");
      await page.keyboard.type("new fragment");
      await page.keyboard.press("Enter");
      await page.getByLabel("Title", { exact: true }).fill("Loose idea");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByRole("button", { name: "Rename fragment" })).toHaveText("Loose idea");
      await page.getByRole("textbox", { name: "Writing editor" }).fill("A loose line.");
      await expect(page.locator(move)).toHaveCount(0);
    },
    checks: [
      { kind: "edge", side: "right", of: "ink", items: [topLast, comment] },
      { kind: "centre", items: [undo, comment] },
      { kind: "inside", items: [comment] },
    ],
  },
];

export default surfaces;
