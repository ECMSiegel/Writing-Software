import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// FB12: a saved version and the Bibliography draw real pages (white sheets, page breaks, page labels).

const WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "ledger"];
const long = (seed: number) =>
  `P${seed} ` + Array.from({ length: 60 + (seed % 7) * 9 }, (_, j) => WORDS[(seed + j) % 8]).join(" ") + ".";

/** Three sections of long paragraphs (enough for three or more pages), sixty sources, page labels top right. */
async function seed(page: Page) {
  const texts = Array.from({ length: 60 }, (_, i) => long(i));
  await page.evaluate((texts) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const base = p.entries.find((e: { kind: string }) => e.kind === "section");
    const section = (title: string, n: number, offset: number) => {
      const paragraphs = texts.slice(offset, offset + n);
      return {
        ...base,
        id: crypto.randomUUID(),
        title,
        content: { type: "doc", content: paragraphs.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })) },
        text: paragraphs.join("\n"),
      };
    };
    p.entries = [section("Opening", 9, 0), section("Middle", 9, 20), section("Ending", 9, 40)];
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = {
      ...(p.documentSettings ?? {}),
      pageNumbers: true,
      pageNumberPosition: "top-right",
      pageHeaderText: "Halloway",
      bibliographyScope: "all",
    };
    p.research = {
      sources: Array.from({ length: 60 }, (_, i) => ({
        id: "s" + i,
        kind: "book",
        title: `Lamps and Ledgers volume ${i + 1}: an account of measures, harbours and the long evidence of the page`,
        authors: [`Marguerite Halloway${String.fromCharCode(65 + (i % 26))}`],
        publisher: "Harbor Street Press",
        year: String(1950 + i),
      })),
      notes: [],
      footnotes: [],
      autoShortNotes: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, texts);
  await page.reload();
}

/**
 * Every text line inside `root`'s writing surface lies inside one sheet's
 * content box (between its top and bottom margins). Returns the offenders.
 */
async function linesCrossing(page: Page, root: string) {
  return page.evaluate((rootSelector) => {
    const scope = document.querySelector(rootSelector)!;
    const paper = scope.querySelector<HTMLElement>(".editor-paper")!;
    const surface = scope.querySelector<HTMLElement>(".writing-surface")!;
    const style = getComputedStyle(paper);
    const pageHeight = parseFloat(style.getPropertyValue("--page-height"));
    const margin = parseFloat(style.getPropertyValue("--page-margin"));
    const sheets = [...scope.querySelectorAll(".page-sheet")].map((s) => s.getBoundingClientRect());
    const scale = sheets[0].height / pageHeight;
    const boxes = sheets.map((s) => ({ top: s.top + margin * scale, bottom: s.bottom - margin * scale }));
    const bad: string[] = [];
    const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) {
        if (r.height <= 0 || r.width <= 0) continue;
        if (!boxes.some((b) => r.top >= b.top - 1 && r.bottom <= b.bottom + 1))
          bad.push(`${(node.textContent ?? "").slice(0, 24)} @ ${Math.round(r.top)}-${Math.round(r.bottom)}`);
      }
    }
    return { bad, sheets: sheets.length, scale };
  }, root);
}

/** Opens the Bibliography by its sidebar row and gives back its region. */
async function openBibliography(page: Page) {
  await page
    .locator(`.sidebar-group[data-group="research"] .entry-row`)
    .filter({ has: page.locator(".entry-main").filter({ hasText: "Bibliography" }) })
    .first()
    .locator(".entry-main")
    .click();
  return page.getByRole("region", { name: "Bibliography" });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("a saved version shows real pages with labels, long paragraphs split between lines, also when the sheet is scaled down", async ({ page }) => {
  await create(page, "Paged version");
  await seed(page);
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Long one");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: /Long one/ }).click();
  await page.getByRole("button", { name: "Close snapshots & history" }).click();
  const version = page.locator(".version-pages");
  await expect.poll(async () => version.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  // The bar stays outside the sheet.
  await expect(version.locator(".editor-paper .version-pages-bar")).toHaveCount(0);

  await expect.poll(async () => (await linesCrossing(page, ".version-pages")).scale).toBeCloseTo(1, 2);
  const first = await linesCrossing(page, ".version-pages");
  expect(first.bad).toEqual([]);
  // At least one paragraph is split between lines (a spacer inside it), not only moved whole.
  expect(await version.locator(".writing-surface > p .page-spacer[data-static]").count()).toBeGreaterThan(0);
  await expect(version.locator(".page-label")).toHaveText(
    Array.from({ length: first.sheets }, (_, i) => `Halloway ${i + 1}`),
  );

  // A narrow window scales the sheet down; lines still stay on their pages.
  await page.setViewportSize({ width: 850, height: 900 });
  await expect.poll(async () => (await linesCrossing(page, ".version-pages")).scale).toBeLessThan(0.99);
  expect((await linesCrossing(page, ".version-pages")).bad).toEqual([]);
});

test("Bibliography shows real pages with no entry across a page end and no Page view toggle", async ({ page }) => {
  await create(page, "Paged bibliography");
  await seed(page);
  const bib = await openBibliography(page);
  await expect(bib.getByRole("checkbox", { name: "Page view" })).toHaveCount(0);
  const controls = bib.locator(".bibliography-controls");
  await expect(controls.getByRole("button", { name: "Bibliography order" })).toBeVisible();
  await expect(controls.getByRole("checkbox")).toHaveCount(1);
  await expect(controls.getByRole("checkbox", { name: "Include uncited sources" })).toBeVisible();
  await expect.poll(async () => bib.locator(".page-sheet").count()).toBeGreaterThanOrEqual(2);
  await expect(bib.locator(".editor-paper .bibliography-controls")).toHaveCount(0);
  // RD-5: the controls row starts at the page's left edge.
  const left = async (css: string) => (await bib.locator(css).first().boundingBox())!.x;
  for (const [width, height] of [[2560, 1415]]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => Math.abs((await left(".bibliography-controls > *")) - (await left(".page-sheet"))), { message: `controls and page at ${width}` })
      .toBeLessThanOrEqual(1);
  }
  const result = await linesCrossing(page, ".bibliography-page");
  expect(result.bad).toEqual([]);
});

for (const template of ["Blank"] as const) {
  test(`Bibliography matches the editor's heading and paragraph type in a ${template} project`, async ({ page }) => {
    await create(page, `Bib type ${template}`, template);
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      const sec = p.entries.find((e: { kind: string }) => e.kind === "section");
      sec.content = {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Chapter One" }] },
          { type: "paragraph", content: [{ type: "text", text: "Opening words in the body." }] },
        ],
      };
      sec.text = "Chapter One\nOpening words in the body.";
      p.documentSettings = { ...(p.documentSettings ?? {}), bibliographyScope: "all" };
      p.research = {
        sources: [
          {
            id: "s1",
            kind: "book",
            title: "Lamps and Ledgers",
            authors: ["Marguerite Halloway"],
            publisher: "Harbor Street Press",
            year: "1984",
          },
        ],
        notes: [],
        footnotes: [],
        autoShortNotes: true,
      };
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("personal-word.prose-check", "false");
    });
    await page.reload();
    const editorSurface = page.locator(".writing-surface.ProseMirror");
    await expect(editorSurface.locator("h1")).toBeVisible();
    const editorType = await editorSurface.evaluate((root) => {
      const h1 = getComputedStyle(root.querySelector("h1")!);
      const p = getComputedStyle(root.querySelector("p")!);
      return {
        h1: { fontFamily: h1.fontFamily, fontSize: h1.fontSize, fontWeight: h1.fontWeight },
        p: { fontFamily: p.fontFamily, fontSize: p.fontSize, lineHeight: p.lineHeight },
      };
    });
    const bib = await openBibliography(page);
    await expect(bib.locator(".page-sheet").first()).toBeVisible();
    const bibType = await bib.locator(".bibliography-entries").evaluate((root) => {
      const h1 = getComputedStyle(root.querySelector("h1")!);
      const p = getComputedStyle(root.querySelector("p")!);
      return {
        h1: { fontFamily: h1.fontFamily, fontSize: h1.fontSize, fontWeight: h1.fontWeight },
        p: { fontFamily: p.fontFamily, fontSize: p.fontSize, lineHeight: p.lineHeight },
      };
    });
    expect(bibType.h1).toEqual(editorType.h1);
    expect(bibType.p).toEqual(editorType.p);
  });
}
