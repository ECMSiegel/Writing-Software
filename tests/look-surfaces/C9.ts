// C9's look surface: the comment rail beside the page with room for it (zoom 50, no panel, sidebar hidden).
import { expect } from "@playwright/test";
import { COMMENT_KINDS, seedComments } from "../helpers/commentFixtures";
import { setZoom } from "../pages-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "comment-rail",
    async open(page) {
      await seedComments(page, COMMENT_KINDS, { many: 7 });
      const unpin = page.getByRole("button", { name: "Unpin sidebar", exact: true });
      if ((await page.locator(".sidebar-shell.is-overlay").count()) === 0 && await unpin.isVisible().catch(() => false)) {
        await unpin.click();
      }
      await setZoom(page, 50);
      await page.evaluate(() => {
        (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(true);
      });
      await expect(page.locator(".comment-rail .spy-rail .spy-line").first()).toBeVisible();
    },
    checks: [
      { kind: "apart", items: [".comment-rail .spy-rail", ".editor-paper"] },
      { kind: "inside", items: [".comment-rail .spy-rail"] },
    ],
  },
];

export default surfaces;
