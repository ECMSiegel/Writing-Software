import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { findBox, projectWithPdf, region, toolbar } from "./helpers/pdf";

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
    // A current hit sits 81 from a saved highlight in light mode and 33 in dark, hence 40 and 30.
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
