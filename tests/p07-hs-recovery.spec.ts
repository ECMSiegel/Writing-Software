import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey } from "./helpers/tab";
import { create } from "./pages-helpers";

// HS-6: in Recovery history "Restore this" and the date it restores are on screen together at both ends of the
// slider; the panel's heading and tabs stay where they were; an open version stays open when the tab changes.

// 60 paragraphs and three saves (each save makes one automatic state).
async function sixtyParagraphsThreeSaves(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  for (const n of [20, 40, 60]) {
    await editor.fill(Array.from({ length: n }, (_, i) => `Paragraph ${i + 1} of the long draft, written for the recovery panel.`).join("\n"));
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  }
}

async function makeSnapshot(page: Page, name: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const openPanel = async (page: Page) => {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
};

const openHistory = async (page: Page) => {
  await openPanel(page);
  await page.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
  await expect(page.getByRole("slider", { name: "Slide through your automatic saves" })).toBeVisible();
};

type Box = { x: number; y: number; width: number; height: number };
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5 && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;

// After the list has scrolled: walk 1 px at a time from the help line's bottom down one stack gap of .versions (the gap
// rows used to show through), less the keyboard focus ring's reach (--focus-offset + the 2 px ring), which stays
// uncovered so the ring of the control under the gap is whole; at an x inside a row's text. Every hit must be the
// sticky top group or the panel itself, never a list row. Returns the hits that are wrong (empty when the gap is covered).
async function rowsInGap(page: Page) {
  return page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>(".versions")!;
    const help = aside.querySelector(".versions-top .panel-help")!.getBoundingClientRect();
    const ringReach = parseFloat(getComputedStyle(aside).getPropertyValue("--focus-offset")) + 2;
    const gap = parseFloat(getComputedStyle(aside).rowGap) - ringReach;
    const text = aside.querySelector(".version-item strong")!.getBoundingClientRect();
    const x = text.left + 4;
    const bad: string[] = [];
    for (let y = Math.ceil(help.bottom); y < help.bottom + gap; y++) {
      const hit = document.elementFromPoint(x, y);
      const ok = hit === aside || hit === aside.querySelector(".versions-top");
      if (!ok) bad.push(`y=${y} (help bottom ${help.bottom.toFixed(1)}, gap ${gap}): ${hit?.closest(".version-item") ? "row " + hit.closest(".version-item")!.textContent : hit?.className}`);
    }
    return bad;
  });
}

for (const [width, height] of [[1440, 900], [850, 600]] as const) {
  test(`HS-6 (a): slider to either end keeps the heading put and Restore this with its date on screen at ${width} x ${height}`, async ({ page }) => {
    await create(page, "Recovery view");
    await sixtyParagraphsThreeSaves(page);
    await page.setViewportSize({ width, height });
    await openHistory(page);
    const aside = page.locator(".versions");
    const title = aside.locator(".panel-title");
    const slider = page.getByRole("slider", { name: "Slide through your automatic saves" });
    const restore = aside.getByRole("button", { name: "Restore this", exact: true });
    const when = aside.locator(".time-slider-when");
    const asideTop = async () => (await aside.boundingBox())!.y;
    const titleOffset = async () => (await title.boundingBox())!.y - (await asideTop());
    await expect(aside.locator(".time-slider-preview")).not.toContainText("Loading");
    const before = await titleOffset();
    const state = async () => [await slider.getAttribute("aria-valuenow"), await when.innerText()];
    const seen: Record<string, unknown> = {};
    await slider.focus();
    for (const key of ["End", "Home", "End", "Home"]) {
      await slider.press(key);
      await expect(aside.locator(".time-slider-preview")).not.toContainText("Loading");
      expect(await aside.evaluate((el) => el.scrollTop), `the panel has not scrolled after ${key}`).toBe(0);
      expect(await titleOffset(), `the heading has not moved after ${key}`).toBeCloseTo(before, 0);
      const a = (await aside.boundingBox())!;
      const r = (await restore.boundingBox())!;
      const w = (await when.boundingBox())!;
      expect(inside(r, a), `Restore this is inside the panel after ${key}`).toBe(true);
      expect(inside(w, a), `the date is inside the panel after ${key}`).toBe(true);
      expect(r.y + r.height, "and inside the window").toBeLessThanOrEqual(height);
      const s = await state();
      if (seen[key]) expect(s).toEqual(seen[key]); // there and back: the same state both times
      seen[key] = s;
      }
  });
}

test("HS-6 (a2): with 20 snapshots, scrolling the list keeps the heading and tabs, and the open version keeps its name and date", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Twenty snapshots");
  for (let i = 0; i < 20; i++) await makeSnapshot(page, `Keep ${String(i + 1).padStart(2, "0")}`);
  await openPanel(page);
  const aside = page.locator(".versions");
  await expect(aside.locator(".version-item")).toHaveCount(20);
  await aside.locator(".version-item").first().click();
  const pages = page.locator(".version-pages");
  await expect(pages).toBeVisible();
  const bar = pages.locator(".version-pages-bar");
  const barText = (await bar.innerText()).replace(/\s+/g, " ");
  const title = aside.locator(".panel-title");
  const tabs = aside.locator(".version-tabs");
  const top = (await title.boundingBox())!.y;
  // At rest, the keyboard focus ring of Take snapshot (just under the gap) is not hidden by the stuck group's cover:
  // the point on the ring's top line hits the panel, not .versions-top.
  await aside.getByRole("button", { name: "Recovery history" }).focus();
  await page.keyboard.press(tabKey(page));
  const take = aside.getByRole("button", { name: "Take snapshot" });
  await expect(take).toBeFocused();
  const ringTopHit = await take.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const y = r.top - parseFloat(cs.outlineOffset) - parseFloat(cs.outlineWidth) + 0.5;
    const hit = document.elementFromPoint(r.left + r.width / 2, y);
    return `${cs.outlineWidth} ring at y=${y}: ${hit === el.closest(".versions")!.querySelector(".versions-top") ? "under .versions-top" : "clear"}`;
  });
  expect(ringTopHit, "the focus ring's top line is not under the stuck group").toMatch(/^2px ring .*: clear$/);
  await aside.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  expect((await aside.evaluate((el) => el.scrollTop)), "the list really scrolled").toBeGreaterThan(0);
  const a = (await aside.boundingBox())!;
  expect(inside((await title.boundingBox())!, a), "heading in view").toBe(true);
  expect(inside((await tabs.boundingBox())!, a), "tabs in view").toBe(true);
  expect((await title.boundingBox())!.y).toBeCloseTo(top, 0);
  expect((await bar.innerText()).replace(/\s+/g, " ")).toBe(barText);
  await expect(pages.getByRole("button", { name: /Restore this version/ })).toBeVisible();
  expect(await rowsInGap(page), "no list row shows in the gap under the tab help").toEqual([]);
  await aside.evaluate((el) => { el.scrollTop = 0; });
  expect((await title.boundingBox())!.y).toBeCloseTo(top, 0);
});

test("HS-6 (b): an open snapshot stays open while the tab changes to Recovery history and back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Tab keeps version");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Some words to keep");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await makeSnapshot(page, "Keep words");
  await openPanel(page);
  const aside = page.locator(".versions");
  await aside.locator(".version-item").first().click();
  const pages = page.locator(".version-pages");
  await expect(pages).toBeVisible();
  await aside.getByRole("button", { name: "Recovery history" }).click();
  await expect(aside.getByRole("button", { name: "Recovery history" })).toHaveClass(/selected/);
  await expect(pages).toBeVisible();
  await aside.getByRole("button", { name: "Snapshots", exact: true }).click();
  await expect(aside.getByRole("button", { name: "Snapshots", exact: true })).toHaveClass(/selected/);
  await expect(pages).toBeVisible();
});

for (const [width, height] of [[850, 600]] as const) {
  test(`HS-6 shots: 20 snapshots, one open, the list scrolled to its end, ${width} x ${height}`, async ({ page }, testInfo) => {
    await create(page, "Twenty shots");
    for (let i = 0; i < 20; i++) await makeSnapshot(page, `Keep ${String(i + 1).padStart(2, "0")}`);
    await page.setViewportSize({ width, height });
    await openPanel(page);
    const aside = page.locator(".versions");
    await expect(aside.locator(".version-item")).toHaveCount(20);
    await aside.locator(".version-item").first().click();
    await expect(page.locator(".version-pages")).toBeVisible();
    await aside.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => aside.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await page.mouse.move(width / 2, height / 2);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`hs6-snapshots-scrolled-${width}x${height}-${scheme}.png`) });
      expect(await rowsInGap(page), `no list row shows in the gap under the tab help (${scheme})`).toEqual([]);
    }
  });
}
