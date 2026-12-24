// L6: the one quiet line under "Open beside" (a source's PDF and a standalone one), with three panes open.
import { expect, type Page } from "@playwright/test";
import { textPdf } from "../../src/research/pdf/testPdfs";
import { showTuckedSidebar } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const FIELD = ".research-panel .source-pdf-field";
const BUTTON = `${FIELD} .item-actions button:first-child`;
const HINT = `${FIELD} .quiet-note`;
const LOOSE_BUTTON = ".research-panel .pdf-item .item-actions button:first-child";
const LOOSE_HINT = ".research-panel .pdf-item .quiet-note";

async function threePanes(page: Page) {
  // Three panes can only be opened in a wide window; they stay when it gets smaller.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 2560, height: 1415 });
  await openProjectWithEntry(page, "Look");
  for (const title of ["The second section", "The third section"]) {
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const row = (title: string) => page.locator(".sidebar .entry-main").filter({ hasText: title });
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").first().click();
  for (const [title, panes] of [["The second section", 2], ["The third section", 3]] as const) {
    await showTuckedSidebar(page);
    await row(title).click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(panes);
  }
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A source");
  await page.locator(`${FIELD} input[type="file"]`).setInputFiles({ name: "look.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Page one"]])) });
  await page.locator(".research-panel details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.locator('.research-panel input[type="file"][aria-label="PDF file"]').setInputFiles({ name: "loose.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Loose"]])) });
  await page.setViewportSize(size);
  await expect(page.locator(HINT)).toContainText("Replaces");
  await expect(page.locator(LOOSE_HINT)).toContainText("Replaces");
}

const surfaces: LookSurface[] = [
  {
    name: "research-beside-hint",
    open: threePanes,
    checks: [
      { kind: "edge", side: "left", of: "box", items: [BUTTON, HINT] },
      { kind: "apart", items: [`${FIELD} .item-actions button`, HINT] },
      { kind: "inside", items: [BUTTON, HINT] },
      { kind: "edge", side: "left", of: "box", items: [LOOSE_BUTTON, LOOSE_HINT] },
      { kind: "apart", items: [".research-panel .pdf-item .item-actions button", LOOSE_HINT] },
      { kind: "inside", items: [LOOSE_BUTTON, LOOSE_HINT] },
    ],
  },
];

export default surfaces;
