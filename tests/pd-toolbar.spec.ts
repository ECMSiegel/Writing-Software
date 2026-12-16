import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function projectWithPdf(page: Page, palette?: "Plain" | "Color"): Promise<Locator> {
  await page.goto("/");
  await create(page, "PDF toolbar layout");
  if (palette) {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Toolbar test source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Toolbar test source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "toolbar.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["PDF toolbar layout"]])),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText("toolbar.pdf", { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

test("PDF toolbar wraps as two rows with one left edge at a 584px pane", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const open = await projectWithPdf(page);
  await open.click();
  const pane = page.locator('.split-pane[aria-label="Right pane"]');
  await expect(pane.getByRole("region", { name: "PDF: toolbar.pdf" })).toBeVisible();

  const divider = page.locator(".split-divider");
  const initialPane = (await pane.boundingBox())!;
  const dividerBox = (await divider.boundingBox())!;
  const delta = initialPane.width - 584;
  const startX = dividerBox.x + dividerBox.width / 2;
  const startY = dividerBox.y + dividerBox.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (let step = 1; step <= 12; step++) await page.mouse.move(startX + delta * step / 12, startY);
  await page.mouse.up();

  const paneBox = (await pane.boundingBox())!;
  const sidebar = page.locator(".sidebar");
  const sidebarTucked = (await sidebar.count()) === 0 || await sidebar.evaluate((el) => getComputedStyle(el).display === "none" || el.getBoundingClientRect().width === 0);
  test.info().annotations.push({ type: "PDF pane width", description: `${paneBox.width}px; sidebar tucked=${sidebarTucked}` });
  expect(Math.abs(paneBox.width - 584)).toBeLessThanOrEqual(1);

  const toolbar = pane.getByRole("navigation", { name: "PDF controls" });
  const title = pane.locator(".split-pane-title");
  const titleBox = (await title.boundingBox())!;
  const field = toolbar.getByRole("textbox", { name: "Find in this PDF" });
  // (a), (b) and (c) are soft so a run on the untouched tree reports each one separately.
  test.info().annotations.push({ type: "(a) placeholder", description: String(await field.getAttribute("placeholder")) });
  await expect.soft(field, "(a) placeholder").toHaveAttribute("placeholder", "Find in this PDF");
  const controls = await toolbar.locator(".pdf-toolbar-row > *").evaluateAll((items) => items.map((item) => {
    const rect = item.getBoundingClientRect();
    return { name: item.className, x: rect.left, centre: rect.top + rect.height / 2, width: rect.width, height: rect.height };
  }));
  test.info().annotations.push({ type: "group widths", description: controls.map((c) => `${c.name}: ${Math.round(c.width)}x${Math.round(c.height)}`).join("; ") });
  // Groups on one line have different heights and sit centred on it, so a row is a run of equal centres, not equal tops.
  const rows: { centre: number; items: typeof controls }[] = [];
  for (const control of [...controls].sort((a, b) => a.centre - b.centre)) {
    const row = rows.find((r) => Math.abs(r.centre - control.centre) < 8);
    if (row) row.items.push(control);
    else rows.push({ centre: control.centre, items: [control] });
  }
  const firsts = rows.map((row) => [...row.items].sort((a, b) => a.x - b.x)[0].x);
  test.info().annotations.push({ type: "(b) left edges", description: `title ${titleBox.x}; rows ${firsts.join(", ")}` });
  test.info().annotations.push({ type: "(c) rows", description: String(rows.length) });
  for (const x of firsts) expect.soft(Math.abs(x - titleBox.x), `(b) row left edge ${x} against title ${titleBox.x}`).toBeLessThanOrEqual(1);
  expect.soft(rows.length, "(c) row count").toBeLessThanOrEqual(2);
  for (const child of await toolbar.locator(".pdf-toolbar-row > *").all()) {
    const box = (await child.boundingBox())!;
    const nav = (await toolbar.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(nav.x - 0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(nav.x + nav.width + 0.5);
    expect(box.y).toBeGreaterThanOrEqual(nav.y - 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(nav.y + nav.height + 0.5);
  }
  for (const label of ["Zoom out", "Zoom in", "Fit width", "Previous", "Next"]) {
    await expect(toolbar.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
});

// Review of PD-1: the Research panel's "Search all PDFs" field is not in the toolbar, so the toolbar's field rules must not
// reach it. Its look is HEAD's, measured on the untouched files: the Research panel's field look (research.css
// `.research-panel input:not([type])`, which outranks `.pdf-find-input`): full width of its row, no top border, a
// line-coloured bottom border, no background; in light and dark. Full width means all the room beside the Search button.
test("Search all PDFs keeps the Research panel's field look outside the toolbar", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await projectWithPdf(page);
  await page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "PDFs", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Search all PDFs" });
  await expect(search).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const look = await search.evaluate((el) => {
      const style = getComputedStyle(el);
      const probe = document.createElement("div");
      probe.style.cssText = "position:absolute;visibility:hidden;border-color:var(--line)";
      el.parentElement!.appendChild(probe);
      const line = getComputedStyle(probe).borderTopColor;
      probe.remove();
      // The field shares its row with the Search button: it takes all the room the row's other children leave.
      const row = el.parentElement!;
      const rowStyle = getComputedStyle(row);
      const kids = [...row.children];
      const others = kids.filter((kid) => kid !== el).reduce((sum, kid) => sum + kid.getBoundingClientRect().width, 0);
      const room = row.clientWidth - parseFloat(rowStyle.paddingLeft) - parseFloat(rowStyle.paddingRight) - others -
        (parseFloat(rowStyle.columnGap) || 0) * (kids.length - 1);
      return {
        width: el.getBoundingClientRect().width, room,
        top: `${style.borderTopWidth} ${style.borderTopStyle}`,
        bottom: `${style.borderBottomWidth} ${style.borderBottomStyle} ${style.borderBottomColor}`, wantBottom: `1px solid ${line}`,
        background: style.backgroundColor,
      };
    });
    testInfo.annotations.push({ type: `Search all PDFs (${scheme})`, description: JSON.stringify(look) });
    await page.screenshot({ path: testInfo.outputPath(`search-all-pdfs-${scheme}-1440x900.png`) });
    expect.soft(Math.abs(look.width - look.room), `${scheme}: width ${look.width} against the room its row leaves ${look.room}`).toBeLessThanOrEqual(0.5);
    expect.soft(look.top, `${scheme}: top border`).toBe("0px none");
    expect.soft(look.bottom, `${scheme}: bottom border`).toBe(look.wantBottom);
    expect.soft(look.background, `${scheme}: background`).toBe("rgba(0, 0, 0, 0)");
  }
});

// SHOTS: the PDF open beside the text, find empty and with a hit, a zoom icon hovered and keyboard-focused (its tip showing),
// light and dark, at four window sizes, in both palettes. Question: do the toolbar rows start on the pane title's edge,
// is the find field labelled, and does each icon tip show its name?
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: PDF toolbar, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    const open = await projectWithPdf(page, palette);
    await open.click();
    const pane = page.locator('.split-pane[aria-label="Right pane"]');
    await expect(pane.getByRole("region", { name: "PDF: toolbar.pdf" })).toBeVisible();
    const toolbar = pane.getByRole("navigation", { name: "PDF controls" });
    const field = toolbar.getByRole("textbox", { name: "Find in this PDF" });
    const zoomIn = toolbar.getByRole("button", { name: "Zoom in", exact: true });
    const shoot = async (state: string, size: string, scheme: string) => {
      await page.waitForTimeout(250);
      await page.screenshot({ path: testInfo.outputPath(`pdf-toolbar-${state}-${palette}-${scheme}-${size}.png`) });
    };
    for (const [width, height] of [[2560, 1415], [1440, 900], [862, 682], [850, 600]]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        const size = `${width}x${height}`;
        await field.fill("");
        await page.mouse.move(5, 5);
        await shoot("find-empty", size, scheme);
        await field.fill("toolbar");
        await field.press("Enter");
        await expect(toolbar.locator(".pdf-find-status")).toContainText(/1 of/);
        await page.mouse.move(5, 5);
        await shoot("find-hit", size, scheme);
        await zoomIn.hover();
        await expect(page.getByText("Zoom in", { exact: true }).last()).toBeVisible();
        await shoot("zoom-hover", size, scheme);
        await page.mouse.move(5, 5);
        await page.keyboard.press("Shift");
        await zoomIn.focus();
        await shoot("zoom-focus", size, scheme);
      }
    }
  });
}
