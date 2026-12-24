import { test, expect, type Page } from "@playwright/test";
import { seedSections, watchWrites } from "./helpers/sectionScroll";
import { editorCaughtUp } from "./editor-sync";

// SC-19 step 3 (master Decision 17, review B1): in "Scroll through sections" nothing is saved by looking. A section
// that ends in a table (so its editor adds an empty last paragraph when it loads: TrailingNode, made and held by
// SC-22's normalizeOnMount) with a comment on the paragraph before the table is mounted, repaired, scrolled past and
// out of the live set and back, by wheel, PageUp/PageDown, Home/End on the scroller and the scroll bar: at every stage
// no project, journal or preference write (a save of identical bytes counts), no revision change, the save status
// never "Unsaved edits" or "Saving", Undo greyed and Cmd+Z changing nothing. Its first real edit then saves the repair
// and the edit as one change, with the comment still on its words, through Undo, a project switch and a reload. A
// trial build (VITE_SC_TRIAL=1) also counts App's own mutations and save enqueues (window.__scCounts).
//
// Card says 30 sections with Section 12 as the repair section; with the live window's cap of 24 and overscan up to the
// cap (src/editor/sectionWindow.ts), Section 12 of 30 is live at every place the view can rest, so it could never be
// seen as a place-holder or evicted. Here: 50 sections, the repair section is Section 36 (notes/SC-19.md).
// The setting has no row until SC-18, so these tests store it in the project, as SC-3's helper does.

type Layout = "pages" | "continuous";
type Write = { op: "set" | "remove"; key: string; at: number; same?: boolean };
type Stored = {
  revision: number;
  order: string[];
  entries: { id: string; text: string; content: { content: { type: string; content?: unknown[] }[] }; contentRevision?: number }[];
  annotations?: { id: string; anchor?: { from: number; to: number; status: string; entryRevision: number } }[];
};

const COUNT = 50;
const N = 36; // the repair section
const ID = `00000000-0000-4000-8000-${String(N).padStart(12, "0")}`;
const trialBuild = process.env.VITE_SC_TRIAL === "1";

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", content: [p(text)] });
const TABLE = { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c"), cell("d")] }] };
const LINE = `Section ${N} has the note here, and after this long sentence a table follows.`;
const blocks = (i: number) => (i === N - 1 ? [p(LINE), TABLE] : [p(`Section ${i + 1} body text.`)]);
// The comment on "note": positions and context as src/editor/commentAnchors.ts takes them (48 characters each side,
// blocks joined by "\n"), in the saved document. Re-read from the editor itself below.
const NOTE = {
  id: "c-note",
  entryId: ID,
  quote: "note",
  text: "Check this.",
  resolved: false,
  createdAt: "2026-12-16T00:00:00.000Z",
  kind: "comment",
  anchor: { version: 1, from: 20, to: 24, entryRevision: 0, prefix: `Section ${N} has the `, suffix: " here, and after this long sentence a table foll", status: "attached" },
};
const SAVED = ["paragraph", "table"];
const REPAIRED = ["paragraph", "table", "paragraph"];

const slot = (page: Page, id: string) => page.locator(`.section-slot[data-entry="${id}"]`);
const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const undoButton = (page: Page) => page.locator('.format-bar button[aria-label="Undo"]');

/**
 * Every localStorage set and removal, apart, and every time the save status shows anything but "Saved", from before
 * the first page script runs (the helper's watchWrites does not tell a set from a removal).
 */
async function watchAll(page: Page) {
  await watchWrites(page);
  await page.addInitScript(() => {
    const win = window as unknown as { __sc19?: { writes: Write[]; status: { state: string; at: number }[] } };
    if (win.__sc19) return;
    const box = (win.__sc19 = { writes: [] as Write[], status: [] as { state: string; at: number }[] });
    const set = Storage.prototype.setItem;
    const get = Storage.prototype.getItem;
    const remove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      box.writes.push({ op: "set", key, at: performance.now(), same: get.call(this, key) === value });
      return set.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key: string) {
      box.writes.push({ op: "remove", key, at: performance.now() });
      return remove.call(this, key);
    };
    let last = "";
    const check = () => {
      const el = document.querySelector(".save-status");
      const state = el ? ["pending", "saving", "error"].find((s) => el.classList.contains(s)) ?? "saved" : "";
      if (state !== last) {
        last = state;
        if (state && state !== "saved") box.status.push({ state, at: performance.now() });
      }
    };
    new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
}

/**
 * Page errors and the app's own warnings of a write or edit it dropped, or a held repair it could not compose (the
 * first edit then falls back to its own transaction, which the comment check alone cannot tell): there must be none.
 */
function watchProblems(page: Page): string[] {
  const seen: string[] = [];
  page.on("pageerror", (error) => seen.push(`page error: ${error.message}`));
  page.on("console", (message) => {
    const text = message.text();
    if (["An edit from a section editor out of view was dropped", "Stale write dropped", "Section history dropped", "Held repair not composed"].some((w) => text.includes(w)))
      seen.push(text);
  });
  return seen;
}

const now = (page: Page) => page.evaluate(() => performance.now());
const writesSince = (page: Page, mark: number) =>
  page.evaluate((m) => (window as unknown as { __sc19: { writes: Write[] } }).__sc19.writes.filter((w) => w.at > m), mark);
const statusSince = (page: Page, mark: number) =>
  page.evaluate((m) => (window as unknown as { __sc19: { status: { state: string; at: number }[] } }).__sc19.status.filter((s) => s.at > m).map((s) => s.state), mark);
const counts = (page: Page) =>
  page.evaluate(() => ({ mutate: 0, enqueue: 0, ...((window as unknown as { __scCounts?: Record<string, number> }).__scCounts ?? {}) }));
const kindOf = (key: string) =>
  key.startsWith("folio.preview.project.") ? "project"
    : key.startsWith("folio.recovery.") || key.startsWith("folio.recovery-entry.") ? "journal"
    : key.startsWith("folio.preview.history.") || key.startsWith("folio.preview.snapshots.") ? "history"
    : "preference";

async function stored(page: Page): Promise<Stored> {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project.") && JSON.parse(localStorage.getItem(k)!).title === "Scroll trial")!;
    return JSON.parse(localStorage.getItem(key)!);
  });
}
const types = (content: { content: { type: string }[] }) => content.content.map((b) => b.type);

/** The repair section's editor document: block types, the last paragraph's text, the text under the comment. */
const shown = (page: Page) =>
  editorOf(page, N).evaluate((el, at) => {
    const ed = (el as unknown as { editor: { state: { doc: { content: { content: { type: { name: string } }[] }; lastChild: { textContent: string }; textBetween(f: number, t: number): string } } } }).editor;
    const doc = ed.state.doc;
    return { types: doc.content.content.map((n) => n.type.name), last: doc.lastChild.textContent, note: doc.textBetween(at.from, at.to) };
  }, { from: NOTE.anchor.from, to: NOTE.anchor.to });

const frames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const scrollTop = (page: Page) => page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
const isLive = (page: Page, n: number) => slot(page, idOf(n)).locator(".ProseMirror").count().then((c) => c === 1);
const isPlaceholder = (page: Page, n: number) => slot(page, idOf(n)).locator(".section-placeholder").count().then((c) => c === 1);
const inView = (page: Page, n: number) =>
  page.evaluate((id) => {
    const sc = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    const r = document.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect();
    return r.bottom > sc.top + 40 && r.top < sc.bottom - 40;
  }, idOf(n));
const liveInView = async (page: Page, n: number) => (await inView(page, n)) && (await isLive(page, n));

async function wheelUntil(page: Page, dy: number, done: () => Promise<boolean>, what: string, max = 120) {
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < max; i++) {
    if (await done()) return;
    await page.mouse.wheel(0, dy);
    await frames(page);
  }
  expect(await done(), what).toBe(true);
}

/** Keys sent to the scroller itself (focused, never an editor): each must move the view. */
async function keyOnScroller(page: Page, key: string, times = 1) {
  const scroller = page.locator(".writer-scroll");
  await scroller.evaluate((el) => {
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
  });
  await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains("writer-scroll"))).toBe(true);
  for (let i = 0; i < times; i++) {
    const before = await scrollTop(page);
    await page.keyboard.press(key);
    await expect.poll(() => scrollTop(page), { message: `${key} moves the view` }).not.toBe(before);
    await frames(page);
  }
}

/** Sets the scroller's scrollTop, as the scroll bar does: to a number, or to the repair section's top. */
async function scrollBarTo(page: Page, top: number | "section") {
  const before = await scrollTop(page);
  await page.locator(".writer-scroll").evaluate((el, at) => {
    const target = at.top ?? el.scrollTop + document.querySelector(`.section-slot[data-entry="${at.id}"]`)!.getBoundingClientRect().top - el.getBoundingClientRect().top;
    el.scrollTop = target;
  }, { top: top === "section" ? null : top, id: ID });
  await frames(page);
  expect(await scrollTop(page), "the scroll bar moved the view").not.toBe(before);
}

/** Clicks in a section's first line (a selection, not an edit) and waits until its editor has read the caret. */
async function caretIn(page: Page, n: number) {
  const line = editorOf(page, n).locator(":scope > p").first();
  await line.scrollIntoViewIfNeeded();
  const box = (await line.boundingBox())!;
  await page.mouse.click(box.x + 8, box.y + box.height / 2);
  await editorCaughtUp(editorOf(page, n));
}

/** Clicks into the repair section's added empty last paragraph. */
async function caretInAddedParagraph(page: Page) {
  const last = editorOf(page, N).locator(":scope > p").last();
  await last.scrollIntoViewIfNeeded();
  const box = (await last.boundingBox())!;
  await page.mouse.click(box.x + 8, box.y + box.height / 2);
  await editorCaughtUp(editorOf(page, N));
  const inLast = await editorOf(page, N).evaluate((el) => {
    const s = (el as unknown as { editor: { state: { doc: { content: { size: number } }; selection: { head: number } } } }).editor.state;
    return s.selection.head === s.doc.content.size - 1;
  });
  expect(inLast, "the caret in the added last paragraph").toBe(true);
}

async function open(page: Page, layout: Layout) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchAll(page);
  await seedSections(page, { count: COUNT, scroll: true, blocks });
  await page.evaluate(({ layout, note }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const proj = JSON.parse(localStorage.getItem(key)!);
    proj.pageLayout = { paper: "letter", margin: 96, ...(proj.pageLayout ?? {}), zoom: 100, mode: layout };
    proj.annotations = [note];
    localStorage.setItem(key, JSON.stringify(proj));
  }, { layout, note: NOTE });
  const seeded = await stored(page);
  // Hand-test line 16 uses this project: SC19_DUMP=1 prints it (notes/SC-19.md).
  if (process.env.SC19_DUMP === "1") console.log(`SC-19 seeded project JSON (${layout}): ${JSON.stringify(seeded)}`);
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  // Watched from here: the reload above cancels loads (WebKit reports those as page errors).
  problems = watchProblems(page);
  return seeded;
}

let problems: string[] = [];

type Look = { layout: Layout; seeded: Stored; mark: number; counts: { mutate: number; enqueue: number }; rows: string[]; caretTabs: number };

/**
 * One stage of looking: a whole save interval later (the queue's 250 ms wait and its 2 s longest, and some), nothing
 * written since the mark, nothing counted, the stored project and section as seeded, the status never other than
 * "Saved", and Undo greyed: nothing on the page can be taken back (`undo`: something can, in whatever section; CONTRACTS
 * K6.3). Writes are checked first: they are what this card guards.
 */
async function stage(page: Page, look: Look, name: string, undo: "greyed" | "lit" = "greyed") {
  await page.waitForTimeout(2_600);
  const s = await stored(page);
  const entry = s.entries.find((e) => e.id === ID)!;
  const was = look.seeded.entries.find((e) => e.id === ID)!;
  const writes = await writesSince(page, look.mark);
  const statuses = await statusSince(page, look.mark);
  const c = await counts(page);
  const undoDisabled = await undoButton(page).isDisabled();
  const row = { stage: name, revision: s.revision, contentRevision: entry.contentRevision ?? 0, status: await page.locator(".save-status").getAttribute("class"),
    undoDisabled, writes: writes.map((w) => `${w.op} ${w.key}`), statuses, counts: c, placeholder: await isPlaceholder(page, N) };
  look.rows.push(JSON.stringify(row));
  console.log(`SC-19 look-only ${look.layout}: ${JSON.stringify(row)}`);
  expect(writes, `${name}: zero project, journal or preference writes`).toEqual([]);
  if (trialBuild) expect(c, `${name}: no mutation and no save enqueued`).toEqual(look.counts);
  expect(s.revision, `${name}: project revision unchanged`).toBe(look.seeded.revision);
  expect({ content: entry.content, contentRevision: entry.contentRevision }, `${name}: Section ${N} as saved`)
    .toEqual({ content: was.content, contentRevision: was.contentRevision });
  expect(statuses, `${name}: the save status never left "Saved"`).toEqual([]);
  expect(undoDisabled, `${name}: Undo ${undo}`).toBe(undo === "greyed");
}

/**
 * Places the caret in section `n` while looking. Moving the caret to another section rewrites the open tabs list
 * (`personal-word.tabs`) with the same bytes, in or out of the mode (useTabSync maps the tabs on every change of the
 * caret's section; notes/SC-19.md): that one write, identical bytes, is the only one allowed here, and the stages
 * count from after it. Scrolling never moves the caret, so no scroll stage gets this allowance.
 */
async function lookCaret(page: Page, look: Look, n: number) {
  const from = await now(page);
  await caretIn(page, n);
  await page.waitForTimeout(600);
  const writes = await writesSince(page, from);
  expect(writes.filter((w) => !(w.op === "set" && w.key === "personal-word.tabs" && w.same)), `caret to Section ${n}: no write but the open tabs, same bytes`).toEqual([]);
  look.caretTabs += writes.length;
  look.mark = await now(page);
}

/** Cmd+Z in the repair section with nothing of the writer's to undo: nothing changes, nothing is written. */
async function undoChangesNothing(page: Page, look: Look, name: string) {
  const before = await shown(page);
  await page.keyboard.press("Meta+z");
  await stage(page, look, `${name}, then Cmd+Z`);
  expect(await shown(page), `${name}: Cmd+Z changed nothing`).toEqual(before);
}

/** Opens, takes the mark once saving is idle, then mounts, repairs and looks at the repair section. */
async function lookAround(page: Page, layout: Layout): Promise<Look> {
  const seeded = await open(page, layout);
  const was = seeded.entries.find((e) => e.id === ID)!;
  expect(types(was.content), "seeded: ends in the table, no paragraph after it").toEqual(SAVED);
  expect(await isPlaceholder(page, N), `Section ${N} is still a place-holder at the start`).toBe(true);
  await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => {
      const w = (window as unknown as { __sc19: { writes: Write[] } }).__sc19.writes;
      return performance.now() - (w.length ? w[w.length - 1].at : 0) >= 2_500;
    }), { timeout: 30_000, intervals: [250] })
    .toBe(true);
  const look: Look = { layout, seeded, mark: await now(page), counts: await counts(page), rows: [], caretTabs: 0 };
  await stage(page, look, "opened");

  // Mount and repair, by wheel.
  await wheelUntil(page, 800, () => liveInView(page, N), `Section ${N} mounts and comes into view`);
  await stage(page, look, "mounted");
  const repaired = await shown(page);
  expect(repaired, "the editor shows the repair: an empty paragraph after the table").toEqual({ types: REPAIRED, last: "", note: "note" });
  await stage(page, look, "repaired");
  await lookCaret(page, look, N); // looking includes placing the caret
  await undoChangesNothing(page, look, "caret in it");
  return look;
}

/** Leaves the caret in a section near the end, so the repair section can leave the live set. */
async function caretAway(page: Page, look: Look, n: number) {
  await wheelUntil(page, 800, () => liveInView(page, n), `Section ${n} in view`);
  await lookCaret(page, look, n);
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    test(`looking writes nothing (wheel, PageUp/PageDown, Home/End, scroll bar); the first edit saves the repair and "Z" once, comment attached`, async ({ page }) => {
      test.setTimeout(300_000);
      const look = await lookAround(page, layout);

      // To the bottom by wheel; the caret to the last section.
      await caretAway(page, look, COUNT);
      await stage(page, look, "bottom (wheel), caret in the last section");
      // Home on the scroller: to the top, the repair section leaves the live set.
      await keyOnScroller(page, "Home");
      await expect.poll(() => isPlaceholder(page, N), { message: `Home: Section ${N} evicted` }).toBe(true);
      await stage(page, look, "evicted (Home)");
      // PageDown twice from the top (room to move whatever the layout), still away from the section.
      await keyOnScroller(page, "PageDown", 2);
      await stage(page, look, "PageDown from the top");
      // End: back to the bottom, the section is live again.
      await keyOnScroller(page, "End");
      await expect.poll(() => isLive(page, N), { message: `End: Section ${N} back` }).toBe(true);
      await stage(page, look, "returned (End)");
      // PageUp (at least once: from the bottom there is always room) until it is in view.
      for (let i = 0; i < 60 && (i === 0 || !(await liveInView(page, N))); i++) await keyOnScroller(page, "PageUp");
      expect(await liveInView(page, N), `PageUp: Section ${N} in view`).toBe(true);
      await stage(page, look, "PageUp to the section");
      // The scroll bar: to the top (evicted), then to the section (back).
      await scrollBarTo(page, 0);
      await expect.poll(() => isPlaceholder(page, N), { message: `scroll bar to the top: Section ${N} evicted` }).toBe(true);
      await stage(page, look, "evicted (scroll bar)");
      await scrollBarTo(page, "section");
      await expect.poll(() => liveInView(page, N), { message: `scroll bar: Section ${N} back in view` }).toBe(true);
      await stage(page, look, "returned (scroll bar)");
      expect(await shown(page), "repaired again on its return").toEqual({ types: REPAIRED, last: "", note: "note" });
      await lookCaret(page, look, N);
      await undoChangesNothing(page, look, "returned, caret in it");
      // Back to the top by wheel, the caret moved out first: evicted once more.
      await lookCaret(page, look, N - 1);
      await wheelUntil(page, -800, () => isPlaceholder(page, N), `wheel back to the top: Section ${N} evicted`);
      await stage(page, look, "evicted (wheel back to the top)");
      console.log(`SC-19 look-only ${layout}: caret moves while looking wrote personal-word.tabs (same bytes) ${look.caretTabs} times`);

      // The first real edit: "Z" in the added paragraph. One mutation, one enqueue; the journal's sets and removals
      // recorded apart from the project's final write.
      await wheelUntil(page, 800, () => liveInView(page, N), `Section ${N} back for the edit`);
      await caretInAddedParagraph(page);
      const before = { mark: await now(page), counts: await counts(page), revision: (await stored(page)).revision };
      await page.keyboard.type("Z");
      await expect(editorOf(page, N).locator(":scope > p").last()).toHaveText("Z");
      await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(2_600);
      const writes = await writesSince(page, before.mark);
      const byKind = (k: string) => writes.filter((w) => kindOf(w.key) === k).map((w) => `${w.op} ${w.key}`);
      console.log(`SC-19 first edit ${layout}: project ${JSON.stringify(byKind("project"))}; journal ${JSON.stringify(byKind("journal"))}; history ${JSON.stringify(byKind("history"))}; preference ${JSON.stringify(byKind("preference"))}`);
      expect(byKind("project"), "one final project write").toHaveLength(1);
      expect(byKind("project")[0]).toMatch(/^set /);
      if (trialBuild) {
        const c = await counts(page);
        expect({ mutate: c.mutate - before.counts.mutate, enqueue: c.enqueue - before.counts.enqueue }, "one logical mutation and one enqueue").toEqual({ mutate: 1, enqueue: 1 });
      }
      const edited = await stored(page);
      expect(edited.revision).toBe(before.revision + 1);
      const entry = edited.entries.find((e) => e.id === ID)!;
      expect(types(entry.content), "saved: the table, the added paragraph").toEqual(REPAIRED);
      expect(JSON.stringify(entry.content.content[2]), "the added paragraph holds Z").toContain('"text":"Z"');
      const note = edited.annotations!.find((a) => a.id === "c-note")!;
      expect(note.anchor!.status, "the comment stays attached").toBe("attached");
      expect(note.anchor!.entryRevision).toBe(entry.contentRevision ?? 0);
      expect((await shown(page)).note).toBe("note");

      // Undo takes back Z only; a switch to another project and back; a reload.
      await page.keyboard.press("Meta+z");
      await expect(editorOf(page, N).locator(":scope > p").last()).toHaveText("");
      await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(2_600);
      const tabs = page.getByRole("navigation", { name: "Open projects" });
      await tabs.getByRole("button", { name: "Projects", exact: true }).click();
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await page.getByLabel("Project title").fill("Another project");
      await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
      await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 30_000 });
      await tabs.getByRole("button", { name: "Scroll trial", exact: true }).click();
      await expect(editorOf(page, N)).toBeVisible({ timeout: 30_000 });
      expect(await shown(page), "after the switch").toEqual({ types: REPAIRED, last: "", note: "note" });
      await page.waitForTimeout(2_600);
      expect(problems, "no page error, dropped write or uncomposed repair").toEqual([]);
      await page.reload();
      await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
      const last = await stored(page);
      const kept = last.entries.find((e) => e.id === ID)!;
      expect(types(kept.content), "after the reload: the table and the added paragraph").toEqual(REPAIRED);
      expect(kept.text).not.toContain("Z");
      expect(last.annotations!.find((a) => a.id === "c-note")!.anchor!.status, "the comment still attached").toBe("attached");
      await wheelUntil(page, 800, () => liveInView(page, N), `Section ${N} after the reload`);
      expect(await shown(page), "shown after the reload").toEqual({ types: REPAIRED, last: "", note: "note" });
      console.log(`SC-19 look-only ${layout} stages:\n${look.rows.join("\n")}`);
    });

    test("a compound first edit (a pasted table: TrailingNode appends a paragraph) saves exactly the editor's document; a second eviction writes nothing", async ({ page }) => {
      test.setTimeout(300_000);
      const look = await lookAround(page, layout);
      await caretAway(page, look, COUNT);
      await keyOnScroller(page, "Home");
      await expect.poll(() => isPlaceholder(page, N), { message: `Home: Section ${N} evicted` }).toBe(true);
      await stage(page, look, "evicted (Home)");

      await wheelUntil(page, 800, () => liveInView(page, N), `Section ${N} back for the edit`);
      await caretInAddedParagraph(page);
      const before = { mark: await now(page), counts: await counts(page), revision: (await stored(page)).revision };
      await editorOf(page, N).evaluate((el) => {
        const data = new DataTransfer();
        data.setData("text/html", "<table><tbody><tr><td><p>e</p></td><td><p>f</p></td></tr></tbody></table>");
        data.setData("text/plain", "e\tf");
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
      });
      await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(2_600);
      const after = await shown(page);
      expect(after.types.at(-1), "TrailingNode appended a paragraph after the pasted table").toBe("paragraph");
      expect(after.types.filter((t) => t === "table"), "two tables now").toHaveLength(2);
      const writes = await writesSince(page, before.mark);
      expect(writes.filter((w) => kindOf(w.key) === "project"), "one final project write").toHaveLength(1);
      if (trialBuild) {
        const c = await counts(page);
        expect({ mutate: c.mutate - before.counts.mutate, enqueue: c.enqueue - before.counts.enqueue }, "one logical mutation and one enqueue").toEqual({ mutate: 1, enqueue: 1 });
      }
      const edited = await stored(page);
      expect(edited.revision).toBe(before.revision + 1);
      const entry = edited.entries.find((e) => e.id === ID)!;
      const editorDoc = await editorOf(page, N).evaluate((el) => (el as unknown as { editor: { getJSON(): unknown } }).editor.getJSON());
      expect(entry.content, "saved: exactly the editor's document (the repair, the paste and what was appended)").toEqual(editorDoc);
      const note = edited.annotations!.find((a) => a.id === "c-note")!;
      expect(note.anchor!.status, "the comment stays attached").toBe("attached");
      expect(after.note).toBe("note");

      // The second eviction and return, the caret elsewhere: nothing written, the saved document shown again.
      const second: Look = { ...look, seeded: edited, mark: await now(page), counts: await counts(page), rows: [], caretTabs: 0 };
      await caretAway(page, second, COUNT);
      await keyOnScroller(page, "Home");
      await expect.poll(() => isPlaceholder(page, N), { message: `second eviction of Section ${N}` }).toBe(true);
      await stage(page, second, "second eviction (Home)");
      await wheelUntil(page, 800, () => liveInView(page, N), `Section ${N} back after the second eviction`);
      await stage(page, second, "second return (wheel)", "lit"); // the paste is on the page again
      expect(await editorOf(page, N).evaluate((el) => el.contains(document.activeElement)), "the keyboard is not in it").toBe(false);
      expect(await editorOf(page, N).evaluate((el) => (el as unknown as { editor: { getJSON(): unknown } }).editor.getJSON())).toEqual(entry.content);

      // One list for the project: Cmd+Z from another section takes the paste back in its own, with what TrailingNode
      // appended; the repair stays. Then a reload.
      await page.keyboard.press("Meta+z");
      await expect.poll(async () => (await shown(page)).types, { message: "Undo takes back the paste and its appended paragraph" }).toEqual(REPAIRED);
      await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(2_600);
      expect(problems, "no page error, dropped write or uncomposed repair").toEqual([]);
      await page.reload();
      await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
      const last = await stored(page);
      expect(types(last.entries.find((e) => e.id === ID)!.content)).toEqual(REPAIRED);
      expect(last.annotations!.find((a) => a.id === "c-note")!.anchor!.status, "the comment still attached").toBe("attached");
      console.log(`SC-19 look-only (compound) ${layout} stages:\n${look.rows.join("\n")}\n${second.rows.join("\n")}`);
    });
  });
}
