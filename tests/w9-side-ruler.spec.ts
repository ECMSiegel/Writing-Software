import { expect, test, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setPageView, setZoom } from "./pages-helpers";
import { closeDocumentSetup, openDocumentSetup, setRulerBox, setupRow } from "./helpers/documentSetup";

// W9 C5: a vertical ruler left of each page in page view.

/** Switches the top Ruler and the Side ruler together (OF3 made them two toggles). */
async function setRuler(page: Page, on: boolean) {
  await setRulerBox(page, "rulerTop", on);
  await setRulerBox(page, "rulerSide", on);
}

const margin = (page: Page, side: "top" | "right" | "bottom" | "left" = "top") =>
  page.locator(".editor-paper").evaluate((el, s) => parseFloat(getComputedStyle(el).getPropertyValue(`--page-margin-${s}`)), side);

/** Screen-px geometry of every side ruler against its page sheet. */
function measure(page: Page) {
  return page.evaluate(() => {
    const sheets = Array.from(document.querySelectorAll<HTMLElement>(".page-sheet"));
    const rulers = Array.from(document.querySelectorAll<HTMLElement>(".side-ruler"));
    const paper = document.querySelector<HTMLElement>(".editor-paper")!.getBoundingClientRect();
    const scale = paper.width / parseFloat(getComputedStyle(document.querySelector(".editor-paper")!).getPropertyValue("--page-width"));
    return {
      scale,
      sheets: sheets.map((s) => s.getBoundingClientRect()).map((r) => ({ top: r.top, height: r.height, left: r.left })),
      rulers: rulers.map((el) => {
        const r = el.getBoundingClientRect();
        const band = (cls: string) => el.querySelector<HTMLElement>(cls)?.getBoundingClientRect().height ?? -1;
        const ticks = Array.from(el.querySelectorAll<HTMLElement>(".side-ruler-tick")).map((t) => t.getBoundingClientRect().top);
        return { top: r.top, height: r.height, right: r.right, left: r.left, top_band: band(".side-ruler-band--top"), bottom_band: band(".side-ruler-band--bottom"), ticks };
      }),
    };
  });
}

test.use({ viewport: { width: 1440, height: 900 } });

test("side ruler: one per page, shaded margins, drag and keys change the margin", async ({ page }) => {
  await create(page, "Margin strips");
  await setPageView(page, true);
  await seedBlocks(page, dense(40));
  await setRuler(page, true);
  await expect(page.locator(".page-sheet").nth(1)).toBeAttached();

  const sheetCount = await page.locator(".page-sheet").count();
  expect(sheetCount).toBeGreaterThanOrEqual(2);
  await expect(page.locator(".side-ruler")).toHaveCount(sheetCount);

  const m = await measure(page);
  const m0 = await margin(page);
  expect(m0).toBe(96);
  m.rulers.forEach((r, i) => {
    const s = m.sheets[i];
    expect(Math.abs(r.top - s.top), `ruler ${i} top`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.height - s.height), `ruler ${i} height`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.right - s.left), `ruler ${i} right edge on paper left edge`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.top_band - m0 * m.scale), `ruler ${i} top band`).toBeLessThanOrEqual(1);
    expect(Math.abs(r.bottom_band - m0 * m.scale), `ruler ${i} bottom band`).toBeLessThanOrEqual(1);
  });
  // Each page has its inch numbers once it is on screen.
  for (let i = 0; i < sheetCount; i++) {
    const ruler = page.locator(".side-ruler").nth(i);
    await ruler.scrollIntoViewIfNeeded();
    await expect(ruler.locator(".is-inch:not(:empty)"), `ruler ${i} numbers`).toHaveText(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  }
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 0; });

  const topMarker = page.getByRole("slider", { name: "Adjust top page margin" }).first();
  const bottomMarker = page.getByRole("slider", { name: "Adjust bottom page margin" }).first();
  const leftMarker = page.getByRole("slider", { name: "Adjust left page margin" });
  await expect(topMarker).toHaveAttribute("aria-valuenow", "96");

  // Unlinked, a marker moves only its own side.
  await openDocumentSetup(page, "paper");
  await setupRow(page, "marginsLinked").getByRole("checkbox").uncheck();
  await closeDocumentSetup(page);

  // The page has to have slid back to its place before the pointer aims at the marker.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  // The top margin marker changes only the top margin.
  const box = (await topMarker.boundingBox())!;
  const scale = (await measure(page)).scale;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 48 * scale, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => margin(page, "top")).toBe(144);
  await expect(topMarker).toHaveAttribute("aria-valuenow", "144");
  await expect(leftMarker).toHaveAttribute("aria-valuenow", "96");
  const m2 = await measure(page);
  expect(Math.abs(m2.rulers[0].top_band - 144 * m2.scale)).toBeLessThanOrEqual(1);
  expect(Math.abs(m2.rulers[0].bottom_band - 96 * m2.scale)).toBeLessThanOrEqual(1);

  // The bottom marker changes only the bottom margin (clamped at 192).
  await bottomMarker.scrollIntoViewIfNeeded();
  const bbox = (await bottomMarker.boundingBox())!;
  await page.mouse.move(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
  await page.mouse.down();
  await page.mouse.move(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2 - 400 * scale, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => margin(page, "bottom")).toBe(192);

  // Keys on the markers.
  await topMarker.focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => margin(page, "top")).toBe(138);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => margin(page, "top")).toBe(144);
  await bottomMarker.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => margin(page, "bottom")).toBe(186);
  await page.keyboard.press("Home");
  await expect.poll(() => margin(page, "bottom")).toBe(48);
});

test("side ruler: absent with Ruler off, in continuous view and in focus mode", async ({ page }) => {
  await create(page, "Side ruler hidden");
  await setPageView(page, true);
  await setRuler(page, true);
  await expect(page.locator(".side-ruler").first()).toBeVisible();
  await setRuler(page, false);
  await expect(page.locator(".side-ruler")).toHaveCount(0);
  await setRuler(page, true);
  await setPageView(page, false);
  await expect(page.locator(".side-ruler")).toHaveCount(0);
  await setPageView(page, true);
  await expect(page.locator(".side-ruler").first()).toBeVisible();
  let focus = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await focus.count())) {
    await page.getByRole("button", { name: "More formatting" }).click();
    focus = page.getByRole("button", { name: "Focus mode", exact: true });
  }
  await focus.click();
  await expect(page.locator(".side-ruler")).toHaveCount(0);
});

test("side ruler: ticks line up with the page at 150 percent", async ({ page }) => {
  await create(page, "Side ruler zoom");
  await setPageView(page, true);
  await setZoom(page, 150);
  await setRuler(page, true);
  const m = await measure(page);
  const r = m.rulers[0];
  const s = m.sheets[0];
  expect(Math.abs(r.top - s.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.height - s.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(r.right - s.left)).toBeLessThanOrEqual(1);
  // 96 page px between inch ticks, scaled.
  const inch = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".side-ruler")[0].querySelectorAll<HTMLElement>(".side-ruler-tick.is-inch")).map((t) => t.getBoundingClientRect().top),
  );
  expect(Math.abs(inch[2] - inch[1] - 96 * m.scale)).toBeLessThanOrEqual(1);
  expect(Math.abs(inch[1] - s.top - 96 * m.scale)).toBeLessThanOrEqual(1.5);
});

test("side ruler: hidden while the sidebar floats", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 270, pinned: true, hover: true, floating: true }));
  });
  await create(page, "Side ruler floating");
  await setPageView(page, true);
  await setRuler(page, true);
  await expect(page.locator(".sidebar-shell.is-floating")).toBeVisible();
  await expect(page.locator(".side-ruler")).not.toHaveCount(0);
  await expect(page.locator(".side-ruler").first()).toBeHidden();
});

test("side ruler: a long section draws its ticks near the view only, and every page keeps its markers", async ({ page }) => {
  await create(page, "Side ruler long");
  await setPageView(page, true);
  await seedBlocks(page, dense(300));
  await setRuler(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThan(20);
  const pages = await page.locator(".page-sheet").count();
  /** The pages on screen, those of them without all their ticks, and what stands in the whole section. */
  const drawn = () => page.evaluate(() => {
    const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    const seen = Array.from(document.querySelectorAll<HTMLElement>(".side-ruler")).filter((el) => {
      const box = el.getBoundingClientRect();
      return box.bottom > view.top && box.top < view.bottom;
    });
    return {
      seen: seen.length > 0,
      bare: seen.filter((el) => el.querySelectorAll(".side-ruler-tick").length !== 88).length,
      ticks: document.querySelectorAll(".side-ruler-tick").length,
      bands: document.querySelectorAll(".side-ruler-band").length,
      markers: document.querySelectorAll(".side-ruler-marker").length,
    };
  });
  for (const at of [0, 1, 0.5, 0.1]) {
    await page.locator(".writer-scroll").evaluate((el, part) => { el.scrollTop = part * el.scrollHeight; }, at);
    // Three windows of 900 px touch four pages at most.
    await expect.poll(async () => { const d = await drawn(); return d.seen && d.bare === 0 && d.ticks <= 4 * 88; }, `ticks after a jump to ${at}`).toBe(true);
    expect(await drawn()).toMatchObject({ bands: pages * 2, markers: pages * 2 });
  }
  // A page far from the view is still worked from the keyboard, and has its ticks once it is on screen.
  const last = page.getByRole("slider", { name: "Adjust top page margin" }).last();
  await last.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => margin(page, "top")).toBe(102);
  await expect(page.locator(".side-ruler").last().locator(".side-ruler-tick")).toHaveCount(88);
});
