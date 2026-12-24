// C7: the highlights on commented words, plain, chosen and ticked.
import { expect, type Page } from "@playwright/test";
import { seedComments } from "../helpers/commentFixtures";
import type { LookSurface } from "./types";

async function open(page: Page) {
  const ids = await seedComments(page, ["attached", "ticked"], { many: 1 });
  await page.evaluate((id) => {
    const view = (window as unknown as { __commentView: { setOn(on: boolean): void; setShowResolved(on: boolean): void; select(id: string): void } }).__commentView;
    view.setOn(true);
    view.setShowResolved(true);
    view.select(id);
  }, ids.attached!);
  await expect(page.locator(".writing-surface .comment-hl")).toHaveCount(2);
  // Every box of every highlight stands in the text column of its own sheet.
  const out = await page.locator(".writing-surface .comment-hl").evaluateAll((all) =>
    all.flatMap((mark) => {
      const column = mark.closest(".editor-paper")!.querySelector(".writing-surface")!;
      const box = column.getBoundingClientRect();
      return [...mark.getClientRects()]
        .filter((r) => r.left < box.left - 0.5 || r.right > box.right + 0.5)
        .map((r) => `${mark.textContent}: ${r.left}-${r.right} in ${box.left}-${box.right}`);
    }));
  expect(out).toEqual([]);
}

const surfaces: LookSurface[] = [
  { name: "comment-highlight", open, checks: [{ kind: "inside", items: [".writing-surface .comment-hl"] }] },
];

export default surfaces;
