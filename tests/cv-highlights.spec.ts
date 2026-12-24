import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { editorCaughtUp } from "./editor-sync";
import { MANY_WORDS, seedComments } from "./helpers/commentFixtures";
import { seedSections } from "./helpers/sectionScroll";

// C7: the commented words are highlighted, in comment view only. No card, rail or row is needed: the view is
// switched through the store's test handle.

type Handle = { setOn(on: boolean): void; setShowResolved(on: boolean): void; select(id: string | null): void };
const view = <K extends keyof Handle>(page: Page, call: K, value: Parameters<Handle[K]>[0]) =>
  page.evaluate(([name, v]) => (window as unknown as { __commentView: Record<string, (v: unknown) => void> }).__commentView[name as string](v), [call, value] as const);

const marks = (page: Page) => page.locator(".writing-surface .comment-hl");
const editorBox = (page: Page) => page.getByRole("textbox", { name: /Writing editor/ }).first();
type Ed = { editor: { commands: { setTextSelection(v: unknown): void; insertContentAt(at: number, text: string): void }; state: { doc: { descendants(f: (n: { text?: string }, pos: number) => void): void } } } };
/** Puts the caret (or a selection of `length` letters) `offset` letters into `words` of the first editor. */
async function selectIn(page: Page, words: string, offset = 0, length = 0) {
  const box = editorBox(page);
  await box.focus();
  await editorCaughtUp(box);
  await box.evaluate((el, a) => {
    const { editor } = el as unknown as Ed;
    let at = -1;
    editor.state.doc.descendants((node, pos) => {
      if (at < 0 && node.text?.includes(a.words)) at = pos + node.text.indexOf(a.words) + a.offset;
    });
    editor.commands.setTextSelection({ from: at, to: at + a.length });
  }, { words, offset, length });
  await editorCaughtUp(box);
}

async function focusModeFromPalette(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Focus mode");
  await expect(page.getByRole("option", { name: /^Focus mode/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}

test("highlights are there only in comment view, on attached comments only", async ({ page }) => {
  const ids = await seedComments(page);
  await expect(marks(page)).toHaveCount(0);
  await view(page, "setOn", true);
  // Section 1 holds every kind: lost, whole-section, ambiguous, ticked and deleted-section ones have none.
  await expect(marks(page)).toHaveText(["attached words"]);
  await expect(marks(page)).toHaveAttribute("data-comment-id", ids.attached!);
  await expect(marks(page)).toHaveCSS("text-decoration-line", "none");
  await view(page, "setOn", false);
  await expect(marks(page)).toHaveCount(0);
});

test("typing before the words moves the highlight with them, typing inside keeps one", async ({ page }) => {
  await seedComments(page);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  // Read in the same task as the change, before anything is saved or redrawn: typing alone moves it.
  const atOnce = await editorBox(page).evaluate((el) => {
    (el as unknown as Ed).editor.commands.insertContentAt(1, "Now. ");
    return [...el.querySelectorAll(".comment-hl")].map((m) => m.textContent);
  });
  expect(atOnce).toEqual(["attached words"]);
  await selectIn(page, "The attached");
  await page.keyboard.type("Well. ");
  await expect(marks(page)).toHaveText(["attached words"]);
  await selectIn(page, "attached words", "attached".length);
  await page.keyboard.type(" and new");
  await expect(marks(page)).toHaveText(["attached and new words"]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(marks(page)).toHaveText(["attached and new words"]);
});

test("a highlight goes with its words", async ({ page }) => {
  await seedComments(page, ["attached"]);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  await selectIn(page, "attached words", 0, "attached words".length);
  await page.keyboard.press("Backspace");
  await expect(marks(page)).toHaveCount(0);
});

test("a comment made with no change to the text is highlighted", async ({ page }) => {
  await seedComments(page, ["attached"]);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  await selectIn(page, "the rest", 0, "the rest".length);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("Check.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(marks(page)).toHaveText(["attached words", "the rest"]);
});

test("a change made outside the editor keeps the highlight on its words", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 }); // room for the sidebar beside the cards
  await seedComments(page, ["attached"]);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  await page.getByRole("textbox", { name: "Search project" }).fill("The ");
  await page.getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill("All of the ");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(dialog).toBeHidden();
  await expect(editorBox(page)).toContainText("All of the attached words");
  await expect(marks(page)).toHaveText(["attached words"]);
});

test("a click on a highlight chooses its comment", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 }); // room for the sidebar beside the cards
  const ids = await seedComments(page, ["attached"], { many: 3 });
  await view(page, "setOn", true);
  const first = page.locator(`[data-comment-id="${ids.attached}"]`);
  await expect(first).not.toHaveClass(/comment-hl-selected/);
  await first.click();
  await expect(first).toHaveClass(/comment-hl-selected/);
  await expect(first).toHaveCSS("text-decoration-line", "underline");
  await expect(first).toHaveCSS("text-decoration-style", "solid");
  // The caret still lands in the words.
  await editorCaughtUp(editorBox(page));
  await page.keyboard.type("Q");
  await expect(editorBox(page)).toContainText("Q");
  // Three comments on the same words are one span on the page; a click chooses one of the three.
  await page.locator(".sidebar").getByRole("button", { name: "Section 2", exact: true }).click();
  const many = page.locator(".writing-surface .comment-hl").filter({ hasText: MANY_WORDS });
  await expect(many).toHaveCount(1);
  await many.click();
  await expect(many).toHaveClass(/comment-hl-selected/);
  expect(ids.many).toContain(await many.getAttribute("data-comment-id"));
});

test("with no click in the text, Show resolved and Focus mode change the highlights", async ({ page }) => {
  const ids = await seedComments(page);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  await view(page, "setShowResolved", true);
  await expect(marks(page)).toHaveText(["attached words", "Then"]);
  const ticked = page.locator(`[data-comment-id="${ids.ticked}"]`);
  await expect(ticked).toHaveClass("comment-hl comment-hl-resolved");
  await expect(ticked).toHaveCSS("text-decoration-style", "dotted");
  await view(page, "setShowResolved", false);
  await expect(marks(page)).toHaveText(["attached words"]);
  await focusModeFromPalette(page);
  await expect(marks(page)).toHaveCount(0);
  await focusModeFromPalette(page);
  await expect(marks(page)).toHaveText(["attached words"]);
});

test("Scroll through sections: every section is highlighted, and Focus mode removes every one", async ({ page }) => {
  await seedComments(page, ["attached"], { many: 1 });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.settings = { ...project.settings, "writing.scrollThroughSections": true };
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await expect(page.locator(".section-slot .writing-surface")).toHaveCount(2);
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words", MANY_WORDS]);
  await focusModeFromPalette(page);
  await expect(marks(page)).toHaveCount(0);
  await focusModeFromPalette(page);
  await expect(marks(page)).toHaveText(["attached words", MANY_WORDS]);
});

test("Scroll through sections: a section that comes back into view is highlighted", async ({ page }) => {
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const [first] = await seedSections(page, {
    count: 32, // more than the sections kept alive at once (LIVE_CAP, 24)
    scroll: true,
    blocks: (i) => [p(i === 0 ? "The attached words stand here." : `Section ${i + 1}.`), ...Array.from({ length: 20 }, (_, n) => p(`Line ${n}.`))],
  });
  await page.evaluate((entryId) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const suffix = " stand here.\n" + Array.from({ length: 4 }, (_, n) => `Line ${n}.`).join("\n");
    project.annotations = [{ id: "00000000-0000-4000-a000-000000000001", entryId, quote: "attached words", text: "", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment",
      anchor: { version: 1, from: 5, to: 19, entryRevision: 0, status: "attached", prefix: "The ", suffix } }];
    localStorage.setItem(key, JSON.stringify(project));
  }, first);
  await page.reload();
  await expect(editorBox(page)).toBeVisible();
  await view(page, "setOn", true);
  await expect(marks(page)).toHaveText(["attached words"]);
  const slot = page.locator(`.section-slot[data-entry="${first}"]`);
  // The caret keeps its section alive: move it to the last one, so the first is put away.
  const last = page.locator(".section-slot").last();
  await last.scrollIntoViewIfNeeded();
  await last.locator(".writing-surface p").first().click();
  await expect(slot.locator(".writing-surface")).toHaveCount(0);
  await slot.scrollIntoViewIfNeeded();
  await expect(marks(page)).toHaveText(["attached words"]);
});

// The words must stay readable under either tint: the tint is laid over the sheet's own background and set
// against the text's colour there.
const contrast = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (...colours: string[]) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const colour of colours) { canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1); }
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const sheet = getComputedStyle(document.querySelector(".page-sheet") ?? document.querySelector(".editor-paper")!).backgroundColor;
    return [".comment-hl:not(.comment-hl-selected)", ".comment-hl-selected"].map((selector) => {
      const mark = getComputedStyle(document.querySelector(`.writing-surface ${selector}`)!);
      const [light, dark] = [paint(sheet, mark.backgroundColor), paint(mark.color)].sort((a, b) => b - a);
      return (light + 0.05) / (dark + 0.05);
    });
  });

for (const scheme of ["light", "dark"] as const)
  for (const palette of ["plain", "color"] as const)
    for (const page_ of scheme === "dark" ? ["default", "#ffffff"] : ["default"]) {
      test(`contrast on both tints: ${scheme}, ${palette}, page ${page_}`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.addInitScript(([palette, colour]) => {
          if (palette === "color") localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette }));
          if (colour !== "default")
            localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), "page.colour": colour }));
        }, [palette, page_]);
        const ids = await seedComments(page, ["attached", "ticked"]);
        await view(page, "setOn", true);
        await view(page, "setShowResolved", true);
        await view(page, "select", ids.attached!);
        await expect(page.locator(".writing-surface .comment-hl-selected")).toHaveCount(1);
        const ratios = await contrast(page);
        console.log(`contrast ${scheme} ${palette} ${page_}: plain tint ${ratios[0].toFixed(2)}, chosen ${ratios[1].toFixed(2)}`);
        for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
        if (scheme === "dark" && palette === "plain" && page_ === "default") {
          // Control: the stronger yellow that was turned down must fail.
          await page.addStyleTag({ content: ":root, :root[data-theme] { --comment-hl-selected: #ffd60a73 !important; }" });
          const strong = await contrast(page);
          console.log(`control #ffd60a73: ${strong[1].toFixed(2)}`);
          expect(strong[1]).toBeLessThan(4.5);
        }
      });
    }

test("an exported Text or Word file holds no highlight", async ({ page }) => {
  await seedComments(page);
  const save = async (name: string) => {
    await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menu", { name: "Export" }).getByRole("menuitem", { name }).click();
    return readFile(await (await download).path());
  };
  const word = async () => (await JSZip.loadAsync(await save("Word (.docx)"))).file("word/document.xml")!.async("string");
  const before = { text: (await save("Plain text")).toString(), word: await word() };
  await view(page, "setOn", true);
  await view(page, "setShowResolved", true);
  await expect(marks(page)).toHaveCount(2);
  const text = (await save("Plain text")).toString();
  const xml = await word();
  expect(text).toBe(before.text);
  expect(xml).toBe(before.word);
  expect(xml).toContain("attached words");
  expect(xml).not.toMatch(/w:highlight|w:shd|comment-hl|FFD60A/i);
});
