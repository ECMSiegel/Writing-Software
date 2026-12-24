import { expect, test, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings, openSettings, showTuckedSidebar, openList } from "./helpers/settings";

// WS-8 (investigate, ledger WS-f): in a narrow pane the footer wraps onto a second line and, in 0.6.0, the window's
// bottom edge cut that line ("107 words"). Here the footer is made to wrap and every footer item must be whole inside
// the window and really painted there (not hidden by an ancestor's clip), in Page and Continuous view.

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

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

async function createProject(page: Page, title: string, paged: boolean) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await setPageView(page, paged);
  await editor(page).click();
  await page.keyboard.insertText(Array.from({ length: 107 }, (_, i) => `word${i}`).join(" "));
}

async function addSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Goals on (a daily and a total goal) and every footer item shown, from Settings as a writer would. */
async function longFooter(page: Page) {
  const dialog = await openSettings(page, "Goals");
  await dialog.getByLabel("Daily word goal", { exact: true }).fill("10");
  await dialog.getByLabel("Total word goal", { exact: true }).fill("500");
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "footer.items");
  for (const label of ["Writing goal", "Character count", "Reading time (250 words a minute)", "Words this session"]) {
    const box = dialog.getByLabel(label);
    await box.scrollIntoViewIfNeeded();
    if (!(await box.isChecked())) await box.check();
  }
  await page.keyboard.press("Escape");
  await closeSettings(page);
}

type Seen = {
  window: { width: number; height: number };
  footers: { bottom: number; height: number; lines: number; items: { text: string; left: number; top: number; right: number; bottom: number; painted: boolean }[] }[];
};

/** Every pane footer and its items, in window coordinates, and whether the item's middle is really painted there. */
async function footers(page: Page, label: string): Promise<Seen> {
  await frames(page, 3);
  const seen = await page.evaluate(() => {
    const footers = [...document.querySelectorAll<HTMLElement>(".pane-footer")].map((footer) => {
      const f = footer.getBoundingClientRect();
      const items = [...footer.children].map((child) => {
        const r = child.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          text: (child.textContent ?? "").trim(),
          left: Math.round(r.left * 10) / 10,
          top: Math.round(r.top * 10) / 10,
          right: Math.round(r.right * 10) / 10,
          bottom: Math.round(r.bottom * 10) / 10,
          painted: !!hit && child.contains(hit),
        };
      });
      const tops = new Set(items.map((i) => Math.round(i.top)));
      return { bottom: Math.round(f.bottom * 10) / 10, height: Math.round(f.height * 10) / 10, lines: tops.size, items };
    });
    return { window: { width: window.innerWidth, height: window.innerHeight }, footers };
  });
  console.log(`${label}: ${JSON.stringify(seen)}`);
  return seen;
}

function expectWhole(seen: Seen, panes: number) {
  expect(seen.footers, "one footer per pane").toHaveLength(panes);
  expect(
    seen.footers.some((f) => f.lines >= 2),
    "the scene is real: at least one footer has wrapped onto a second line",
  ).toBe(true);
  for (const f of seen.footers) {
    expect(f.bottom, "the footer's bottom edge is at or above the window's bottom").toBeLessThanOrEqual(seen.window.height + 0.5);
    for (const item of f.items) {
      expect(item.left, `"${item.text}" starts inside the window`).toBeGreaterThanOrEqual(-0.5);
      expect(item.top, `"${item.text}" starts inside the window`).toBeGreaterThanOrEqual(-0.5);
      expect(item.right, `"${item.text}" ends inside the window`).toBeLessThanOrEqual(seen.window.width + 0.5);
      expect(item.bottom, `"${item.text}" ends inside the window`).toBeLessThanOrEqual(seen.window.height + 0.5);
      expect(item.painted, `"${item.text}" is painted where it is laid out (not hidden by a clip)`).toBe(true);
    }
  }
}

for (const paged of [true, false]) {
  const view = paged ? "Page view" : "Continuous view";

  test(`one pane at 850 x 600, sidebar brought back by hand, Research dragged wide: the wrapped footer is whole (${view})`, async ({ page }) => {
    await page.setViewportSize({ width: 850, height: 600 });
    await createProject(page, "Footer wrap one", paged);
    await longFooter(page);
    // Research opens from its heading; the fit tucks the sidebar and narrows the panel.
    await showTuckedSidebar(page);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    const aside = page.locator(".research-aside");
    await expect(aside).toBeVisible();
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
    // Brought back by hand (Pin sidebar in the shown sidebar): the sidebar docks beside the panel.
    await page.getByRole("button", { name: "Pin sidebar", exact: true }).click();
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
    // Research towards 390 by dragging its resizer: it stops where the page is at its smallest (A7).
    const resizer = page.getByRole("separator", { name: "Resize side panel" });
    const r = (await resizer.boundingBox())!;
    const width = (await aside.boundingBox())!.width;
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width / 2 - (390 - width) / 2, r.y + r.height / 2, { steps: 4 });
    await page.mouse.move(r.x + r.width / 2 - (390 - width), r.y + r.height / 2, { steps: 4 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await aside.boundingBox())!.width)).toBeGreaterThanOrEqual(340);
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
    expectWhole(await footers(page, `850x600 one pane ${view}`), 1);
  });

  test(`three panes at 1240 x 840 with goals on: every wrapped footer is whole (${view})`, async ({ page }) => {
    // A third pane is refused below about 1,800 px with the sidebar docked: open it wide, then the window narrows.
    await page.setViewportSize({ width: 1800, height: 900 });
    await createProject(page, "Footer wrap three", paged);
    await addSection(page, "Two");
    await addSection(page, "Three");
    const row = (title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
    await row("Opening").click();
    await row("Two").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await row("Three").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(3);
    await longFooter(page);
    await page.setViewportSize({ width: 1240, height: 840 });
    await expect(page.locator(".split-pane")).toHaveCount(3);
    await expect(page.getByLabel("Writing goals", { exact: true }).first()).toBeVisible();
    expectWhole(await footers(page, `1240x840 three panes ${view}`), 3);
  });
}

// SHOTS (master Decision 8 sizes named by the card: 862 x 682 and 850 x 600), light and dark. Start: one pane, the
// sidebar brought back by hand, Research dragged to 390, goals and every footer item on, Page view. Question: is the
// footer's last line whole above the window's bottom edge?
test("WS-8 shots: the wrapped footer at 862 x 682 and 850 x 600, light and dark", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  for (const [width, height] of [[862, 682], [850, 600]] as const) {
    await page.setViewportSize({ width, height });
    await createProject(page, `Footer wrap shots ${width}`, true);
    await longFooter(page);
    await showTuckedSidebar(page);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    const aside = page.locator(".research-aside");
    await expect(aside).toBeVisible();
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
    await page.getByRole("button", { name: "Pin sidebar", exact: true }).click();
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
    const resizer = page.getByRole("separator", { name: "Resize side panel" });
    const r = (await resizer.boundingBox())!;
    const current = (await aside.boundingBox())!.width;
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await page.mouse.move(r.x + r.width / 2 - (390 - current), r.y + r.height / 2, { steps: 8 });
    await page.mouse.up();
    await page.mouse.move(width / 2, 40);
    await frames(page, 3);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await frames(page, 2);
      await page.screenshot({ path: testInfo.outputPath(`ws8-footer-${width}x${height}-${scheme}.png`) });
    }
    await page.emulateMedia({ colorScheme: "light" });
  }
});
