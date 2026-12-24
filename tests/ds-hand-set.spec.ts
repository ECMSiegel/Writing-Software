import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { openDocumentSetup, setupPanel } from "./helpers/documentSetup";

// F6: Document setup names the sections with a look of their own, and "Make them match" takes it off them.
// Browser preview storage only.

test.use({ viewport: { width: 2560, height: 1440 } });

const STORE = "folio.preview.project.";
const note = (page: Page) => setupPanel(page).locator('[data-doc-setup-field="handSet"]');
const button = (page: Page) => note(page).getByRole("button", { name: "Make them match" });
const editor = (page: Page) => page.getByRole("textbox", { name: /Writing editor/ }).first();
const toolbar = (page: Page, name: "Undo" | "Redo") => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name, exact: true });

const twelve = [{ type: "textFormat", attrs: { fontSize: "12pt" } }];
/** "Alpha bravo charlie delta.", with "bravo" given 12 pt by hand. */
const marked = () => [{ type: "paragraph", content: [{ type: "text", text: "Alpha " }, { type: "text", text: "bravo", marks: twelve }, { type: "text", text: " charlie delta." }] }];
const plain = () => [{ type: "paragraph", content: [{ type: "text", text: "Nothing of its own." }] }];

type Stored = {
  title: string; revision: number; annotations?: { quote: string; anchor: { status: string; from: number; to: number } }[];
  entries: { id: string; content: { content: { content?: { text: string; marks?: { attrs?: { fontSize?: string } }[] }[] }[] } }[];
};
const stored = (page: Page, title = "Scroll trial") =>
  page.evaluate(({ STORE, title }) => Object.keys(localStorage).filter((k) => k.startsWith(STORE))
    .map((k) => JSON.parse(localStorage.getItem(k)!)).find((p) => p.title === title) as unknown, { STORE, title }) as Promise<Stored>;
/** The first paragraph of each section, a hand-set size written after its words. */
const runs = (p: Stored) => p.entries.map((e) => (e.content.content[0].content ?? [])
  .map((t) => t.text + (t.marks?.find((m) => m.attrs?.fontSize)?.attrs!.fontSize ? "@" + t.marks.find((m) => m.attrs?.fontSize)!.attrs!.fontSize : "")).join("|"));
const first = (page: Page) => expect.poll(async () => runs(await stored(page))[0]);
const snapshots = (page: Page, title = "Scroll trial") =>
  page.evaluate(({ STORE, title }) => {
    const key = Object.keys(localStorage).filter((k) => k.startsWith(STORE)).find((k) => JSON.parse(localStorage.getItem(k)!).title === title)!;
    return JSON.parse(localStorage.getItem(key.replace(".project.", ".snapshots.")) ?? "[]") as { name: string; project: unknown }[];
  }, { STORE, title }) as Promise<{ name: string; project: Stored }[]>;

/** Sections "Section 1"..., the ones `has` answers for with hand-set words, and a comment on those words in the first. */
async function start(page: Page, count = 2, scroll = false, has = (i: number) => i === 0) {
  await seedSections(page, { count, scroll, blocks: (i) => (has(i) ? marked() : plain()) });
  await page.evaluate((STORE) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(STORE))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.annotations = [{
      id: crypto.randomUUID(), entryId: p.entries[0].id, quote: "bravo", text: "check", resolved: false, createdAt: new Date().toISOString(), kind: "comment",
      anchor: { version: 1, from: 7, to: 12, entryRevision: 0, prefix: "Alpha ", suffix: " charlie delta.", status: "attached" },
    }];
    localStorage.setItem(key, JSON.stringify(p));
  }, STORE);
  await page.reload();
  await expect(editor(page)).toContainText("Alpha bravo");
}

/** The writer's own change of the document's size, in this visit of the panel. */
async function size(page: Page, value: string) {
  const box = setupPanel(page).locator('[data-doc-setup-field="fontSize"]').getByRole("spinbutton");
  await box.fill(value);
  await box.press("Enter");
}

async function caretAtEnd(page: Page) {
  await editor(page).locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
  await page.waitForTimeout(200); // the editor reads the moved caret a moment later
}

async function byPalette(page: Page, name: "Undo" | "Redo") {
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type(name);
  await palette.getByRole("option").filter({ hasText: new RegExp(`^${name}`) }).first().click();
  await expect(palette).toHaveCount(0);
}

/** A second project, "Other", with the same words and a tab of its own; "Scroll trial" stays on screen. With `differs`, its
 *  size is 10 pt and both its sections hold the 12 pt words. */
async function second(page: Page, differs = false) {
  await page.evaluate(({ STORE, differs }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(STORE))!;
    const copy = { ...JSON.parse(localStorage.getItem(key)!), id: crypto.randomUUID(), title: "Other" };
    if (differs) {
      copy.documentSettings = { ...copy.documentSettings, fontSize: 10 };
      copy.entries[1].content = copy.entries[0].content;
    }
    localStorage.setItem(STORE + copy.id, JSON.stringify(copy));
  }, { STORE, differs });
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: /^Other/ }).first().click();
  await expect(tab(page, "Other")).toBeVisible();
  await tab(page, "Scroll trial").click();
  await expect(tab(page, "Scroll trial")).toHaveAttribute("aria-current", "page");
}

test("the note names the section after a change of size, and the button makes it match", async ({ page }) => {
  await start(page);
  await openDocumentSetup(page, "text");
  // A look that was there at the opening is not named: an import would say it every time.
  await expect(button(page)).toHaveCount(0);
  await size(page, "11");
  await expect(note(page).locator("p")).toHaveText("“Section 1” keeps its own size.");
  // Only the words are the button: a click in the empty room beside them changes nothing.
  expect((await button(page).boundingBox())!.width).toBeLessThan((await note(page).boundingBox())!.width / 2);
  const before = await stored(page);

  await button(page).focus();
  await page.keyboard.press("Enter");
  await first(page).toBe("Alpha bravo charlie delta.");
  await expect(note(page)).toHaveCount(0);
  const span = editor(page).locator("p").first();
  await expect(span.locator("span[style*='font-size']")).toHaveCount(0);
  // The keyboard stays in the panel, so Escape still closes it.
  await expect(setupPanel(page).locator('[data-doc-setup-field="hyphenate"] input')).toBeFocused();

  const after = await stored(page);
  expect(after.annotations![0]).toMatchObject({ quote: "bravo", anchor: { status: "attached", from: 7, to: 12 } });
  expect(after.revision).toBeGreaterThan(before.revision);
  const copies = await snapshots(page);
  expect(copies.map((s) => s.name)).toEqual(["Before making sections match the document"]);
  expect(runs(copies[0].project)[0]).toBe("Alpha |bravo@12pt| charlie delta.");
  // The app's own copy says nothing of itself.
  await expect(page.locator(".notice")).toHaveCount(0);

  await page.keyboard.press("Meta+z");
  await first(page).toBe("Alpha |bravo@12pt| charlie delta.");
  expect((await stored(page)).annotations![0]).toMatchObject({ anchor: { status: "attached", from: 7, to: 12 } });
  await expect(note(page).locator("p")).toHaveText("“Section 1” keeps its own size.");
  await page.keyboard.press("Escape");
  await expect(setupPanel(page)).toHaveCount(0);
});

for (const scroll of [false, true])
  test(`a letter, Make them match, a letter: three undos and three redos (${scroll ? "Scroll through sections" : "one section at a time"})`, async ({ page }) => {
    await start(page, 2, scroll);
    await openDocumentSetup(page, "text");
    await size(page, "11");
    await expect(button(page)).toBeVisible();
    await caretAtEnd(page);
    const words = "Alpha |bravo@12pt| charlie delta.";

    await page.keyboard.type("x");
    // Pressed without taking the keyboard from the text, and the next letter as soon as the words have changed.
    await page.evaluate(async () => {
      [...document.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Make them match")!.click();
      const marked = () => document.querySelector(".writing-surface p span[style*='font-size']");
      while (marked()) await new Promise(requestAnimationFrame);
    });
    await page.keyboard.type("y");
    await first(page).toBe("Alpha bravo charlie delta.xy");

    await page.keyboard.press("Meta+z");
    await first(page).toBe("Alpha bravo charlie delta.x");
    await byPalette(page, "Undo");
    await first(page).toBe(words + "x");
    await toolbar(page, "Undo").click();
    await first(page).toBe(words);

    await page.keyboard.press("Meta+Shift+z");
    await first(page).toBe(words + "x");
    await byPalette(page, "Redo");
    await first(page).toBe("Alpha bravo charlie delta.x");
    await toolbar(page, "Redo").click();
    await first(page).toBe("Alpha bravo charlie delta.xy");
    expect((await stored(page)).annotations![0]).toMatchObject({ quote: "bravo", anchor: { status: "attached", from: 7, to: 12 } });
  });

test("ten sections change in one step", async ({ page }) => {
  await start(page, 10, true, () => true);
  await openDocumentSetup(page, "text");
  await size(page, "11");
  await expect(note(page).locator("p")).toHaveText("10 sections keep their own size.");
  await button(page).click();
  await expect.poll(async () => runs(await stored(page))).toEqual(Array(10).fill("Alpha bravo charlie delta."));
  await toolbar(page, "Undo").click();
  await expect.poll(async () => runs(await stored(page))).toEqual(Array(10).fill("Alpha |bravo@12pt| charlie delta."));
});

test("a tab switched while the copy is being saved: nothing is changed in either project, and it says so", async ({ page }) => {
  await start(page);
  await second(page);

  await openDocumentSetup(page, "text");
  await size(page, "11");
  await expect.poll(async () => (await stored(page) as unknown as { documentSettings: { fontSize: number } }).documentSettings.fontSize).toBe(11);
  const [here, there] = [await stored(page), await stored(page, "Other")];

  await page.evaluate(() => {
    const w = window as unknown as { __previewSnapshotHold?: Promise<void>; __letGo: () => void };
    w.__previewSnapshotHold = new Promise((resolve) => (w.__letGo = resolve));
  });
  await button(page).click();
  await expect.poll(async () => (await snapshots(page)).length).toBe(1);
  await tab(page, "Other").click();
  await expect(tab(page, "Other")).toHaveAttribute("aria-current", "page");
  await expect(editor(page)).toContainText("Alpha bravo");
  await page.evaluate(() => (window as unknown as { __letGo: () => void }).__letGo());

  await expect.soft(page.locator(".notice")).toContainText("The project changed while a copy was being saved, so nothing was changed. Try again.");
  await page.waitForTimeout(2500); // the longest a change waits to be written
  expect(runs(await stored(page))).toEqual(runs(here));
  expect(runs(await stored(page, "Other"))).toEqual(runs(there));
  expect((await stored(page, "Other")).revision).toBe(there.revision);
  expect(await snapshots(page, "Other")).toEqual([]);
});

test("the panel leaving at a tab switch does not name the other project's sections", async ({ page }) => {
  await start(page);
  await second(page, true);
  await openDocumentSetup(page, "text");
  await size(page, "11");
  await expect(note(page).locator("p")).toHaveText("“Section 1” keeps its own size.");
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __notes: string[] }).__notes = []);
    new MutationObserver(() => document.querySelectorAll('[data-doc-setup-field="handSet"] p').forEach((p) => seen.push(p.textContent!)))
      .observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await tab(page, "Other").click();
  await expect(editor(page)).toContainText("Alpha bravo");
  await expect(setupPanel(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __notes: string[] }).__notes)).not.toContain("2 sections keep their own size.");
});
