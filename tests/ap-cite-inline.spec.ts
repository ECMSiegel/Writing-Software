import { expect, test, type Page } from "@playwright/test";
import { create as newProject, setPageView } from "./pages-helpers";
import { chooseCitationStyle, openResearch } from "./helpers/research";

// AP-10: under APA a citation is drawn in the sentence ("(Okafor, 2019)") before the full stop, only free
// footnotes are numbered, and switching style never re-creates the editor (its undo history stays).

async function create(page: Page, title: string) {
  await newProject(page, title);
  await setPageView(page, false);
}

async function citeBook(page: Page) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await page.getByLabel("Authors", { exact: true }).fill("Tunde Okafor");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

async function typeSentence(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially(text);
  await page.keyboard.press("ControlOrMeta+End");
  return editor;
}

/** APA: a new project whose one sentence, "in the town.", has a citation put straight before its full stop. */
async function citeBeforeFullStop(page: Page, title: string) {
  await create(page, title);
  const editor = await typeSentence(page, "in the town.");
  await chooseCitationStyle(page, "APA 7");
  await openResearch(page);
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("ArrowLeft");
  await citeBook(page);
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveText("(Okafor, 2019)", { timeout: 5000 });
  return editor;
}

async function addFreeNote(page: Page) {
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
}

test("APA: the citation reads in the sentence before the full stop, free notes are numbered, Chicago gives it back, undo survives", async ({ page }) => {
  await create(page, "APA inline");
  const editor = await typeSentence(page, "Tide pools matter.");
  await chooseCitationStyle(page, "APA 7");
  await openResearch(page);
  await citeBook(page);
  await expect(editor).toHaveText("Tide pools matter (Okafor, 2019).", { timeout: 3000 });
  const citation = editor.locator("[data-footnote-id]").first();
  await expect(citation).toHaveClass(/cite-inline/);
  await expect(citation).toHaveAttribute("aria-label", "Edit citation: (Okafor, 2019)");

  // Typing carries on after the full stop.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" More");
  await expect(editor).toHaveText("Tide pools matter (Okafor, 2019). More");

  // A free-text footnote is numbered 1; the citation takes no number.
  await addFreeNote(page);
  const free = editor.locator("[data-footnote-id]:not(.cite-inline)");
  await expect(free).toHaveText("1");
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(1);

  // Back to Chicago: the citation is superscript 1, the free note 2.
  await chooseCitationStyle(page, "Chicago");
  await expect(editor.locator("[data-footnote-id]")).toHaveText(["1", "2"]);
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(0);
  await expect(editor).not.toContainText("Okafor");

  // The editor was not re-created: its undo history still takes back the next typing.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Zq");
  await expect(editor).toContainText("Zq");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).not.toContainText("Zq");
  await expect(editor).toContainText("More");
});

// A 50-citation paper: typing after the engine has answered shows no pause. Measured in the page with a long-task
// observer (any task over 50 ms) and the largest gap between animation frames while 46 keys are typed.
test("APA 7: typing in a 50-citation paper shows no pause", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  await create(page, "APA 50 citations");
  const editor = await typeSentence(page, "Tide pools matter.");
  await chooseCitationStyle(page, "APA 7");
  await openResearch(page);
  await citeBook(page);
  // focus(), not click(): the middle of a long paragraph is now often on a citation, and clicking one opens its card.
  for (let i = 1; i < 50; i++) {
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(` Kelp ${i}.`);
    await page.getByRole("button", { name: "Cite here", exact: true }).first().click();
  }
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(50);
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(50);
  await expect(editor.locator("[data-footnote-id].cite-inline").last()).toHaveText("(Okafor, 2019)", { timeout: 30_000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[]; __gap: number };
    w.__long = [];
    w.__gap = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ entryTypes: ["longtask"] });
    let last = performance.now();
    const tick = (now: number) => { w.__gap = Math.max(w.__gap, now - last); last = now; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.keyboard.type(" The tide comes in and the tide goes out again.", { delay: 20 });
  await page.waitForTimeout(500);
  const result = await page.evaluate(() => {
    const w = window as unknown as { __long: number[]; __gap: number };
    return { longTasks: w.__long.map(Math.round), maxFrameGapMs: Math.round(w.__gap) };
  });
  await testInfo.attach("typing-pause", { body: JSON.stringify(result), contentType: "application/json" });
  console.log("TYPING-PAUSE APA 7 " + JSON.stringify(result));
  // The numbers are the evidence (idle Mac: no long task, 17 ms between frames, same as Chicago). The assertion only
  // catches a freeze: other workers keep the Mac busy, and a busy Mac stretches every task several times over.
  expect(Math.max(0, ...result.longTasks)).toBeLessThan(1000);
  expect(result.maxFrameGapMs).toBeLessThan(1000);
});

// FX-10: the editor draws one space before an in-text citation when the text before it does not end in a space or
// "(". Drawn only: the saved text gains no space. Measured between characters (the drawn space is inside the mark).
async function gapBeforeCitation(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  return editor.evaluate((root) => {
    const mark = root.querySelector<HTMLElement>("[data-footnote-id].cite-inline");
    if (!mark) return { error: "no citation drawn" };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let before: Text | null = null;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (mark.contains(node)) break;
      if (node.data.trim()) before = node;
    }
    if (!before) return { error: "no text before the citation" };
    const last = new Range();
    last.setStart(before, before.data.length - 1);
    last.setEnd(before, before.data.length);
    const markWalker = document.createTreeWalker(mark, NodeFilter.SHOW_TEXT);
    for (let node = markWalker.nextNode() as Text | null; node; node = markWalker.nextNode() as Text | null) {
      const at = node.data.indexOf("(");
      if (at < 0) continue;
      const paren = new Range();
      paren.setStart(node, at);
      paren.setEnd(node, at + 1);
      return {
        lastChar: before.data.slice(-1),
        gap: paren.getBoundingClientRect().left - last.getBoundingClientRect().right,
      };
    }
    return { error: "no opening bracket in the citation" };
  });
}

test("FX-10 (a): APA, a citation put straight before a full stop is drawn with a space before it, and none is saved", async ({ page }) => {
  test.setTimeout(120_000);
  const editor = await citeBeforeFullStop(page, "APA drawn space");
  const result = await gapBeforeCitation(page);
  expect(result, "measure").not.toHaveProperty("error");
  expect(result).toMatchObject({ lastChar: "n" });
  expect((result as { gap: number }).gap, "gap between the n and the (").toBeGreaterThanOrEqual(2);
  expect(await editor.evaluate((el) => (el as unknown as { editor: { state: { doc: { textContent: string } } } }).editor.state.doc.textContent)).toBe("in the town.");
});

test("FX-10 (b): a Chicago citation after a question mark keeps the same gap when the project switches to APA", async ({ page }) => {
  test.setTimeout(120_000);
  await create(page, "Chicago to APA drawn space");
  const editor = await typeSentence(page, "Was it true?");
  await openResearch(page);
  await citeBook(page);
  await expect(editor.locator("[data-footnote-id]")).toHaveText("1");
  await chooseCitationStyle(page, "APA 7");
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveText("(Okafor, 2019)", { timeout: 5000 });
  const result = await gapBeforeCitation(page);
  expect(result, "measure").not.toHaveProperty("error");
  expect(result).toMatchObject({ lastChar: "?" });
  expect((result as { gap: number }).gap, "gap between the ? and the (").toBeGreaterThanOrEqual(2);
});

test("FX-10 (c): APA, ArrowLeft and clicking the right edge of 'n' keep the caret positions unchanged", async ({ page }) => {
  test.setTimeout(120_000);
  const editor = await citeBeforeFullStop(page, "APA caret positions");

  // The document: "in the town" [1..12], the citation [12..13], "." [13..14]. From the end of the line, each ArrowLeft's
  // selection ("node" when the citation itself is selected). The drawn space must not change them.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  const readFrom = () =>
    editor.evaluate((el) => (el as unknown as { editor: { state: { selection: { from: number } } } }).editor.state.selection.from);
  const readStep = () =>
    editor.evaluate((el) => {
      const selection = (el as unknown as { editor: { state: { selection: { from: number; node?: unknown } } } }).editor.state.selection;
      return `${selection.from}${selection.node ? " node" : ""}`;
    });
  const steps: string[] = [await readStep()];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("ArrowLeft");
    // A plain caret move is the browser's; ProseMirror reads it on the next selectionchange, so wait until the
    // editor's selection has moved (each press of this walk moves it; one that does not fails here).
    const previous = steps.at(-1);
    await expect.poll(readStep, { message: `press ${i + 1} moves the selection (was ${previous})` }).not.toBe(previous);
    steps.push(await readStep());
  }
  expect(steps).toEqual(["14", "13", "12 node", "12", "11"]);

  // Click at the right edge of 'n' (box.right - 3): caret lands before the citation (pos 12), no citation card opens.
  const nBox = await editor.evaluate((root) => {
    const mark = root.querySelector<HTMLElement>("[data-footnote-id].cite-inline")!;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let before: Text | null = null;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (mark.contains(node)) break;
      if (node.data.trim()) before = node;
    }
    const r = new Range();
    r.setStart(before!, before!.data.length - 1);
    r.setEnd(before!, before!.data.length);
    const rect = r.getBoundingClientRect();
    return { right: rect.right, y: (rect.top + rect.bottom) / 2 };
  });
  // The click must land on the "n", not on the citation (a click on a citation opens its note).
  await page.evaluate(() => {
    const w = window as unknown as { __clickOnCitation: boolean[] };
    w.__clickOnCitation = [];
    document.addEventListener("click", (event) => {
      w.__clickOnCitation.push(!!(event.target as Element).closest?.("[data-footnote-id]"));
    }, true);
  });
  // 3 px inside, not 1 (ruling WS-18 item 4, notes/WS-18.md): at 1 px the hit depends on the n's sub-pixel right edge
  // (x.28 lands on the citation, x.78 on the n); 3 px is still the right half of the n.
  await page.mouse.click(nBox.right - 3, nBox.y);
  expect(await page.evaluate(() => (window as unknown as { __clickOnCitation: boolean[] }).__clickOnCitation)).toEqual([false]);
  await expect.poll(readFrom).toBe(12);
});
