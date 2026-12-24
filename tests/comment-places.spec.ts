import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";

// C1: Replace in project, citation style switch, and dragging a whole line selected from line start to line start
// keep comments on their own words (never jumping to another sentence or losing the comment).

type Saved = {
  style: string;
  texts: string[];
  notes: { quote: string; status: string; lost?: true; at: [number, number]; rev: number }[];
};

const saved = (page: Page, title: string): Promise<Saved | null> =>
  page.evaluate((t) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project.") && JSON.parse(localStorage.getItem(k)!).title === t);
    const p = key && JSON.parse(localStorage.getItem(key)!);
    if (!p) return null;
    return {
      style: p.research?.citationStyle ?? "chicago",
      texts: p.entries.map((e: { text: string }) => e.text),
      notes: (p.annotations ?? []).map((a: { quote: string; anchor: { status: string; lost?: true; from: number; to: number; entryRevision: number } }) => ({
        quote: a.quote,
        status: a.anchor.status,
        lost: a.anchor.lost,
        at: [a.anchor.from, a.anchor.to],
        rev: a.anchor.entryRevision,
      })),
    };
  }, title);

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function createBlank(page: Page, title: string, content: string[]): Promise<Locator> {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const ed = editorOf(page);
  await ed.focus();
  await ed.evaluate(
    (x, c) => (x as unknown as { editor: { commands: { insertContent(v: unknown): void } } }).editor.commands.insertContent(c),
    content.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  );
  return ed;
}

async function addComment(page: Page, ed: Locator, title: string, from: number, to: number, count: number) {
  await ed.focus();
  await ed.evaluate(
    (x, r) => (x as unknown as { editor: { commands: { setTextSelection(v: { from: number; to: number }): void } } }).editor.commands.setTextSelection(r),
    { from, to },
  );
  await editorCaughtUp(ed);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Note", { exact: true }).fill(`Note ${count}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await saved(page, title))?.notes.length).toBe(count);
}

async function chooseStyle(page: Page, style: "APA 7" | "Chicago") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

test("Replace in project keeps a comment on its own sentence, with Go to passage, Undo and Redo", async ({ page }) => {
  const title = "Comment places replace";
  const ed = await createBlank(page, title, ["very very very nice. so nice."]);
  await addComment(page, ed, title, 6, 20, 1);
  const before = (await saved(page, title))!.notes[0];

  await page.getByRole("textbox", { name: "Search project" }).fill("very very");
  await page.getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill("so");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("textbox", { name: "Search project" }).fill("");

  await expect.poll(async () => (await saved(page, title))?.texts[0]).toContain("so very nice");
  const after = (await saved(page, title))!.notes[0];
  expect(after).toMatchObject({ status: "attached", quote: " very nice", at: [3, 13] });

  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  const go = page.getByRole("button", { name: "Go to passage" });
  await expect(go).toBeEnabled();
  await go.click();
  await editorCaughtUp(ed);
  const selected = await ed.evaluate((x) => {
    const s = (x as unknown as { editor: { state: { selection: { from: number; to: number } } } }).editor.state.selection;
    return [s.from, s.to, getSelection()!.toString()];
  });
  expect(selected).toEqual([3, 13, " very nice"]);

  await ed.focus();
  await page.keyboard.press("Meta+z");
  await expect.poll(async () => (await saved(page, title))?.texts[0]).toContain("very very very");
  const undone = (await saved(page, title))!.notes[0];
  expect({ ...undone, rev: 0 }).toEqual({ ...before, rev: 0 });

  await ed.focus();
  await page.keyboard.press("Meta+Shift+z");
  await expect.poll(async () => (await saved(page, title))?.texts[0]).toContain("so very nice");
  expect((await saved(page, title))!.notes[0].at).toEqual(after.at);
});

test("citation style switch keeps comments on their own words there and back", async ({ page }) => {
  const title = "Comment places switch";
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Chicago", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.evaluate((t) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project.") && JSON.parse(localStorage.getItem(k)!).title === t)!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const text = (v: string) => ({ type: "text", text: v });
    const e = p.entries[0];
    e.content = {
      type: "doc",
      content: [
        { type: "paragraph", content: [text("Tide pools matter."), { type: "footnoteReference", attrs: { id: "fn-a" } }, text(" Kelp grows.")] },
        { type: "paragraph", content: [text("Ducks matter. Kelp swims.")] },
      ],
    };
    e.text = "Tide pools matter. Kelp grows.\nDucks matter. Kelp swims.";
    p.research = {
      sources: [{ id: "s1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], publisher: "Harbor Press", year: "2019" }],
      notes: [],
      footnotes: [{ id: "fn-a", text: "", sourceId: "s1", locator: "42" }],
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.prose-check", "false");
  }, title);
  await page.reload();

  const ed = editorOf(page);
  await expect(ed).toBeVisible();
  if (!(await ed.textContent())!.includes("Tide")) {
    const sectionTitle = await page.evaluate((t) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project.") && JSON.parse(localStorage.getItem(k)!).title === t)!;
      return JSON.parse(localStorage.getItem(key)!).entries[0].title as string;
    }, title);
    await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: sectionTitle, exact: true }).first().click();
  }
  await expect(ed).toContainText("Tide pools matter");
  await addComment(page, ed, title, 12, 19, 1);
  await addComment(page, ed, title, 21, 25, 2);

  await chooseStyle(page, "APA 7");
  await expect.poll(async () => (await saved(page, title))?.style).toBe("apa");
  const apa = (await saved(page, title))!;
  expect(apa.notes.map((n) => n.status)).toEqual(["attached", "attached"]);
  expect(apa.notes[0].at).toEqual([12, 18]);
  expect(apa.notes[1].at).toEqual([22, 26]);

  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  const go = page.getByRole("button", { name: "Go to passage" }).first();
  await expect(go).toBeEnabled();
  await go.click();
  await editorCaughtUp(ed);
  const selected = await ed.evaluate((x) => {
    const s = (x as unknown as { editor: { state: { selection: { from: number; to: number }; doc: { textBetween(a: number, b: number, sep: string): string } } } }).editor.state;
    return [s.selection.from, s.selection.to, s.doc.textBetween(s.selection.from, s.selection.to, "|")];
  });
  expect(selected).toEqual([12, 18, "matter"]);

  await chooseStyle(page, "Chicago");
  await expect.poll(async () => (await saved(page, title))?.texts[0]).toContain("matter. Kelp grows");
  const back = (await saved(page, title))!;
  expect(back.notes.map((n) => n.status)).toEqual(["attached", "attached"]);
  expect(back.notes.map((n) => n.at)).toEqual([[12, 18], [21, 25]]);
});

test("a line dragged from its start to the start of the next line keeps its comment, with Undo and Redo", async ({ page }) => {
  const title = "Comment places drag";
  const ed = await createBlank(page, title, ["First", "Move Echo here", "Next", "Last stop"]);
  await addComment(page, ed, title, 13, 17, 1);

  const grab = await ed.evaluate((x) => {
    const e = (x as unknown as {
      editor: {
        view: { focus(): void; coordsAtPos(p: number): { left: number; top: number; bottom: number } };
        state: { doc: { forEach(fn: (n: { nodeSize: number }, pos: number) => void): void } };
        commands: { setTextSelection(r: { from: number; to: number }): void };
        on(name: string, fn: (arg: { transaction: { docChanged: boolean } }) => void): void;
      };
      __moved?: number;
    }).editor;
    const holder = x as unknown as { __moved: number };
    e.view.focus();
    const lines: number[][] = [];
    e.state.doc.forEach((n, pos) => lines.push([pos + 1, pos + n.nodeSize - 1]));
    e.commands.setTextSelection({ from: lines[1][0], to: lines[2][0] });
    holder.__moved = 0;
    e.on("transaction", ({ transaction: t }) => { if (t.docChanged) holder.__moved++; });
    const at = (q: number) => {
      const b = e.view.coordsAtPos(q);
      return [b.left + 1, (b.top + b.bottom) / 2];
    };
    return { from: at(15), to: at(lines[lines.length - 1][0]) };
  });

  await editorCaughtUp(ed);
  await page.mouse.move(grab.from[0], grab.from[1]);
  await page.mouse.down();
  await page.waitForTimeout(300);
  await page.mouse.move(grab.from[0] + 12, grab.from[1] + 3, { steps: 4 });
  await page.mouse.move(grab.to[0], grab.to[1], { steps: 15 });
  await page.mouse.move(grab.to[0] - 0.5, grab.to[1]);
  await page.mouse.up();

  await expect.poll(() => ed.evaluate((x) => (x as unknown as { __moved: number }).__moved)).toBeGreaterThan(0);
  await expect.poll(async () => (await saved(page, title))?.texts[0]).toContain("Next");
  await expect.poll(async () => (await saved(page, title))?.notes[0].rev).toBe(2);
  const after = (await saved(page, title))!.notes[0];
  expect(after).toMatchObject({ status: "attached", quote: "Echo", at: [19, 23] });

  await ed.focus();
  await page.keyboard.press("Meta+z");
  await expect.poll(async () => (await saved(page, title))?.notes[0].rev).toBe(3);
  expect((await saved(page, title))!.notes[0]).toMatchObject({ status: "attached", quote: "Echo", at: [13, 17] });

  await ed.focus();
  await page.keyboard.press("Meta+Shift+z");
  await expect.poll(async () => (await saved(page, title))?.notes[0].rev).toBe(4);
  expect((await saved(page, title))!.notes[0].at).toEqual(after.at);
});
