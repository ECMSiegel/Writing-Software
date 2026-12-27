// C13's look surfaces: the comment count in the footer, and the rail, the cards and the page at once.
import { expect, type Page } from "@playwright/test";
import { COMMENT_KINDS, seedComments } from "../helpers/commentFixtures";
import { open } from "./C8";
import type { LookSurface } from "./types";

type Handle = { __commentView: { setOn(on: boolean): void } };
const turnOn = (page: Page) => page.evaluate(() => (window as unknown as Handle).__commentView.setOn(true));

const WORDS = ".pane-footer.bar > .pane-footer-words";
const COUNT = '.pane-footer.bar > span:text-matches("comments? here")';
const PARTS = [".comment-layer > article", ".comment-layer .tick-row", ".comment-layer section.comment-card", ".comment-rail .spy-rail"];

const surfaces: LookSurface[] = [
  {
    name: "comments-footer",
    async open(page) {
      await seedComments(page, COMMENT_KINDS);
      await turnOn(page);
      await expect(page.locator(COUNT)).toHaveText("4 comments here");
      // It comes after the word count.
      const words = (await page.locator(WORDS).boundingBox())!;
      expect((await page.locator(COUNT).boundingBox())!.x).toBeGreaterThan(words.x + words.width);
    },
    checks: [
      { kind: "centre", items: [WORDS, COUNT] },
      { kind: "apart", items: [WORDS, COUNT] },
      { kind: "inside", items: [WORDS, COUNT] },
    ],
  },
  {
    // C8's room for the column (zoom 50, no panel, sidebar hidden), now with the rail beside it.
    name: "comments-rail-and-cards",
    async open(page) {
      await open(page);
      await expect(page.locator(".comment-rail .spy-line").first()).toBeVisible();
    },
    checks: [
      { kind: "apart", items: [...PARTS, ".editor-paper"] },
      { kind: "inside", items: [...PARTS, ".comment-layer .choice-actions button"] },
    ],
  },
];

export default surfaces;
