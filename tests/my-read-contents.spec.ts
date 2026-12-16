import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

// MY45w: Read shows a Contents list exactly when the project's Table of contents setting is on.
async function seed(page: Page, toc: boolean) {
  await page.evaluate((toc) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const base = p.entries.find((e: { kind: string }) => e.kind === "section");
    const section = (title: string, text: string) => ({
      ...base,
      id: crypto.randomUUID(),
      title,
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
      text,
    });
    p.entries = [section("Opening", "First words."), section("Middle", "Some more."), section("Ending", "Last words.")];
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = { ...(p.documentSettings ?? {}), toc };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, toc);
  await page.reload();
}

// A real image (stored the way the editor stores it) with a caption, so the figcaption is seen in Read.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
async function typeCaptionedImage(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editorCaughtUp(editor);
  // The picture goes in at the end, after "First words.": only there is the new picture selected. (Control+End moves
  // nothing in a Mac browser; Cmd+Down is the Mac key for the end of the document.)
  await page.keyboard.press("Meta+ArrowDown");
  await editorCaughtUp(editor);
  await expect.poll(() => editor.evaluate((el: any) => el.editor.state.selection.head === el.editor.state.doc.content.size - 1)).toBe(true);
  const button = page.getByRole("button", { name: "Insert image", exact: true });
  if (!(await button.count())) await page.getByRole("button", { name: "More formatting" }).click();
  const chooser = page.waitForEvent("filechooser");
  await button.click();
  await (await chooser).setFiles({ name: "figure.png", mimeType: "image/png", buffer: PNG });
  const alt = page.locator('input[aria-label="Image alternative text"]');
  await expect(alt).toBeVisible();
  await alt.fill("A figure");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toBeVisible();
  // The insert gives the editor focus back on the next frame: wait for it, or that late focus can pull the cursor out of
  // the caption box and the typing would replace the selected picture.
  await expect(editor).toBeFocused();
  // The new image is already selected, so its caption box is showing.
  const caption = figure.locator("input.doc-image-caption");
  await expect(caption).toBeVisible();
  await caption.click();
  await caption.pressSequentially("Figure 1 -- a captioned image");
  await caption.press("Enter");
  await expect(editor).toBeFocused();
  await expect(caption).toHaveValue("Figure 1 -- a captioned image");
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function shot(page: Page, name: string) {
  if (!process.env.MY_SHOTS) return;
  await page.locator(".manuscript-read").screenshot({ path: test.info().outputPath(name) });
}

for (const paged of [true, false]) {
  const layout = paged ? "paged" : "continuous";
  test(`Read shows the Contents list once when Table of contents is on (${layout})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await create(page, `Contents ${layout}`);
    await seed(page, true);
    await page.getByRole("button", { name: "Opening", exact: true }).first().click();
    await typeCaptionedImage(page);
    await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    const read = page.locator(".manuscript-read");
    if (!paged) await read.getByRole("checkbox", { name: "Page view" }).uncheck();
    const nav = read.getByRole("navigation", { name: "Contents" });
    await expect(nav).toHaveCount(1);
    await expect(nav.getByRole("heading", { name: "Contents" })).toBeVisible();
    await expect(nav.getByRole("link")).toHaveText(["Opening", "Middle", "Ending"]);
    await expect(nav.getByRole("link").first()).toHaveAttribute("href", /#read-/);
    await expect(read.locator("figcaption")).toHaveText("Figure 1 -- a captioned image");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      // The link is document text: same colour as the section text, never the browser's blue.
      const colours = await read.evaluate((el) => {
        const link = el.querySelector<HTMLElement>("nav a")!;
        const text = el.querySelector<HTMLElement>(".read-prose p")!;
        return { link: getComputedStyle(link).color, text: getComputedStyle(text).color, size: getComputedStyle(link).fontSize };
      });
      expect(colours.link).toBe(colours.text);
      expect(colours.link).not.toBe("rgb(0, 0, 238)");
      if (!paged) expect(colours.size).toBe("18px");
      for (const width of [1440, 900]) {
        await page.setViewportSize({ width, height: 900 });
        await shot(page, `read-contents-${layout}-${scheme}-${width}.png`);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    await page.emulateMedia({ colorScheme: "light" });
  });

  test(`Read has no Contents list when Table of contents is off (${layout})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await create(page, `No contents ${layout}`);
    await seed(page, false);
    await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    const read = page.locator(".manuscript-read");
    if (!paged) await read.getByRole("checkbox", { name: "Page view" }).uncheck();
    await expect(read.getByRole("heading", { level: 2 }).first()).toBeVisible(); // RD-3: titles are headings
    await expect(read.getByRole("navigation", { name: "Contents" })).toHaveCount(0);
  });
}
