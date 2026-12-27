import { test, expect, type Page } from "@playwright/test";
import { createFromProjects } from "./pages-helpers";

// WS-4: one shared tip, OverflowTip, on the project tabs. A tab's name is cut at 220 px; resting the pointer on a cut
// name (500 ms) or reaching it by key shows the whole name in a role="tooltip" box; a name that fits shows none.

const LONG = "A first sentence that runs long enough to be cut. A second sentence follows it.";
const SHORT = "Short";

const tabName = (page: Page, title: string) =>
  page.locator(".project-tabs .project-tab > button:first-child").filter({ hasText: title });
const tip = (page: Page) => page.getByRole("tooltip");

/** The long and the short project, in that order, back on the Projects page. */
async function twoTabs(page: Page) {
  await page.goto("/");
  await createFromProjects(page, LONG);
  await createFromProjects(page, SHORT);
  await expect(tabName(page, LONG)).toBeVisible();
  // The long name really is cut (the premise of every case).
  expect(await tabName(page, LONG).evaluate((el) => el.scrollWidth > el.clientWidth + 1)).toBe(true);
}

/** Focus the control just before `title`'s name without scrolling, then press Tab: the name gets keyboard focus. */
async function tabTo(page: Page, title: string) {
  await tabName(page, title).evaluate((el) => {
    const tab = el.closest(".project-tab")!;
    const before = (tab.previousElementSibling?.querySelector("button:last-child") ??
      document.querySelector(".tabs-library")) as HTMLElement;
    const nav = document.querySelector("nav.project-tabs") as HTMLElement;
    const left = nav.scrollLeft;
    before.focus({ preventScroll: true });
    nav.scrollLeft = left;
  });
  await page.keyboard.press("Tab");
  await expect(tabName(page, title)).toBeFocused();
}

/** Opens filler projects, then the long one last, until the strip scrolls by more than the long tab's width. */
async function fillStrip(page: Page) {
  await page.goto("/");
  const scrolls = () =>
    page.locator("nav.project-tabs").evaluate((nav) => nav.scrollWidth > nav.clientWidth + 260);
  for (let i = 1; i <= 40 && !(await scrolls()); i++) await createFromProjects(page, `Filler project ${String(i).padStart(2, "0")}`);
  await createFromProjects(page, LONG);
  expect(
    await page.locator("nav.project-tabs").evaluate((nav) => nav.scrollWidth > nav.clientWidth),
    "the tab strip scrolls",
  ).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
});

test("(b) reaching the cut name by Tab shows it at once and describes the button, keeping its own ids", async ({ page }) => {
  await twoTabs(page);
  await tabName(page, LONG).evaluate((el) => el.setAttribute("aria-describedby", "extra-id"));
  await tabTo(page, LONG);
  await expect(tip(page)).toHaveText(LONG, { timeout: 300 });
  const id = await tip(page).getAttribute("id");
  expect(id).toBeTruthy();
  const described = (await tabName(page, LONG).getAttribute("aria-describedby"))!.split(" ");
  expect(described).toContain("extra-id");
  expect(described).toContain(id!);
  await page.keyboard.press("Tab");
  await expect(tip(page)).toHaveCount(0);
  expect(await tabName(page, LONG).getAttribute("aria-describedby")).toBe("extra-id");
});

test("(c) the tip is at most --tip-width wide, wraps, lies inside the window and is drawn on top", async ({ page }) => {
  await twoTabs(page);
  await tabTo(page, LONG);
  await expect(tip(page)).toBeVisible();
  const box = await tip(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const width = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--tip-width"));
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size;
    // The tip lets the pointer through (pointer-events: none), which elementFromPoint honours: lift that for the
    // one reading, so the check is about what is painted on top.
    (el as HTMLElement).style.pointerEvents = "auto";
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    (el as HTMLElement).style.pointerEvents = "";
    return {
      width: r.width, max: width, lines,
      inside: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
      onTop: top === el || el.contains(top),
    };
  });
  expect(box.max).toBe(320);
  expect(box.width).toBeLessThanOrEqual(box.max + 0.5);
  expect(box.lines).toBeGreaterThan(1);
  expect(box.inside).toBe(true);
  expect(box.onTop).toBe(true);
});

test("(d) blur, pointer leave and scroll hide it", async ({ page }) => {
  await twoTabs(page);
  // Blur.
  await tabTo(page, LONG);
  await expect(tip(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(tip(page)).toHaveCount(0);
  // Pointer leave.
  await tabName(page, LONG).hover();
  await expect(tip(page)).toBeVisible();
  await page.mouse.move(600, 500);
  await expect(tip(page)).toHaveCount(0);
  // A scroll hides a tip shown by the pointer.
  await tabName(page, LONG).hover();
  await expect(tip(page)).toBeVisible();
  await page.evaluate(() => document.querySelector("nav.project-tabs")!.dispatchEvent(new Event("scroll")));
  await expect(tip(page)).toHaveCount(0);
});

test("(e) a short name shows no tip, by pointer or by Tab", async ({ page }) => {
  await twoTabs(page);
  await tabName(page, SHORT).hover();
  await page.waitForTimeout(800);
  await expect(tip(page)).toHaveCount(0);
  await page.mouse.move(600, 500);
  await tabTo(page, SHORT);
  await page.waitForTimeout(300);
  await expect(tip(page)).toHaveCount(0);
});

test("(f) at 862 x 682 with the tab at the right edge the tip still lies inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 862, height: 682 });
  await fillStrip(page);
  await page.locator("nav.project-tabs").evaluate((nav) => { nav.scrollLeft = nav.scrollWidth; });
  const at = await tabName(page, LONG).evaluate((el) => el.getBoundingClientRect().left);
  // Start-aligned, a 320 px tip would run past the right edge here: the clamp is what keeps it in.
  expect(at + 320).toBeGreaterThan(862);
  await tabName(page, LONG).hover();
  await expect(tip(page)).toBeVisible();
  const r = await tip(page).evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };
  });
  expect(r.left).toBeGreaterThanOrEqual(0);
  expect(r.right).toBeLessThanOrEqual(862);
  expect(r.top).toBeGreaterThanOrEqual(0);
  expect(r.bottom).toBeLessThanOrEqual(682);
});

test("(g) Tab to a cut name scrolled out of the strip: the tip shows once the strip brings it in, and stays", async ({ page }) => {
  test.setTimeout(180_000);
  await fillStrip(page);
  await page.locator("nav.project-tabs").evaluate((nav) => { nav.scrollLeft = 0; });
  const hidden = await tabName(page, LONG).evaluate((el) => {
    const nav = document.querySelector("nav.project-tabs")!.getBoundingClientRect();
    return el.getBoundingClientRect().left >= nav.right;
  });
  expect(hidden, "the long tab starts out of view").toBe(true);
  await tabTo(page, LONG);
  await expect(tip(page)).toHaveText(LONG);
  await page.waitForTimeout(700);
  await expect(tip(page)).toBeVisible();
  const inView = await tip(page).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.left >= 0 && r.right <= window.innerWidth;
  });
  expect(inView).toBe(true);
});
