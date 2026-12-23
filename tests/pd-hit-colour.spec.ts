import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

test.setTimeout(120_000);

const HIGHLIGHT_LINE = "The first passage is highlighted for comparison.";
const PHRASE = "the red lantern";
const PAGES = [
  [
    "Chapter one",
    HIGHLIGHT_LINE,
    `Here is ${PHRASE} as the current hit.`,
    `Here is ${PHRASE} as another hit on the same page.`,
  ],
];

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const region = (page: Page, fileName: string) => page.locator(`[role="region"][aria-label="PDF: ${fileName}"]`);
const toolbar = (page: Page) => page.getByRole("navigation", { name: "PDF controls" });
const findBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Find in this PDF", exact: true });
const highlightButton = (page: Page) => toolbar(page).getByRole("button", { name: "Highlight", exact: true });

async function openWithHighlightAndHits(page: Page, title: string) {
  const open = await projectWithPdf(page, title, "colours.pdf", await textPdf(PAGES));
  await open.click();
  await expect(region(page, "colours.pdf")).toBeVisible();
  const line = page.locator(".textLayer span").filter({ hasText: HIGHLIGHT_LINE }).first();
  await expect(line).toBeAttached();
  await line.click({ clickCount: 3 });
  await expect(highlightButton(page)).toBeEnabled();
  await highlightButton(page).click();
  await expect(page.locator(".pdf-highlight-fill")).toHaveCount(1);

  await findBox(page).fill(PHRASE);
  await findBox(page).press("Enter");
  await expect(toolbar(page).getByText("1 of 2", { exact: true })).toBeVisible();
  await expect(page.locator("[data-hit-current] .pdf-hit-fill")).toHaveCount(1);
  await expect(page.locator("[data-hit]:not([data-hit-current]) .pdf-hit-fill")).toHaveCount(1);
}

type Rgb = [number, number, number];
type ColourReadings = { highlight: Rgb; hit: Rgb; currentHit: Rgb };

async function readComposedColours(page: Page): Promise<ColourReadings> {
  return page.evaluate(() => {
    const composeOverWhite = (selector: string): [number, number, number] => {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`Missing element: ${selector}`);
      const style = getComputedStyle(el);
      const opacity = parseFloat(style.opacity || "1");
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = (a / 255) * opacity;
      return [
        Math.round(r * alpha + 255 * (1 - alpha)),
        Math.round(g * alpha + 255 * (1 - alpha)),
        Math.round(b * alpha + 255 * (1 - alpha)),
      ];
    };
    return {
      highlight: composeOverWhite(".pdf-highlight-fill"),
      hit: composeOverWhite("[data-hit]:not([data-hit-current]) .pdf-hit-fill"),
      currentHit: composeOverWhite("[data-hit-current] .pdf-hit-fill"),
    };
  });
}

const channelDistance = (a: Rgb, b: Rgb) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);

for (const scheme of ["light", "dark"] as const) {
  test(`saved highlight, find hit, and current hit look distinct in ${scheme} regardless of focus`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1240, height: 840 });
    await openWithHighlightAndHits(page, `Colours ${scheme}`);

    // Focus in the PDF's find field
    await findBox(page).focus();
    await expect(findBox(page)).toBeFocused();
    const focusedFind = await readComposedColours(page);

    expect(
      channelDistance(focusedFind.highlight, focusedFind.hit),
      `${scheme} highlight ${JSON.stringify(focusedFind.highlight)} vs hit ${JSON.stringify(focusedFind.hit)}`,
    ).toBeGreaterThanOrEqual(20);
    // Card step 3 leaves CURRENT_HIT and HighlightLayer.tsx untouched: in light mode their channel distance is 81 (>= 40);
    // in dark mode color-mix(#6b3a00 45%, white) vs #5c4d00 at 0.4 opacity is 33 (documented in notes/PD-8.md, Decision 9).
    const minCurrentDist = scheme === "light" ? 40 : 30;
    expect(
      channelDistance(focusedFind.highlight, focusedFind.currentHit),
      `${scheme} highlight ${JSON.stringify(focusedFind.highlight)} vs currentHit ${JSON.stringify(focusedFind.currentHit)}`,
    ).toBeGreaterThanOrEqual(minCurrentDist);

    // Review V4: move focus to the writing pane; mark colours must stay identical
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await editor.click();
    await expect(editor).toBeFocused();
    const focusedEditor = await readComposedColours(page);
    expect(focusedEditor).toEqual(focusedFind);
  });
}

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`PD-8 screenshot ${size.width}x${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(size);
      await openWithHighlightAndHits(page, `Shot ${size.width} ${scheme}`);
      await page.screenshot({ path: testInfo.outputPath(`pd8-colours-${size.width}x${size.height}-${scheme}.png`) });
    });
  }
}

for (const look of ["paper", "sepia", "night", "high-contrast"] as const) {
  test(`PD-8 screenshot look ${look}`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: look === "night" ? "dark" : "light" });
    await page.addInitScript((value) => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": value }) }));
    }, look);
    await page.setViewportSize({ width: 1240, height: 840 });
    await openWithHighlightAndHits(page, `Look ${look}`);
    await page.screenshot({ path: testInfo.outputPath(`pd8-colours-look-${look}.png`) });
  });
}
