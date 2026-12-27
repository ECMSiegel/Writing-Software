import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// 60 distinct non-stopword words arranged into three sentences of differing lengths.
const WORDS = [
  "amber", "basalt", "cedar", "delta", "ember", "falcon", "garnet", "harbor", "indigo", "jasper",
  "kelp", "lantern", "marble", "nectar", "obsidian", "pebble", "quartz", "raven", "saffron", "thistle",
  "umber", "velvet", "walnut", "xenon", "yarrow", "zephyr", "acorn", "birch", "coral", "drift",
  "elm", "fjord", "glacier", "hazel", "ivory", "juniper", "kestrel", "linden", "meadow", "nettle",
  "ochre", "poplar", "quince", "reed", "spruce", "tamarind", "urchin", "verbena", "willow", "yucca",
  "alder", "bramble", "clover", "dahlia", "fennel", "gorse", "heather", "iris", "lichen", "moss",
];
const SAMPLE = `${WORDS.slice(0, 12).join(" ")}. ${WORDS.slice(12, 42).join(" ")}. ${WORDS.slice(42, 60).join(" ")}.`;

async function createWithSample(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill(SAMPLE);
}

async function openProseViews(page: Page, preferBar: boolean) {
  const button = page.getByRole("button", { name: "Prose check", exact: true });
  if (preferBar) {
    if (!(await button.isVisible().catch(() => false))) {
      const toggle = page.getByRole("button", { name: "Toggle sidebar" });
      if (await toggle.isVisible().catch(() => false)) await toggle.click();
    }
    await expect(button).toBeVisible();
  } else if (!(await button.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  }
  await expect(button).toBeVisible();
  await button.click();
  const tabs = page.getByRole("tablist", { name: "Prose check" });
  await expect(tabs).toBeVisible();
  await tabs.getByRole("tab", { name: "Views", exact: true }).click();
  const views = page.getByRole("region", { name: "Language views" });
  await expect(views.locator(".sentence-bar")).toHaveCount(3);
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
  return views;
}

async function headingOrder(page: Page) {
  return page.locator(".language-views div.toolbar-field-title").evaluateAll((els) =>
    els.map((el) => el.textContent?.trim() ?? ""),
  );
}

async function panelFooterGap(page: Page) {
  return page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>(".prose-check-panel")!;
    const panelBox = panel.getBoundingClientRect();
    const more = panel.closest<HTMLElement>(".toolbar-popover.is-more");
    const moreBox = more?.getBoundingClientRect();
    const drawnBottom = more && moreBox
      ? Math.min(panelBox.bottom, moreBox.top + more.clientTop + more.clientHeight)
      : panelBox.bottom;
    const footer = document.querySelector<HTMLElement>(".pane-footer")!.getBoundingClientRect();
    const controlHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--control-height")) || 32;
    return {
      inMore: !!more,
      drawnBottom,
      footerTop: footer.top,
      gap: footer.top - drawnBottom,
      controlHeight,
    };
  });
}

test("TB-8 step 1: at 1280 x 800 on the bar, Sentence lengths is first and panel clears footer by one control height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createWithSample(page, "TB8 1280");
  await openProseViews(page, true);

  const headings = await headingOrder(page);
  expect(headings.slice(0, 3)).toEqual(["Sentence lengths", "Repeated phrases", "Common words"]);

  const gap = await panelFooterGap(page);
  expect(gap.inMore, "opened on the bar").toBe(false);
  expect(gap.gap, `panel bottom ${gap.drawnBottom} vs footer top ${gap.footerTop}`).toBeGreaterThanOrEqual(
    gap.controlHeight,
  );
});

test("TB-8 step 1a: at 850 x 600, Sentence lengths and bars are visible without scrolling, order holds, clear of footer, and survives Checks -> Views", async ({
  page,
}) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await createWithSample(page, "TB8 850");
  const views = await openProseViews(page, false);

  const snapshot = async () =>
    views.evaluate((region) => {
      const titles = [...region.querySelectorAll<HTMLElement>("div.toolbar-field-title")].map((el) =>
        el.textContent?.trim() ?? "",
      );
      const heading = region.querySelector<HTMLElement>("div.toolbar-field-title")!.getBoundingClientRect();
      const strip = region.querySelector<HTMLElement>(".sentence-strip")!.getBoundingClientRect();
      return {
        titles: titles.slice(0, 3),
        scrollTop: region.scrollTop,
        headingTop: heading.top,
        stripBottom: strip.bottom,
      };
    });

  const before = await snapshot();
  expect(before.titles).toEqual(["Sentence lengths", "Repeated phrases", "Common words"]);
  expect(before.scrollTop, "Views panel itself has not scrolled").toBe(0);
  // Without scrolling the Views panel, the heading and whole strip lie inside the Views panel's own visible rectangle.
  const panelBounds = await views.evaluate((region) => {
    const r = region.getBoundingClientRect();
    const h = region.querySelector<HTMLElement>("div.toolbar-field-title")!.getBoundingClientRect();
    const s = region.querySelector<HTMLElement>(".sentence-strip")!.getBoundingClientRect();
    return { regionTop: r.top, regionBottom: r.bottom, headingTop: h.top, stripBottom: s.bottom };
  });
  expect(panelBounds.headingTop).toBeGreaterThanOrEqual(panelBounds.regionTop - 0.5);
  expect(panelBounds.stripBottom).toBeLessThanOrEqual(panelBounds.regionBottom + 0.5);

  // Inside More (TB-2), More itself runs down to window.innerHeight - 8 (over the pane footer, same as TB-7).
  // Assert TB-2's bound inside More (on the bar, step 1 asserts full controlHeight).
  const gap = await panelFooterGap(page);
  if (gap.inMore) {
    expect(gap.drawnBottom, "panel ends inside More, above the window bottom less 8 px").toBeLessThanOrEqual(600 - 8 + 0.5);
  } else {
    expect(gap.gap, `panel bottom ${gap.drawnBottom} vs footer top ${gap.footerTop}`).toBeGreaterThanOrEqual(
      gap.controlHeight,
    );
  }

  // Switch to Checks and back to Views (R6): same order and positions.
  const tabs = page.getByRole("tablist", { name: "Prose check" });
  await tabs.getByRole("tab", { name: "Checks", exact: true }).click();
  await expect(page.getByRole("region", { name: "Prose issues" })).toBeVisible();
  await tabs.getByRole("tab", { name: "Views", exact: true }).click();
  await expect(views.locator(".sentence-bar")).toHaveCount(3);
  const after = await snapshot();
  expect(after.titles).toEqual(before.titles);
  expect(Math.abs(after.headingTop - before.headingTop)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.stripBottom - before.stripBottom)).toBeLessThanOrEqual(1);
});

test("TB-8 step 4: pointer click on Views tab shows no focus ring (TB-g+)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createWithSample(page, "TB8 ring");
  await openProseViews(page, true);

  const viewsTab = page.getByRole("tablist", { name: "Prose check" }).getByRole("tab", { name: "Views", exact: true });
  const pointerState = await viewsTab.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      focusVisible: el.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
    };
  });
  expect(pointerState.focusVisible).toBe(false);
  expect(pointerState.outlineStyle).toBe("none");
});
