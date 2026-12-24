import { expect, test, type Page } from "@playwright/test";
import { create, select } from "./pages-helpers";

// G3: the page shows the face that prints. "Sans" is Arial whatever the interface font is, and the interface font
// changes only menus and panels.

const SYSTEM = "-apple-system, BlinkMacSystemFont, sans-serif";
const FUTURA = 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif';

/** A new project whose stored document settings are `settings` (none at all when undefined), opened again. */
async function open(page: Page, settings: Record<string, unknown> | undefined, interfaceFont = SYSTEM) {
  await page.addInitScript((font) => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.interfaceFont", font);
  }, interfaceFont);
  await create(page, "Page face");
  await page.evaluate((next) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    if (next === null) delete project.documentSettings;
    else project.documentSettings = next;
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
  }, settings ?? null);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

const family = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
const paragraph = (page: Page) => family(page, ".ProseMirror p");

for (const [name, interfaceFont, rows] of [
  ["System", SYSTEM, /^-apple-system/],
  ["Futura", FUTURA, /^"?Futura/],
] as const) {
  test(`Sans is Arial on the page under the ${name} interface font`, async ({ page }) => {
    await open(page, { font: "sans" }, interfaceFont);
    expect(await paragraph(page)).toMatch(/^"?Arial/);
    expect(await family(page, ".sidebar-groups .entry-row")).toMatch(rows);
    await expect(page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: "Font family" })).toContainText("Arial");
  });
}

test("Serif is Times New Roman and a chosen family is itself", async ({ page }) => {
  await open(page, { font: "serif" });
  expect(await paragraph(page)).toMatch(/^"?Times New Roman/);
});

test("a chosen Document typeface shows on the page", async ({ page }) => {
  await open(page, { font: "Georgia" }, FUTURA);
  expect(await paragraph(page)).toMatch(/^"?Georgia/);
});

test("an old on-screen typeface is not read: the page shows the Document typeface", async ({ page }) => {
  await open(page, { font: "serif", screenFont: "mono" });
  expect(await paragraph(page)).toMatch(/^"?Times New Roman/);
  // It still says that this is a screenplay, as it did before.
  await expect(page.getByRole("button", { name: "Screenplay paragraph style" })).toBeVisible();
});

test("a project with nothing saved shows what already prints", async ({ page }) => {
  await open(page, undefined, FUTURA);
  expect(await paragraph(page)).toMatch(/^"?Times New Roman/);
  const vars = await page.locator(".editor-paper").first().evaluate((el) => {
    const style = getComputedStyle(el);
    return ["--document-size", "--document-line", "--document-indent"].map((name) => style.getPropertyValue(name).trim());
  });
  expect(vars).toEqual(["12pt", "2", "0.5in"]);
  // Opening and looking stores nothing: the file stays without document settings.
  const stored = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).documentSettings ?? null;
  });
  expect(stored).toBeNull();
});

test("a project with nothing saved: Tab and Shift+Tab start from the first-line indent the page shows", async ({ page }) => {
  await open(page, undefined);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First words.");
  await select(editor, 1);
  const left = () =>
    editor.locator("p").first().evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Math.round(range.getClientRects()[0].left - el.closest(".ProseMirror")!.getBoundingClientRect().left);
    });
  await expect.poll(left).toBe(48);
  await editor.press("Tab");
  await expect.poll(left).toBe(96);
  await editor.press("Shift+Tab");
  await expect.poll(left).toBe(48);
  await editor.press("Shift+Tab");
  await expect.poll(left).toBe(0);
});
