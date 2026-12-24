import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

// RS-5: the open source's form. An author row reads "Author 1 ... Remove" on one line with the two name fields under
// it (side by side when they fit, stacked at a compact panel); Year and Article number share Volume, Issue and Pages'
// columns; Edition is as wide as Title; the Authors box is as tall as its names with no grip; "Delete source" stands
// on its own line after Used in. Checked at panel widths 390 and 260, in the System font and Futura, Chicago and APA.
test.use({ viewport: { width: 1440, height: 900 } });

const FUTURA = 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif';
const FONTS = [["System", null], ["Futura", FUTURA]] as const;
const JOURNAL_NAME = "Journal of Comparative Coastal Studies and Maritime Environment Change";
const TITLES = { journal: "Signals in the Coastal Record", book: "Harbours of the North", website: "Tide Tables Explained", chapter: "Salt and Silt" };
const SOURCES = [
  { id: "j1", type: "article-journal", title: TITLES.journal, author: [{ family: "Okafor", given: "Ada" }, { family: "Lindqvist", given: "Mara" }],
    "container-title": JOURNAL_NAME, volume: "12", issue: "3", page: "45-67", number: "e1024", DOI: "10.1234/coast.2019.045", issued: { "date-parts": [[2019]] } },
  { id: "b1", type: "book", title: TITLES.book, author: [{ family: "Reyes", given: "Ana" }], publisher: "Harbour Press", "publisher-place": "Bergen",
    edition: "2", issued: { "date-parts": [[2012]] } },
  { id: "w1", type: "webpage", title: TITLES.website, "container-title": "Harbor Trust", URL: "https://example.org/tides",
    issued: { "date-parts": [[2021, 4, 2]] }, accessed: { "date-parts": [[2026, 12, 1]] } },
  { id: "c1", type: "chapter", title: TITLES.chapter, author: [{ family: "Moreau", given: "Lise" }], editor: [{ family: "Hale", given: "Tom" }],
    "container-title": "Collected Essays on the Shore", publisher: "Tidewater", page: "101-130", issued: { "date-parts": [[2015]] } },
];

async function useApa(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: "APA 7", exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

const panelOf = (page: Page) => page.locator(".research-panel");
const toggleOf = (page: Page, title: string) => panelOf(page).locator("button.source-toggle.row").filter({ hasText: title });

/** A project (Chicago or APA) with one hand-entered source (one name in the Authors box) and the four imported ones. */
async function setUp(page: Page, title: string, apa: boolean) {
  await page.goto("/");
  await create(page, title);
  if (apa) await useApa(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await panel.getByLabel("Title", { exact: true }).fill("A manual source");
  await panel.getByLabel("Year", { exact: true }).fill("2026");
  await panel.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "four.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(SOURCES)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(panel.locator("[data-research-row]")).toHaveCount(5);
}

/** Open one source (closing any other) and its More details. */
async function openSource(page: Page, title: string) {
  const toggle = toggleOf(page, title);
  if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  // The citation previews are worked out after the source opens (APA's engine loads later): wait for them, so the
  // form below them has its final height before anything is measured.
  if (title === TITLES.journal) await expect(panelOf(page).locator(".citation-zone")).toContainText(JOURNAL_NAME);
  const more = panelOf(page).locator("details.source-more");
  if (!(await more.evaluate((d) => (d as HTMLDetailsElement).open))) await more.locator("> summary").click();
  await expect(more).toHaveAttribute("open", "");
}

/** Every measurement the checks read, taken from the one open source. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const body = document.querySelector<HTMLElement>(".research-panel .source-body")!;
    // Boxes are measured from the open source's own top left corner, so a scroll of the list changes none of them.
    const origin = body.getBoundingClientRect();
    const box = (el: Element | Range | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const n = (v: number) => Math.round(v * 100) / 100;
      return { left: n(r.left - origin.left), right: n(r.right - origin.left), top: n(r.top - origin.top), bottom: n(r.bottom - origin.top), width: n(r.width), height: n(r.height) };
    };
    const shown = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
    const labelled = (text: string) => {
      const label = [...body.querySelectorAll("label")].find((l) => l.textContent === text);
      return label ? document.getElementById(label.htmlFor) : null;
    };
    const field = (text: string) => labelled(text)?.closest(".field");
    const button = (text: string) => [...body.querySelectorAll("button")].find((b) => b.textContent!.trim() === text) ?? null;
    const remove = body.querySelector('button[aria-label="Remove Author 1"]');
    let removeText = null;
    if (remove) { const range = document.createRange(); range.selectNodeContents(remove); removeText = box(range); }
    const rowTitle = [...body.querySelectorAll("span")].find((s) => s.textContent === "Author 1" && !s.closest("label")) ?? null;
    const usedIn = body.querySelector("section.used-in");
    const del = button("Delete source");
    const controls = [...body.querySelectorAll('input:not([type="file"]), textarea, button, summary')].filter(shown);
    const overlaps: string[] = [];
    controls.forEach((a, i) => controls.slice(i + 1).forEach((b) => {
      if (a.contains(b) || b.contains(a)) return;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      const name = (el: Element) => el.getAttribute("aria-label") || el.id || el.textContent!.trim().slice(0, 30);
      if (w > 1 && h > 1) overlaps.push(`${name(a)} / ${name(b)}`);
    }));
    const scroller = document.querySelector<HTMLElement>(".research-body")!;
    return {
      title: box(field("Title")), remove: box(remove), removeText, rowTitle: box(rowTitle),
      given: box(field("Author 1 given name")), family: box(field("Author 1 family name")),
      volume: box(field("Volume")), issue: box(field("Issue")), pages: box(field("Pages")),
      year: box(field("Year")), articleNumber: box(field("Article number")), edition: box(field("Edition")),
      citeHere: box(button("Cite here")), addQuote: box(button("Add quote")), del: box(del), usedIn: box(usedIn),
      delAfterUsedIn: !!(usedIn && del && !usedIn.contains(del) && usedIn.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING),
      delOnActions: !!del?.closest(".source-actions"),
      cutLabels: [...body.querySelectorAll<HTMLElement>(".field > label")].filter(shown).filter((l) => l.scrollWidth > l.clientWidth + 1).map((l) => l.textContent),
      narrowInputs: [...body.querySelectorAll<HTMLElement>('input[type="text"], textarea')].filter(shown).filter((el) => el.getBoundingClientRect().width < 80).map((el) => `${el.id} ${Math.round(el.getBoundingClientRect().width)}`),
      bodyScrolls: scroller.scrollWidth > scroller.clientWidth,
      overlaps,
      fieldsWidth: box(body.querySelector(".research-fields"))!.width,
    };
  });
type Geometry = Awaited<ReturnType<typeof measure>>;
type Box = NonNullable<Geometry["title"]>;
const near = (a: number | undefined, b: number | undefined, tol = 1) => a !== undefined && b !== undefined && Math.abs(a - b) <= tol;

/** Checks (a) to (d) of the card on one measurement of the open journal. */
function checkJournal(g: Geometry, width: number, tag: string) {
  const s = (label: string) => `${tag}: ${label}`;
  const b = (key: keyof Geometry) => g[key] as Box | null;
  if (width === 390) {
    // (a) The author row: "Author 1" starts the form's line and Remove ends it, its text flush with its box (not set in).
    expect.soft(near(g.rowTitle?.left, g.title?.left), s("Author 1 starts at the Title field's left edge")).toBe(true);
    expect.soft(near(g.remove?.right, g.title?.right), s("Remove ends at the Title field's right edge")).toBe(true);
    expect.soft(near((g.remove!.top + g.remove!.bottom) / 2, (g.rowTitle!.top + g.rowTitle!.bottom) / 2, 2), s("Remove on the Author 1 line")).toBe(true);
    expect.soft(near(g.removeText?.left, g.remove?.left) && near(g.removeText?.right, g.remove?.right), s("Remove's text is not set in")).toBe(true);
    expect.soft(g.remove!.bottom <= g.given!.top + 0.5, s("Remove above the name fields")).toBe(true);
    // (a) Year and Article number in Volume and Issue's columns; Edition as wide as Title.
    expect.soft(near(b("year")?.left, b("volume")?.left) && near(b("year")?.width, b("volume")?.width), s("Year under Volume, same width")).toBe(true);
    expect.soft(near(b("articleNumber")?.left, b("issue")?.left) && near(b("articleNumber")?.width, b("issue")?.width), s("Article number under Issue, same width")).toBe(true);
    expect.soft(near(b("edition")?.width, b("title")?.width), s("Edition as wide as Title")).toBe(true);
    // (c) The two name fields side by side; Volume, Issue and Pages three columns.
    expect.soft(near(g.given?.top, g.family?.top) && g.family!.left >= g.given!.right, s("name fields side by side")).toBe(true);
    expect.soft(new Set([g.volume, g.issue, g.pages].map((r) => Math.round(r!.left))).size, s("Volume, Issue, Pages columns")).toBe(3);
    // (d) Cite here and Add quote share a line.
    expect.soft(near(g.citeHere?.top, g.addQuote?.top), s("Cite here and Add quote on one line")).toBe(true);
  } else {
    // (c) Stacked name fields; at most two columns for Volume, Issue and Pages.
    expect.soft(near(g.given?.left, g.family?.left) && g.family!.top >= g.given!.bottom, s("name fields stacked")).toBe(true);
    expect.soft(new Set([g.volume, g.issue, g.pages].map((r) => Math.round(r!.left))).size, s("Volume, Issue, Pages columns")).toBeLessThanOrEqual(2);
    // (d) Cite here and Add quote never overlap.
    const c = g.citeHere!, q = g.addQuote!;
    const apart = c.right <= q.left + 0.5 || q.right <= c.left + 0.5 || c.bottom <= q.top + 0.5 || q.bottom <= c.top + 0.5;
    expect.soft(apart, s("Cite here and Add quote do not overlap")).toBe(true);
  }
  // (b) Labels whole, inputs at least 80 px, no sideways scroll, no overlapping controls.
  expect.soft(g.cutLabels, s("cut labels")).toEqual([]);
  expect.soft(g.narrowInputs, s("inputs under 80 px")).toEqual([]);
  expect.soft(g.bodyScrolls, s("the research body scrolls sideways")).toBe(false);
  expect.soft(g.overlaps, s("overlapping controls")).toEqual([]);
  // (d) Delete source after Used in, in the DOM and on screen, off Cite here's row.
  expect.soft(g.delAfterUsedIn, s("Delete source follows Used in in the DOM")).toBe(true);
  expect.soft(g.del!.top >= g.usedIn!.bottom - 0.5, s("Delete source at or below Used in")).toBe(true);
  expect.soft(!g.delOnActions && g.del!.top >= g.citeHere!.bottom - 0.5, s("Delete source not on Cite here's row")).toBe(true);
}

/** Tab from the Used in toggle until Delete source has focus (at most 20 presses). */
async function tabToDelete(page: Page) {
  await panelOf(page).locator("section.used-in").getByRole("button", { name: "Used in", exact: true }).focus();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(tabKey(page));
    if (await page.evaluate(() => document.activeElement?.textContent?.trim() === "Delete source")) return true;
  }
  return false;
}

for (const style of ["Chicago", "APA"] as const) {
  for (const [fontName, stack] of FONTS) {
    for (const width of [390, 260] as const) {
      test(`source form at a ${width} px panel in ${fontName}, ${style}`, async ({ page }) => {
        test.setTimeout(120_000);
        await page.addInitScript(({ w, s }) => {
          localStorage.setItem("personal-word.asidePanelWidth", String(w));
          // The one-time move from Futura to the System font (src/fonts/migrateInterfaceFont.ts) has already run.
          if (s) { localStorage.setItem("personal-word.migrated.systemFont", "1"); localStorage.setItem("folio.workspace.interfaceFont", s); }
        }, { w: width, s: stack });
        await setUp(page, `Form ${width} ${fontName} ${style}`, style === "APA");
        if (stack) expect(await panelOf(page).evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^Futura/);
        await expect(page.locator(".research-aside")).toHaveCSS("width", `${width}px`);
        const tag = `${width} ${fontName} ${style}`;

        // (a) The hand-entered source: one name, one row, no grip.
        await openSource(page, "A manual source");
        const authors = panelOf(page).getByLabel("Authors", { exact: true });
        const box = await authors.evaluate((el) => {
          const t = el as HTMLTextAreaElement, cs = getComputedStyle(t);
          return { rows: t.rows, resize: cs.resize, height: t.getBoundingClientRect().height, line: parseFloat(cs.lineHeight) };
        });
        if (width === 390) {
          expect.soft(box.resize, `${tag}: Authors box has no grip`).toBe("none");
          expect.soft(box.rows, `${tag}: Authors box rows`).toBe(1);
          expect.soft(box.height, `${tag}: Authors box one line high`).toBeLessThan(2 * box.line);
        }

        // (a) to (d) on the journal; More details open.
        await openSource(page, TITLES.journal);
        const g = await measure(page);
        console.log(`RS-5 ${tag}: .research-fields ${g.fieldsWidth} px`);
        checkJournal(g, width, tag);
        // (d) Delete source is reachable by keyboard with Used in open and collapsed.
        expect.soft(await tabToDelete(page), `${tag}: Tab reaches Delete source with Used in open`).toBe(true);
        const usedInToggle = panelOf(page).locator("section.used-in").getByRole("button", { name: "Used in", exact: true });
        await usedInToggle.click();
        await expect(usedInToggle).toHaveAttribute("aria-expanded", "false");
        expect.soft(await tabToDelete(page), `${tag}: Tab reaches Delete source with Used in collapsed`).toBe(true);
        checkJournal(await measure(page), width, `${tag} (Used in collapsed)`);
        await usedInToggle.click();
        await expect(usedInToggle).toHaveAttribute("aria-expanded", "true");

        // (e) Return journey: Notes and back, Used in closed and opened; every measurement as it was.
        await panelOf(page).getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "Notes", exact: true }).click();
        await panelOf(page).getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "Sources", exact: true }).click();
        await expect(toggleOf(page, TITLES.journal)).toHaveAttribute("aria-expanded", "true");
        const moreOpen = await panelOf(page).locator("details.source-more").evaluate((d) => (d as HTMLDetailsElement).open);
        console.log(`RS-5 ${tag}: More details still open after Notes and back: ${moreOpen}`);
        await openSource(page, TITLES.journal);
        await usedInToggle.click();
        await usedInToggle.click();
        await expect(usedInToggle).toHaveAttribute("aria-expanded", "true");
        expect.soft(await measure(page), `${tag}: return journey`).toEqual(g);

        // (d) Delete source still deletes the source.
        await panelOf(page).locator(".source-body").getByRole("button", { name: "Delete source", exact: true }).click();
        await expect(panelOf(page).locator("[data-research-row]")).toHaveCount(4);
        await expect(toggleOf(page, TITLES.journal)).toHaveCount(0);
      });
    }
  }
}

// SHOTS (card RS-5): 2560 x 1415 first (panel 390), then 1440 x 900 at panel 390 and 260; System and Futura, light and
// dark. A journal (two authors, 70-character journal name, DOI), a book, a website and a chapter, each open with Used in
// open and scrolled to the end of the source (and, first, at the top of its form). Question: "Can I read every label and value, and where is Delete source
// relative to Used in?" The 260 px pictures set the aside's width in the page (as RS-3's pictures do).
for (const [fontName, stack] of FONTS) {
  for (const scheme of ["light", "dark"] as const) {
    test(`pictures: ${fontName}, ${scheme}`, async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      await page.emulateMedia({ colorScheme: scheme });
      await page.addInitScript(({ s }) => {
        localStorage.setItem("personal-word.asidePanelWidth", "390");
        if (s) { localStorage.setItem("personal-word.migrated.systemFont", "1"); localStorage.setItem("folio.workspace.interfaceFont", s); }
      }, { s: stack });
      await page.setViewportSize({ width: 2560, height: 1415 });
      await setUp(page, `Form shots ${fontName} ${scheme}`, false);
      const sizes = [[2560, 1415, 390], [1440, 900, 390], [1440, 900, 260]] as const;
      for (const [w, h, panel] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        if (panel === 260) await page.locator(".research-aside").evaluate((el) => { (el as HTMLElement).style.width = "260px"; });
        await expect(page.locator(".research-aside")).toHaveCSS("width", `${panel}px`);
        for (const [kind, title] of Object.entries(TITLES)) {
          await openSource(page, title);
          // Also the top of the form (the names rows and the grid), which the end picture scrolls past.
          await toggleOf(page, title).evaluate((el) => el.scrollIntoView({ block: "start" }));
          await page.mouse.move(5, 5);
          await page.screenshot({ path: testInfo.outputPath(`${kind}-top-${w}x${h}-${panel}-${fontName}-${scheme}.png`) });
          await panelOf(page).locator(".source-body").getByRole("button", { name: "Delete source", exact: true }).evaluate((el) => el.scrollIntoView({ block: "end" }));
          await page.mouse.move(5, 5);
          await page.screenshot({ path: testInfo.outputPath(`${kind}-end-${w}x${h}-${panel}-${fontName}-${scheme}.png`) });
        }
      }
    });
  }
}
