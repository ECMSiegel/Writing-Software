import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { projectWithPdf } from "./helpers/pdf";

const openButton = async (page: Page) => projectWithPdf(page, "PDF toolbar layout", "toolbar.pdf", await textPdf([["PDF toolbar layout"]]));

test("PDF toolbar wraps as two rows with one left edge at a 584px pane", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const open = await openButton(page);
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
  expect(Math.abs(paneBox.width - 584)).toBeLessThanOrEqual(1);

  const toolbar = pane.getByRole("navigation", { name: "PDF controls" });
  const title = pane.locator(".split-pane-title");
  const titleBox = (await title.boundingBox())!;
  const field = toolbar.getByRole("textbox", { name: "Find in this PDF" });
  await expect.soft(field, "(a) placeholder").toHaveAttribute("placeholder", "Find in PDF");
  const controls = await toolbar.locator(".pdf-toolbar-row > *").evaluateAll((items) => items.map((item) => {
    const rect = item.getBoundingClientRect();
    return { x: rect.left, centre: rect.top + rect.height / 2 };
  }));
  // Groups on one line have different heights and sit centred on it, so a row is a run of equal centres, not equal tops.
  const rows: { centre: number; items: typeof controls }[] = [];
  for (const control of [...controls].sort((a, b) => a.centre - b.centre)) {
    const row = rows.find((r) => Math.abs(r.centre - control.centre) < 8);
    if (row) row.items.push(control);
    else rows.push({ centre: control.centre, items: [control] });
  }
  const firsts = rows.map((row) => [...row.items].sort((a, b) => a.x - b.x)[0].x);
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

// The Research panel's "Search all PDFs" field is not in the toolbar, so the toolbar's field rules must not reach it:
// research.css `.research-panel input:not([type])` outranks `.pdf-find-input`. Expected look: full width of its row (all
// the room beside the Search button), no top border, a line-coloured bottom border, no background, in light and dark.
test("Search all PDFs keeps the Research panel's field look outside the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openButton(page);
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
    expect.soft(Math.abs(look.width - look.room), `${scheme}: width ${look.width} against the room its row leaves ${look.room}`).toBeLessThanOrEqual(0.5);
    expect.soft(look.top, `${scheme}: top border`).toBe("0px none");
    expect.soft(look.bottom, `${scheme}: bottom border`).toBe(look.wantBottom);
    expect.soft(look.background, `${scheme}: background`).toBe("rgba(0, 0, 0, 0)");
  }
});

test("the Zoom in button shows its tip on hover", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const open = await openButton(page);
  await open.click();
  const pane = page.locator('.split-pane[aria-label="Right pane"]');
  await expect(pane.getByRole("region", { name: "PDF: toolbar.pdf" })).toBeVisible();
  await pane.getByRole("navigation", { name: "PDF controls" }).getByRole("button", { name: "Zoom in", exact: true }).hover();
  await expect(page.getByText("Zoom in", { exact: true }).last()).toBeVisible();
});
