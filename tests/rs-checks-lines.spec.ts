import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { addSource, seedQuotations as seedQuoteProject } from "./helpers/pdf";
import { checkButton, FIVE, PAGES, pdfsTab, quoteRows, SENTENCE } from "./helpers/quoteCheck";
import { create } from "./pages-helpers";

test.setTimeout(120_000);

async function setupPdfTab(page: Page, viewport: { width: number; height: number }, panelWidth: number, title: string) {
  await page.addInitScript((width) => {
    localStorage.setItem("personal-word.asidePanelWidth", String(width));
  }, panelWidth);
  await page.setViewportSize(viewport);
  await create(page, title);
  await addSource(page, "Smith book", "Smith", "smith.pdf", await textPdf(PAGES));
  await seedQuoteProject(page, title, FIVE);
  await pdfsTab(page).click();
  await checkButton(page).click();
  await expect(quoteRows(page)).toHaveCount(4);
}

for (const cfg of [
  { label: "2560x1415 panel 390", viewport: { width: 2560, height: 1415 }, panelWidth: 390 },
  { label: "1440x900 panel 260", viewport: { width: 1440, height: 900 }, panelWidth: 260 },
] as const) {
  test(`quote check and PDF search lines (${cfg.label})`, async ({ page }) => {
    await setupPdfTab(page, cfg.viewport, cfg.panelWidth, `RS7 ${cfg.label}`);

    // (a) Quote-check result's left edge equals the panel's content edge (no 40 px indent)
    const sectionBox = (await page.locator(".quote-check").boundingBox())!;
    const firstRowBox = (await quoteRows(page).first().boundingBox())!;
    expect(Math.abs(firstRowBox.x - sectionBox.x)).toBeLessThanOrEqual(1);

    // (b) & (e) Wrong-page row: page line comes before verdict, is strong (>=600), gives correction sentence, section & source
    const wrongPageRow = quoteRows(page).nth(2);
    await expect(wrongPageRow).toContainText("Opening -- Smith -- Smith book (2026)");
    await expect(wrongPageRow).toContainText(SENTENCE);
    await expect(wrongPageRow).toContainText("Cited page 12; the words are on page 2");
    await expect(wrongPageRow).toContainText("Change the Page in the citation.");
    await expect(wrongPageRow).toContainText("Exact -- the words match");
    await expect(wrongPageRow.getByRole("button", { name: "Go to citation" })).toBeVisible();
    await expect(wrongPageRow.getByRole("button", { name: "Show in PDF" })).toBeVisible();

    const orderInfo = await wrongPageRow.evaluate((row) => {
      const children = [...row.children];
      const pageIdx = children.findIndex((el) => el.textContent?.includes("Cited page 12; the words are on page 2"));
      const verdictIdx = children.findIndex((el) => el.textContent?.includes("Exact -- the words match"));
      const pageEl = children[pageIdx] as HTMLElement | undefined;
      const verdictEl = children[verdictIdx] as HTMLElement | undefined;
      return {
        pageIdx,
        verdictIdx,
        pageTag: pageEl?.tagName ?? "",
        pageWeight: pageEl ? Number(getComputedStyle(pageEl).fontWeight) : 0,
        pageTop: pageEl?.getBoundingClientRect().top ?? 0,
        verdictTop: verdictEl?.getBoundingClientRect().top ?? 0,
      };
    });
    expect(orderInfo.pageIdx).toBeGreaterThan(-1);
    expect(orderInfo.verdictIdx).toBeGreaterThan(orderInfo.pageIdx);
    expect(orderInfo.pageTop).toBeLessThan(orderInfo.verdictTop);
    expect(orderInfo.pageTag).toBe("STRONG");
    expect(orderInfo.pageWeight).toBeGreaterThanOrEqual(600);

    // (e) Every row lies inside the panel with no horizontal scroll
    const panelMetrics = await page.locator(".research-panel").evaluate((panel) => {
      const pr = panel.getBoundingClientRect();
      const rows = [...panel.querySelectorAll("[data-quote-row]")].map((r) => {
        const rr = r.getBoundingClientRect();
        return { left: rr.left, right: rr.right };
      });
      return {
        scrollWidth: panel.scrollWidth,
        clientWidth: panel.clientWidth,
        panelLeft: pr.left,
        panelRight: pr.right,
        rows,
      };
    });
    expect(panelMetrics.scrollWidth).toBeLessThanOrEqual(panelMetrics.clientWidth + 1);
    for (const r of panelMetrics.rows) {
      expect(r.left).toBeGreaterThanOrEqual(panelMetrics.panelLeft - 1);
      expect(r.right).toBeLessThanOrEqual(panelMetrics.panelRight + 1);
    }

    // (f) Exact row with matching page reads "Exact -- the words match" and "Cited page matches", no correction sentence
    const exactRow = quoteRows(page).nth(0);
    await expect(exactRow).toContainText("Exact -- the words match");
    await expect(exactRow).toContainText("Cited page matches");
    await expect(exactRow).not.toContainText("Change the Page in the citation.");

    // (c) Search all PDFs field has placeholder "Search all PDFs" and Search button sits level with it
    const searchInput = page.getByRole("textbox", { name: "Search all PDFs", exact: true });
    await expect(searchInput).toHaveAttribute("placeholder", "Search all PDFs");
    const searchBtn = page.locator(".pdf-search").getByRole("button", { name: "Search", exact: true });
    const inputBox = (await searchInput.boundingBox())!;
    const btnBox = (await searchBtn.boundingBox())!;
    const inputMid = inputBox.y + inputBox.height / 2;
    const btnMid = btnBox.y + btnBox.height / 2;
    expect(Math.abs(inputMid - btnMid)).toBeLessThanOrEqual(3);
  });
}

for (const cfg of [
  { label: "1440x900 panel 260", viewport: { width: 1440, height: 900 }, panelWidth: 260 },
] as const) {
  test(`Citation check dialog rows keep passage and Go to citation aligned (${cfg.label})`, async ({ page }) => {
    await page.addInitScript((width) => {
      localStorage.setItem("personal-word.asidePanelWidth", String(width));
    }, cfg.panelWidth);
    await page.setViewportSize(cfg.viewport);
    await create(page, `CiteCheck ${cfg.label}`);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await expect(page.locator(".research-panel")).toBeVisible();
    // Two incomplete sources cited in the manuscript so the dialog has two error rows with "Go to citation"
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByRole("button", { name: "Cite here" }).click();
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByRole("button", { name: "Cite here" }).click();
    await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: "PDF", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Check citations before export" });
    await expect(dialog).toBeVisible();
    const goButtons = dialog.getByRole("button", { name: "Go to citation", exact: true });
    expect(await goButtons.count()).toBeGreaterThanOrEqual(2);

    const rowData = await dialog.locator("ul > li").evaluateAll((items) =>
      items.map((li) => {
        const label = li.querySelector(".row-label") as HTMLElement | null;
        const btn = li.querySelector("button") as HTMLElement | null;
        const lr = label?.getBoundingClientRect();
        const br = btn?.getBoundingClientRect();
        const lineHeight = btn ? parseFloat(getComputedStyle(btn).lineHeight) || 20 : 20;
        return {
          hasRowClass: li.classList.contains("row"),
          btnLeft: br?.left ?? 0,
          btnHeight: br?.height ?? 0,
          lineHeight,
          labelTop: lr?.top ?? 0,
          labelBottom: lr?.bottom ?? 0,
          btnTop: br?.top ?? 0,
          btnBottom: br?.bottom ?? 0,
        };
      }),
    );

    const withButtons = rowData.filter((r) => r.btnHeight > 0);
    expect(withButtons.length).toBeGreaterThanOrEqual(2);
    const firstLeft = withButtons[0].btnLeft;
    for (const r of withButtons) {
      expect(r.hasRowClass).toBe(true);
      // One line button
      expect(r.btnHeight).toBeLessThanOrEqual(r.lineHeight * 1.9);
      // Buttons share a left edge
      expect(Math.abs(r.btnLeft - firstLeft)).toBeLessThanOrEqual(1);
      // Passage and button sit together in one row (vertically overlapping or within one line)
      expect(r.btnTop).toBeLessThanOrEqual(r.labelBottom + r.lineHeight);
      expect(r.btnBottom).toBeGreaterThanOrEqual(r.labelTop - r.lineHeight);
    }
  });
}

test("Citation check dialog says citation under APA", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Place lines APA");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const sources = [
      { id: "s1", kind: "book", title: "", authors: [], year: "2020" },
      { id: "s2", kind: "book", title: "", authors: [], year: "2021" },
      { id: "s3", kind: "book", title: "", authors: [], year: "2022" },
    ];
    const footnotes = [
      { id: "f1", text: "", sourceId: "s1", form: "auto" },
      { id: "f2", text: "", sourceId: "s2", form: "auto" },
      { id: "f3", text: "", sourceId: "s3", form: "auto" },
    ];
    const section = project.entries.find((e: { kind: string }) => e.kind === "section");
    section.content = {
      type: "doc",
      content: footnotes.map((f, i) => ({
        type: "paragraph",
        content: [{ type: "text", text: `APA ${i + 1}.` }, { type: "footnoteReference", attrs: { id: f.id } }],
      })),
    };
    project.research = { ...project.research, citationStyle: "apa", sources, footnotes };
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await page.getByText("Place lines APA").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Check citations before export" });
  await expect(dialog).toBeVisible();
  const rows = dialog.locator("ul > li").filter({ has: page.getByRole("button", { name: "Go to citation" }) });
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2).locator(".quiet-note")).toHaveText("in Opening -- citation 3 of 3");
  await expect(rows.nth(2).getByRole("button", { name: "Go to citation" })).toHaveAccessibleDescription(/in Opening -- citation 3 of 3/);
});
