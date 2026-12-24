// C12's look surface: the single comment card inside its pane. A split is always one card at a time, so the card is
// there at every one of the four widths; with a long comment the first pane is at its least share.
import { expect, type Page } from "@playwright/test";
import { putComments } from "../helpers/longComments";
import { narrowFirstPane } from "../helpers/narrowPane";
import { seedSections } from "../helpers/sectionScroll";
import { showTuckedSidebar } from "../helpers/settings";
import type { LookSurface } from "./types";

async function open(page: Page, comment: string, least: boolean) {
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const [entryId] = await seedSections(page, { count: 2, blocks: (i) => [p(i === 0 ? "The ferry left the landing at dusk, and a lantern shone across the river." : "The last section.")] });
  const [id] = await putComments(page, [{ entryId, quote: "lantern", text: comment }]);
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.mouse.move(page.viewportSize()!.width / 2, page.viewportSize()!.height / 2);
  const view = () => page.evaluate(() => (window as any).__commentView.get() as { cardsMode: string });
  await page.evaluate(() => (window as any).__commentView.setOn(true));
  await expect.poll(async () => (await view()).cardsMode).toBe("single");
  if (least) await narrowFirstPane(page);
  await page.evaluate((id) => (window as any).__commentView.select(id), id);
  await expect(page.locator(".comment-single-card .choice-actions")).toBeVisible();
}

const checks: LookSurface["checks"] = [
  // The card scrolls inside itself, so its text may run past its foot; its buttons must be reachable.
  { kind: "inside", items: [".comment-single-card"], shortened: ".comment-card" },
  { kind: "inside", items: [".comment-single-card .choice-actions button"] },
];

const surfaces: LookSurface[] = [
  { name: "comment-single", open: (page) => open(page, "Is this the upper window?", false), checks },
  { name: "comment-single-long", open: (page) => open(page, "A long remark about these words. ".repeat(60), true), checks },
];

export default surfaces;
