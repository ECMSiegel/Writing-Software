import { test, expect, type Page } from "@playwright/test";
import { seedSections, watchWrites, writeKind, writesSince } from "./helpers/sectionScroll";

// SC-7: "Scroll through sections" in the app's one writing pane. Each section's body writes through its own mount;
// a key goes to the section that holds the caret; nothing is written by opening the mode (SC-22's held repairs).
// The setting has no row until SC-18, so these tests store it in the project, as SC-3's helper does.

type Layout = "pages" | "continuous";
const slots = (page: Page) => page.locator(".section-scroll > .section-slot");
const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });

/** The stored project, read straight from the browser preview's storage. */
async function stored(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!) as {
      revision: number;
      entries: { id: string; text: string; content: unknown; contentRevision?: number }[];
      annotations?: { id: string; entryId: string; anchor?: { from: number; to: number; status: string; entryRevision: number } }[];
    };
  });
}

/** Five sections in `layout`, the mode stored as given; `patch` edits the stored project before the last load. */
async function fixture(page: Page, layout: Layout, input: { scroll?: unknown; blocks?: (i: number) => unknown[]; annotations?: unknown[] } = {}) {
  const ids = await seedSections(page, { count: 5, ...("scroll" in input ? { scroll: input.scroll } : { scroll: true }), ...(input.blocks ? { blocks: input.blocks } : {}) });
  await page.evaluate(({ layout, annotations }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { paper: "letter", margin: 96, zoom: 100, ...(p.pageLayout ?? {}), mode: layout };
    if (annotations) p.annotations = annotations;
    localStorage.setItem(key, JSON.stringify(p));
  }, { layout, annotations: input.annotations });
  const before = await stored(page);
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 30_000 });
  return { ids, before };
}

/** Waits until no write has come for `quiet` ms (the save queue writes within 250 ms of an edit, 2 s at most). */
async function settle(page: Page, quiet = 2_500) {
  await expect
    .poll(() => page.evaluate((q) => {
      const writes = (window as unknown as { __writes?: { at: number }[] }).__writes ?? [];
      const last = writes.length ? writes[writes.length - 1].at : 0;
      return performance.now() - last >= q;
    }, quiet), { timeout: 30_000, intervals: [250] })
    .toBe(true);
}

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
const TABLE = { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c"), cell("d")] }] };
// Section 4 is saved ending in a rule, so its editor adds an empty last paragraph when it mounts (TrailingNode; SC-22
// makes it with normalizeOnMount and, in the mode, holds it). A table whose grid has a hole cannot be used here: a
// stored project holding one is refused when it loads (validateProject -> checkRustRules, src/model.ts), in the
// browser preview and the Mac app alike, so no editor ever mounts it (notes/SC-7.md).
const damaged = (i: number) =>
  i === 3 ? [p("Intro four"), TABLE, p("After the table is the note."), { type: "horizontalRule" }] : [p(`Section ${i + 1} body text.`)];
/** Section 4's editor document: its block types, read from the editor itself. */
const blockTypes = (page: Page, box = editorOf(page, 4)) =>
  box.evaluate((el) => {
    const doc = (el as unknown as { editor: { state: { doc: { content: { content: { type: { name: string } }[] } } } } }).editor.state.doc;
    return doc.content.content.map((n) => n.type.name);
  });
const REPAIRED = ["paragraph", "table", "paragraph", "horizontalRule", "paragraph"];
// The comment on "note", anchored in the saved (unrepaired) document: positions and context worked out with
// ProseMirror's own textBetween on this exact document (see notes/SC-7.md).
const NOTE = (entryId: string) => ({
  id: "c-note",
  entryId,
  quote: "note",
  text: "Check this.",
  resolved: false,
  createdAt: "2026-12-16T00:00:00.000Z",
  kind: "comment",
  anchor: { version: 1, from: 62, to: 66, entryRevision: 0, prefix: "a\nb\nc\nd\nAfter the table is the ", suffix: ".", status: "attached" },
});

for (const layout of ["pages", "continuous"] as const) {
  test.describe(`${layout === "pages" ? "Page view" : "continuous view"}`, () => {
    test("five sections in order, each with its own editor; a click puts the caret in that section", async ({ page }) => {
      const { ids } = await fixture(page, layout);
      await expect(slots(page)).toHaveCount(5);
      expect(await slots(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.entry))).toEqual(ids);
      await expect(page.getByRole("textbox", { name: /^Writing editor, Section \d$/ })).toHaveCount(5);
      await expect(page.locator(".writer")).toHaveCount(1);
      for (let n = 1; n <= 5; n++) {
        const box = editorOf(page, n);
        await box.scrollIntoViewIfNeeded();
        await slot(page, ids[n - 1]).getByText(`Section ${n} body text.`).click();
        await expect(box).toBeFocused();
        await expect(slot(page, ids[n - 1]).locator(".ProseMirror")).toHaveCount(1);
      }
    });

    test("Bold twice in Section 1, then typing in Section 3, changes only Section 3; a change in 1 meanwhile goes to 1; back in 1 one bar and one footer", async ({ page }) => {
      await watchWrites(page);
      const { ids, before } = await fixture(page, layout);
      const bold = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Bold/ });
      await slot(page, ids[0]).getByText("Section 1 body text.").click();
      await bold.click();
      await expect(bold).toHaveAttribute("aria-pressed", "true");
      await bold.click();
      await expect(bold).toHaveAttribute("aria-pressed", "false");
      await slot(page, ids[2]).getByText("Section 3 body text.").click();
      await page.keyboard.press("End");
      await editorOf(page, 3).pressSequentially("X");
      await expect(slot(page, ids[2])).toContainText("X");
      await settle(page, 1_000);
      const after = await stored(page);
      for (const [i, id] of ids.entries()) {
        const was = before.entries.find((e) => e.id === id)!;
        const now = after.entries.find((e) => e.id === id)!;
        if (i === 2) {
          expect(now.text).toContain("X");
          expect(JSON.stringify(now.content)).not.toContain("bold");
        } else {
          expect(now.content, `Section ${i + 1} is untouched`).toEqual(was.content);
          expect(now.text).toBe(was.text);
        }
      }
      // Origin: while Section 3 holds the caret, a change made in Section 1's own editor (no focus move) is
      // written to Section 1, once, and Section 3 keeps its text.
      await editorOf(page, 1).evaluate((el) => {
        const editor = (el as unknown as { editor: { commands: { insertContentAt(pos: number, text: string): boolean } } }).editor;
        editor.commands.insertContentAt(1, "Y");
      });
      await expect(editorOf(page, 3)).toBeFocused();
      await settle(page, 1_000);
      const origin = await stored(page);
      expect(origin.revision, "one write for the change in Section 1").toBe(after.revision + 1);
      expect(origin.entries.find((e) => e.id === ids[0])!.text).toBe("YSection 1 body text.");
      expect(origin.entries.find((e) => e.id === ids[2])!.content).toEqual(after.entries.find((e) => e.id === ids[2])!.content);
      await slot(page, ids[0]).getByText("YSection 1 body text.").click();
      await expect(editorOf(page, 1)).toBeFocused();
      await expect(bold).toHaveCount(1);
      await expect(bold).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".format-bar")).toHaveCount(1);
      await expect(page.locator(".pane-footer")).toHaveCount(1);
    });

    test("no write on mount: a section needing a repair is repaired on screen and nothing is saved until the first real edit", async ({ page }) => {
      await watchWrites(page);
      const { ids, before } = await fixture(page, layout, { blocks: damaged, annotations: [NOTE("00000000-0000-4000-8000-000000000004")] });
      const four = slot(page, ids[3]);
      await four.scrollIntoViewIfNeeded();
      // The repair is in the editor: an empty paragraph after the rule.
      await expect.poll(() => blockTypes(page)).toEqual(REPAIRED);
      await page.waitForTimeout(300); // past Tiptap's create, which runs in a timeout after mount
      // Looking includes placing the caret: a click is a selection, not an edit.
      await four.getByText("Intro four").click();
      await expect(editorOf(page, 4)).toBeFocused();
      await settle(page);
      const looked = (await writesSince(page, 0)).filter((w) => writeKind(w.key) !== "ui");
      expect(looked, "nothing written by opening the mode and placing the caret").toEqual([]);
      const still = await stored(page);
      expect(still.revision).toBe(before.revision);
      expect(still.entries.find((e) => e.id === ids[3])!.content).toEqual(before.entries.find((e) => e.id === ids[3])!.content);

      // Type Z at the start of the paragraph after the table: one saved change holds the repair and the Z.
      await four.getByText("After the table is the note.").click({ position: { x: 1, y: 5 } });
      await page.keyboard.type("Z");
      await expect(four).toContainText("ZAfter the table");
      await settle(page, 1_000);
      const edited = await stored(page);
      expect(edited.revision).toBe(before.revision + 1);
      const entry = edited.entries.find((e) => e.id === ids[3])!;
      expect(entry.text).toContain("ZAfter the table is the note.");
      const savedTypes = (c: unknown) => (c as { content: { type: string }[] }).content.map((b) => b.type);
      expect(savedTypes(entry.content), "the saved document holds the repair").toEqual(REPAIRED);
      const note = edited.annotations!.find((a) => a.id === "c-note")!;
      expect(note.anchor!.status).toBe("attached");
      expect(note.anchor!.entryRevision).toBe(entry.contentRevision ?? 0);
      const textAt = (a: { from: number; to: number }) => editorOf(page, 4).evaluate((el, r) => {
        const ed = (el as unknown as { editor: { state: { doc: { textBetween(f: number, t: number): string } } } }).editor;
        return ed.state.doc.textBetween(r.from, r.to);
      }, a);
      expect(await textAt(note.anchor!)).toBe("note");

      // Undo takes back only the Z; the repair and the comment stay, through a switch away and back and a reload.
      await page.keyboard.press("ControlOrMeta+z");
      await expect(four).not.toContainText("ZAfter");
      expect(await blockTypes(page)).toEqual(REPAIRED);
      await slot(page, ids[0]).getByText("Section 1 body text.").click();
      await four.getByText("After the table is the note.").click();
      await settle(page, 1_000);
      await page.reload();
      await expect(editorOf(page, 4)).toBeVisible({ timeout: 30_000 });
      const last = await stored(page);
      const kept = last.entries.find((e) => e.id === ids[3])!;
      expect(kept.text).not.toContain("Z");
      expect(kept.text).toContain("After the table is the note.");
      expect(savedTypes(kept.content)).toEqual(REPAIRED);
      expect(await blockTypes(page)).toEqual(REPAIRED);
      const kn = last.annotations!.find((a) => a.id === "c-note")!;
      expect(kn.anchor!.status).toBe("attached");
      expect(await textAt(kn.anchor!)).toBe("note");
    });

    // Card step 8 asked this case to prove today's write on mount. From a stored project there is none: the one
    // repair a stored section can need on mount (TrailingNode's last paragraph) is made and saved with its first edit
    // outside the mode, and a table needing its grid repaired cannot be loaded (notes/SC-7.md). So it records today.
    test("outside the mode, opening the same section and placing the caret writes nothing; its first edit saves the repair with it, as today", async ({ page }) => {
      await watchWrites(page);
      const { ids, before } = await fixture(page, layout, { blocks: damaged, scroll: undefined });
      await expect(page.locator(".section-scroll")).toHaveCount(0);
      await page.locator('.sidebar-group[data-group="manuscript"] .entry-row').filter({ hasText: /^Section 4/ }).first().click();
      const box = page.getByRole("textbox", { name: "Writing editor", exact: true });
      await expect(box).toContainText("Intro four");
      await page.waitForTimeout(300);
      await box.getByText("Intro four").click();
      await settle(page);
      const opened = await blockTypes(page, box);
      console.log(`SC-7 ordinary path (${layout}): blocks after opening and a click ${JSON.stringify(opened)}`);
      expect((await writesSince(page, 0)).filter((w) => writeKind(w.key) !== "ui")).toEqual([]);
      expect((await stored(page)).revision).toBe(before.revision);
      await box.getByText("After the table is the note.").click({ position: { x: 1, y: 5 } });
      await page.keyboard.type("Z");
      await settle(page, 1_000);
      const edited = await stored(page);
      expect(edited.revision).toBe(before.revision + 1);
      const entry = edited.entries.find((e) => e.id === ids[3])!;
      expect(entry.text).toContain("ZAfter the table is the note.");
      expect((entry.content as { content: { type: string }[] }).content.map((b) => b.type)).toEqual(REPAIRED);
    });
  });
}

// SC-6 step 6 / SD14, re-measured with the real shell (notes/SC-6.md): key to the next frame with 24 live bodies
// sharing the shell's re-render, against the same project with the mode off, in one session. Logged, not asserted.
test("timing: key to next frame, 24 live bodies against one (logged only)", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const words = Array.from({ length: 1_500 }, (_, i) => `word${i % 101}`).join(" ");
  const blocks = (i: number) => [p(`S${i + 1} ${words}`)];
  const ids = await seedSections(page, { count: 24, scroll: false, blocks });
  const keys = async () => {
    await page.evaluate(() => {
      const w = window as unknown as { __keys: number[]; __keysOn?: boolean };
      w.__keys = [];
      if (w.__keysOn) return;
      w.__keysOn = true;
      window.addEventListener("keydown", (event) => {
        const t = event.timeStamp;
        requestAnimationFrame(() => w.__keys.push(performance.now() - t));
      }, true);
    });
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("x");
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(200);
    const all = (await page.evaluate(() => (window as unknown as { __keys: number[] }).__keys)).slice(10);
    const sorted = [...all].sort((a, b) => a - b);
    const at = (q: number) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] * 10) / 10;
    return { n: all.length, median: at(0.5), p95: at(0.95), max: at(1) };
  };
  const setMode = async (on: boolean) => {
    await page.evaluate((v) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const proj = JSON.parse(localStorage.getItem(key)!);
      proj.settings = { ...(proj.settings ?? {}), "writing.scrollThroughSections": v };
      proj.pageLayout = { paper: "letter", margin: 96, zoom: 100, ...(proj.pageLayout ?? {}), mode: "pages" };
      localStorage.setItem(key, JSON.stringify(proj));
    }, on);
    await page.reload();
    await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
  };
  await setMode(false);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  const one = await keys();
  await setMode(true);
  await expect(page.getByRole("textbox", { name: /^Writing editor, Section \d+$/ })).toHaveCount(24, { timeout: 60_000 });
  await slot(page, ids[0]).locator(".ProseMirror").click();
  const many = await keys();
  const line = `SC-7 timing (Page view, 24 x 1,500 words): one body ${JSON.stringify(one)}; 24 live bodies, shared tick ${JSON.stringify(many)}`;
  console.log(line);
  await testInfo.attach("timing", { body: line, contentType: "text/plain" });
  expect(one.n).toBeGreaterThan(40);
  expect(many.n).toBeGreaterThan(40);
});
