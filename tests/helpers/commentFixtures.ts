import type { Page } from "@playwright/test";
import { seedSections } from "./sectionScroll";

// Comments of every kind in the saved preview project.
// Two sections. Section 1 holds the words every kind is about; section 2 is the last one and holds the words
// `many` comments are on. Every comment of a deleted section names a section that is in no entry list.

export type CommentKind = "attached" | "lost" | "section" | "ambiguous" | "ticked" | "deleted";
export const COMMENT_KINDS: CommentKind[] = ["attached", "lost", "section", "ambiguous", "ticked", "deleted"];
/** The ids of what was seeded; `deleted2` is the second deleted section's comment, `many` the extra ones. */
export type SeededComments = Partial<Record<CommentKind | "deleted2", string>> & { many: string[]; sections: string[] };

export const MANY_WORDS = "the last words";

/** Keys a writer set themselves, and the store's test handle. */
export async function ownKeys(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true;
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({ nextComment: { key: "j", meta: true, alt: true }, previousComment: { key: "k", meta: true, alt: true } }));
  });
}

export async function seedComments(page: Page, kinds: CommentKind[] = COMMENT_KINDS, opts: { many?: number } = {}): Promise<SeededComments> {
  // Before the page loads, so the store's test handle `window.__commentView` is made.
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const sections = await seedSections(page, {
    count: 2,
    blocks: (i) => (i === 0
      ? [p("The attached words stand here."), p("Then mirror words, and again mirror words, then the rest was gone.")]
      : [p("Another section ends with " + MANY_WORDS + ".")]),
  });
  const box = page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
  const seeded = await box.evaluate((el, a) => {
    type Doc = { content: { size: number }; textBetween(from: number, to: number, sep?: string): string; descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void };
    const editor = (el as unknown as { editor: { schema: { nodeFromJSON(json: unknown): Doc } } }).editor;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const docOf = (entryId: string) => editor.schema.nodeFromJSON(project.entries.find((e: { id: string }) => e.id === entryId).content);
    const find = (doc: Doc, words: string, nth = 0) => {
      const found: number[] = [];
      doc.descendants((n, pos) => {
        if (!n.isText) return;
        for (let at = n.text!.indexOf(words); at >= 0; at = n.text!.indexOf(words, at + 1)) found.push(pos + at);
      });
      return found[nth];
    };
    const uuid = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
    const ids: Record<string, string> = {};
    const all: unknown[] = [];
    const add = (name: string, entryId: string, quote: string, fields: Record<string, unknown> = {}) => {
      ids[name] = uuid(all.length + 1);
      all.push({ id: ids[name], entryId, quote, text: `Comment ${name}.`, resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment", ...fields });
    };
    const anchorOf = (doc: Doc, from: number, quote: string, status = "attached", lost = false) => {
      const to = lost ? from : from + quote.length;
      const at = lost ? from : to;
      return {
        version: 1, from, to, entryRevision: 0, status, ...(lost ? { lost: true } : {}),
        prefix: doc.textBetween(Math.max(0, from - 48), from, "\n").slice(-48),
        suffix: doc.textBetween(at, Math.min(doc.content.size, at + 48), "\n").slice(0, 48),
      };
    };
    const [first, last] = a.sections;
    const one = docOf(first);
    const on = (words: string, nth = 0) => anchorOf(one, find(one, words, nth), words);
    if (a.kinds.includes("attached")) add("attached", first, "attached words", { anchor: on("attached words") });
    if (a.kinds.includes("lost")) add("lost", first, "lost words", { anchor: anchorOf(one, find(one, "gone"), "lost words", "detached", true) });
    if (a.kinds.includes("section")) add("section", first, "");
    if (a.kinds.includes("ambiguous")) add("ambiguous", first, "mirror words", { anchor: anchorOf(one, find(one, "mirror words"), "mirror words", "ambiguous") });
    if (a.kinds.includes("ticked")) add("ticked", first, "Then", { anchor: on("Then"), resolved: true });
    if (a.kinds.includes("deleted")) {
      // What a deleted section leaves: the comment, still with the spot of its words.
      for (const [name, n] of [["deleted", 9001], ["deleted2", 9002]] as const)
        add(name, uuid(n), `words of ${name}`, { anchor: { version: 1, from: 1, to: 1, entryRevision: 0, prefix: "", suffix: "", status: "detached", lost: true } });
    }
    const many: string[] = [];
    if (a.many) {
      const two = docOf(last);
      for (let k = 0; k < a.many; k++) {
        add(`many${k}`, last, a.words, { text: `Many ${k}.\nA second line.\nA third line.`, anchor: anchorOf(two, find(two, a.words), a.words) });
        many.push(ids[`many${k}`]);
      }
    }
    project.annotations = all;
    localStorage.setItem(key, JSON.stringify(project));
    return { ids, many };
  }, { sections, kinds, many: opts.many ?? 0, words: MANY_WORDS });
  await page.reload();
  await box.waitFor({ state: "visible", timeout: 30_000 });
  const { ids, many } = seeded;
  return { attached: ids.attached, lost: ids.lost, section: ids.section, ambiguous: ids.ambiguous, ticked: ids.ticked, deleted: ids.deleted, deleted2: ids.deleted2, many, sections };
}
