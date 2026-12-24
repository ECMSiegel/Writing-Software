import { expect, test, type Page } from "@playwright/test";
import { watchWrites, writesSince } from "./helpers/sectionScroll";

// C16: tasks are gone; an old one reads as an ordinary comment (K7.6). Loading, comparing and repairing use the
// stored data as it is: opening a project writes nothing, and only the writer's first change saves the new form.
// Browser preview storage only.

const WRITE = "Two copies of this project disagree.";
const RESTORED = "Version restored. Your previous writing is kept in a safety snapshot.";
const PASSAGE = "Restored with a checked safety snapshot.";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [text ? para(text) : { type: "paragraph" }] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });
const RAGGED = { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] };
const WORDS = ["The shared words stay here.", "Then a heron stood there.", "Last line."];
const OTHER = ["The shared words stay here.", "Then a swan stood there.", "Last line."];

const editor = (page: Page) => page.getByRole("textbox", { name: /Writing editor/ }).first();
const dialog = (page: Page) => page.getByRole("dialog");

/** The saved project titled `title` (the only one when not named). */
const stored = (page: Page, title?: string) =>
  page.evaluate((title) => {
    const all = Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project.")).map((k) => JSON.parse(localStorage.getItem(k)!));
    return title ? all.find((p) => p.title === title) : all[0];
  }, title) as Promise<any>;
const kinds = async (page: Page, title?: string) => (await stored(page, title)).annotations.map((a: any) => a.kind);
const linesOf = (p: any) =>
  p.entries.find((e: any) => e.id === p.order[0]).content.content.map((b: any) => (b.content ?? []).map((c: any) => c.text ?? "").join(""));
/** Each saved comment: its words and place, how it was let go, or "section"; "stale" when its stamp is not its section's. */
const notes = (p: any) =>
  p.annotations.map((a: any) => {
    if (!a.anchor) return "section";
    const stale = a.anchor.entryRevision !== (p.entries.find((e: any) => e.id === a.entryId).contentRevision ?? 0) ? " stale" : "";
    return a.anchor.status === "attached" ? `${a.quote}@${a.anchor.from}${stale}` : a.anchor.lost ? `lost@${a.anchor.from}` : "detached";
  });
/** What a writer can see of a project: its words and its comments, without the stamps a change moves. */
const seen = (p: any) => ({
  lines: linesOf(p),
  comments: p.annotations.map(({ anchor, ...a }: any) => ({ ...a, kind: "comment", ...(anchor && { anchor: { ...anchor, entryRevision: 0 } }) })),
});

/** Every write to a project, its history, its snapshots or its journal, since this page loaded. */
const written = async (page: Page) =>
  (await writesSince(page, 0)).map((w) => w.key).filter((k) => /^folio\.(preview\.(project|history|snapshots)\.|recovery)/.test(k));
/** Waits until no write has come for `quiet` ms (the save queue writes within 250 ms of an edit, 2 s at most). */
async function settle(page: Page, quiet = 2_500) {
  await expect
    .poll(() => page.evaluate((q) => {
      const writes = (window as unknown as { __writes?: { at: number }[] }).__writes ?? [];
      return performance.now() - (writes.at(-1)?.at ?? 0) >= q;
    }, quiet), { timeout: 30_000, intervals: [250] })
    .toBe(true);
}
const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

async function create(page: Page, title: string) {
  await watchWrites(page);
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

type Spec = {
  quote: string;
  kind: "task" | "comment";
  /** "words": anchored on its quote; "none": the old form with no anchor; "lost": deleted words, at the start of `at`. */
  form?: "words" | "none" | "lost";
  at?: string;
};
/**
 * The project's one section holds `lines` (and `more` blocks) with these comments, saved at `revision`; it opens at
 * the next load. Anchors are made with the editor's own schema, as the app makes them. `version`: a named snapshot.
 */
async function seed(page: Page, input: { lines: string[]; comments: Spec[]; more?: unknown[]; revision?: number; version?: { name: string; lines: string[]; comments: Spec[] } }) {
  const project = await editor(page).evaluate((el, a) => {
    type Doc = { content: { size: number }; textBetween(f: number, t: number, s?: string): string; descendants(f: (n: { isText: boolean; text?: string }, pos: number) => void): void };
    const schema = (el as unknown as { editor: { schema: { nodeFromJSON(json: unknown): Doc } } }).editor.schema;
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const section = p.entries.find((e: { kind: string }) => e.kind === "section");
    const made = (lines: string[], specs: Spec[], more: unknown[] = []) => {
      const content = { type: "doc", content: [...lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })), ...more] };
      const doc = schema.nodeFromJSON(content);
      const find = (words: string) => {
        let at = -1;
        doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text!.includes(words)) at = pos + n.text!.indexOf(words); });
        return at;
      };
      const annotations = specs.map((c, i) => {
        const base = { id: `00000000-0000-4000-a000-${String(i + 1).padStart(12, "0")}`, entryId: section.id, quote: c.quote, text: `Note ${i + 1}`,
          resolved: false, createdAt: "2026-12-01T00:00:00.000Z", kind: c.kind };
        if (c.form === "none" || !c.quote) return base;
        const lost = c.form === "lost";
        const from = find(lost ? c.at! : c.quote), to = lost ? from : from + c.quote.length;
        return { ...base, anchor: { version: 1, from, to, entryRevision: 0,
          prefix: doc.textBetween(Math.max(0, from - 48), from, "\n").slice(-48),
          suffix: doc.textBetween(to, Math.min(doc.content.size, to + 48), "\n").slice(0, 48),
          status: lost ? "detached" : "attached", ...(lost && { lost: true }) } };
      });
      return { entry: { ...section, content, text: lines.join("\n") }, annotations };
    };
    const now = made(a.lines, a.comments, a.more);
    const next = { ...p, revision: a.revision ?? p.revision, entries: p.entries.map((e: { id: string }) => (e.id === section.id ? now.entry : e)), annotations: now.annotations };
    // `entries` last, as the preview writes a project: its save compares the two texts at one revision.
    const { entries, ...rest } = next;
    localStorage.setItem(key, JSON.stringify({ ...rest, entries }));
    if (a.version) {
      const old = made(a.version.lines, a.version.comments);
      const project = { ...next, entries: next.entries.map((e: { id: string }) => (e.id === section.id ? old.entry : e)), annotations: old.annotations };
      localStorage.setItem("folio.preview.snapshots." + p.id, JSON.stringify([{ id: crypto.randomUUID(), name: a.version.name, createdAt: "2026-12-01T00:00:00.000Z", project }]));
    }
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
    return next;
  }, input);
  return project as any;
}

/** A recovery journal of `p` at `revision`: its section's first line is `first` when given, else the same writing. */
const journal = (page: Page, p: any, revision: number, first?: string) =>
  page.evaluate(({ p, revision, first }) => {
    const { entries, ...header } = p;
    const section = entries.find((e: { kind: string }) => e.kind === "section");
    const content = first ? { ...section.content, content: [{ type: "paragraph", content: [{ type: "text", text: first }] }, ...section.content.content.slice(1)] } : section.content;
    localStorage.setItem("folio.recovery." + p.id, JSON.stringify({ ...header, revision, entryIds: entries.map((e: { id: string }) => e.id), journaled: [section.id] }));
    localStorage.setItem(`folio.recovery-entry.${p.id}.${section.id}`, JSON.stringify({ ...section, content }));
  }, { p, revision, first });
const journalKeys = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.recovery")));

const TASKS: Spec[] = [{ quote: "shared words", kind: "task" }, { quote: "", kind: "task" }, { quote: "heron", kind: "comment" }];

/** The first letter typed: saved at the next revision, every task now a comment. */
async function firstLetter(page: Page, revision: number, title?: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+ArrowUp");
  await page.keyboard.type("z");
  await expect.poll(async () => (await stored(page, title)).revision).toBe(revision + 1);
  await saved(page);
  expect(await kinds(page, title)).toEqual(["comment", "comment", "comment"]);
}

async function reopen(page: Page) {
  await page.reload();
  await expect(editor(page)).toBeVisible({ timeout: 30_000 });
  await settle(page);
}

/** The top of the line that holds `words`, on the screen (a zoomed page answers unzoomed in one of the engines). */
const wordsTop = (page: Page, words: string) =>
  editor(page).evaluate((el, words) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode as Text, at = node.data.indexOf(words);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      let zoom = 1;
      for (let up: Element | null = el; up; up = up.parentElement) zoom *= parseFloat(getComputedStyle(up).zoom) || 1;
      return range.getClientRects()[0].top * (unzoomed ? zoom : 1);
    }
    return NaN;
  }, words);

// A very old comment has a quote and no place. It gets one on the copy shown, from its words.
test("an old quoted comment with no place stands at its words; opening writes nothing", async ({ page }) => {
  await create(page, "Old places");
  const old = (quote: string): Spec => ({ quote, kind: "comment", form: "none" });
  const p = await seed(page, { lines: WORDS, revision: 5, comments: [old("heron"), old("osprey"), { quote: "", kind: "task" }] });
  await reopen(page);
  await page.locator('.sidebar-bottom-groups [data-group="comments"] .group-title').click();
  const card = (n: number) => page.locator(`.comment-layer > article[data-comment="00000000-0000-4000-a000-00000000000${n}"]`);
  await expect(card(2)).toContainText("Its words were deleted"); // its words really are not there
  await expect(card(1)).toContainText("Note 1");
  await expect(card(1)).not.toContainText("deleted");
  await card(1).click(); // the chosen card is always level with its words
  await expect
    .poll(async () => Math.abs((await card(1).boundingBox())!.y - (await wordsTop(page, "heron"))), { message: "level with its words" })
    .toBeLessThanOrEqual(2);
  await settle(page);
  expect(await written(page)).toEqual([]);
  expect(await stored(page)).toEqual(p);
  await firstLetter(page, 5);
  expect(notes(await stored(page))).toEqual(["heron@38", "detached", "section"]);
});

test("an old task project opens asking and writing nothing; one typed letter saves it as comments", async ({ page }) => {
  await create(page, "Old tasks");
  const p = await seed(page, { lines: WORDS, comments: TASKS, revision: 5 });
  await reopen(page);
  await expect(dialog(page)).toHaveCount(0);
  expect(await written(page)).toEqual([]);
  expect(await stored(page)).toEqual(p);
  await firstLetter(page, 5);
});

test("an identical journal: opens, asks nothing, the stored tasks stay until the first change", async ({ page }) => {
  await create(page, "Journal identical");
  const p = await seed(page, { lines: WORDS, comments: TASKS, revision: 5 });
  await journal(page, p, 5);
  await reopen(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Then a heron");
  // The journal's writing is saved over the same writing, tasks and all, and the journal goes.
  expect(await journalKeys(page)).toEqual([]);
  expect((await written(page)).filter((k) => /\.(history|snapshots)\./.test(k))).toEqual([]);
  expect(await stored(page)).toEqual(p);
  await firstLetter(page, 5);
});

for (const [button, opens, revision] of [["Keep disk copy", "The shared words", 5], ["Keep journal copy", "Unsaved words.", 6]] as const) {
  test(`a journal with other words at the same revision asks; ${button} leaves the stored comments as they were`, async ({ page }) => {
    await create(page, "Journal other " + revision);
    const p = await seed(page, { lines: WORDS, comments: TASKS, revision: 5 });
    await journal(page, p, 5, "Unsaved words.");
    await page.reload();
    await expect(dialog(page)).toContainText(WRITE);
    expect((await written(page)).filter((k) => !k.startsWith("folio.recovery"))).toEqual([]);
    await dialog(page).getByRole("button", { name: button }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editor(page)).toContainText(opens);
    await settle(page);
    const after = await stored(page);
    expect(after.revision).toBe(revision);
    expect(after.annotations).toEqual(p.annotations);
    expect(await journalKeys(page)).toEqual([]);
    await firstLetter(page, revision);
  });
}

test("a newer journal opens with no question and is saved as it was", async ({ page }) => {
  await create(page, "Journal newer");
  const p = await seed(page, { lines: WORDS, comments: TASKS, revision: 5 });
  await journal(page, p, 6, "Unsaved words.");
  await reopen(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Unsaved words.");
  const after = await stored(page);
  expect(after.revision).toBe(6);
  expect(after.annotations).toEqual(p.annotations);
  expect(await journalKeys(page)).toEqual([]);
  await firstLetter(page, 6);
});

test("an identical journal and a table to repair: no question, the repaired copy keeps the tasks", async ({ page }) => {
  await create(page, "Journal table");
  const p = await seed(page, { lines: WORDS, comments: TASKS, more: [RAGGED], revision: 5 });
  await journal(page, p, 5);
  await reopen(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Repaired a table");
  const after = await stored(page);
  expect(after.revision).toBe(6);
  expect(after.annotations.map((a: any) => a.kind)).toEqual(["task", "task", "comment"]);
  expect(await journalKeys(page)).toEqual([]);
  await firstLetter(page, 6);
});

// K7.2: two equal passages, one deleted: the comment stays lost. Its words stand at its spot, but they are the twin's.
test("a comment whose line was deleted is not on the equal line after it when the project is opened again", async ({ page }) => {
  await create(page, "Equal lines");
  const line = "Buy milk and bread.";
  await seed(page, { lines: ["List", ...Array(8).fill(line), "End"], comments: [{ quote: "Buy milk", kind: "comment" }], revision: 5 });
  await reopen(page);
  expect(notes(await stored(page))).toEqual(["Buy milk@7"]);
  // The first of them, to the start of the next: as Shift+Down and Backspace.
  await editor(page).evaluate((el, to) => {
    (el as unknown as { editor: { commands: { deleteRange(range: { from: number; to: number }): void } } }).editor.commands.deleteRange({ from: 7, to });
  }, 7 + line.length + 2);
  await expect.poll(async () => notes(await stored(page))).toEqual(["lost@7"]);
  await saved(page);
  await reopen(page);
  await page.locator('.sidebar-bottom-groups [data-group="comments"] .group-title').click();
  await expect(page.locator(".comment-layer > article[data-comment]")).toContainText("Its words were deleted");
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+ArrowDown");
  await page.keyboard.type("z");
  await expect.poll(async () => linesOf(await stored(page)).at(-1)).toBe("Endz");
  expect(notes(await stored(page))).toEqual(["lost@7"]);
});

async function openVersion(page: Page, name: string) {
  const list = page.locator(".versions");
  if (!(await list.isVisible())) await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await list.getByRole("button", { name: new RegExp(name) }).first().click();
  await expect(page.locator(".version-pages")).toBeVisible();
}

test("a version restored straight after opening an old task project", async ({ page }) => {
  await create(page, "Restore tasks");
  await seed(page, { lines: WORDS, comments: TASKS, revision: 5, version: { name: "Older", lines: OTHER, comments: [{ quote: "swan", kind: "task", form: "none" }] } });
  await reopen(page);
  await openVersion(page, "Older");
  await page.locator(".version-pages").getByRole("button", { name: "Restore this version" }).click();
  await expect(page.locator(".notice")).toHaveText(RESTORED);
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await saved(page);
  const after = await stored(page);
  expect(linesOf(after)).toEqual(OTHER);
  expect(after.annotations.map((a: any) => a.kind)).toEqual(["comment"]);
  expect(notes(after)).toEqual(["swan@37"]);
});

test("research sources updated straight after opening an old task project", async ({ page }) => {
  const file = (publisher: string) => ({ name: "sources.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(
    [{ type: "book", title: "Alpha source", publisher, author: [{ given: "Ann", family: "Ames" }], issued: { "date-parts": [[2020]] } }])) });
  const research = () => page.locator(".group-title").filter({ hasText: /^Research$/ });
  const importFile = async (publisher: string) => {
    if (!(await page.locator(".research-panel").isVisible())) await research().click();
    await page.locator('input[aria-label^="Zotero"]').setInputFiles(file(publisher));
  };
  await create(page, "Source update");
  await importFile("Old Press");
  await page.getByRole("button", { name: "Add sources", exact: true }).click();
  await expect.poll(async () => (await stored(page)).research?.sources.length).toBe(1);
  await saved(page);
  await seed(page, { lines: WORDS, comments: TASKS });
  await reopen(page);
  await importFile("New Press");
  await page.getByRole("button", { name: "Review field updates for Alpha source" }).click();
  await page.getByRole("button", { name: "Update target for Alpha source" }).click();
  await page.getByRole("option", { name: /Alpha source/ }).click();
  await page.getByRole("checkbox", { name: /^Update Publisher/i }).check();
  await page.getByRole("button", { name: "Apply source choices" }).click();
  await expect(page.locator(".notice")).toHaveText("Source choices applied with a checked safety snapshot.");
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await saved(page);
  expect(JSON.stringify((await stored(page)).research.sources)).toContain("New Press");
});

// The project holds a comment on words both texts have, one on words the version lacks and one already lost.
const LIVE: Spec[] = [
  { quote: "shared words", kind: "task" },
  { quote: "heron", kind: "comment" },
  { quote: "vanished", kind: "task", form: "lost", at: "Last line." },
];

for (const passage of [false, true]) {
  test(`${passage ? "one passage" : "a whole version"} restored with comments: each held or lost once, and one undo gives all back`, async ({ page }) => {
    await create(page, "Restore " + (passage ? "passage" : "whole"));
    // The version's comments are of the old form, with a quote and no anchor.
    await seed(page, { lines: WORDS, comments: LIVE, revision: 5, version: { name: "Older", lines: OTHER, comments: [
      { quote: "shared words", kind: "task", form: "none" }, { quote: "heron", kind: "task", form: "none" }, LIVE[2]] } });
    await reopen(page);
    const before = await stored(page);
    await openVersion(page, "Older");
    if (passage) await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).click();
    else await page.locator(".version-pages").getByRole("button", { name: "Restore this version" }).click();
    await expect(page.locator(".notice")).toHaveText(passage ? PASSAGE : RESTORED);
    await saved(page);
    const after = await stored(page);
    expect(linesOf(after)).toEqual(OTHER);
    expect(after.annotations.map((a: any) => a.kind)).toEqual(["comment", "comment", "comment"]);
    // Whole: the version's own comments, the unmatched one detached. Passage: the live ones carried (C3).
    expect(notes(after)).toEqual(passage ? ["shared words@5", "lost@37", "lost@56"] : ["shared words@5", "detached", "detached"]);
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => linesOf(await stored(page))).toEqual(WORDS);
    await saved(page);
    expect(seen(await stored(page))).toEqual(seen(before));
    expect(await kinds(page), "undo does not write a task again").toEqual(["comment", "comment", "comment"]);
    expect(notes(await stored(page))).toEqual(["shared words@5", "heron@37", "lost@57"]);
  });
}

test("an imported project with a task opens with a comment and is stored as it came until a change", async ({ page }) => {
  await create(page, "Source of the file");
  const p = await seed(page, { lines: WORDS, comments: TASKS });
  await page.evaluate(() => {
    localStorage.removeItem("folio.lastProject");
    localStorage.setItem("personal-word.restoreTabs", "false");
  });
  await page.reload();
  await page.locator("#import-project-json").setInputFiles({ name: "old.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...p, title: "Tides" })) });
  await expect(editor(page)).toContainText("Then a heron", { timeout: 30_000 });
  await settle(page);
  const title = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))
    .map((k) => JSON.parse(localStorage.getItem(k)!).title).find((t) => t.includes("Tides")));
  const imported = await stored(page, title);
  expect(imported.annotations.map((a: any) => a.kind)).toEqual(["task", "task", "comment"]);
  await firstLetter(page, imported.revision, title);
});
