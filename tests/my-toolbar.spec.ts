import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { setPageView, setZoom } from "./pages-helpers";

test.use({ viewport: { width: 1440, height: 900 } });
const SHOTS = process.env.MY_SHOTS ? "my12-shots" : "";

test("toolbar settings reorder and hide groups, and selection mode formats selected text", async ({ page }) => {
  const editor = await openProjectWithEntry(page, "Toolbar options");

  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  const settings = page.locator(".settings-page");
  await settings.getByRole("tab", { name: "Writing", exact: true }).click();
  const customise = settings.getByRole("region", { name: "Customise toolbar" });
  await expect(customise).toBeVisible();

  const rows = customise.locator("[data-toolbar-setting-group]");
  await expect(customise.getByRole("checkbox", { name: "Show History" })).toBeDisabled();
  await expect(customise.getByRole("checkbox", { name: "Show Comment" })).toBeDisabled();
  const fontRow = rows.filter({ has: page.getByText("Font", { exact: true }) });
  await fontRow.dragTo(rows.first());
  await expect(rows.first()).toHaveAttribute("data-toolbar-setting-group", "font");
  await rows.filter({ has: page.getByText("Marks", { exact: true }) }).getByRole("checkbox").uncheck();
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Toolbar mode" }).click();
  await page.getByRole("option", { name: "Selection bar", exact: true }).click();
  await page.reload();
  await expect(page.locator(".format-bar")).toHaveCount(0);
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await expect(page.getByRole("region", { name: "Customise toolbar" }).locator("[data-toolbar-setting-group]").first())
    .toHaveAttribute("data-toolbar-setting-group", "font");
  await page.locator(".sidebar .entry-main").first().click();

  // A hidden group's action remains available through the command palette.
  await editor.click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await palette.getByRole("combobox", { name: "Search commands" }).fill("Bold");
  await palette.getByRole("option", { name: /^Bold/ }).click();
  await expect(palette).toHaveCount(0);

  await page.keyboard.press("Escape");
  await expect(page.locator(".format-bar")).toHaveCount(0);
  await editor.selectText("opening paragraph");
  const selectionBar = page.getByRole("toolbar", { name: "Selection formatting" });
  await expect(selectionBar).toBeVisible();
  await selectionBar.getByRole("button", { name: "Bold" }).click();
  await expect(editor.locator("strong")).toContainText("opening paragraph");
});

test("the More menu closes after a row action", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await openProjectWithEntry(page, "More menu close");
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  await more.click();
  const menu = page.getByRole("dialog", { name: "More formatting" });
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: "Bold" }).click();
  await expect(menu).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`toolbar controls fit the ${scheme} appearance`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ "toolbar.mode": "selection" }));
    });
    const editor = await openProjectWithEntry(page, `Toolbar ${scheme}`);
    await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
    await page.getByRole("tab", { name: "Writing", exact: true }).click();
    const customise = page.getByRole("region", { name: "Customise toolbar" });
    await expect(customise).toBeVisible();
    // Bring the newest rows (Text colour, Alignment) into view for the picture.
    await customise.getByText("Alignment", { exact: true }).scrollIntoViewIfNeeded();
    await expect(customise.getByText("Text colour", { exact: true })).toBeInViewport();
    if (SHOTS) await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/customise-${scheme}.png`) });
    await page.locator(".sidebar .entry-main").first().click();
    await editor.selectText("opening paragraph");
    const selectionBar = page.getByRole("toolbar", { name: "Selection formatting" });
    await expect(selectionBar).toBeVisible();
    await selectionBar.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => {})));
    });
    if (SHOTS) await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/selection-${scheme}.png`) });
  });
}

test("the selection bar follows its selection and hides when it scrolls out of view", async ({ page }) => {
  const editor = await openProjectWithEntry(page, "Selection bar scroll");
  await editor.evaluate((el) => {
    const filler = Array.from({ length: 60 }, (_, i) => `<p>Filler line ${i}.</p>`).join("");
    (el as HTMLElement).insertAdjacentHTML("beforeend", filler);
  });
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.getByRole("button", { name: "Toolbar mode" }).click();
  await page.getByRole("option", { name: "Selection bar", exact: true }).click();
  await page.locator(".sidebar .entry-main").first().click();
  await editor.locator("p").first().selectText();
  const bar = page.getByRole("toolbar", { name: "Selection formatting" });
  await expect(bar).toBeVisible();
  const range = page.locator(".ProseMirror").first();
  const sel = await page.evaluate(() => {
    const r = getSelection()!.getRangeAt(0).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top };
  });
  const box = (await bar.boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - sel.x)).toBeLessThan(6);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 4000; });
  await expect(bar).toHaveCount(0);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 0; });
  await expect(bar).toBeVisible();
  const again = (await bar.boundingBox())!;
  expect(Math.abs(again.y - (sel.y - 52))).toBeLessThan(40);
  void range;
});

// The bar never covers its selection and never leaves the writing area, with the
// selection near the top, in the middle and near the bottom of the visible area.
for (const [view, zoom] of [["page", 100], ["page", 150], ["flow", 100], ["flow", 150]] as const) {
  test(`the selection bar never covers its selection: ${view} view at ${zoom}%`, async ({ page }, testInfo) => {
    const editor = await openProjectWithEntry(page, `Selection bar ${view} ${zoom}`);
    await editor.evaluate((el) => {
      const filler = Array.from({ length: 80 }, (_, i) => `<p>Filler line ${i}.</p>`).join("");
      (el as HTMLElement).insertAdjacentHTML("beforeend", filler);
    });
    await expect(editor.getByText("Filler line 79.")).toBeVisible();
    await setZoom(page, zoom);
    await setPageView(page, view === "page");
    await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
    await page.getByRole("tab", { name: "Writing", exact: true }).click();
    await page.getByRole("button", { name: "Toolbar mode" }).click();
    await page.getByRole("option", { name: "Selection bar", exact: true }).click();
    await page.locator(".sidebar .entry-main").first().click();
    await expect(page.locator(view === "page" ? ".is-paged" : ".is-continuous").first()).toBeVisible();
    // The bar hides while its selection is out of view, so bring the line into view first.
    const line = editor.locator("p", { hasText: /^Filler line 40\.$/ });
    await line.scrollIntoViewIfNeeded();
    await line.selectText();
    const bar = page.getByRole("toolbar", { name: "Selection formatting" });

    for (const where of ["top", "middle", "bottom"] as const) {
      // Scroll so the selected line sits 10 px under the top, in the middle, or 10 px above the bottom.
      await page.locator(".writer-scroll").first().evaluate((scroller, at) => {
        const room = scroller.getBoundingClientRect();
        const sel = getSelection()!.getRangeAt(0).getBoundingClientRect();
        const target =
          at === "top" ? room.top + 10 : at === "middle" ? (room.top + room.bottom - sel.height) / 2 : room.bottom - 10 - sel.height;
        scroller.scrollTop += sel.top - target;
      }, where);
      const measure = () =>
        page.evaluate(() => {
          const scroller = document.querySelector(".writer-scroll")!.getBoundingClientRect();
          const room = {
            left: Math.max(0, scroller.left), top: Math.max(0, scroller.top),
            right: Math.min(innerWidth, scroller.right), bottom: Math.min(innerHeight, scroller.bottom),
          };
          const s = getSelection()!.getRangeAt(0).getBoundingClientRect();
          const b = document.querySelector('[role="toolbar"][aria-label="Selection formatting"]')?.getBoundingClientRect();
          const r = (x: { left: number; top: number; right: number; bottom: number }) =>
            ({ left: Math.round(x.left), top: Math.round(x.top), right: Math.round(x.right), bottom: Math.round(x.bottom) });
          if (!b) return { room: r(room), sel: r(s), bar: null, overlap: false, inside: false };
          const overlap = b.left < s.right && s.left < b.right && b.top < s.bottom && s.top < b.bottom;
          const inside = b.left >= room.left && b.right <= room.right && b.top >= room.top && b.bottom <= room.bottom;
          return { room: r(room), sel: r(s), bar: r(b), overlap, inside };
        });
      // The bar re-places on the scroll event; give it two frames.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      expect((await measure()).bar, `${where}: bar shown`).not.toBeNull();
      await bar.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => {})));
      });
      const m = await measure();
      console.log(`MY12-MEASURE ${view} ${zoom}% ${where}: ${JSON.stringify(m)}`);
      expect(m.bar, `${where}: bar shown`).not.toBeNull();
      expect(m.overlap, `${where}: bar ${JSON.stringify(m.bar)} covers selection ${JSON.stringify(m.sel)}`).toBe(false);
      expect(m.inside, `${where}: bar ${JSON.stringify(m.bar)} outside writing area ${JSON.stringify(m.room)}`).toBe(true);
      if (SHOTS && view === "page" && zoom === 100 && where === "top") {
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/selection-neartop-${scheme}.png`) });
        }
        await page.emulateMedia({ colorScheme: "light" });
      }
    }
  });
}
