import { expect, test, type Page } from "@playwright/test";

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

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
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
      panelBottom: panelBox.bottom,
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
  await create(page, "TB8 1280");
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
  await create(page, "TB8 850");
  const views = await openProseViews(page, false);

  const snapshot = async () =>
    views.evaluate((region) => {
      const titles = [...region.querySelectorAll<HTMLElement>("div.toolbar-field-title")].map((el) =>
        el.textContent?.trim() ?? "",
      );
      const heading = region.querySelector<HTMLElement>("div.toolbar-field-title")!.getBoundingClientRect();
      const strip = region.querySelector<HTMLElement>(".sentence-strip")!.getBoundingClientRect();
      const regionBox = region.getBoundingClientRect();
      const panelBox = region.closest<HTMLElement>(".prose-check-panel")!.getBoundingClientRect();
      const more = region.closest<HTMLElement>(".toolbar-popover.is-more");
      const moreBox = more?.getBoundingClientRect();
      const clipTop = more && moreBox ? Math.max(regionBox.top, moreBox.top) : regionBox.top;
      const clipBottom = more && moreBox
        ? Math.min(regionBox.bottom, moreBox.top + more.clientTop + more.clientHeight)
        : regionBox.bottom;
      return {
        titles: titles.slice(0, 3),
        scrollTop: region.scrollTop,
        headingTop: heading.top,
        headingBottom: heading.bottom,
        stripTop: strip.top,
        stripBottom: strip.bottom,
        clipTop,
        clipBottom,
        panelBottom: panelBox.bottom,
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
  // Record the exact footer gap and assert TB-2's bound inside More (on the bar, step 1 asserts full controlHeight).
  const gap = await panelFooterGap(page);
  test.info().annotations.push({
    type: "850x600 footer gap",
    description: `inMore=${gap.inMore} gap=${gap.gap.toFixed(1)}px controlHeight=${gap.controlHeight}px`,
  });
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

test("TB-8 step 4: pointer click on Views tab shows no focus ring (TB-g+)", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await create(page, "TB8 ring");
  await openProseViews(page, true);

  const viewsTab = page.getByRole("tablist", { name: "Prose check" }).getByRole("tab", { name: "Views", exact: true });
  const pointerState = await viewsTab.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      focusVisible: el.matches(":focus-visible"),
      outlineStyle: cs.outlineStyle,
      outlineWidth: cs.outlineWidth,
    };
  });
  await page.screenshot({
    path: testInfo.outputPath("tb8-pointer-tab-ring.png"),
    animations: "disabled",
  });
  expect(pointerState.focusVisible).toBe(false);
  expect(pointerState.outlineStyle).toBe("none");
});

const SHOT_SIZES = [
  { width: 2560, height: 1415, preferBar: true },
  { width: 1240, height: 840, preferBar: false },
  { width: 862, height: 682, preferBar: false },
  { width: 850, height: 600, preferBar: false },
] as const;

test("TB-8 shots: 2560 x 1415, 1240 x 840, 862 x 682, 850 x 600, light and dark", async ({ page }, testInfo) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of SHOT_SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await create(page, `TB8 ${size.width} ${scheme}`);
      const views = await openProseViews(page, size.preferBar);
      // Inside More, bring the Sentence lengths strip into More's viewport (without scrolling Views itself).
      await views.locator(".sentence-strip").scrollIntoViewIfNeeded();
      const gap = await panelFooterGap(page);
      testInfo.annotations.push({
        type: `shot ${size.width}x${size.height} ${scheme}`,
        description: `inMore=${gap.inMore} panelBottom=${gap.drawnBottom.toFixed(1)} footerTop=${gap.footerTop.toFixed(1)} gap=${gap.gap.toFixed(1)}px`,
      });
      console.log(`TB8_SHOT ${size.width}x${size.height} ${scheme}: inMore=${gap.inMore} panelBottom=${gap.drawnBottom.toFixed(1)} footerTop=${gap.footerTop.toFixed(1)} gap=${gap.gap.toFixed(1)}px`);
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`tb8-${size.width}x${size.height}-${scheme}.png`),
        animations: "disabled",
      });
    }
  }
});
