// AR1's look surface: comment view on a project with no section left -- the card of the deleted sections, unfolded,
// and an unsaved comment, under the empty page's button.
import { expect, type Page } from "@playwright/test";
import { seedSections } from "../helpers/sectionScroll";
import type { LookSurface } from "./types";

async function open(page: Page) {
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  await seedSections(page, { count: 1 });
  const projectId = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.annotations = ["The first comment of a section that is gone.", "A second one."].map((text, i) => (
      { id: `gone-${i}`, entryId: "gone", quote: "the words it was on", text, resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment" }));
    project.entries = [];
    project.order = [];
    localStorage.setItem(key, JSON.stringify(project));
    return project.id as string;
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Create a section" })).toBeVisible();
  await page.evaluate((projectId) => {
    const view = (window as unknown as { __commentView: { setOn(on: boolean): void; beginDraft(d: unknown): void } }).__commentView;
    view.setOn(true);
    view.beginDraft({ projectId, entryId: "gone", quote: "other words", anchor: { version: 1, from: 1, to: 2, entryRevision: 0, prefix: "", suffix: "", status: "attached" } });
  }, projectId);
  await page.locator(".comments-alone textarea").fill("Half a comment, not saved.");
  await page.getByRole("button", { name: /^From deleted sections/ }).click();
  await expect(page.locator(".comments-alone .comment-row")).toHaveCount(2);
}

const DELETED = ".comments-alone section.comment-card";
const DRAFT = ".comments-alone > article";
const surfaces: LookSurface[] = [
  {
    name: "comments-empty-page",
    open,
    checks: [
      { kind: "edge", side: "left", of: "box", items: [DELETED, DRAFT] },
      { kind: "edge", side: "right", of: "box", items: [DELETED, DRAFT] },
      { kind: "centre", items: [".empty-editor > h1"] },
      { kind: "apart", items: [".empty-editor > h1", ".empty-editor > button", DELETED, DRAFT] },
      { kind: "inside", items: [".empty-editor > h1", ".empty-editor > button", DELETED, DRAFT, ".comments-alone .choice-actions button"] },
    ],
  },
];

export default surfaces;
