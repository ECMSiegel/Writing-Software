import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { chooseSetup, closeDocumentSetup, openDocumentSetup } from "./helpers/documentSetup";
import { closeSettings, openSettings } from "./helpers/settings";
import { create, dense, para, setPageView, settle } from "./pages-helpers";

// BUG047: when an added font leaves or joins the page, the pages are laid out again for the face then drawn. What a
// reload lays out is the measure: before the repair the breaks stayed where the old face had put them.

const COURIER = "/System/Library/Fonts/Supplemental/Courier New.ttf";

/** Courier New under a name nobody has, so without the file another face is drawn. */
function zourier() {
  const font = readFileSync(COURIER);
  for (const encoding of ["latin1", "utf16le"] as const) {
    const [from, to] = ["Courier New", "Zourier New"].map((name) => Buffer.from(name, encoding));
    if (encoding === "utf16le") for (const name of [from, to]) name.swap16(); // the name table is big-endian
    for (let at = font.indexOf(from); at >= 0; at = font.indexOf(from, at)) to.copy(font, at);
  }
  return { name: "zourier.ttf", mimeType: "font/ttf", buffer: font };
}

const picker = (page: Page) => page.locator('input[type="file"][accept=".ttf,.otf"]');

const marked = (block: any, id: string) => ({ ...block, content: [...block.content, { type: "footnoteReference", attrs: { id } }] });
const LONG = dense(60);
/** Lines too short to wrap in any face: only the notes' own height can change. */
const SHORT = Array.from({ length: 30 }, (_, i) => para(`Line ${i}`));

/** The writing, a note of several lines at each place in `noted`, sixty sources, and a typeface when one is named. */
async function seed(page: Page, writing: any[], noted: number[] = [], font?: string) {
  const notes = noted.map((at) => ({ id: `n${at}`, text: "A note with words enough for more than one line of its page. ".repeat(6) }));
  const blocks = writing.map((block, i) => (noted.includes(i) ? marked(block, `n${i}`) : block));
  await page.evaluate(({ blocks, notes, font }) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const entry = p.entries.find((e: any) => e.kind === "section");
    entry.content = { type: "doc", content: blocks };
    entry.text = blocks.map((b: any) => b.content[0].text).join("\n");
    p.documentSettings = { ...(p.documentSettings ?? {}), bibliographyScope: "all", ...(font && { font }) };
    p.research = {
      ...(p.research ?? {}), notes: [], footnotes: notes,
      sources: Array.from({ length: 60 }, (_, i) => ({
        id: `s${i}`, kind: "book", title: `Lamps and Ledgers volume ${i + 1}: an account of measures, harbours and the long evidence of the page`,
        authors: [`Marguerite Halloway${String.fromCharCode(65 + (i % 26))}`], publisher: "Harbor Street Press", year: String(1950 + i),
      })),
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, { blocks, notes, font });
  await page.reload();
  await setPageView(page, true);
}

/** Where every page break stands in `surface` (px from its top), the room kept for notes, and the number of sheets. */
const layoutOf = (page: Page, surface: string) =>
  page.locator(surface).first().evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const paper = el.closest(".editor-paper")!;
    return {
      breaks: [...el.querySelectorAll(".page-spacer")].map((spacer) => Math.round(spacer.getBoundingClientRect().top - top)),
      notes: paper.getAttribute("data-footnote-reserves"),
      sheets: paper.querySelectorAll(".page-sheet").length,
    };
  });
const EDITOR = '[aria-label="Writing editor"]';

async function settled(page: Page, surface = EDITOR) {
  // At most 2 s: WebKit without the computer's own face does not always report the fonts ready (bundledFaces.css).
  await page.evaluate(() => Promise.race([document.fonts.ready.then(() => 0), new Promise((late) => setTimeout(late, 2000))]));
  for (let i = 0; i < 4; i++) await settle(page);
  return layoutOf(page, surface);
}

/** Adds or removes the file in Settings and returns the layout behind it, read before Settings closes. */
async function addFont(page: Page, surface = EDITOR) {
  await openSettings(page, "Appearance");
  await picker(page).setInputFiles(zourier());
  await expect(page.locator(".appearance-fonts__list")).toContainText("Zourier New");
  const layout = await settled(page, surface);
  await closeSettings(page);
  return layout;
}

async function removeFont(page: Page, surface = EDITOR) {
  await openSettings(page, "Appearance");
  await page.locator(".appearance-fonts__remove").click();
  await expect(page.locator(".appearance-fonts__list")).toHaveCount(0);
  const layout = await settled(page, surface);
  await closeSettings(page);
  return layout;
}

async function chooseZourier(page: Page) {
  await openDocumentSetup(page, "text");
  await chooseSetup(page, "font", "Zourier New");
  await closeDocumentSetup(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

for (const [what, writing, noted] of [
  ["long paragraphs", LONG, []],
  ["long paragraphs with footnotes", LONG, [0, 5, 10, 20, 30, 40, 50]],
  ["a page whose footnotes alone change height", SHORT, [3]],
] as [string, any[], number[]][])
  test(`a font removed or added while its document is open lays the pages out as a reload does: ${what}`, async ({ page }) => {
    test.skip(!existsSync(COURIER), "Courier New is not on this computer");
    await create(page, "Added font pages");
    await seed(page, writing, noted);
    await addFont(page);
    await chooseZourier(page);
    const drawnIn = await settled(page);

    const removed = await removeFont(page);
    await page.reload();
    const without = await settled(page);
    expect(without).not.toEqual(drawnIn);
    expect(removed, "after Remove").toEqual(without);

    expect(await addFont(page), "after Add font").toEqual(drawnIn);
  });

test("a font removed or added while the Bibliography is open: its pages stand as after opening it again", async ({ page }) => {
  test.skip(!existsSync(COURIER), "Courier New is not on this computer");
  const SHEET = ".bibliography-page .writing-surface";
  const open = async () => {
    await page.locator('.sidebar-group[data-group="research"] .entry-main').filter({ hasText: "Bibliography" }).first().click();
    await expect(page.locator(SHEET)).toBeVisible();
  };
  await create(page, "Added font bibliography");
  await seed(page, LONG);
  await addFont(page);
  await chooseZourier(page);
  await open();
  const drawnIn = await settled(page, SHEET);
  expect(drawnIn.breaks.length).toBeGreaterThan(1);

  const removed = await removeFont(page, SHEET);
  await page.reload();
  await open();
  const without = await settled(page, SHEET);
  expect(without).not.toEqual(drawnIn);
  expect(removed, "after Remove").toEqual(without);

  expect(await addFont(page, SHEET), "after Add font").toEqual(drawnIn);
});

// A computer without Times New Roman: its local() names are made ones nobody has, as in bundled-faces.spec.ts. The app's
// stand-in is given letters of one width and comes late, so pages measured before it has come are wrong.
for (const [what, writing, noted] of [
  ["long paragraphs", LONG, []],
  ["a page whose footnotes alone change height", SHORT, [3]],
] as [string, any[], number[]][])
  test(`removing a font added under Times New Roman brings the app's stand-in back, with its pages: ${what}`, async ({ page }) => {
    const file = (name: string) => readFileSync(`node_modules/@fontsource/${name}/files/${name}-latin-400-normal.woff2`);
    await page.route(/\.css(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/local\([^)]*\)/g, "local(NoSuchFace)") });
    });
    await page.route(/tinos-latin-400-normal/, async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.fulfill({ contentType: "font/woff2", body: file("cousine") });
    });
    const faces = () => page.evaluate(() => [...document.fonts].filter((f) => /Times New Roman/.test(f.family)).map((f) => `${f.weight} ${f.style} ${f.unicodeRange}`));
    await create(page, "Stand-in");
    await seed(page, writing, noted, "serif");
    const standIn = await settled(page);
    const own = await faces();
    expect(own).toHaveLength(8);

    await page.evaluate((bytes) => new Promise<void>((done, fail) => {
      const open = indexedDB.open("personal-word.fonts", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("fonts", { keyPath: "meta.id" });
      open.onerror = () => fail(open.error);
      open.onsuccess = () => {
        const write = open.result.transaction("fonts", "readwrite");
        const meta = { id: "times-new-roman-regular", family: "Times New Roman", style: "regular", fileName: "t.ttf", format: "ttf" };
        write.objectStore("fonts").put({ meta, bytes: new Uint8Array(bytes) });
        write.oncomplete = () => (open.result.close(), done());
        write.onerror = () => fail(write.error);
      };
    }), [...file("arimo")]);
    await page.reload();
    await expect.poll(async () => (await faces()).length).toBe(1);
    expect(await settled(page)).not.toEqual(standIn);

    const removed = await removeFont(page);
    expect(await faces()).toEqual(own);
    expect(removed).toEqual(standIn);
  });
