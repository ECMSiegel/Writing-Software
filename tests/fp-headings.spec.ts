import { expect, test, type Page } from "@playwright/test";
import { create, setPageView, settle, togglePageView } from "./pages-helpers";

// FP38 (notes 25, 26): the project title and the side-panel headings share one style and one baseline,
// a docked panel uses the sidebar's surface, and floating bottom rows sit where the docked ones do.

const textTop = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const cs = getComputedStyle(el);
    return { top: range.getBoundingClientRect().top, size: cs.fontSize, weight: cs.fontWeight };
  });

const bg = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundColor);

async function openPanel(page: Page, which: "research" | "fragments" | "history") {
  if (which === "history") await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  else await page.locator(".group-title").filter({ hasText: which === "research" ? /^Research$/ : /^Fragments$/ }).click();
}

const PANELS = [
  { which: "research", heading: ".research-aside:not(.fragment-aside) > header > strong", panel: ".research-aside:not(.fragment-aside)" },
  { which: "fragments", heading: ".fragment-aside > header > strong", panel: ".fragment-aside" },
  { which: "history", heading: ".versions .panel-heading h2", panel: ".versions" },
] as const;

for (const scheme of ["dark", "light"] as const) {
  test(`${scheme}: title and panel headings share size, weight and baseline; the panel has the sidebar's surface`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1600, height: 900 });
    await create(page, "Headings project");
    const title = await textTop(page, ".sidebar .project-switch span");
    expect(title.size).toBe("15px");
    expect(title.weight).toBe("600");
    for (const { which, heading, panel } of PANELS) {
      await openPanel(page, which);
      await expect(page.locator(heading)).toBeVisible();
      const h = await textTop(page, heading);
      expect(h.size, `${which} size`).toBe(title.size);
      expect(h.weight, `${which} weight`).toBe(title.weight);
      expect(Math.abs(h.top - title.top), `${which} baseline: title ${title.top}, heading ${h.top}`).toBeLessThanOrEqual(1);
      expect(await bg(page, panel), `${which} surface`).toBe(await bg(page, "aside.sidebar"));
      await page.screenshot({ path: testInfo.outputPath(`${which}-${scheme}.png`) });
    }
  });
}

test("the title has no underline unless it is being edited", async ({ page }) => {
  await create(page, "Title rule");
  const button = page.locator(".sidebar button.project-switch");
  expect(await button.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("0px");
  await button.click();
  const input = page.getByLabel("Project title");
  expect(await input.evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("1px");
});

test("floating: the bottom rows sit at the same y as the docked ones, and the sections scroll between", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    if (sessionStorage.getItem("fp38-float") !== "1") return;
    const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: true }));
  });
  await page.setViewportSize({ width: 1600, height: 900 });
  await create(page, "Float rows");
  for (const name of ["Second", "Third"]) {
    await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).hover();
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await settle(page);
  if ((await page.locator(".is-paged").count()) === 0) await togglePageView(page);
  const ys = () =>
    page.evaluate(() => [...document.querySelectorAll(".sidebar-bottom-groups .group-title")].map((e) => e.getBoundingClientRect().top));
  await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-floating/);
  const docked = await ys();
  await page.evaluate(() => sessionStorage.setItem("fp38-float", "1"));
  await page.reload();
  await togglePageView(page);
  await togglePageView(page);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
  const floating = await ys();
  expect(docked.length).toBe(4);
  expect(floating.length).toBe(4);
  docked.forEach((y, i) => {
    expect(Math.abs(floating[i] - y), `row ${i}: docked ${y}, floating ${floating[i]}`).toBeLessThanOrEqual(1);
  });
});

// FP38 repair 1: the floating bottom rows reach the window bottom, so the footer's text must start clear of them.
for (const scheme of ["light", "dark"] as const) {
  for (const width of [1280, 1600]) {
    test(`floating ${scheme} ${width}: the bottom rows and the footer's text do not overlap`, async ({ page }, testInfo) => {
      await page.addInitScript(() => {
        const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
        localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: true }));
      });
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 900 });
      await create(page, "Float footer");
      await setPageView(page, true);
      await settle(page);
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
      await expect(page.locator(".pane-footer").getByText(/Section page 1 of 1/)).toBeVisible();
      const boxes = await page.evaluate(() => {
        const box = (r: DOMRect) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        const rows = [...document.querySelectorAll(".sidebar-bottom-groups .group-heading")].map((e) => box(e.getBoundingClientRect()));
        const texts = [...document.querySelectorAll(".pane-footer > *")].map((e) => {
          const range = document.createRange();
          range.selectNodeContents(e);
          return { text: e.textContent ?? "", ...box(range.getBoundingClientRect()) };
        });
        return { rows, texts };
      });
      expect(boxes.rows.length).toBe(4);
      expect(boxes.texts.length).toBeGreaterThan(0);
      for (const t of boxes.texts) {
        for (const r of boxes.rows) {
          const hit = t.left < r.right && r.left < t.right && t.top < r.bottom && r.top < t.bottom;
          expect(hit, `footer "${t.text}" ${JSON.stringify(t)} overlaps row ${JSON.stringify(r)}`).toBe(false);
        }
      }
      await page.screenshot({ path: testInfo.outputPath(`float-footer-${scheme}-${width}.png`) });
    });
  }
}
