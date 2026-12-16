import { expect, test, type Page } from "@playwright/test";

// WS-26 (0.7.0): at 850 x 600 the docked sidebar tucks (WS-1) and is shown as a sliding overlay. WS-19's tests saw
// a section row in that overlay stay "not stable" and then "not visible" for up to 150 s. This spec asks whether the
// overlay really moves while the pointer rests on a row: it reveals the tucked sidebar with the real pointer, rests
// the pointer on a row and samples the row's box every frame for 3 s. It also records the race WS-19's helper had:
// checking for the tuck in the same moment as the resize, before the fit has run.

async function frames(page: Page, n: number) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let left = count;
        const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );
}

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

/** Reveal the tucked sidebar with the real pointer (a click on its edge strip) and wait for the slide to end. */
async function revealByPointer(page: Page) {
  const edge = page.getByRole("button", { name: "Show sidebar" });
  const box = (await edge.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator(".sidebar-shell.is-overlay.is-revealed")).toHaveCount(1);
  await page.locator(".sidebar").evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

/** Rest the pointer on the row, then sample its box every frame for `ms`; the spread of left/top/width and any frame it is hidden. */
async function sampleRow(page: Page, title: string, ms: number) {
  const target = row(page, title);
  const box = (await target.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 5 });
  return target.evaluate(
    (el, duration) =>
      new Promise<{ frames: number; dx: number; dy: number; dw: number; hidden: number; revealedLost: number }>((resolve) => {
        const start = performance.now();
        const first = el.getBoundingClientRect();
        let dx = 0, dy = 0, dw = 0, hidden = 0, revealedLost = 0, count = 0;
        const shell = document.querySelector(".sidebar-shell")!;
        const step = () => {
          const r = el.getBoundingClientRect();
          dx = Math.max(dx, Math.abs(r.left - first.left));
          dy = Math.max(dy, Math.abs(r.top - first.top));
          dw = Math.max(dw, Math.abs(r.width - first.width));
          if (getComputedStyle(el.closest(".sidebar")!).visibility !== "visible") hidden++;
          if (shell.classList.contains("is-overlay") && !shell.classList.contains("is-revealed")) revealedLost++;
          count++;
          if (performance.now() - start < duration) requestAnimationFrame(step);
          else resolve({ frames: count, dx, dy, dw, hidden, revealedLost });
        };
        requestAnimationFrame(step);
      }),
    ms,
  );
}

test.describe.configure({ retries: 0 });

for (const panes of [1, 2] as const) {
  test(`850 x 600, ${panes} writing pane${panes > 1 ? "s" : ""}: a row in the revealed overlay sidebar stays put under a resting pointer`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await createProject(page, `Settles ${panes}`);
    await addSection(page, "Two");
    if (panes === 2) {
      await row(page, "Opening").click();
      await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
    }
    await page.setViewportSize({ width: 850, height: 600 });
    await frames(page, 2); // the resize reaches the fit (ResizeObserver, then React) before anything is checked
    const tucked = (await page.locator(".sidebar-shell.is-overlay").count()) === 1;
    if (tucked) await revealByPointer(page);
    const seen = await sampleRow(page, "Opening", 3000);
    console.log(`${browserName} panes ${panes}: ${JSON.stringify({ tucked, ...seen })}`);
    expect(seen.frames).toBeGreaterThan(30);
    expect(seen.hidden, "the sidebar stays visible").toBe(0);
    expect(seen.revealedLost, "the overlay stays revealed").toBe(0);
    expect(Math.max(seen.dx, seen.dy, seen.dw), "the row's box does not move").toBeLessThanOrEqual(0.5);
    // And a click lands at once (no "not stable").
    await row(page, "Opening").click({ timeout: 5000 });
  });
}

test("diagnosis: the tuck lands a frame after the resize, so a check made at once finds no overlay to reveal", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Settles race");
  await addSection(page, "Two");
  expect(await page.locator(".sidebar-shell.is-overlay").count(), "docked at 1440").toBe(0);
  await page.setViewportSize({ width: 850, height: 600 });
  const atOnce = await page.locator(".sidebar-shell.is-overlay").count();
  await frames(page, 2);
  const after = await page.locator(".sidebar-shell.is-overlay").count();
  console.log(`${browserName} race: overlay right after setViewportSize ${atOnce}, two frames later ${after}`);
  expect(after, "the sidebar is tucked at 850 x 600 once the fit has run").toBe(1);
});
