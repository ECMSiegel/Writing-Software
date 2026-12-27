import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { cssColour } from "./helpers/colour";
import { addSourceWithPdf, drawnCanvases, projectWithPdf, region, toolbar } from "./helpers/pdf";
import { openResearch } from "./helpers/research";
import { tabKey } from "./helpers/tab";
import { create, drawnPng } from "./pages-helpers";

// L8: the sun button dims the PDF page, remembered per PDF under folio.pdf.brightness.
// The filter goes on the canvas only, so a highlight (another layer) keeps its own colour.

test.setTimeout(120_000);

const HIGHLIGHT_LINE = "The first passage is highlighted for comparison.";
const PAGES = [
  [
    "Chapter one",
    HIGHLIGHT_LINE,
    "A second line of ordinary reading text.",
    "A third line of ordinary reading text.",
  ],
  ["Chapter two", "Page two carries its own lines.", "More text on page two."],
  ["Chapter three", "Page three is drawn only when it is scrolled to.", "More text on page three."],
];

const sun = (page: Page) => toolbar(page).getByRole("button", { name: "Brightness", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Brightness", exact: true });
const slider = (page: Page) => dialog(page).getByRole("slider", { name: "Brightness", exact: true });
const valueText = (page: Page) => dialog(page).locator(".settings-value");

/** The pixels of one screenshot clip, read back through a canvas in the page (device scale 1, so 1 CSS px = 1 shot px). */
async function clipPixels(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[]> {
  const shot = await drawnPng(page, await page.screenshot({ clip }));
  return shot.evaluate((ctx) => Array.from(ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data));
}

/** The darkest pixel of a clip (smallest channel sum): over the black text under a highlight, the canvas cannot show through. */
const darkest = (pixels: number[]) => {
  let min = Infinity;
  for (let i = 0; i < pixels.length; i += 4) min = Math.min(min, pixels[i] + pixels[i + 1] + pixels[i + 2]);
  return min;
};

/** Sets the slider and closes the popover, leaving the page dimmed. */
async function dimTo(page: Page, percent: number) {
  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  await slider(page).fill(String(percent / 100));
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  // The panel fades out after it stops being a dialog, and it lies over the top of the page that is sampled.
  await expect(page.locator('.popover[data-state="closing"]')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

/** A new project whose one source has these pages as `fileName`, open beside the writing; Research stays open. */
async function openPdfBeside(page: Page, title: string, fileName: string) {
  await (await projectWithPdf(page, title, fileName, await textPdf(PAGES))).click();
  await expect(region(page, fileName)).toBeVisible();
}

test("the sun dims the canvas to the chosen percent and turns accent while the page is dimmed", async ({ page }) => {
  await openPdfBeside(page, "Brightness basics", "dim.pdf");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);

  await expect(sun(page)).toHaveCSS("color", await cssColour(page, "var(--muted)"));
  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(slider(page)).toBeFocused();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");
  await slider(page).fill("0.6");
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "brightness(0.6)");
  await expect(sun(page)).toHaveCSS("color", await cssColour(page, "var(--accent)"));

  // Back to 100: no data-dimmed, so no filter is set at all, and the sun is muted again once not hovered.
  await slider(page).fill("1");
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "none");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await expect(sun(page)).toHaveCSS("color", await cssColour(page, "var(--muted)"));
});

test("the value the slider shows is the value it announces", async ({ page }) => {
  await openPdfBeside(page, "Brightness announcements", "said.pdf");
  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  await slider(page).fill("0.6");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "60%");
  await expect(valueText(page)).toHaveText("60%");
});

async function addPdfSourceAndOpen(page: Page, title: string, fileName: string) {
  await openPdfBeside(page, title, fileName);
  await page.getByRole("button", { name: "Close research", exact: true }).click(); // so the page is drawn at its full size
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
}

test(`a highlight keeps its own colour while the page is dimmed, and the page itself is dimmed on screen (light)`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await addPdfSourceAndOpen(page, "Brightness pixels light", "pixels.pdf");

  // Highlight the first passage while the page is at full strength.
  const line = page.locator(".textLayer span").filter({ hasText: HIGHLIGHT_LINE }).first();
  await expect(line).toBeAttached();
  await line.click({ clickCount: 3 });
  await toolbar(page).getByRole("button", { name: "Highlight", exact: true }).click();
  await expect(page.locator(".pdf-highlight-fill")).toHaveCount(1);

  const rect = (await page.locator(".pdf-highlight-rect").first().boundingBox())!;
  const pageTop = (await page.locator(".pdf-page").first().boundingBox())!;
  const blank = { x: pageTop.x + 8, y: pageTop.y + 2, width: 24, height: 8 };

  const plain100 = (await clipPixels(page, blank)).slice(0, 4);
  const dark100 = darkest(await clipPixels(page, rect));

  await dimTo(page, 60);

  const plain60 = (await clipPixels(page, blank)).slice(0, 4);
  const dark60 = darkest(await clipPixels(page, rect));

  // The page is really dimmed on screen, not only in computed style.
  expect(plain60.join(","), `plain ${plain100.join(",")} -> ${plain60.join(",")}`).not.toBe(plain100.join(","));
  // Inside the highlight, the darkest pixels sit on the black text under the tint; the tint itself is not dimmed,
  // so the same colour comes out at 100 and at 60. (A filter on .pdf-page instead of the canvas dims the tint too.)
  expect(dark60, `highlight darkest ${dark100} -> ${dark60}`).toBe(dark100);
  // Highlight and search-hit layers sit outside .pdf-page-draw, with no filter of their own.
  expect(await page.locator(".pdf-highlight-layer").evaluate((el) => !el.closest(".pdf-page-draw") && getComputedStyle(el).filter === "none")).toBe(true);
});

test("text selection and Highlight still work while the page is dimmed", async ({ page }) => {
  await openPdfBeside(page, "Brightness selection", "select.pdf");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await dimTo(page, 60);

  const line = page.locator(".textLayer span").filter({ hasText: "A second line of ordinary reading text." }).first();
  await line.click({ clickCount: 3 });
  const highlight = toolbar(page).getByRole("button", { name: "Highlight", exact: true });
  await expect(highlight).toBeEnabled();
  await highlight.click();
  await expect(page.locator(".pdf-highlight-fill")).toHaveCount(1);
});

test("the popover works by keyboard: Enter and Space open, arrows step, Home and End jump, Escape and Tab close", async ({ page }) => {
  await openPdfBeside(page, "Brightness keys", "keys.pdf");
  await page.getByRole("button", { name: "Close research", exact: true }).click(); // it holds a tip of its own
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);

  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).focus();
  await page.keyboard.press(tabKey(page));
  await expect(sun(page)).toBeFocused();
  // The sun's tip shows on key focus, hides when the popover opens, and does not eat the first Escape.
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveText("Brightness -- remembered for this PDF");
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(tip).toHaveCount(0);
  await expect(slider(page)).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "95%");
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await page.keyboard.press("ArrowDown");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "95%");
  await page.keyboard.press("ArrowUp");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");
  await page.keyboard.press("Home");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "25%");
  await page.keyboard.press("End");
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");

  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(sun(page)).toBeFocused();
  // Escape closed only the brightness popover, not the PDF pane or the writing editor.
  await expect(region(page, "keys.pdf")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(dialog(page)).toBeVisible();
  await expect(slider(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog(page)).toHaveCount(0);
  await expect(sun(page)).toBeFocused();

  await page.keyboard.press("Space");
  await expect(dialog(page)).toBeVisible();
  await expect(slider(page)).toBeFocused();

  // A press outside closes too, and leaves the focus where the press put it.
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test("Original restores the page to full strength and clears the remembered value", async ({ page }) => {
  await openPdfBeside(page, "Brightness original", "original.pdf");
  await dimTo(page, 60);
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("folio.pdf.brightness") ?? "{}")))).toHaveLength(1);

  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Original" }).click();
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "none");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("folio.pdf.brightness") ?? "{}"))).toEqual({});

  // The slider reads the restored value too.
  await expect(dialog(page)).toBeVisible();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

test("the zoomed page and pages drawn later stay dimmed", async ({ page }) => {
  await openPdfBeside(page, "Brightness zoom", "zoom.pdf");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await dimTo(page, 60);

  const percent = toolbar(page).locator(".pdf-zoom-percent");
  const fitted = await percent.textContent();
  await toolbar(page).getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(percent).not.toHaveText(fitted!);
  const filters = await page.locator(".pdf-viewer canvas").evaluateAll((all) =>
    all.filter((c) => (c as HTMLCanvasElement).width > 0).map((c) => getComputedStyle(c).filter),
  );
  expect(filters.length, "drawn canvases after zooming").toBeGreaterThan(0);
  for (const filter of filters) expect(filter).toBe("brightness(0.6)");

  // A page drawn later (scrolled to) is dimmed the moment it appears.
  await toolbar(page).getByRole("textbox", { name: "Page", exact: true }).fill("3");
  await toolbar(page).getByRole("textbox", { name: "Page", exact: true }).press("Enter");
  const page3 = page.locator(".pdf-page").nth(2);
  await expect(page3).toBeVisible();
  await page3.scrollIntoViewIfNeeded();
  await expect.poll(async () => page3.locator("canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length)).toBeGreaterThan(0);
  await expect(page3.locator("canvas").first()).toHaveCSS("filter", "brightness(0.6)");
});

test("the dimming is remembered per PDF: reload keeps it, another PDF is at 100, and two PDFs keep two values", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 }); // WS-17: a PDF beside one writer does not tuck the sidebar
  await create(page, "Brightness memory");
  await openResearch(page);
  const openBeside = async (sourceTitle: string, fileName: string) => {
    const source = page.locator(".source-item").filter({ hasText: sourceTitle });
    const toggle = source.locator("button.source-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") {
      await toggle.click();
    }
    await source.locator("details.source-more").evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await source.getByRole("button", { name: "Open beside" }).click();
    await expect(region(page, fileName)).toBeVisible();
    await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  };
  await addSourceWithPdf(page, "Alpha source", "alpha.pdf", await textPdf(PAGES));
  await addSourceWithPdf(page, "Beta source", "beta.pdf", await textPdf([["Beta page one", "Beta page two lines"]]));
  await openBeside("Alpha source", "alpha.pdf");
  await dimTo(page, 60);

  // Reload: the remembered value comes back with the same PDF.
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await page.locator(".project-row").filter({ hasText: "Brightness memory" }).locator("button").first().click();
  await expect(region(page, "alpha.pdf")).toBeVisible();
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "brightness(0.6)");

  // The same pane changes to another PDF: beta is at 100, not at alpha's 60.
  await openResearch(page);
  await openBeside("Beta source", "beta.pdf");
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "none");
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("folio.pdf.brightness") ?? "{}")))).toHaveLength(1);

  // Two PDFs, two values: dim beta to 80, and each keeps its own when the pane switches between them.
  await dimTo(page, 80);
  await openBeside("Alpha source", "alpha.pdf");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "brightness(0.6)");
  await openBeside("Beta source", "beta.pdf");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "brightness(0.8)");
});
