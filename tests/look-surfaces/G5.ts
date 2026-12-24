// G5: the formatting bar's Font size box, which shows a heading's real size.
import { expect, type Page } from "@playwright/test";
import { create, seedBlocks } from "../pages-helpers";
import type { LookSurface } from "./types";

const BOX = 'input[aria-label="Font size"]';
const LESS = 'button[aria-label="Decrease font size"]';
const MORE = 'button[aria-label="Increase font size"]';

async function open(page: Page) {
  await create(page, "Look headings");
  await seedBlocks(page, [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "A heading" }] }]);
  await page.locator(".writing-surface.ProseMirror h1").click();
  // The narrow window keeps the size control in More formatting.
  if (!(await page.locator(BOX).filter({ visible: true }).count()))
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect(page.locator(BOX)).toHaveValue("20");
}

const surfaces: LookSurface[] = [
  {
    name: "Font size box with the caret in a heading",
    open,
    checks: [
      { kind: "inside", items: [LESS, BOX, MORE] },
      { kind: "centre", items: [LESS, BOX, MORE] },
      { kind: "apart", items: [LESS, BOX, MORE] },
    ],
  },
];

export default surfaces;
