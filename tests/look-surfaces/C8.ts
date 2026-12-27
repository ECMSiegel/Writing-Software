// C8's look surface: the comment cards and the two fixed controls in one column (zoom 50, no panel, sidebar hidden,
// so there is room for it at every one of the four widths), with the card for deleted sections shut and open.
import { expect, type Page } from "@playwright/test";
import { COMMENT_KINDS, seedComments } from "../helpers/commentFixtures";
import { setZoom } from "../pages-helpers";
import type { LookSurface } from "./types";

export async function open(page: Page) {
  await seedComments(page, COMMENT_KINDS);
  // At 850 the fit has tucked the pinned sidebar, which makes the cards slim, and its button would only bring it back:
  // it is unpinned in a wider window.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1440, height: size.height });
  await page.getByRole("button", { name: "Unpin sidebar", exact: true }).click();
  await page.setViewportSize(size);
  await setZoom(page, 50);
  await page.evaluate(() => (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(true));
  await expect.poll(() => page.evaluate(() => (window as unknown as { __commentView: { get(): { cardsMode: string } } }).__commentView.get().cardsMode)).toBe("wide");
  await page.locator(".comment-layer > article").first().click();
  await expect(page.locator(".comment-layer .choice-actions")).toBeVisible();
}

const CARDS = ".comment-layer > article";
const TICK = ".comment-layer .tick-row";
const DELETED = ".comment-layer section.comment-card";
const checks: LookSurface["checks"] = [
  { kind: "edge", side: "left", of: "box", items: [CARDS, TICK, DELETED] },
  { kind: "edge", side: "right", of: "box", items: [CARDS, DELETED] },
  { kind: "rows", height: "compact", items: [`${CARDS} > .row`] },
  { kind: "apart", items: [CARDS, TICK, DELETED, ".editor-paper"] },
  { kind: "inside", items: [CARDS, TICK, DELETED, ".comment-layer .choice-actions button"] },
];

const surfaces: LookSurface[] = [
  { name: "comment-card", open, checks },
  {
    name: "comment-card-deleted-open",
    async open(page) {
      await open(page);
      await page.getByRole("button", { name: /^From deleted sections/ }).click();
      await expect(page.locator(".comment-row")).toHaveCount(2);
    },
    checks: [...checks, { kind: "edge", side: "left", of: "box", items: [`${CARDS} > .row`, ".comment-row > .row", ".comment-layer .fold-row"] }],
  },
];

export default surfaces;
