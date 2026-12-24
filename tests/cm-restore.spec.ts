import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";

// C3: comments when a passage or a section is restored from a version, through the app's own buttons.

const para = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  });
/** Each saved comment: its words with their place, or how it was let go; "stale" when its stamp is not its section's. */
const notes = async (page: Page) => {
  const p = await stored(page);
  return (p.annotations ?? []).map((a: any) => {
    const e = p.entries.find((x: any) => x.id === a.entryId);
    const stale = a.anchor.entryRevision !== (e.contentRevision ?? 0) ? " stale" : "";
    return a.anchor.status === "attached" ? `${a.quote}@${a.anchor.from}${stale}` : a.anchor.lost ? `lost@${a.anchor.from}` : "detached";
  });
};
const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

async function open(page: Page, seed: (p: any) => void | string) {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Chicago", exact: true }).click();
  await page.getByLabel("Project title").fill("Restored comments");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const p = await stored(page);
  seed(p);
  await page.evaluate((p) => {
    localStorage.setItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  }, p);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  return p;
}
const section = (p: any, i: number) => p.entries.find((e: any) => e.id === p.order[i]);
function write(p: any, i: number, blocks: any[]) {
  section(p, i).content = { type: "doc", content: blocks };
  section(p, i).text = blocks.map((b) => (b.content ?? []).map((c: any) => c.text ?? "").join("")).join("\n");
}
async function select(page: Page, from: number, to = from) {
  await editor(page).focus();
  await editorCaughtUp(editor(page));
  await editor(page).evaluate((el, range) => (el as any).editor.commands.setTextSelection(range), { from, to });
  await editorCaughtUp(editor(page));
}
async function comment(page: Page, from: number, to: number, count: number) {
  await select(page, from, to);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("C3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await notes(page)).length).toBe(count);
}
async function typeAtStart(page: Page) {
  await select(page, 1);
  await page.keyboard.type("z");
  await expect.poll(async () => (await stored(page)).entries[0].text.startsWith("z")).toBe(true);
  await saved(page);
}
async function snapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function preview(page: Page, name: string) {
  const list = page.locator(".versions");
  if (!(await list.isVisible())) await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await list.getByRole("button", { name: new RegExp(name) }).first().click();
}

test("Backspace held through a commented word, then its paragraph restored: the comment is back on it", async ({ page }) => {
  await open(page, (p) => write(p, 0, [para("Opening line."), para("Say Echo now, friend.")]));
  await comment(page, 20, 24, 1); // "Echo"
  await snapshot(page, "All words");
  await select(page, 24);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
  await expect.poll(() => notes(page)).toEqual(["lost@20"]);
  await saved(page);
  await preview(page, "All words");
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).last().click();
  await expect(editor(page)).toContainText("Say Echo now, friend.");
  await saved(page);
  await expect.poll(() => notes(page)).toEqual(["Echo@20"]);
});

test("a commented word cut from before a word with the same first letter, then its paragraph restored", async ({ page }) => {
  await open(page, (p) => write(p, 0, [para("See the tall trees.")]));
  await comment(page, 5, 8, 1); // "the"
  await snapshot(page, "All words");
  await select(page, 5, 9);
  await page.keyboard.press("Backspace");
  await expect.poll(() => notes(page)).toEqual(["lost@5"]);
  await saved(page);
  await preview(page, "All words");
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).last().click();
  await expect(editor(page)).toContainText("See the tall trees.");
  await saved(page);
  await expect.poll(() => notes(page)).toEqual(["the@5"]);
});

test("the first of two equal last lines deleted, a comment on the second, the section restored: not on the first", async ({ page }) => {
  await open(page, (p) => write(p, 0, [para("The sea."), para("Row on."), para("Row on.")]));
  await comment(page, 20, 27, 1); // the second "Row on."
  await snapshot(page, "Two lines");
  await select(page, 11, 20);
  await page.keyboard.press("Backspace");
  await expect.poll(() => notes(page)).toEqual(["Row on.@11"]);
  await saved(page);
  await preview(page, "Two lines");
  await page.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(editor(page).locator("p")).toHaveCount(3);
  await saved(page);
  await expect.poll(() => notes(page)).toEqual(["detached"]);
});

test("a section restored from a version with a damaged table: the comment is not on another sentence", async ({ page }) => {
  await open(page, (p) => write(p, 0, [para("Rain fell."), para("A new passage says heron again.")]));
  await comment(page, 32, 37, 1); // "heron"
  await snapshot(page, "Old table");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.snapshots."))!;
    const all = JSON.parse(localStorage.getItem(key)!);
    const cell = (text: string) => ({ type: "tableCell", attrs: {}, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const row = (...content: unknown[]) => ({ type: "tableRow", content });
    const p = all.find((s: { name: string }) => s.name === "Old table").project;
    const e = p.entries.find((x: { id: string }) => x.id === p.order[0]);
    e.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "An old heron stood there." }] }, { type: "table", content: [row(cell("North"), cell("South")), row(cell("East"))] }, { type: "paragraph" }] };
    p.annotations = [];
    localStorage.setItem(key, JSON.stringify(all));
  });
  await typeAtStart(page);
  await preview(page, "Old table");
  await page.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(editor(page)).toContainText("An old heron");
  await saved(page);
  await expect.poll(() => notes(page)).toEqual(["detached"]);
});

test("a sentence deleted whole, then its paragraph restored: the comment in it is back", async ({ page }) => {
  await open(page, (p) => write(p, 0, [para("First one. A dog barked. Last one.")]));
  await comment(page, 14, 17, 1); // "dog"
  await snapshot(page, "All words");
  await select(page, 12, 26); // "A dog barked. "
  await page.keyboard.press("Backspace");
  await expect.poll(() => notes(page)).toEqual(["lost@12"]);
  await saved(page);
  await preview(page, "All words");
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).last().click();
  await expect(editor(page)).toContainText("A dog barked.");
  await saved(page);
  await expect.poll(() => notes(page)).toEqual(["dog@14"]);
});
