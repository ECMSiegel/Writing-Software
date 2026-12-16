import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// FX-7: an APA in-text citation has no note box (so a click on it leaves the caret in the text), and a note's
// typing in the Research panel can be undone from the text, one note and one editing session at a time.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const panelOf = (page: Page) => page.locator(".research-panel");

async function useApa(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: "APA 7", exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

/** A project with "Evidence here." and one source cited at the end of it (APA or the default, Chicago). */
async function createCitation(page: Page, title: string, apa: boolean) {
  await create(page, title);
  const editor = editorOf(page);
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const panel = panelOf(page);
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await panel.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await panel.getByLabel("Year", { exact: true }).fill("2019");
  await panel.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  return { editor, panel };
}

/** The saved project's footnote records (id and text), in order. */
const savedNotes = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    if (!key) return [];
    const project = JSON.parse(localStorage.getItem(key)!);
    return (project.research.footnotes as { id: string; text: string }[]).map(({ id, text }) => ({ id, text }));
  });

/** A Chicago project with two notes, N1 and N2, on one source; returns their boxes. */
async function twoChicagoNotes(page: Page, title: string) {
  const { editor, panel } = await createCitation(page, title, false);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" More evidence.");
  await panel.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(2);
  await expect.poll(async () => (await savedNotes(page)).length).toBe(2);
  const [n1, n2] = await savedNotes(page);
  const box = (id: string) => panel.locator(`textarea[aria-label="Footnote text"][data-research-id="${id}"]`);
  await expect(box(n1.id)).toHaveValue("");
  await expect(box(n2.id)).toHaveValue("");
  return { editor, panel, n1: box(n1.id), n2: box(n2.id) };
}

/** Records, per keydown, the note box it went to and when (in the page's own clock). */
async function recordKeys(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __keys: { id: string; t: number }[] };
    w.__keys = [];
    document.addEventListener("keydown", (event) => {
      w.__keys.push({ id: (event.target as HTMLElement).dataset?.researchId ?? "", t: performance.now() });
    }, true);
  });
}

test("FX-7 (a): APA in-text citations have no Footnote text box in Used in", async ({ page }) => {
  const { panel } = await createCitation(page, "APA note box", true);
  const usedIn = panel.getByLabel("Citations of this source");
  await expect(usedIn.getByLabel("Page", { exact: true })).toBeVisible();
  await expect(usedIn.locator('[aria-label="Footnote text"]')).toHaveCount(0);
});

test("FX-7 (b): after a click on an APA citation, Cmd+Right, Return and typing go into the text, not a note", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.addInitScript(() => {
    const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: false }));
  });
  const { editor } = await createCitation(page, "APA citation typing", true);
  // The Research panel closed.
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(panelOf(page)).toHaveCount(0);
  const citation = editor.locator(".cite-inline").last();
  await citation.click();
  await page.keyboard.press("ControlOrMeta+ArrowRight");
  await page.keyboard.press("Enter");
  await page.keyboard.type("First words typed.");
  // The words open a new paragraph of the text. (Cmd+Right from the clicked citation stops just after it, before the
  // sentence's full stop, so Return carries that full stop down after the typed words: "First words typed..")
  const paragraphs = () => editor.evaluate((el: any) => {
    const out: string[] = [];
    el.editor.state.doc.forEach((node: any) => out.push(node.textContent));
    return out;
  });
  await expect.poll(async () => (await paragraphs()).at(-1)?.startsWith("First words typed.")).toBe(true);
  const [first, second] = await paragraphs();
  expect(await editor.evaluate((el: any) => el.editor.state.doc.childCount)).toBe(2);
  expect(first).not.toContain("First words");
  expect(second).toMatch(/^First words typed\.\.?$/);
  await expect(editor.locator("[data-footnote-id]").first()).toHaveClass(/cite-inline/);
  await expect.poll(async () => (await savedNotes(page))[0]?.text).toBe("");
});

test("FX-7 (c): Chicago, Cmd+Z in the text takes back what was typed in a note box, and remounts no editor", async ({ page }) => {
  const { editor, panel } = await createCitation(page, "Chicago note undo", false);
  const box = panel.getByLabel("Footnote text");
  await box.click();
  await page.keyboard.type("Note words.");
  await expect(box).toHaveValue("Note words.");
  await editor.locator("p").first().click();
  // A new editing session of the box, well after the first.
  await page.waitForTimeout(1200);
  await box.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" extra");
  await expect(box).toHaveValue("Note words. extra");
  await editor.locator("p").first().click();
  await editor.evaluate((el) => { (el as unknown as { __fx7: boolean }).__fx7 = true; });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).toHaveValue("Note words.");
  // The same editor element (no remount).
  expect(await editor.evaluate((el) => (el as unknown as { __fx7?: boolean }).__fx7 === true)).toBe(true);
});

test("FX-7 (d): two notes typed in within a second are two steps, undone and redone one note at a time", async ({ page }) => {
  const { editor, n1, n2 } = await twoChicagoNotes(page, "Two notes undo");
  await recordKeys(page);
  const [id1, id2] = [await n1.getAttribute("data-research-id"), await n2.getAttribute("data-research-id")];
  await n1.click();
  await page.keyboard.type(" one");
  await n2.click();
  await page.keyboard.type(" two");
  await expect(n1).toHaveValue(" one");
  await expect(n2).toHaveValue(" two");
  const keys = await page.evaluate(() => (window as unknown as { __keys: { id: string; t: number }[] }).__keys);
  const lastInN1 = keys.filter((k) => k.id === id1).at(-1)!.t;
  const firstInN2 = keys.find((k) => k.id === id2)!.t;
  // The case only means something if the two notes' typing was inside the undo stack's one-second fold.
  expect(firstInN2 - lastInN1, "not run: the two notes were not typed in within 900 ms").toBeLessThan(900);

  await editor.locator("p").first().click();
  const both = async (one: string, two: string, step: string) => {
    await expect(n1, `${step}: N1`).toHaveValue(one);
    await expect(n2, `${step}: N2`).toHaveValue(two);
  };
  await page.keyboard.press("ControlOrMeta+z");
  await both(" one", "", "undo 1");
  await page.keyboard.press("ControlOrMeta+z");
  await both("", "", "undo 2");
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await both(" one", "", "redo 1");
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await both(" one", " two", "redo 2");
});

test("FX-7 (e): Cmd+Z inside a note box is the box's own undo; the project's Undo is not taken and the box keeps focus", async ({ page }) => {
  const { editor, n1, n2 } = await twoChicagoNotes(page, "Box keeps its undo");
  await n2.click();
  await page.keyboard.type(" two");
  await editor.locator("p").first().click();
  await page.waitForTimeout(1200);
  await n1.click();
  await page.keyboard.type(" abc");
  await expect(n1).toHaveValue(" abc");
  const undoButton = page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Undo", exact: true });
  await expect(undoButton).toBeEnabled();
  // Whether the app's key handler took the press (it calls preventDefault when it does).
  await page.evaluate(() => {
    const w = window as unknown as { __taken: boolean[] };
    w.__taken = [];
    window.addEventListener("keydown", (event) => {
      if (event.key.toLowerCase() === "z") w.__taken.push(event.defaultPrevented);
    });
  });
  await page.keyboard.press("ControlOrMeta+z");
  expect(await page.evaluate(() => (window as unknown as { __taken: boolean[] }).__taken)).toEqual([false]);
  // The browser's own text undo took back some or all of " abc", and nothing else.
  await expect.poll(() => n1.inputValue()).not.toBe(" abc");
  const after = await n1.inputValue();
  expect(" abc".startsWith(after), `N1 is now ${JSON.stringify(after)}`).toBe(true);
  await expect(n2).toHaveValue(" two");
  await expect(undoButton).toBeEnabled();
  await expect(n1).toBeFocused();
});

// SHOTS: the source's "Used in" rows in an APA project (no box under the in-text citation) and in a Chicago project
// (its box), at the four sizes of Decision 8, light and dark, in both palettes.
for (const palette of ["Plain", "Color"] as const) {
  for (const style of ["APA", "Chicago"] as const) {
    test(`FX-7 SHOTS: ${style} source and its Used in rows, ${palette} palette`, async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      await page.setViewportSize({ width: 2560, height: 1415 });
      const { panel } = await createCitation(page, `${style} used in ${palette}`, style === "APA");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("tab", { name: "Appearance", exact: true }).click();
      await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
      await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
      // RS-4: under APA the section is named "Citations of this source".
      const usedIn = panel.getByLabel(style === "APA" ? "Citations of this source" : "Footnotes from this source");
      await expect(usedIn.locator('[aria-label="Footnote text"]')).toHaveCount(style === "APA" ? 0 : 1);
      for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
        await page.setViewportSize({ width, height });
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await usedIn.scrollIntoViewIfNeeded();
          await page.mouse.move(5, 5);
          await page.waitForTimeout(150);
          await page.screenshot({ path: testInfo.outputPath(`fx7-${style.toLowerCase()}-${palette.toLowerCase()}-${width}-${scheme}.png`) });
        }
      }
    });
  }
}
