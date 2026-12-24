import { expect, test, type Locator, type Page } from "@playwright/test";
import { labelledPdf, textPdf } from "../src/research/pdf/testPdfs";
import { tabKey } from "./helpers/tab";

// PV-4: the PDF pane is the new viewer (page boxes and canvases, not an <iframe>).
// Test PDFs are made here with pdf-lib; no file in the repository and none of the owner's PDFs.

const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300];

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

/** A project with one source that has the PDF attached; leaves the source's "Open beside" button ready to press. */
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
const pageBox = (page: Page) => toolbar(page).getByRole("textbox", { name: "Page", exact: true });
const drawnCanvases = (page: Page) =>
  page.locator(".pdf-viewer canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) the pane shows page boxes and a canvas, not an iframe, and the reader runs in a worker", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer basics", "labelled.pdf", await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 3 }]));
  await open.click();
  await expect(region(page, "labelled.pdf")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await expect(page.locator(".pdf-page")).toHaveCount(7);
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-pdf-worker-mode", "worker");
  await expect(page.locator(".textLayer span").first()).toBeAttached();
});

test("(b) the page box shows printed labels and takes one", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer labels", "labelled.pdf", await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 3 }]));
  await open.click();
  await expect(pageBox(page)).toHaveValue("i");
  await pageBox(page).fill("201");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("201 (PDF page 5)");
  await expect(toolbar(page)).toContainText("of 7");
  // An unknown entry puts the current value back.
  await pageBox(page).fill("zz");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("201 (PDF page 5)");
  // A plain number with no such label means that PDF page.
  await pageBox(page).fill("2");
  await pageBox(page).press("Enter");
  await expect(pageBox(page)).toHaveValue("ii");
});

test("(c) Zoom in goes to the next step and Fit width returns", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer zoom", "labelled.pdf", await labelledPdf([{ style: "D", pages: 3 }]));
  await open.click();
  const percent = toolbar(page).locator(".pdf-zoom-percent");
  await expect(percent).toHaveText(/^\d+%$/);
  const fit = Number.parseInt((await percent.textContent()) ?? "0", 10);
  // Opening does not scroll: page 1 keeps the list's padding above it.
  await expect.poll(() => region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBe(0);
  const up = ZOOM_STEPS.find((step) => step > fit) ?? 300;
  await toolbar(page).getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(percent).toHaveText(`${up}%`);
  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).click();
  await expect(percent).toHaveText(`${fit}%`);
  await toolbar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
  const down = [...ZOOM_STEPS].reverse().find((step) => step < fit) ?? 50;
  await expect(percent).toHaveText(`${down}%`);
  await toolbar(page).getByRole("button", { name: "Fit width", exact: true }).click();
  await expect(percent).toHaveText(`${fit}%`);
  expect(await region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBe(0);
});

test("(d) a 300-page PDF keeps at most 9 canvases while scrolling to the end", async ({ page }) => {
  test.setTimeout(150_000);
  const pages = Array.from({ length: 300 }, (_, i) => [`Page ${i + 1} of the long file`]);
  const open = await projectWithPdf(page, "Viewer long", "long.pdf", await textPdf(pages));
  await open.click();
  const scroll = region(page, "long.pdf");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await scroll.focus();
  let most = 0;
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("PageDown");
    most = Math.max(most, await drawnCanvases(page));
  }
  await page.keyboard.press("End");
  await expect(pageBox(page)).toHaveValue("300");
  await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  most = Math.max(most, await drawnCanvases(page));
  expect(most).toBeLessThanOrEqual(9);
  test.info().annotations.push({ type: "most-live-canvases", description: String(most) });
});

test("(e) Tab goes page box, Zoom out, Zoom in, Fit width, the find box, then the scroll area, each with a focus cue", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer keys", "labelled.pdf", await labelledPdf([{ style: "D", pages: 3 }]));
  await open.click();
  await expect(pageBox(page)).toBeVisible();
  await pageBox(page).focus();
  const seen = async () =>
    page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      // A text box shows focus through the shared input rule: its bottom edge turns the accent colour.
      if (el.tagName === "INPUT") {
        const probe = document.createElement("span");
        probe.style.color = "var(--accent)";
        el.parentElement!.append(probe);
        const accent = getComputedStyle(probe).color;
        probe.remove();
        return { name: el.getAttribute("aria-label") ?? "", ring: style.borderBottomColor === accent && style.borderTopColor !== accent };
      }
      return { name: el.getAttribute("aria-label") ?? el.textContent ?? "", ring: style.outlineStyle !== "none" || style.boxShadow !== "none" };
    });
  const names: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(tabKey(page));
    const now = await seen();
    names.push(now.name);
    expect(now.ring, `${now.name} shows a focus ring`).toBe(true);
  }
  expect(names).toEqual(["Zoom out", "Zoom in", "Fit width", "Brightness", "Find in this PDF", "PDF: labelled.pdf"]);
  // The scroll area scrolls from the keyboard.
  const before = await region(page, "labelled.pdf").evaluate((el) => el.scrollTop);
  await page.keyboard.press("PageDown");
  await expect.poll(() => region(page, "labelled.pdf").evaluate((el) => el.scrollTop)).toBeGreaterThan(before);
});

test("(f) a PDF that is not stored shows the existing message", async ({ page }) => {
  const open = await projectWithPdf(page, "Viewer missing", "gone.pdf", await labelledPdf([{ style: "D", pages: 1 }]));
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("personal-word-browser-assets", 1);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const tx = request.result.transaction("assets", "readwrite");
          tx.objectStore("assets").clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await open.click();
  await expect(page.getByRole("alert").filter({ hasText: "This PDF is not stored in this project." })).toBeVisible();
  await expect(page.locator(".pdf-viewer")).toHaveCount(0);
});

// SHOTS: light and dark, Plain and Color, widths 900, 1280 and 1600; rest, hover, keyboard focus and Reduce Motion.
for (const palette of ["plain", "color"] as const)
  for (const scheme of ["light", "dark"] as const)
    test(`SHOTS ${palette} ${scheme}`, async ({ page }, testInfo) => {
      test.setTimeout(150_000);
      await page.addInitScript((p) => {
        if (p === "color")
          localStorage.setItem(
            "folio.workspace.appearance",
            JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
          );
      }, palette);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
      const open = await projectWithPdf(page, `Viewer shots ${palette} ${scheme}`, "labelled.pdf", await labelledPdf([{ style: "r", pages: 4 }, { style: "D", start: 201, pages: 8 }]));
      await open.click();
      await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
      for (const width of [900, 1280, 1600]) {
        await page.setViewportSize({ width, height: 800 });
        await expect.poll(() => drawnCanvases(page)).toBeGreaterThan(0);
        const bar = toolbar(page);
        const fits = await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
        const box = await bar.boundingBox();
        testInfo.annotations.push({ type: `toolbar-${palette}-${scheme}-${width}`, description: `fits=${fits} width=${box?.width} height=${box?.height}` });
        const name = `${palette}-${scheme}-${width}`;
        await page.screenshot({ path: testInfo.outputPath(`${name}-rest.png`) });
        await bar.getByRole("button", { name: "Zoom in", exact: true }).hover();
        await page.screenshot({ path: testInfo.outputPath(`${name}-hover.png`) });
        await page.mouse.move(0, 0);
        await pageBox(page).focus();
        await page.keyboard.press("Tab");
        await page.screenshot({ path: testInfo.outputPath(`${name}-focus-button.png`) });
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await page.screenshot({ path: testInfo.outputPath(`${name}-focus-region.png`) });
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await bar.getByRole("button", { name: "Zoom in", exact: true }).click();
        await bar.getByRole("button", { name: "Fit width", exact: true }).click();
        await page.screenshot({ path: testInfo.outputPath(`${name}-reduce-motion.png`) });
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
      }
    });
