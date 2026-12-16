import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

// PD-3: at a narrow PDF pane no control of the PDF toolbar is cut off. Each one sits inside the bar, whole or (a text
// button only) cut with a real ellipsis while its accessible name stays whole (PD-D8). Groups may wrap.

const PHRASE = "narrow pane words";

/** Recorded in the test report and printed to the run log. */
function note(entry: { type: string; description: string }) {
  test.info().annotations.push(entry);
  console.log(`${entry.type}: ${entry.description}`);
}

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

/** Set up at 1440 x 900 (the sidebar is out there), open the PDF beside the text, then go to the size asked for. */
async function openBeside(page: Page, width: number, height: number): Promise<Locator> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await create(page, "PDF narrow pane");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Narrow source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Narrow source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "narrow.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([[`Here are the ${PHRASE} for the find count.`]])),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText("narrow.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  const pane = page.locator('.split-pane[aria-label="Right pane"]');
  await expect(pane.getByRole("region", { name: "PDF: narrow.pdf" })).toBeVisible();
  await page.setViewportSize({ width, height });
  // Find a phrase so the count shows.
  const nav = pane.getByRole("navigation", { name: "PDF controls" });
  const field = nav.getByRole("textbox", { name: "Find in this PDF" });
  await field.fill(PHRASE);
  await field.press("Enter");
  await expect(nav.locator(".pdf-find-status")).toHaveText("1 of 1");
  return pane;
}

/** Drag the split divider until the right pane is `target` px wide, or as far as it goes for a target of 0. */
async function dragPaneTo(page: Page, pane: Locator, target: number) {
  for (let pass = 0; pass < 3; pass++) {
    const width = (await pane.boundingBox())!.width;
    const delta = target > 0 ? width - target : 4000;
    if (Math.abs(delta) <= 1) return;
    const divider = (await page.locator(".split-divider").boundingBox())!;
    const x = divider.x + divider.width / 2;
    const y = divider.y + divider.height / 2;
    const end = Math.min(Math.max(x + delta, 1), page.viewportSize()!.width - 1);
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let step = 1; step <= 12; step++) await page.mouse.move(x + ((end - x) * step) / 12, y);
    await page.mouse.up();
    if (target === 0) return;
  }
}

type Control = { kind: string; text: string; name: string; right: number; cut: boolean; ellipsis: boolean };

async function controls(nav: Locator): Promise<{ navRight: number; items: Control[] }> {
  return nav.evaluate((el) => {
    const navRight = el.getBoundingClientRect().right;
    const items = [...el.querySelectorAll("button, input, span")]
      .filter((node) => node.tagName !== "SPAN" || /pdf-(page-count|zoom-percent|find-status|notice)/.test(node.className))
      .map((node) => {
        const style = getComputedStyle(node);
        const text = (node.textContent ?? "").trim();
        return {
          kind: node.tagName === "SPAN" ? `span.${node.className.split(" ")[0]}` : node.tagName.toLowerCase(),
          text,
          name: node.getAttribute("aria-label") ?? text,
          right: node.getBoundingClientRect().right,
          cut: node.scrollWidth > node.clientWidth,
          ellipsis: style.textOverflow === "ellipsis",
        };
      });
    return { navRight, items };
  });
}

async function checkWhole(page: Page, pane: Locator, label: string) {
  const nav = pane.getByRole("navigation", { name: "PDF controls" });
  const paneBox = (await pane.boundingBox())!;
  const { navRight, items } = await controls(nav);
  note({ type: `${label}: pane`, description: `${paneBox.width}px wide; window ${page.viewportSize()!.width}x${page.viewportSize()!.height}` });
  note({ type: `${label}: controls`, description: JSON.stringify(items) });
  expect.soft(navRight, `${label}: the bar's right edge ${navRight} inside the pane's ${paneBox.x + paneBox.width}`).toBeLessThanOrEqual(paneBox.x + paneBox.width + 0.5);
  for (const item of items) {
    const what = `${label}: ${item.kind} "${item.name}"`;
    expect.soft(item.right, `${what} right edge ${item.right} against the bar's ${navRight}`).toBeLessThanOrEqual(navRight + 0.5);
    if (item.kind === "button") {
      // Whole, or cut with a real ellipsis and still named in full.
      if (item.cut) {
        expect.soft(item.ellipsis, `${what} is cut without an ellipsis`).toBe(true);
        expect.soft(item.name, `${what}: its name is its whole label`).toBe(item.text || item.name);
      }
      expect.soft(item.name, `${what} has a name`).not.toBe("");
    }
  }
  expect(items.some((item) => item.kind === "button" && item.name === "Remove highlight"), `${label}: Remove highlight is in the bar`).toBe(true);
}

test("(a) at an 862 x 682 window, every PDF control is inside the bar", async ({ page }) => {
  const pane = await openBeside(page, 862, 682);
  await checkWhole(page, pane, "(a) 862x682");
});

test("(b) at a 295 px PDF pane (window 1180 x 800), every PDF control is inside the bar", async ({ page }) => {
  const pane = await openBeside(page, 1180, 800);
  await dragPaneTo(page, pane, 295);
  const width = (await pane.boundingBox())!.width;
  note({ type: "(b) pane after the drag", description: `${width}px` });
  expect(Math.abs(width - 295), `the pane measures ${width}px`).toBeLessThanOrEqual(1);
  await checkWhole(page, pane, "(b) 295px");
});

test("(c) at the pane's smallest share, every PDF control is inside the bar", async ({ page }) => {
  const pane = await openBeside(page, 1180, 800);
  await dragPaneTo(page, pane, 0);
  await checkWhole(page, pane, "(c) smallest share");
});

for (const scheme of ["light", "dark"] as const) {
  test(`PD-3 screenshots, ${scheme}: 862 x 682, the 295 px pane, 1240 x 840 and 2560 x 1415`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    let pane = await openBeside(page, 862, 682);
    await page.screenshot({ path: testInfo.outputPath(`pd3-862x682-${scheme}.png`) });
    pane = await openBeside(page, 1180, 800);
    await dragPaneTo(page, pane, 295);
    await page.screenshot({ path: testInfo.outputPath(`pd3-pane295-1180x800-${scheme}.png`) });
    for (const [w, h] of [[1240, 840], [2560, 1415]] as const) {
      await openBeside(page, w, h);
      await page.screenshot({ path: testInfo.outputPath(`pd3-${w}x${h}-${scheme}.png`) });
    }
    await expect(pane.getByRole("navigation", { name: "PDF controls" })).toBeVisible();
  });
}
