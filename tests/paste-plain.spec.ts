import { test, expect, type Locator, type Page } from "@playwright/test";
import { sampleById } from "../src/import/pasteSamples";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";
import { insertAction } from "./helpers/toolbarMenus";

// Card D6: "Paste without formatting" has its own row, and in a text field it is an ordinary paste.
// The Mac's clipboard is never touched: every test stands one of its own in the page, and every paste here is a made
// event or comes from that stand-in.

const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpMIQAAAABJRU5ErkJggg==", "base64");

type Clip = { html?: string; text?: string };
const RICH: Clip = { html: '<p><strong style="color: #c0392b">Bold red words</strong></p>', text: "Bold red words" };

const p = (text = "") => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const notice = (page: Page) => page.locator(".notice");
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });

/** What is saved of the first section and its project. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: { id: string }) => e.id === project.order[0]);
    const content = JSON.stringify(entry.content);
    return {
      title: project.title as string,
      text: (entry.text as string).replace(/\s+/g, " ").trim(),
      marks: content.includes('"marks"'),
      records: (project.research?.footnotes ?? []).length as number,
      content,
    };
  });

const onClipboard = (page: Page, clip: Clip) => page.evaluate((c) => { (window as any).__clip = c; }, clip);

/** One section on screen with the caret at its end, and `clip` on the stand-in clipboard. `second` makes a second one. */
async function open(page: Page, clip: Clip = RICH, blocks: unknown[] = [p()], second?: unknown[]) {
  await page.addInitScript(() => {
    const clipboard = () => (window as any).__clip as { html?: string; text?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        readText: async () => {
          const text = clipboard().text ?? "";
          (window as any).__asked = true;
          await (window as any).__held;
          return text;
        },
        read: async () => {
          const parts: Record<string, string> = {};
          if (clipboard().html !== undefined) parts["text/html"] = clipboard().html!;
          if (clipboard().text !== undefined) parts["text/plain"] = clipboard().text!;
          (window as any).__asked = true;
          await (window as any).__held;
          return [{ types: Object.keys(parts), getType: async (type: string) => new Blob([parts[type]], { type }) }];
        },
        writeText: async () => {},
        write: async () => {},
      },
    });
  });
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: second ? 2 : 1, blocks: (i) => (i ? second! : blocks) });
  await onClipboard(page, clip);
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(editorOf(page));
}

/** The palette's row, run by hand. The palette gives the focus back first, as a browser menu leaves it. */
async function run(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  const search = palette(page).getByRole("combobox", { name: "Search commands" });
  await expect(search).toBeFocused();
  await search.fill("Paste without formatting");
  const row = palette(page).getByRole("option").first();
  await expect(row).toContainText("Paste without formatting");
  await expect(row.locator(".command-palette-hint")).toHaveText("⇧⌘V");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
}

/** A made paste event, with Shift+Cmd+V before it if `plain`. */
const pasteEvent = (page: Page, clip: Clip, plain = false) =>
  editorOf(page).evaluate((el, { clip, plain }) => {
    if (plain) el.dispatchEvent(new KeyboardEvent("keydown", { key: "V", code: "KeyV", metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    const data = new DataTransfer();
    if (clip.html !== undefined) data.setData("text/html", clip.html);
    if (clip.text !== undefined) data.setData("text/plain", clip.text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, { clip, plain });

const words = async (page: Page, text: string) => {
  await expect.poll(async () => (await stored(page)).text).toBe(text);
  expect((await stored(page)).marks).toBe(false);
};

test("Shift+Cmd+V: words only", async ({ page }) => {
  await open(page);
  await pasteEvent(page, RICH, true);
  await words(page, "Bold red words");
  await expect(editorOf(page).locator("strong")).toHaveCount(0);
});

test("the row: words only, from the palette and with the focus on nothing", async ({ page }) => {
  await open(page);
  await run(page);
  await words(page, "Bold red words");
  await expect(editorOf(page).locator("strong")).toHaveCount(0);

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await run(page);
  await words(page, "Bold red wordsBold red words");
});

test("a paste with no key keeps the look", async ({ page }) => {
  await open(page);
  await pasteEvent(page, RICH);
  await expect(editorOf(page).locator("strong")).toHaveText("Bold red words");
});

test("Word's footnote, pasted by the row, is its words: no note and no notice", async ({ page }) => {
  const sample = sampleById("word-footnote");
  await open(page, sample);
  await run(page);
  await expect(editorOf(page)).toContainText("First paragraph with a footnote");
  await expect.poll(async () => (await stored(page)).text).toContain("First paragraph with a footnote");
  await expect(editorOf(page).locator("sup[data-footnote-id]")).toHaveCount(0);
  expect((await stored(page)).records).toBe(0);
  await expect(notice(page)).toHaveCount(0);
});

test("an empty clipboard says so, and the selected words stay", async ({ page }) => {
  await open(page, { text: "" }, [p("Keep these.")]);
  await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
  await run(page);
  await expect(notice(page)).toContainText("There are no words on the clipboard to paste.");
  await expect(editorOf(page)).toHaveText("Keep these.");
});

// What one Undo of the field leaves: Chromium takes back the pasted words alone. The test WebKit makes one step of
// everything typed into a field at once, real typing too, so there the "AB" goes with them.
const UNDONE = (browser: string) => (browser === "webkit" ? "" : "AB");

/** "AB" typed by hand, the caret between, then the paste. */
async function intoField(page: Page, field: Locator, paste: () => Promise<void>) {
  await field.fill("");
  await field.pressSequentially("AB");
  await field.press("ArrowLeft");
  const before = (await stored(page)).content;
  await paste();
  await expect(field).toHaveValue("ABold red wordsB");
  await expect(field).toBeFocused();
  return before;
}

test("in the Find box the row puts the words in the field, and the field's Undo takes them out", async ({ page, browserName }) => {
  await open(page, RICH, [p("Page words.")]);
  await page.keyboard.press("Meta+f");
  const field = page.getByRole("search", { name: "Find in this section" }).locator("input").first();
  const before = await intoField(page, field, () => run(page));
  expect((await stored(page)).content).toBe(before);
  await page.keyboard.press("Meta+z");
  await expect(field).toHaveValue(UNDONE(browserName));
  expect((await stored(page)).content).toBe(before);
});

test("in a picture's caption the words go in the caption, not on the page", async ({ page, browserName }) => {
  await open(page, RICH, [p("Page words.")]);
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: "dot.png", mimeType: "image/png", buffer: DOT });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await alt.fill("A dot");
  await alt.press("Enter");
  const figure = editorOf(page).locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  // The insert gives the writing its focus back a frame later: wait, or that takes the cursor out of the caption box.
  await editorCaughtUp(editorOf(page));
  // Selected, the picture shows its caption box. (Selected by command: a dot is all under its own corner handles.)
  await editorOf(page).evaluate((el: any) => {
    let at = -1;
    el.editor.state.doc.descendants((node: any, pos: number) => { if (node.type.name === "image") at = pos; });
    el.editor.commands.setNodeSelection(at);
  });
  const field = figure.locator("input.doc-image-caption");
  await intoField(page, field, () => run(page));
  await expect.poll(async () => (await stored(page)).content).toContain('"caption":"ABold red wordsB"');
  await expect(editorOf(page).locator(":scope > p").first()).toHaveText("Page words.");
  expect((await stored(page)).content.match(/Bold red words/g)).toHaveLength(1);
  await page.keyboard.press("Meta+z");
  await expect(field).toHaveValue(UNDONE(browserName));
});

// The palette would end the renaming (the field saves when it loses the focus), so this one calls what the row calls
// there, as a menu that leaves the focus would.
test("in the project's title an ordinary paste puts the words in the field, and they are saved", async ({ page }) => {
  await open(page, RICH, [p("Page words.")]);
  await page.getByTitle("Rename project").click();
  const field = page.getByRole("textbox", { name: "Project title" });
  const before = await intoField(page, field, () => page.evaluate(() => (window as any).__runClipboard("paste")));
  await field.press("Enter");
  await expect.poll(async () => (await stored(page)).title).toBe("ABold red wordsB");
  expect((await stored(page)).content).toBe(before);
});

// A browser can take its time over the clipboard (it may ask the writer first). The words go where they were asked for,
// or nowhere.
const CHANGED = "Nothing was pasted. The place you were pasting into changed.";

/** Asks for a paste with the clipboard held back, until `release`: the palette's plain one, unless `ask` says else. */
async function runHeld(page: Page, ask: () => Promise<unknown> = () => run(page)) {
  await page.evaluate(() => {
    (window as any).__asked = false;
    (window as any).__held = new Promise<void>((done) => ((window as any).__release = done));
  });
  await ask();
  await expect.poll(() => page.evaluate(() => (window as any).__asked)).toBe(true);
}
const release = (page: Page) => page.evaluate(() => (window as any).__release());
/** What a menu of our own would call. `release` then `__pasting` says it is over. */
const menu = (page: Page, action: "paste" | "pastePlain") => () =>
  page.evaluate((a) => void ((window as any).__pasting = (window as any).__runClipboard(a)), action);

for (const kind of ["plain", "ordinary"] as const)
test(`a slow clipboard, and words selected in the other pane meanwhile: the ${kind} paste goes where it was asked for`, async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Left words.")], [p("Right words.")]);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  const left = page.locator('.split-pane[data-side="left"] .writing-surface');
  const right = page.locator('.split-pane[data-side="right"] .writing-surface');
  await expect(right).toHaveText("Right words.");
  await left.evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(left);

  await runHeld(page, kind === "plain" ? undefined : menu(page, "paste"));
  await right.evaluate((el: any) => el.editor.chain().focus().selectAll().run());
  await editorCaughtUp(right);
  await release(page);

  await expect(left).toHaveText("Left words. Pasted.");
  await expect(right).toHaveText("Right words.");
  await expect(right).toBeFocused();
  expect((await right.evaluate(() => getSelection()!.toString())).trim()).toBe("Right words."); // WebKit adds a line end
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(async () => (await stored(page)).text).toBe("Left words. Pasted."); // saved, not only shown
});

test("a slow paste does not clear Redo for a sentence undone in another pane meanwhile", async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Left words.")], [p("Right words.")]);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  const left = page.locator('.split-pane[data-side="left"] .writing-surface');
  const right = page.locator('.split-pane[data-side="right"] .writing-surface');
  await right.evaluate((el: any) => el.editor.chain().focus("end").insertContent(" Added.").run());
  await editorCaughtUp(right);
  await expect(right).toHaveText("Right words. Added.");

  await left.evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(left);
  await runHeld(page);
  await right.evaluate((el: any) => el.editor.view.focus());
  await page.keyboard.press("Meta+z");
  await editorCaughtUp(right);
  await expect(right).toHaveText("Right words.");
  await release(page);

  await right.evaluate((el: any) => el.editor.view.focus());
  await page.keyboard.press("Meta+Shift+z");
  await editorCaughtUp(right);
  await expect(right).toHaveText("Right words. Added.");
  await expect(notice(page)).toContainText(CHANGED);
  await expect(left).toHaveText("Left words.");
});

test("a slow clipboard and nothing touched meanwhile: the words come, and nothing is said", async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Page words.")]);
  await runHeld(page);
  await release(page);
  await words(page, "Page words. Pasted.");
  await expect(notice(page)).toHaveCount(0);
});

test("a slow clipboard, and the text or the caret moved on meanwhile: nothing is pasted, and it is said", async ({ page }) => {
  await open(page, { text: "Pasted." }, [p("Page words.")]);
  await runHeld(page);
  await page.keyboard.type("!");
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(editorOf(page)).toHaveText("Page words.!");

  await page.locator(".notice").getByRole("button").click();
  await expect(notice(page)).toHaveCount(0);
  await runHeld(page);
  await editorOf(page).evaluate((el: any) => el.editor.commands.setTextSelection(1));
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(editorOf(page)).toHaveText("Page words.!");
});

test("a slow clipboard, and another section opened meanwhile: nothing is pasted, and it is said", async ({ page }) => {
  await open(page, { text: "Pasted." }, [p("First.")], [p("Second.")]);
  await runHeld(page);
  await page.getByRole("button", { name: "Section 2", exact: true }).click();
  await expect(editorOf(page)).toHaveText("Second.");
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(editorOf(page)).toHaveText("Second.");
});

test("the palette does not focus the manuscript when the title field it opened from is gone", async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Page words.")]);
  await editorOf(page).evaluate((el: any) => el.editor.commands.setTextSelection({ from: 1, to: 5 }));
  await editorCaughtUp(editorOf(page));
  await page.getByTitle("Rename project").click();
  await expect(page.getByRole("textbox", { name: "Project title" })).toBeFocused();

  await runHeld(page);
  await expect(page.getByRole("textbox", { name: "Project title" })).toHaveCount(0);
  const editorTookFocus = await editorOf(page).evaluate((el) => el === document.activeElement);
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(editorOf(page)).toHaveText("Page words.");
  expect((await stored(page)).text).toBe("Page words.");
  expect(editorTookFocus).toBe(false);
});

// A field takes made words only while it has the focus, so here going elsewhere is a change too.
test("in the Find box, a slow clipboard: gone to the page or typing on meanwhile, nothing is pasted anywhere", async ({ page }) => {
  await open(page, RICH, [p("Page words.")]);
  await page.keyboard.press("Meta+f");
  const field = page.getByRole("search", { name: "Find in this section" }).locator("input").first();
  await field.pressSequentially("AB");
  await runHeld(page);
  await editorOf(page).evaluate((el: any) => el.editor.chain().focus("end").run());
  await editorCaughtUp(editorOf(page));
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(field).toHaveValue("AB");
  await expect(editorOf(page)).toHaveText("Page words.");

  await page.locator(".notice").getByRole("button").click();
  await expect(notice(page)).toHaveCount(0);
  await field.focus();
  await runHeld(page);
  await field.press("End");
  await field.pressSequentially("C");
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(field).toHaveValue("ABC");
  await expect(editorOf(page)).toHaveText("Page words.");
});

// An update of the web version holds the page while it waits, and may give up: what the screen shows stays.
for (const action of ["paste", "pastePlain"] as const)
  test(`the page held when a slow ${action} has read the clipboard: nothing goes on the screen, and it is said`, async ({ page }) => {
    await page.addInitScript(() => void ((window as any).__SAVE_GATE_TEST__ = true));
    await open(page, RICH, [p("Page words.")]);
    await runHeld(page, menu(page, action));
    await page.evaluate(async () => void ((window as any).__unhold = await (window as any).__saveGate.holdEdits()));
    await release(page);
    await page.evaluate(() => (window as any).__pasting);
    await expect(editorOf(page)).toHaveText("Page words.");
    await page.evaluate(() => (window as any).__unhold());
    await expect(notice(page)).toContainText("A change made while your writing was being saved was not applied.");
    await expect(editorOf(page)).toHaveText("Page words.");
    expect((await stored(page)).text).toBe("Page words.");
  });

test("a slow paste into an editor that becomes read-only is refused and said", async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Page words.")]);
  const editor = editorOf(page);
  await runHeld(page);
  await editor.evaluate((el: any) => el.editor.setEditable(false));
  await expect(editor).toHaveAttribute("contenteditable", "false");
  await release(page);

  await expect(notice(page)).toContainText(CHANGED);
  await expect(editor).toHaveText("Page words.");
  expect((await stored(page)).text).toBe("Page words.");
});

test("a slow paste into a composing editor is refused and said", async ({ page }) => {
  await open(page, { text: " Pasted." }, [p("Page words.")]);
  await runHeld(page);
  await editorOf(page).dispatchEvent("compositionstart", { data: "あ" });
  await expect.poll(() => editorOf(page).evaluate((el: any) => el.editor.view.composing)).toBe(true);
  await release(page);
  await expect(notice(page)).toContainText(CHANGED);
  await expect(editorOf(page)).toHaveText("Page words.");
  await editorOf(page).dispatchEvent("compositionend", { data: "あ" });
});

test("Settings > Shortcuts shows the key, and it cannot be changed", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await page.getByRole("region", { name: "Shortcuts" }).getByRole("button", { name: "Edit", exact: true }).click();
  const row = page.locator('[data-shortcut="pasteWithoutFormatting"]');
  await expect(row).toContainText("Paste without formatting");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘V");
  await expect(row).toContainText("Not editable");
});
