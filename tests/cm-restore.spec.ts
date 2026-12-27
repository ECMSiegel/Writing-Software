import { expect, test, type Page } from "@playwright/test";
import { selectRange } from "./editor-sync";
import { notes } from "./helpers/commentView";
import { storedProject as stored } from "./helpers/pdf";
import { snapshot } from "./helpers/snapshot";
import { create } from "./pages-helpers";

// C3: comments when a passage or a section is restored from a version, through the app's own buttons.

const para = (text: string) => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const saved = (page: Page) => expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

async function open(page: Page, blocks: any[]) {
  await page.setViewportSize({ width: 1500, height: 900 });
  await create(page, "Restored comments", "Chicago");
  const p = await stored(page);
  const first = p.entries.find((e: any) => e.id === p.order[0]);
  first.content = { type: "doc", content: blocks };
  first.text = blocks.map((b) => (b.content ?? []).map((c: any) => c.text ?? "").join("")).join("\n");
  await page.evaluate((p) => {
    localStorage.setItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  }, p);
  await page.reload();
  await expect(editor(page)).toBeVisible();
}
const select = (page: Page, from: number, to?: number) => selectRange(editor(page), from, to);
async function comment(page: Page, from: number, to: number) {
  await select(page, from, to);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("C3");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => notes(await stored(page)).length).toBe(1);
}
async function typeAtStart(page: Page) {
  await select(page, 1);
  await page.keyboard.type("z");
  await expect.poll(async () => (await stored(page)).entries[0].text.startsWith("z")).toBe(true);
  await saved(page);
}
async function preview(page: Page, name: string) {
  const list = page.locator(".versions");
  if (!(await list.isVisible())) await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await list.getByRole("button", { name: new RegExp(name) }).first().click();
}

test("Backspace held through a commented word, then its paragraph restored: the comment is back on it", async ({ page }) => {
  await open(page, [para("Opening line."), para("Say Echo now, friend.")]);
  await comment(page, 20, 24); // "Echo"
  await snapshot(page, "All words");
  await select(page, 24);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace");
  await expect.poll(async () => notes(await stored(page))).toEqual(["lost@20"]);
  await saved(page);
  await preview(page, "All words");
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).last().click();
  await expect(editor(page)).toContainText("Say Echo now, friend.");
  await saved(page);
  await expect.poll(async () => notes(await stored(page))).toEqual(["Echo@20"]);
});

test("the first of two equal last lines deleted, a comment on the second, the section restored: not on the first", async ({ page }) => {
  await open(page, [para("The sea."), para("Row on."), para("Row on.")]);
  await comment(page, 20, 27); // the second "Row on."
  await snapshot(page, "Two lines");
  await select(page, 11, 20);
  await page.keyboard.press("Backspace");
  await expect.poll(async () => notes(await stored(page))).toEqual(["Row on.@11"]);
  await saved(page);
  await preview(page, "Two lines");
  await page.locator(".revision-comparison").getByRole("button", { name: "Restore this section" }).click();
  await expect(editor(page).locator("p")).toHaveCount(3);
  await saved(page);
  await expect.poll(async () => notes(await stored(page))).toEqual(["detached"]);
});

test("a section restored from a version with a damaged table: the comment is not on another sentence", async ({ page }) => {
  await open(page, [para("Rain fell."), para("A new passage says heron again.")]);
  await comment(page, 32, 37); // "heron"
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
  await expect.poll(async () => notes(await stored(page))).toEqual(["detached"]);
});

test("a sentence deleted whole, then its paragraph restored: the comment in it is back", async ({ page }) => {
  await open(page, [para("First one. A dog barked. Last one.")]);
  await comment(page, 14, 17); // "dog"
  await snapshot(page, "All words");
  await select(page, 12, 26); // "A dog barked. "
  await page.keyboard.press("Backspace");
  await expect.poll(async () => notes(await stored(page))).toEqual(["lost@12"]);
  await saved(page);
  await preview(page, "All words");
  await page.locator(".version-pages").getByRole("button", { name: "Restore paragraph from snapshot" }).last().click();
  await expect(editor(page)).toContainText("A dog barked.");
  await saved(page);
  await expect.poll(async () => notes(await stored(page))).toEqual(["dog@14"]);
});

// AR2: the version knows where the deleted words stood in it.
for (const typed of [true, false])
  test(`a version with a comment whose words were deleted, restored whole${typed ? "" : " over the same words"}: put back there, the comment is on them`, async ({ page }) => {
    await open(page, [para("alpha beta")]);
    await comment(page, 7, 11);
    await select(page, 7, 11);
    await page.keyboard.press("Backspace");
    await expect.poll(async () => notes(await stored(page))).toEqual(["lost@7"]);
    await saved(page);
    await snapshot(page, "Without it");
    await typeAtStart(page);
    expect(notes(await stored(page))).toEqual(["lost@8"]);
    if (!typed) {
      await page.keyboard.press("Backspace");
      await expect.poll(async () => notes(await stored(page))).toEqual(["lost@7"]);
      await saved(page);
    }
    await preview(page, "Without it");
    await page.locator(".version-pages").getByRole("button", { name: "Restore this version" }).click();
    await expect(page.locator(".notice")).toContainText("Version restored.");
    await saved(page);
    expect(notes(await stored(page))).toEqual(["lost@7"]);
    await select(page, 7);
    await editor(page).evaluate((el: any) => el.editor.view.dispatch(el.editor.state.tr.insertText("beta")));
    await expect.poll(async () => notes(await stored(page))).toEqual(["beta@7"]);
  });
