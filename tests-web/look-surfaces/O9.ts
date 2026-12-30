import { expect, type Page } from "@playwright/test";
import type { LookCheck, LookSurface } from "../../tests/look-surfaces/types";
import { create } from "../../tests/pages-helpers";
import { addPdf, bring, closeTab, dialog, editor, exported, losePdf, profile, type } from "../carry-pages";

const checks = (...parts: string[]): LookCheck[] => [
  { kind: "edge", side: "left", of: "box", items: [".dialog h2", ".dialog-body", ...parts] },
  { kind: "centre", items: [".dialog-actions button"] },
  { kind: "apart", items: [".dialog h2", ".dialog-body", ".dialog-actions button", ...parts] },
  { kind: "inside", items: [".dialog h2", ".dialog-body", ".dialog-actions button", ...parts] },
];

async function start(page: Page) {
  await create(page, "Tides");
  await type(page, "Words.");
}

/** The file after a trip: opened in a second profile, typed in there and made again. */
async function trip(page: Page, file: Buffer) {
  const other = await profile(page.context().browser()!, new URL(page.url()).origin);
  await bring(other, file);
  await expect(editor(other)).toBeVisible();
  await type(other, " There.");
  const back = await exported(other);
  await other.context().close();
  return back;
}

const surfaces: LookSurface[] = [
  {
    name: "bring-back-same",
    async open(page) {
      await start(page);
      await bring(page, await exported(page));
      await expect(dialog(page)).toContainText("You already have this.");
    },
    checks: checks(),
  },
  {
    name: "bring-back-fork",
    async open(page) {
      await start(page);
      // With its tab left open: the longest of this dialog's two bodies.
      await bring(page, await trip(page, await exported(page)));
      await expect(dialog(page)).toContainText("is open in a tab");
    },
    checks: checks(),
  },
  {
    // The longest of the three: Replace beside Keep both, and the list of files the project itself lacked.
    name: "bring-back-newer",
    async open(page) {
      // Set up wide: a narrow window hides the sidebar the PDF is added from. From 1440 on Research opens the citation
      // card, which has no PDF field. The dialog is looked at as asked.
      const size = page.viewportSize()!;
      await page.setViewportSize({ width: 1400, height: 900 });
      await start(page);
      await addPdf(page);
      await losePdf(page);
      const second = await trip(page, await exported(page));
      await closeTab(page);
      await page.setViewportSize(size);
      await bring(page, second);
      await expect(dialog(page)).toContainText("This file holds newer writing than what is here.");
    },
    checks: checks(".choice-text"),
  },
];

export default surfaces;
