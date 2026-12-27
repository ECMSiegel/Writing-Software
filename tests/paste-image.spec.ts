import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { png } from "./helpers/png";
import { insertAction } from "./helpers/toolbarMenus";
import { seedSections } from "./helpers/sectionScroll";

// Card D7: a copied picture or screenshot can be pasted, and a picture from another project's text never stays without
// its file. Every paste here is a made event: the Mac's clipboard is not used.

type Made = { name: string; type: string; bytes: number[] };
type Clip = { files?: Made[]; html?: string; text?: string };
const file = (bytes: Buffer, type = "image/png", name = "image.png"): Made => ({ name, type, bytes: [...bytes] });
const BLUE = file(png(60, 40, () => [70, 110, 160]));
const GIF = file(Buffer.from("R0lGODlhAQABAAAAACw=", "base64"), "image/gif", "moving.gif");
const NOTHING = "Nothing was pasted. 1 picture couldn't come along.";
const PASTED_ONE_LESS = "Pasted. 1 picture couldn't come along.";

const p = (text = "") => (text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const pictures = (page: Page) => editorOf(page).locator("figure.doc-image");
const shown = (page: Page) => editorOf(page).locator("figure.doc-image img:visible");
const notice = (page: Page) => page.locator(".notice");
const banner = (page: Page) => page.locator(".error-banner");
const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");

/** What is saved of each section of the project called `title`: its words and its pictures' ids. */
const stored = (page: Page, title = "Scroll trial") =>
  page.evaluate((title) => {
    const project = Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!))
      .find((one) => one.title === title);
    return project.order.map((id: string) => {
      const entry = project.entries.find((e: { id: string }) => e.id === id);
      return {
        text: (entry.text as string).replace(/\s+/g, " ").trim(),
        pictures: [...JSON.stringify(entry.content).matchAll(/"assetId":"([0-9a-f]{64})"/g)].map((m) => m[1]),
      };
    });
  }, title);
const saved = async (page: Page) => (await stored(page))[0] as { text: string; pictures: string[] };
const count = async (page: Page) => (await saved(page)).pictures.length;

async function open(page: Page, blocks: unknown[] = [p()], sections = 1, scroll?: boolean) {
  await page.setViewportSize({ width: 1600, height: 950 });
  await seedSections(page, { count: sections, scroll, blocks: (i) => (i ? [p("Second section.")] : blocks) });
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await editorCaughtUp(editorOf(page));
}

const paste = (page: Page, clip: Clip) =>
  editorOf(page).evaluate((el: any, clip) => {
    const data = new DataTransfer();
    for (const f of clip.files ?? []) data.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }));
    if (clip.html !== undefined) data.setData("text/html", clip.html);
    if (clip.text !== undefined) data.setData("text/plain", clip.text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, clip);

/** Holds every read of a file's bytes until `release`, so that a picture stays "being stored" as long as a test needs. */
const hold = (page: Page) =>
  page.evaluate(() => {
    const real = Blob.prototype.arrayBuffer;
    let open!: () => void;
    const gate = new Promise<void>((done) => (open = done));
    Blob.prototype.arrayBuffer = async function (this: Blob) {
      await gate;
      return real.call(this);
    };
    (window as any).__release = () => {
      Blob.prototype.arrayBuffer = real;
      open();
    };
  });
const release = (page: Page) => page.evaluate(() => (window as any).__release());

test("a copied picture is pasted, is still there after a reload, and one Cmd+Z takes it back", async ({ page }) => {
  await open(page, [p("Above.")]);
  await paste(page, { files: [BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await expect.poll(() => count(page)).toBe(1);
  await expect(notice(page)).toHaveCount(0);

  await undo(page);
  await expect(pictures(page)).toHaveCount(0);
  await expect.poll(() => saved(page)).toEqual({ text: "Above.", pictures: [] });
  await redo(page);
  await expect(shown(page)).toHaveCount(1);
  await expect.poll(() => count(page)).toBe(1);

  await page.reload();
  await expect(shown(page)).toHaveCount(1);
  await expect(banner(page)).toHaveCount(0);
});

test("a web page's picture comes as its file, and is not also counted as missing", async ({ page }) => {
  await open(page);
  await paste(page, { files: [BLUE], html: '<meta charset="utf-8"><img src="https://example.org/a.png" alt="A">' });
  await expect(shown(page)).toHaveCount(1);
  await expect(notice(page)).toHaveCount(0);
});

test("a GIF does not come, and says so; the selected words stay", async ({ page }) => {
  await open(page, [p("Keep these words.")]);
  await editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
  await paste(page, { files: [GIF] });
  await expect(notice(page)).toContainText(NOTHING);
  await expect(pictures(page)).toHaveCount(0);
  await expect(editorOf(page)).toContainText("Keep these words.");
});

test("one of two pictures does not come: the other does, and it says so", async ({ page }) => {
  await open(page);
  await paste(page, { files: [GIF, BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await expect(notice(page)).toContainText(PASTED_ONE_LESS);
});

test("a picture that cannot be stored says so, with no red banner", async ({ page }) => {
  await open(page, [p("Above.")]);
  await paste(page, { files: [file(Buffer.from("not a picture at all"))] });
  await expect(notice(page)).toContainText(NOTHING);
  await expect(pictures(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
});

test("a picture with words beside it pastes only the words", async ({ page }) => {
  await open(page);
  await paste(page, { files: [BLUE], text: "Only these words." });
  await expect(editorOf(page)).toContainText("Only these words.");
  await expect.poll(async () => (await saved(page)).text).toBe("Only these words.");
  await expect(pictures(page)).toHaveCount(0);
});

test("words typed while it is being stored come first, and Cmd+Z takes only the picture", async ({ page }) => {
  await open(page);
  await hold(page);
  await paste(page, { files: [BLUE] });
  await page.keyboard.type("meanwhile");
  await expect(pictures(page)).toHaveCount(0);
  await release(page);
  await expect(shown(page)).toHaveCount(1);
  await expect.poll(async () => (await saved(page)).text).toBe("meanwhile");
  await undo(page);
  await expect(pictures(page)).toHaveCount(0);
  await expect.poll(async () => (await saved(page)).text).toBe("meanwhile");
});

test("Cmd+Z while it is being stored: nothing is pasted, and the words taken back can be brought back", async ({ page }) => {
  await open(page);
  await page.keyboard.type("Typed");
  await hold(page);
  await paste(page, { files: [BLUE] });
  await undo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("");
  await release(page);
  await expect(notice(page)).toContainText(NOTHING);
  await expect(pictures(page)).toHaveCount(0);
  await redo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("Typed");
});

test("Cmd+Z while it is being stored, with something already taken back before the paste", async ({ page }) => {
  await open(page);
  await page.keyboard.type("First");
  await undo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("");
  await hold(page);
  await paste(page, { files: [BLUE] });
  await page.keyboard.type("Second");
  await undo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("");
  await release(page);
  await expect(notice(page)).toContainText(NOTHING);
  await expect(pictures(page)).toHaveCount(0);
  await redo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("Second");
});

// An update of the web version holds the page while it waits, and may give up: the page stays, with what is on it.
test("the page held while it is being stored: it does not go in, it is said, and Redo stays", async ({ page }) => {
  await page.addInitScript(() => void ((window as any).__SAVE_GATE_TEST__ = true));
  await open(page);
  await page.keyboard.type("Typed");
  await undo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("");
  await hold(page);
  await paste(page, { files: [BLUE] });
  await page.evaluate(async () => void ((window as any).__unhold = await (window as any).__saveGate.holdEdits()));
  await release(page);
  await expect(notice(page)).toContainText(NOTHING); // said with the hold still on: it ended its storing inside it
  await page.evaluate(() => (window as any).__unhold());
  await expect(pictures(page)).toHaveCount(0);
  expect(await count(page)).toBe(0);
  await redo(page);
  await expect.poll(async () => (await saved(page)).text).toBe("Typed");
});

test("another section opened while it is being stored: it lands nowhere, and says so", async ({ page }) => {
  await open(page, [p("First section.")], 2);
  await hold(page);
  await paste(page, { files: [BLUE] });
  await page.getByRole("button", { name: "Section 2", exact: true }).click();
  await expect(editorOf(page)).toContainText("Second section.");
  await release(page);
  await expect(notice(page)).toContainText(NOTHING);
  await expect(pictures(page)).toHaveCount(0);
  expect((await stored(page)).map((one: { pictures: string[] }) => one.pictures.length)).toEqual([0, 0]);
  await expect(banner(page)).toHaveCount(0);
});

test("in Scroll through sections, gone far down while it is being stored: it lands nowhere, and says so", async ({ page }) => {
  await open(page, [p("First section.")], 40, true);
  await hold(page);
  await paste(page, { files: [BLUE] });
  const last = page.getByRole("textbox", { name: "Writing editor, Section 40", exact: true });
  await page.getByRole("button", { name: "Section 40", exact: true }).click();
  await last.click();
  const first = page.locator('.section-slot[data-entry="00000000-0000-4000-8000-000000000001"] .ProseMirror');
  await expect(first).toHaveCount(0); // its editor is set aside, out of view
  await release(page);
  await expect(notice(page)).toContainText(NOTHING);
  expect((await stored(page)).every((one: { pictures: string[] }) => !one.pictures.length)).toBe(true);
});

test("the project left while it is being stored: nothing is pasted, nothing is broken", async ({ page }) => {
  await open(page, [p("First section.")]);
  await hold(page);
  await paste(page, { files: [BLUE] });
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await release(page);
  await expect(notice(page)).toContainText(NOTHING);
  await expect(banner(page)).toHaveCount(0);
  expect(await saved(page)).toEqual({ text: "First section.", pictures: [] });
});

/** Chooses a picture from the toolbar and presses Enter in the box for its description: it is then being stored. */
async function chooseFromToolbar(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name: BLUE.name, mimeType: BLUE.type, buffer: Buffer.from(BLUE.bytes) });
  await page.locator('input[aria-label="Image alternative text"]').press("Enter");
}

test("a picture from the toolbar, another section opened while it is being stored: it lands nowhere, and says so", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, [p("First section.")], 2);
  await hold(page);
  await chooseFromToolbar(page);
  await editorOf(page).evaluate((el: any) => el.editor.commands.setTextSelection({ from: 1, to: 6 }));
  await page.getByRole("button", { name: "Section 2", exact: true }).click();
  await expect(editorOf(page)).toContainText("Second section.");
  await release(page);
  await expect(notice(page)).toContainText("The picture was not inserted.");
  expect((await stored(page)).map((one: { pictures: string[] }) => one.pictures.length)).toEqual([0, 0]);
  expect(errors).toEqual([]);
});

test("a picture from the toolbar goes where it was asked for, and leaves the writer in the section they went on to", async ({ page }) => {
  await open(page, [p("First section.")], 2, true);
  await hold(page);
  await chooseFromToolbar(page);
  const second = page.getByRole("textbox", { name: "Writing editor, Section 2", exact: true });
  await second.click();
  await second.press("ControlOrMeta+End");
  await page.keyboard.type(" On");
  await release(page);
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await expect(page.locator('input[aria-label="Image alternative text"]')).toHaveCount(0);
  await expect(second).toBeFocused();
  await page.keyboard.type(" and on");
  await expect(second).toContainText("Second section. On and on");
  await expect.poll(async () => (await stored(page)).map((one: { pictures: string[] }) => one.pictures.length)).toEqual([1, 0]);
});

test("a picture from the toolbar leaves the keyboard in the other half of a split, and in a box", async ({ page }) => {
  await open(page, [p("First section.")], 2);
  await page.getByRole("button", { name: "Open Section 2 beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const [first, second] = [0, 1].map((i) => page.locator(".split-pane .ProseMirror").nth(i));
  await first.click();
  await hold(page);
  await chooseFromToolbar(page);
  await second.click();
  await second.press("ControlOrMeta+End");
  await page.keyboard.type(" On");
  await release(page);
  await expect(first.locator("figure.doc-image")).toHaveCount(1);
  await expect(second).toBeFocused();
  await page.keyboard.type(" and on");
  await expect(second).toContainText("Second section. On and on");

  // Back at the very place they left: what is typed there does not write over the picture.
  await first.locator("p").first().click();
  await page.keyboard.type(" Here");
  await expect(first.locator("p").first()).toHaveText("First section. Here");
  await expect(first.locator("figure.doc-image")).toHaveCount(1);
  await hold(page);
  await chooseFromToolbar(page);
  const box = page.getByPlaceholder("Find in project");
  await box.fill("har");
  await release(page);
  await expect(first.locator("figure.doc-image")).toHaveCount(2);
  await expect(box).toBeFocused();
  await expect.poll(async () => (await stored(page)).map((one: { pictures: string[] }) => one.pictures.length)).toEqual([2, 0]);
});

test("a picture put in while the writer is in a box is never what they write over when they come back", async ({ page }) => {
  await open(page, [p("First section here.")]);
  const box = page.getByPlaceholder("Find in project");
  const late = async (blocks: string, before: string, meanwhile: string) => {
    const run = async (how: string) => {
      if (how !== "cells") return set(how);
      const [from, to] = await Promise.all([0, 1].map(async (i) => (await editorOf(page).locator("td").nth(i).boundingBox())!));
      await page.mouse.move(from.x + 20, from.y + 10);
      await page.mouse.down();
      await page.mouse.move(to.x + 20, to.y + 10, { steps: 6 });
      await page.mouse.up();
      await expect(editorOf(page).locator(".selectedCell")).toHaveCount(2);
    };
    const set = (how: string) => editorOf(page).evaluate((el: any, how) => {
      const { commands } = el.editor;
      if (how === "all") commands.selectAll();
      else if (how === "word") commands.setTextSelection({ from: 1, to: 6 });
      else if (how === "end") commands.setTextSelection(1);
      else if (how) commands.setContent(how);
    }, how);
    await run(blocks);
    await run(before);
    await hold(page);
    await chooseFromToolbar(page);
    await run(meanwhile);
    await box.focus();
    await release(page);
    await expect(pictures(page)).toHaveCount(1);
    await expect(page.locator('input[aria-label="Image alternative text"]')).toHaveCount(0);
    await expect(box).toBeFocused();
    await editorOf(page).focus();
    await page.waitForTimeout(100); // the editor puts its own selection on the page a moment after it has the keyboard
    await page.keyboard.type("Q");
    await expect(editorOf(page)).toContainText("Q");
    await expect(pictures(page), JSON.stringify([blocks, before, meanwhile])).toHaveCount(1);
  };
  const table = "<table><tr><td>a</td><td>b</td></tr></table><p>after</p>";
  await late("<p></p>", "end", "");
  await late("<p>First section here.</p>", "end", "word");
  await late("<p>First section here.</p>", "end", "all");
  await late("<p>First section here.</p>", "all", "");
  await late(table, "end", "cells");
  await late(table, "cells", "");
});

test("a picture from the toolbar leaves the keyboard in the caption of another one", async ({ page }) => {
  await open(page, [p("First section.")]);
  await chooseFromToolbar(page);
  const caption = page.locator("input.doc-image-caption").last();
  await caption.fill("A");
  await editorOf(page).evaluate((el: any) => el.editor.commands.setTextSelection(1));
  await hold(page);
  await chooseFromToolbar(page);
  await caption.click();
  await caption.press("Meta+ArrowRight");
  await page.keyboard.type(" har");
  await release(page);
  await expect(pictures(page)).toHaveCount(2);
  await page.keyboard.type("bour");
  await expect(caption).toHaveValue("A harbour");
  await expect(pictures(page)).toHaveCount(2);
});

test("a picture from the toolbar, the page held while it is being stored: it does not go in, and it is said", async ({ page }) => {
  await page.addInitScript(() => void ((window as any).__SAVE_GATE_TEST__ = true));
  await open(page, [p("First section.")]);
  await hold(page);
  await chooseFromToolbar(page);
  await page.evaluate(async () => void ((window as any).__unhold = await (window as any).__saveGate.holdEdits()));
  await release(page);
  await expect(notice(page)).toContainText("The picture was not inserted.");
  await page.evaluate(() => (window as any).__unhold());
  await expect(pictures(page)).toHaveCount(0);
  expect(await count(page)).toBe(0);
});

/** What this editor puts on a clipboard for what is selected: made by its own copy, into our own box. */
const copy = (page: Page, how: "copy" | "cut" = "copy") =>
  editorOf(page).evaluate((el: any, how) => {
    const data = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent(how, { clipboardData: data, bubbles: true, cancelable: true }));
    return { html: data.getData("text/html"), text: data.getData("text/plain") };
  }, how);
const selectAll = (page: Page) => editorOf(page).evaluate((el: any) => el.editor.commands.selectAll());
const selectPicture = (page: Page) =>
  editorOf(page).evaluate((el: any) => {
    el.editor.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === "image") el.editor.commands.setNodeSelection(pos);
    });
  });

async function newProjectCalled(page: Page, title: string) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editorOf(page)).toBeVisible();
  await editorOf(page).click();
}
const backTo = async (page: Page, title: string) => {
  await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: title, exact: true }).click();
  await expect(editorOf(page)).toBeVisible();
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
};

test("words with a picture, pasted into another project: the words come, the picture is left out and said", async ({ page }) => {
  await open(page, [p("Words around it.")]);
  await paste(page, { files: [BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await selectAll(page);
  const clip = await copy(page);
  expect(clip.html).toContain("data-asset-id");

  await newProjectCalled(page, "Other");
  await paste(page, clip);
  await expect(notice(page)).toContainText(PASTED_ONE_LESS);
  await expect(editorOf(page)).toContainText("Words around it.");
  await expect(pictures(page)).toHaveCount(0);
  await page.keyboard.type(" More.");
  await expect.poll(async () => (await stored(page, "Other"))[0].text).toContain("More.");
  await expect(banner(page)).toHaveCount(0); // without the rule: every save is refused from here on
  await expect(page.locator(".save-status.saved")).toBeVisible();
  await page.reload();
  await expect(editorOf(page)).toContainText("More.");
  await expect(pictures(page)).toHaveCount(0);
});

test("a picture alone, pasted into another project: nothing comes and the selected words stay", async ({ page }) => {
  await open(page);
  await paste(page, { files: [BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await selectPicture(page);
  const clip = await copy(page);

  await newProjectCalled(page, "Other");
  await page.keyboard.type("Mine.");
  await selectAll(page);
  await paste(page, clip);
  await expect(notice(page)).toContainText(NOTHING);
  await expect(editorOf(page)).toContainText("Mine.");
  await expect(pictures(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
});

test("this project's own pictures still copy, cut and paste, after another project and after a reload", async ({ page }) => {
  await open(page, [p("Above.")]);
  await paste(page, { files: [BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await selectPicture(page);
  const copied = await copy(page);
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await paste(page, copied);
  await expect(shown(page)).toHaveCount(2);

  // Cut both, look at another project, come back: the file is still this project's.
  await selectAll(page);
  const cut = await copy(page, "cut");
  await expect(pictures(page)).toHaveCount(0);
  await newProjectCalled(page, "Other");
  await backTo(page, "Scroll trial");
  await paste(page, cut);
  await expect(shown(page)).toHaveCount(2);
  await expect(notice(page)).toHaveCount(0);

  await page.reload();
  await expect(shown(page)).toHaveCount(2);
  await selectAll(page);
  const again = await copy(page);
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await paste(page, again);
  await expect(shown(page)).toHaveCount(4);
  await expect.poll(() => count(page)).toBe(4);
  await expect(banner(page)).toHaveCount(0);

  // And the whole project, pictures and all, can still be exported.
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  expect((await (await downloaded).path())!).toBeTruthy();
  await expect(banner(page)).toHaveCount(0);
});

test("a picture that came to the text by another way since the project opened can still be cut and pasted", async ({ page }) => {
  await open(page);
  await paste(page, { files: [BLUE] });
  await expect(shown(page)).toHaveCount(1);
  await expect.poll(() => count(page)).toBe(1);
  const [assetId] = (await saved(page)).pictures;
  // Taken out without a copy, then the app starts again: the project no longer names the file its store still has.
  await selectPicture(page);
  await page.keyboard.press("Backspace");
  await expect.poll(() => count(page)).toBe(0);
  await page.reload();
  await expect(editorOf(page)).toBeVisible();
  // Its name comes back the way a restored version or an import brings one, and it is cut from there.
  await editorOf(page).evaluate((el: any, assetId) => el.editor.commands.insertContent({ type: "image", attrs: { assetId } }), assetId);
  await expect(shown(page)).toHaveCount(1);
  await selectPicture(page);
  const cut = await copy(page, "cut");
  await expect(pictures(page)).toHaveCount(0);
  await paste(page, cut);
  await expect(shown(page)).toHaveCount(1);
  await expect(notice(page)).toHaveCount(0);
});

test("a picture copied out of an old version's pages comes back", async ({ page }) => {
  await open(page, [p("Above.")]);
  await paste(page, { files: [BLUE] });
  await expect.poll(() => count(page)).toBe(1);
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("With the picture");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus());
  await expect(editorOf(page)).toBeFocused(); // focus() comes a frame later, and the dialog gives the keyboard back too
  await selectPicture(page);
  await page.keyboard.press("Backspace");
  await expect.poll(() => count(page)).toBe(0);
  await page.reload(); // the app starts again: nothing remembers the picture now
  await expect(editorOf(page)).toBeVisible();

  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".version-item").first().click();
  const old = page.locator(".version-pages figure[data-asset-id]").first();
  await expect(old).toBeVisible();
  const html = await old.evaluate((figure) => {
    const range = document.createRange();
    range.setStartBefore(figure);
    range.setEndAfter(figure);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(range);
    figure.dispatchEvent(new ClipboardEvent("copy", { clipboardData: new DataTransfer(), bubbles: true, cancelable: true }));
    return figure.outerHTML;
  });
  await page.getByRole("button", { name: "Back to the manuscript" }).click();
  await expect(editorOf(page)).toBeVisible();
  await editorOf(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await paste(page, { html });
  await expect(shown(page)).toHaveCount(1);
  await expect(notice(page)).toHaveCount(0);
  await expect.poll(() => count(page)).toBe(1);
  await expect(banner(page)).toHaveCount(0);
});
