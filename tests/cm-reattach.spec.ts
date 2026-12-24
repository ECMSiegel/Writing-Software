import { expect, test, type Locator, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { seedSections } from "./helpers/sectionScroll";
import { goToComments } from "./helpers/goToComments";

// C2: a comment whose words are deleted comes back when they are put back at the same spot, by Undo or by paste.

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** A saved project with these paragraphs in its first section; `scroll`: in Scroll through sections. */
async function open(page: Page, paragraphs: string[], scroll = false): Promise<Locator> {
  await page.setViewportSize({ width: 1500, height: 900 });
  await seedSections(page, {
    count: scroll ? 2 : 1,
    scroll: scroll || undefined,
    blocks: (i) => (i === 0 ? paragraphs.map(paragraph) : [paragraph("Another section.")]),
  });
  return editorOf(page, scroll);
}
const editorOf = (page: Page, scroll: boolean) =>
  page.getByRole("textbox", { name: scroll ? "Writing editor, Section 1" : "Writing editor", exact: true });

type Note = { status: string; lost?: true; from: number; to: number };
const savedNote = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const anchor = (JSON.parse(localStorage.getItem(key)!).annotations ?? [])[0]?.anchor;
    return anchor ? ({ status: anchor.status, lost: anchor.lost, from: anchor.from, to: anchor.to } as Note) : null;
  });
const textOf = (ed: Locator, from = 0, to?: number) =>
  ed.evaluate((el, [from, to]) => {
    const { doc } = (el as any).editor.state;
    // The saved comment can be a step behind the editor, on places the text no longer has.
    const size = doc.content.size;
    return doc.textBetween(Math.min(from, size), Math.min(to ?? size, size), "\n") as string;
  }, [from, to] as const);

/** Where the saved comment stands and what words are there: "Echo at 5", or "lost at 5". */
async function stands(page: Page, ed: Locator): Promise<string> {
  const note = await savedNote(page);
  if (!note) return "none";
  if (note.status !== "attached") return `${note.lost ? "lost" : note.status} at ${note.from}`;
  return `${await textOf(ed, note.from, note.to)} at ${note.from}`;
}
/** Whether the words saved for the first section are the editor's: until then the saved comment is of an older text. */
const caughtUp = async (page: Page, ed: Locator) => {
  const words = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const read = (node: { text?: string; content?: unknown[] }): string =>
      node.text ?? (node.content ?? []).map((child) => read(child as typeof node)).join("");
    return read(JSON.parse(localStorage.getItem(key)!).entries[0].content);
  });
  return words === (await ed.evaluate((el) => (el as any).editor.state.doc.textContent as string));
};
const expectStands = (page: Page, ed: Locator, where: string) =>
  expect.poll(async () => ((await caughtUp(page, ed)) ? stands(page, ed) : "not saved yet")).toBe(where);

async function select(ed: Locator, from: number, to = from) {
  await ed.focus();
  await editorCaughtUp(ed);
  await ed.evaluate((el, range) => (el as any).editor.commands.setTextSelection(range), { from, to });
  await editorCaughtUp(ed);
}

async function comment(page: Page, ed: Locator, from: number, to: number) {
  await select(ed, from, to);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("Check");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expectStands(page, ed, `${await textOf(ed, from, to)} at ${from}`);
}

/** `count` single Backspaces from `at`, at once or with `pause` ms between them. */
async function backspaces(page: Page, ed: Locator, at: number, count: number, pause = 0) {
  await select(ed, at);
  for (let i = 0; i < count; i++) {
    if (i && pause) await page.waitForTimeout(pause); // longer than the editor's undo grouping
    await page.keyboard.press("Backspace");
  }
}
const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");

test("four Backspaces at once and one Undo: the comment covers its word again, also after reload", async ({ page }) => {
  const ed = await open(page, ["Say Echo now."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 9, 4);
  await expectStands(page, ed, "lost at 5");
  await undo(page);
  await expectStands(page, ed, "Echo at 5");
  await page.reload();
  await expect(ed).toBeVisible();
  await expectStands(page, ed, "Echo at 5");
  expect(await textOf(ed)).toBe("Say Echo now.");
});

test("four Backspaces with pauses and four Undos: a letter at a time, the whole word at the fourth", async ({ page }) => {
  const ed = await open(page, ["Say Echo now."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 9, 4, 650);
  await expectStands(page, ed, "lost at 5");
  for (const word of ["E", "Ec", "Ech", "Echo"]) {
    await undo(page);
    await expect.poll(() => textOf(ed)).toBe(`Say ${word} now.`);
  }
  await expectStands(page, ed, "Echo at 5");
});

test("two letters deleted leave the comment on the rest, and Undo gives it the whole word", async ({ page }) => {
  const ed = await open(page, ["Say Echo now."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 9, 2);
  await expectStands(page, ed, "Ec at 5");
  await undo(page);
  await expectStands(page, ed, "Echo at 5");
});

test("Backspace held from the word after it back through the word, and one Undo", async ({ page }) => {
  const ed = await open(page, ["Say Echo now and then."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 13, 8);
  await expectStands(page, ed, "lost at 5");
  await undo(page);
  await expect.poll(() => textOf(ed)).toBe("Say Echo now and then.");
  await expectStands(page, ed, "Echo at 5");
});

const REFRAIN = "Down by the river where the willows bend and sway, we sang until the evening took the last of light away.";
test("a paragraph deleted, then the words of the equal one after it: Undo does not put the comment there", async ({ page }) => {
  const ed = await open(page, ["Opening.", REFRAIN, REFRAIN, "Close."]);
  await comment(page, ed, 39, 46);
  await select(ed, 11, 118);
  await page.keyboard.press("Backspace");
  await expectStands(page, ed, "lost at 10");
  await page.waitForTimeout(650); // an Undo step of its own
  await select(ed, 11, 116);
  await page.keyboard.press("Backspace");
  await expect.poll(() => textOf(ed)).toBe("Opening.\n\nClose.");
  await undo(page);
  await expect.poll(() => textOf(ed)).toBe(["Opening.", REFRAIN, "Close."].join("\n"));
  await expectStands(page, ed, "lost at 10");
  await undo(page);
  await expectStands(page, ed, "willows at 39");
});

const TWIN = "y".repeat(60) + "Echo" + "y".repeat(120) + "Echo" + "y".repeat(60);

test("the same word again further on never takes the comment; one Undo puts it back on the first", async ({ page }) => {
  const ed = await open(page, [TWIN]);
  await comment(page, ed, 61, 65);
  await backspaces(page, ed, 65, 4);
  await expectStands(page, ed, "lost at 61");
  await undo(page);
  await expectStands(page, ed, "Echo at 61");
  await page.reload();
  await expect(ed).toBeVisible();
  await expectStands(page, ed, "Echo at 61");
  expect(await textOf(ed)).toBe(TWIN);
});

test("after a reload a deleted word's comment is lost and stays lost", async ({ page }) => {
  const ed = await open(page, [TWIN]);
  await comment(page, ed, 61, 65);
  await backspaces(page, ed, 65, 4);
  await expectStands(page, ed, "lost at 61");
  await page.reload();
  await expect(ed).toBeVisible();
  await expectStands(page, ed, "lost at 61");
  await select(ed, 1);
  await page.keyboard.type("z");
  await expect.poll(() => textOf(ed)).toBe("z" + TWIN.slice(0, 60) + TWIN.slice(64));
  await undo(page);
  await expectStands(page, ed, "lost at 61");
});

/** Cut or paste through the editor's own handlers, with a clipboard of the test's: the Mac's is left alone. */
async function clipboard(ed: Locator, type: "cut" | "paste") {
  await ed.evaluate((el, type) => {
    const held = window as unknown as { __clip?: DataTransfer };
    if (type === "cut") held.__clip = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent(type, { clipboardData: held.__clip, bubbles: true, cancelable: true }));
  }, type);
}

/** The writer chooses new words for a comment that is off its text, then goes to them. */
async function attachByHand(page: Page, ed: Locator, from: number, to: number) {
  await goToComments(page);
  await page.getByRole("button", { name: "Reattach to selection" }).click();
  await expect(ed).toBeVisible();
  await select(ed, from, to);
  await page.getByRole("button", { name: "Attach comment to selection" }).click();
  await page.getByRole("button", { name: "Go to passage" }).click();
  await expect(ed).toBeVisible();
}

// The old word's memory must end when the writer attaches the comment by hand (C4 calls forget).
test("a comment attached by hand to a part of its old word stays on it when the rest is typed", async ({ page }) => {
  const ed = await open(page, ["Say Echo now."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 9, 4);
  await select(ed, 5);
  await page.keyboard.type("Ec");
  await expectStands(page, ed, "lost at 5");
  await attachByHand(page, ed, 5, 7);
  await expectStands(page, ed, "Ec at 5");
  await select(ed, 7);
  await page.keyboard.type("ho");
  await expect.poll(() => textOf(ed)).toBe("Say Echo now.");
  await expectStands(page, ed, "Ec at 5");
});

test("a comment attached by hand elsewhere does not return when its old word is typed back", async ({ page }) => {
  const ed = await open(page, ["Say Echo now."]);
  await comment(page, ed, 5, 9);
  await backspaces(page, ed, 9, 2);
  await expectStands(page, ed, "Ec at 5");
  await backspaces(page, ed, 7, 2);
  await expectStands(page, ed, "lost at 5");
  await attachByHand(page, ed, 6, 9);
  await expectStands(page, ed, "now at 6");
  await select(ed, 5);
  await page.keyboard.type("Echo");
  await expect.poll(() => textOf(ed)).toBe("Say Echo now.");
  await expectStands(page, ed, "now at 10");
});

const LINES = ["Before line.", "First one. Say Echo now. Last one.", "After line."];
// Paragraph 2 starts at 15: "Say Echo now. " is 26 to 40, "Echo" 30 to 34. The whole paragraph is 15 to 51.
const CASES = [
  { what: "a sentence", from: 26, to: 40, spot: 26 },
  { what: "a paragraph", from: 15, to: 51, spot: 14 }, // the emptied paragraph joins the next one
];

for (const scroll of [false, true]) {
  const view = scroll ? "in Scroll through sections" : "in the default view";
  for (const { what, from, to, spot } of CASES) {
    test(`${what} with the comment deleted and put back by Undo, ${view}`, async ({ page }) => {
      const ed = await open(page, LINES, scroll);
      await comment(page, ed, 30, 34);
      await select(ed, from, to);
      await page.keyboard.press("Backspace");
      await expectStands(page, ed, `lost at ${spot}`);
      await undo(page);
      await expectStands(page, ed, "Echo at 30");
      expect(await textOf(ed)).toBe(LINES.join("\n"));
    });

    test(`${what} with the comment cut and pasted back, ${view}`, async ({ page }) => {
      const ed = await open(page, LINES, scroll);
      await comment(page, ed, 30, 34);
      await select(ed, from, to);
      await clipboard(ed, "cut");
      await expectStands(page, ed, `lost at ${spot}`);
      await clipboard(ed, "paste");
      await expectStands(page, ed, "Echo at 30");
      expect(await textOf(ed)).toBe(LINES.join("\n"));
    });
  }

  test(`of two equal sentences the second never takes the comment, ${view}`, async ({ page }) => {
    const ed = await open(page, ["Say Echo now. Say Echo now. "], scroll);
    await comment(page, ed, 5, 9);
    await select(ed, 1, 15);
    await clipboard(ed, "cut");
    await expectStands(page, ed, "lost at 1");
    await clipboard(ed, "paste");
    await expectStands(page, ed, "Echo at 5");
    await page.waitForTimeout(650); // not one Undo step with the paste
    await select(ed, 1, 15);
    await page.keyboard.press("Backspace");
    await expectStands(page, ed, "lost at 1");
    await undo(page);
    await expectStands(page, ed, "Echo at 5");
  });
}
