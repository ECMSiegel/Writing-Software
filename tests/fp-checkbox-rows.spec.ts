import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openList, showTuckedSidebar } from "./helpers/settings";

// FP21: footer items, toolbar groups and Prose check rules share one checkbox row (CheckboxListRow): Settings' tick
// row (J4, J10). The first two lists open from a "Choose..." button, one at a time (J10).

test.use({ viewport: { width: 1280, height: 900 } });

async function openWriting(page: Page) {
  await create(page, "Checkbox rows");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
}

const footer = (page: Page) => page.locator('[data-setting="footer.items"]');
const toolbar = (page: Page) => page.getByRole("region", { name: "Customise toolbar" });
const rules = (page: Page) => page.locator('[data-setting="prose.rules"]');

/** Left edge of each checkbox, left edge of each name's text, and the top of each row's checkbox. */
async function measure(list: Locator) {
  return list.evaluate((el) => {
    const boxes = Array.from(el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    return boxes.map((box) => {
      const label = box.closest("label") as HTMLElement;
      const text = Array.from(label.childNodes).find((n) => n.nodeType === 3 && n.textContent?.trim()) ??
        label.querySelector("span, :scope > *:not(input)")?.firstChild;
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      const r = box.getBoundingClientRect();
      return { box: r.left, name: range.getBoundingClientRect().left, top: r.top };
    });
  });
}

async function order(list: Locator, attr: string) {
  return list.locator(`[${attr}]`).evaluateAll((els, a) => els.map((e) => e.getAttribute(a)), attr);
}

async function dragFrom(page: Page, from: { x: number; y: number }, to: Locator) {
  const t = await to.boundingBox();
  if (!t) throw new Error("target not laid out");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y - 8, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, t.y + 3, { steps: 12 });
  await page.mouse.up();
}

for (const scheme of ["light", "dark"] as const) {
  test(`the checkbox lists' layout: footer, toolbar and Prose rules all tick rows (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const width of [900, 1280, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await openWriting(page);
      const r = await measure(rules(page));
      await openList(page, "footer.items");
      const f = await measure(footer(page).locator(".footer-items"));
      await page.keyboard.press("Escape");
      await openList(page, "toolbar.order");
      const t = await measure(toolbar(page));
      for (const list of [f, t, r]) expect(list.length).toBeGreaterThan(2);
      const boxX = f[0]!.box;
      const nameX = f[0]!.name;
      // The Prose boxes stand on the group's left edge, where the row's name does, one tick row apart.
      const ruleEdge = (await rules(page).locator(".settings-label").boundingBox())!.x;
      for (const [i, row] of r.entries()) {
        expect(Math.abs(row.box - ruleEdge), `rule box x at ${width}`).toBeLessThan(1);
        expect(Math.abs(row.name - r[0]!.name), `rule name x at ${width}`).toBeLessThan(1);
        if (i) expect(Math.abs(row.top - r[i - 1]!.top - 32), `rule pitch at ${width}`).toBeLessThan(1);
      }
      for (const list of [f, t]) {
        for (const [i, row] of list.entries()) {
          expect(Math.abs(row.box - list[0]!.box), `checkbox x at ${width}`).toBeLessThan(1);
          expect(Math.abs(row.name - list[0]!.name), `name x at ${width}`).toBeLessThan(1);
          if (i) expect(Math.abs(row.top - list[i - 1]!.top - 32), `footer and toolbar pitch at ${width}`).toBeLessThan(1);
        }
      }
      // The two lists open at one place in their rows: the control column.
      expect(Math.abs(t[0]!.box - f[0]!.box), `toolbar and footer box x at ${width}`).toBeLessThan(1);
      await page.screenshot({ path: testInfo.outputPath(`lists-${scheme}-${width}.png`) });
    }
  });
}

test("dots show in the footer and toolbar lists, not in Rules", async ({ page }) => {
  await openWriting(page);
  await expect(rules(page).locator("svg:visible")).toHaveCount(0);
  await openList(page, "footer.items");
  await expect(footer(page).locator(".footer-items svg").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await openList(page, "toolbar.order");
  await expect(toolbar(page).locator("svg").first()).toBeVisible();
});

test("a drag from the name, the empty part of the row, or the dots reorders; a click on the name only toggles", async ({ page }) => {
  await openWriting(page);
  await openList(page, "toolbar.order");
  const list = toolbar(page);
  const rows = list.locator("[data-toolbar-setting-group]");
  const spots = ["name", "empty", "dots"] as const;
  for (const spot of spots) {
    const before = await order(list, "data-toolbar-setting-group");
    const row = rows.nth(3);
    await rows.first().scrollIntoViewIfNeeded();
    await row.scrollIntoViewIfNeeded();
    await expect(rows.first()).toBeInViewport();
    const box = (await row.boundingBox())!;
    const y = box.y + box.height / 2;
    const x =
      spot === "dots"
        ? (await row.locator("svg").first().boundingBox())!.x + 8
        : spot === "name"
          ? (await row.locator("label").boundingBox())!.x + 40
          : box.x + box.width - 6;
    await dragFrom(page, { x, y }, rows.first());
    const after = await order(list, "data-toolbar-setting-group");
    expect(after[0], `${spot} drag moved the row to the top`).toBe(before[3]);
  }
  // A click on the name toggles and does not reorder.
  const before = await order(list, "data-toolbar-setting-group");
  const target = rows.nth(2);
  const id = before[2]!;
  const box = list.locator(`[data-toolbar-setting-group="${id}"] input`);
  const was = await box.isChecked();
  const lb = (await target.locator("label").boundingBox())!;
  await page.mouse.click(lb.x + lb.width - 4, lb.y + lb.height / 2);
  expect(await box.isChecked()).toBe(!was);
  expect(await order(list, "data-toolbar-setting-group")).toEqual(before);
  // A press on the checkbox never drags.
  const cb = (await box.boundingBox())!;
  await page.mouse.move(cb.x + 5, cb.y + 5);
  await page.mouse.down();
  await page.mouse.move(cb.x + 5, cb.y - 80, { steps: 8 });
  await page.mouse.up();
  expect(await order(list, "data-toolbar-setting-group")).toEqual(before);
});

test("Alt+Down moves a row in the footer and toolbar lists", async ({ page }) => {
  await openWriting(page);
  await openList(page, "footer.items");
  const f = footer(page);
  const firstFooter = f.locator("[data-footer-item] input").first();
  const before = await order(f, "data-footer-item");
  await firstFooter.focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(async () => (await order(f, "data-footer-item")).slice(0, 2)).toEqual([before[1], before[0]]);
  // The list puts the focus back on the moved row a frame later.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

  await page.keyboard.press("Escape");
  await openList(page, "toolbar.order");
  const t = toolbar(page);
  const tb = await order(t, "data-toolbar-setting-group");
  await t.locator("[data-toolbar-setting-group]").first().focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(async () => (await order(t, "data-toolbar-setting-group")).slice(0, 2)).toEqual([tb[1], tb[0]]);
});
