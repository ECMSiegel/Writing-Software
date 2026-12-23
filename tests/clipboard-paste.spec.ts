import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";

/*
 * K7: cut, copy and both pastes from our own menus, in the browser preview. No menu calls runClipboard yet, so the
 * page's own __runClipboard is called. Headless Chromium keeps a clipboard of its own; a browser with a window and
 * WebKit may use the Mac's, which holds the person's own things, so this file never runs there.
 */
test.skip(({ browserName, headless }) => browserName !== "chromium" || !headless, "would use the real clipboard");

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });

async function openWriting(page: Page, words: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Menu paste");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = editorOf(page);
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type(words);
  await expect(editor).toHaveText(words);
  // The editor joins changes made within half a second into one undo step (the keys do the same): let the typing end.
  await page.waitForTimeout(600);
}

/** Puts this on the browser's own clipboard as a copying program does: through a copy event, nothing rewritten. */
async function copyFrom(page: Page, html: string, text: string) {
  await page.evaluate(
    ([markup, plain]) => {
      document.addEventListener(
        "copy",
        (event) => {
          event.clipboardData!.setData("text/html", markup);
          event.clipboardData!.setData("text/plain", plain);
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        { capture: true, once: true },
      );
      document.execCommand("copy");
    },
    [html, text],
  );
}

/** Runs one action as a menu row would and gives back what the writer would be told, or "". */
const run = (page: Page, action: "cut" | "copy" | "paste" | "pastePlain") =>
  page.evaluate(
    (name) =>
      (globalThis as unknown as { __runClipboard: (a: string) => Promise<void> })
        .__runClipboard(name)
        .then(() => "", (error: Error) => error.message),
    action,
  );

test.describe("with the clipboard allowed", () => {
  test.beforeEach(({ context }) => context.grantPermissions(["clipboard-read", "clipboard-write"]));

  test("paste keeps bold words bold; paste without formatting does not", async ({ page }) => {
    await openWriting(page, "Start ");
    const editor = editorOf(page);
    await page.evaluate(() =>
      navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob(["<p><strong>heavy words</strong></p>"], { type: "text/html" }),
          "text/plain": new Blob(["heavy words"], { type: "text/plain" }),
        }),
      ]),
    );
    expect(await run(page, "paste")).toBe("");
    await expect(editor.locator("strong")).toHaveText("heavy words");
    await expect(editor).toHaveText("Start heavy words");

    await page.keyboard.press("ControlOrMeta+Z");
    await expect(editor).toHaveText("Start ");
    expect(await run(page, "pastePlain")).toBe("");
    await expect(editor).toHaveText("Start heavy words");
    await expect(editor.locator("strong")).toHaveCount(0);
  });

  test("the paste event carries the same data as the paste key's, Word's footnote marks included", async ({ page }) => {
    await openWriting(page, "Start ");
    const word =
      `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>.MsoNormal{font-size:12pt}</style></head>` +
      `<body><!--StartFragment--><p class="MsoNormal">Claim<a href="#_ftn1" name="_ftnref1" style='mso-footnote-id:ftn1'>[1]</a></p>` +
      `<div style='mso-element:footnote-list'><div style='mso-element:footnote' id="ftn1"><p>The note</p></div></div><!--EndFragment--></body></html>`;
    await copyFrom(page, word, "Claim[1]");
    await page.evaluate(() => {
      const seen: { html: string; text: string }[] = [];
      (globalThis as { __pastes?: unknown }).__pastes = seen;
      document.addEventListener(
        "paste",
        (event) => {
          seen.push({ html: event.clipboardData!.getData("text/html"), text: event.clipboardData!.getData("text/plain") });
          event.preventDefault();
          event.stopImmediatePropagation();
        },
        true,
      );
    });
    await page.keyboard.press("ControlOrMeta+V");
    expect(await run(page, "paste")).toBe("");
    const [byKey, byMenu] = await page.evaluate(
      () => (globalThis as unknown as { __pastes: { html: string; text: string }[] }).__pastes,
    );
    expect(byKey).toEqual({ html: word, text: "Claim[1]" });
    expect(byMenu).toEqual(byKey);
  });

  test("copy leaves the words, cut takes them in one undo step, and both can be pasted", async ({ page }) => {
    await openWriting(page, "Start");
    const editor = editorOf(page);
    await page.keyboard.press("ControlOrMeta+A");
    await editorCaughtUp(editor);
    expect(await run(page, "copy")).toBe("");
    await expect(editor).toHaveText("Start");
    expect(await run(page, "cut")).toBe("");
    await expect(editor).toHaveText("");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect(editor).toHaveText("Start");
    await page.keyboard.press("ArrowRight");
    await editorCaughtUp(editor);
    expect(await run(page, "paste")).toBe("");
    await expect(editor).toContainText("StartStart");
  });
});

test("without permission nothing is pasted and the writer is told what to press", async ({ page }) => {
  await openWriting(page, "Start");
  await copyFrom(page, "<p><strong>heavy words</strong></p>", "heavy words");
  expect(await run(page, "paste")).toBe("Press ⌘V to paste with its look.");
  expect(await run(page, "pastePlain")).toMatch(/^The browser did not allow paste from the menu\./);
  await expect(editorOf(page)).toHaveText("Start");
});
