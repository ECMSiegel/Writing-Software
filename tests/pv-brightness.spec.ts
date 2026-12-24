import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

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

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

/** One source with one attached PDF; returns the source's row. */
async function addSourceWithPdf(page: Page, sourceTitle: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(sourceTitle);
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: sourceTitle });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source;
}

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
const sun = (page: Page) => toolbar(page).getByRole("button", { name: "Brightness", exact: true });
const dialog = (page: Page) => page.getByRole("dialog", { name: "Brightness", exact: true });
const slider = (page: Page) => dialog(page).getByRole("slider", { name: "Brightness", exact: true });
const valueText = (page: Page) => dialog(page).locator(".settings-value");
const drawnCanvases = (page: Page) =>
  page.locator(".pdf-viewer canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length);

/** The colour a CSS expression resolves to on this page, read like the button's own colour is. */
async function colourOf(page: Page, expression: string): Promise<string> {
  return page.evaluate((expr) => {
    const probe = document.createElement("div");
    probe.style.color = expr;
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, `var(${expression})`);
}

/** The pixels of one screenshot clip, read back through a canvas in the page (device scale 1, so 1 CSS px = 1 shot px). */
async function clipPixels(page: Page, clip: { x: number; y: number; width: number; height: number }): Promise<number[]> {
  const shot = await page.screenshot({ clip });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
  }, shot.toString("base64"));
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

test("the sun dims the canvas to the chosen percent and turns accent while the page is dimmed", async ({ page }) => {
  const open = await (async () => {
    await page.goto("/");
    await create(page, "Brightness basics");
    await openResearch(page);
    return (await addSourceWithPdf(page, "A local source", "dim.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  })();
  await open.click();
  await expect(region(page, "dim.pdf")).toBeVisible();
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);

  await expect(sun(page)).toHaveCSS("color", await colourOf(page, "--muted"));
  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(slider(page)).toBeFocused();
  await expect(slider(page)).toHaveAttribute("aria-valuetext", "100%");
  await slider(page).fill("0.6");
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-dimmed", "true");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "brightness(0.6)");
  await expect(sun(page)).toHaveCSS("color", await colourOf(page, "--accent"));

  // Back to 100: no data-dimmed, so no filter is set at all, and the sun is muted again once not hovered.
  await slider(page).fill("1");
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "none");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await page.mouse.move(0, 0);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await expect(sun(page)).toHaveCSS("color", await colourOf(page, "--muted"));
});

test("the value the slider shows is the value it announces", async ({ page }) => {
  await page.goto("/");
  await create(page, "Brightness announcements");
  await openResearch(page);
  const open = (await addSourceWithPdf(page, "A local source", "said.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, "said.pdf")).toBeVisible();
  await sun(page).click();
  await expect(dialog(page)).toBeVisible();
  for (const percent of [60, 85, 25]) {
    await slider(page).fill(String(percent / 100));
    await expect(slider(page)).toHaveAttribute("aria-valuetext", `${percent}%`);
    await expect(valueText(page)).toHaveText(`${percent}%`);
  }
});

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

async function addPdfSourceAndOpen(page: Page, title: string, sourceTitle: string, fileName: string, bytes: Uint8Array) {
  await page.goto("/");
  await create(page, title);
  await openResearch(page);
  const open = (await addSourceWithPdf(page, sourceTitle, fileName, bytes)).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, fileName)).toBeVisible();
  await page.getByRole("button", { name: "Close research", exact: true }).click(); // so the page is drawn at its full size
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
}

for (const scheme of ["light", "dark"] as const) {
  test(`a highlight keeps its own colour while the page is dimmed, and the page itself is dimmed on screen (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await addPdfSourceAndOpen(page, `Brightness pixels ${scheme}`, "A local source", "pixels.pdf", await textPdf(PAGES));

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
}

test("text selection and Highlight still work while the page is dimmed", async ({ page }) => {
  await page.goto("/");
  await create(page, "Brightness selection");
  await openResearch(page);
  const open = (await addSourceWithPdf(page, "A local source", "select.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, "select.pdf")).toBeVisible();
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
  await page.goto("/");
  await create(page, "Brightness keys");
  await openResearch(page);
  const open = (await addSourceWithPdf(page, "A local source", "keys.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, "keys.pdf")).toBeVisible();
  await page.getByRole("button", { name: "Close research", exact: true }).click(); // it holds a tip of its own
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);

  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).focus();
  await page.keyboard.press(TAB);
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

test("damaged or foreign saved brightness reads as 100 and never breaks the PDF", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.pdf.brightness", "{not valid json"));
  await addPdfSourceAndOpen(page, "Brightness damaged", "A local source", "damaged.pdf", await textPdf(PAGES));
  await expect(page.locator(".pdf-viewer")).not.toHaveAttribute("data-dimmed");
  await expect(page.locator(".pdf-viewer canvas").first()).toHaveCSS("filter", "none");
  await expect(sun(page)).toHaveCSS("color", await colourOf(page, "--muted"));
});

test("Original restores the page to full strength and clears the remembered value", async ({ page }) => {
  await page.goto("/");
  await create(page, "Brightness original");
  await openResearch(page);
  const open = (await addSourceWithPdf(page, "A local source", "original.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, "original.pdf")).toBeVisible();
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
  await page.goto("/");
  await create(page, "Brightness zoom");
  await openResearch(page);
  const open = (await addSourceWithPdf(page, "A local source", "zoom.pdf", await textPdf(PAGES))).getByRole("button", { name: "Open beside" });
  await open.click();
  await expect(region(page, "zoom.pdf")).toBeVisible();
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await dimTo(page, 60);

  await toolbar(page).getByRole("button", { name: "Zoom in", exact: true }).click();
  await page.waitForTimeout(300);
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
  await page.locator(".pdf-page").nth(2).locator("canvas").first().waitFor({ state: "visible" });
  await expect.poll(async () => page3.locator("canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length)).toBeGreaterThan(0);
  await expect(page3.locator("canvas").first()).toHaveCSS("filter", "brightness(0.6)");
});

test("the dimming is remembered per PDF: reload keeps it, another PDF is at 100, and two PDFs keep two values", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 }); // WS-17: a PDF beside one writer does not tuck the sidebar
  await page.goto("/");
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
