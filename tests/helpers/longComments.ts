import { expect, type Page } from "@playwright/test";
import { seedSections } from "./sectionScroll";

// C8: comments on given words of long or many sections (commentFixtures has two short ones).

const WORDS = "the ferry left the landing at dusk and across the river a single lantern shone in the upper window of the archive".split(" ");
const uuid = (n: number) => `00000000-0000-4000-b000-${String(n).padStart(12, "0")}`;

/** Puts one comment on the first place of each quote in its saved section, reloads, and returns the comments' ids. */
export async function putComments(page: Page, on: { entryId: string; quote: string; text: string }[]): Promise<string[]> {
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  const ids = on.map((_, i) => uuid(i));
  const box = page.getByRole("textbox", { name: /Writing editor/ }).first();
  await box.evaluate((el: any, { on, ids }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const docs = new Map<string, any>();
    project.annotations = on.map(({ entryId, quote, text }, i) => {
      if (!docs.has(entryId)) docs.set(entryId, el.editor.schema.nodeFromJSON(project.entries.find((e: any) => e.id === entryId).content));
      const doc = docs.get(entryId);
      let from = -1;
      doc.descendants((n: any, pos: number) => {
        if (from < 0 && n.isText && n.text.includes(quote)) from = pos + n.text.indexOf(quote);
        return from < 0;
      });
      const to = from + quote.length;
      return {
        id: ids[i], entryId, quote, text, resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment",
        anchor: {
          version: 1, from, to, entryRevision: 0, status: "attached",
          prefix: doc.textBetween(Math.max(0, from - 48), from, "\n").slice(-48),
          suffix: doc.textBetween(to, Math.min(doc.content.size, to + 48), "\n").slice(0, 48),
        },
      };
    });
    localStorage.setItem(key, JSON.stringify(project));
  }, { on, ids });
  await page.reload();
  await expect(box).toBeVisible({ timeout: 30_000 });
  return ids;
}

/** A section of `paragraphs` paragraphs that begin "Mark <n>", with a comment on those words in each paragraph of `on`. */
export async function seedLong(page: Page, opts: { paragraphs: number; words?: number; on: number[] }): Promise<string[]> {
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const texts = Array.from({ length: opts.paragraphs }, (_, n) =>
    p(`Mark ${n} ` + Array.from({ length: opts.words ?? 80 }, (_, k) => WORDS[(n + k) % WORDS.length]).join(" ") + "."));
  const [entryId] = await seedSections(page, { count: 2, blocks: (i) => (i === 0 ? texts : [p("The last section.")]) });
  return putComments(page, opts.on.map((n) => ({ entryId, quote: `Mark ${n}`, text: `Comment on paragraph ${n}.` })));
}
