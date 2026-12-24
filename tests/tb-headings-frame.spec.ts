import { expect, test, type Page } from "@playwright/test";
import { create, para, seedBlocks } from "./pages-helpers";

const heading = (level: number, text: string) => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});

const BLOCKS = [
  heading(1, "Alpha chapter"),
  para("First chapter body text."),
  heading(2, "Beta part"),
  para("Second part body text."),
  heading(1, "Gamma chapter"),
  para("The end."),
];

async function setupProject(page: Page, title: string) {
  await create(page, title);
  await seedBlocks(page, BLOCKS);
}

async function settle(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
}

async function openMore(page: Page) {
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  await expect(more).toBeVisible();
  await settle(page);
  return more;
}

test("TB-10 steps 1 & 3: inside More at 1180 x 840, Headings, Page setup, Spacing and Prose check have no second frame; panels on the bar keep 1 px frame", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 840 }); // the widest step where all four are in More since 0.8.0
  await setupProject(page, "TB10 frame");

  // Confirm sidebar is visible so More holds Headings, Spacing, Prose check, Page setup.
  await expect(page.locator(".sidebar-group[data-group='manuscript']")).toBeVisible();
  const more = await openMore(page);

  for (const name of ["Headings", "Line and paragraph spacing", "Prose check", "Page setup"] as const) {
    if (!(await more.isVisible().catch(() => false))) {
      await openMore(page);
    }
    const trigger = more.getByRole("button", { name, exact: true });
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const nested = more.locator(".toolbar-popover").first();
    await expect(nested, `${name} panel opens inside More`).toBeVisible();
    const borders = await nested.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        top: cs.borderTopWidth,
        right: cs.borderRightWidth,
        bottom: cs.borderBottomWidth,
        left: cs.borderLeftWidth,
      };
    });
    expect(borders.top, `${name} inside More has border-top-width 0px`).toBe("0px");
    expect(borders, `${name} inside More has no border on any side`).toEqual({
      top: "0px",
      right: "0px",
      bottom: "0px",
      left: "0px",
    });
    // Close nested panel with Escape (stays in More) before opening the next one.
    await page.keyboard.press("Escape");
    await expect(more.locator(".toolbar-popover")).toHaveCount(0);
  }

  // On the bar (2560 x 1415), Headings keeps its own 1 px frame.
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 2560, height: 1415 });
  const barHeadings = page.locator(".format-bar").getByRole("button", { name: "Headings", exact: true });
  await expect(barHeadings).toBeVisible();
  await barHeadings.click();
  const barPanel = page.getByRole("dialog", { name: "Headings" });
  await expect(barPanel).toBeVisible();
  const barBorder = await barPanel.evaluate((el) => getComputedStyle(el).borderTopWidth);
  expect(barBorder, "Headings on the bar keeps its 1 px frame").toBe("1px");
});

test("TB-10 step 4: at 850 x 600, Headings choices stay inside More, Escape restores focus and scrollTop (R6), and first/last rows of More work (R8)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await setupProject(page, "TB10 narrow");

  const more = await openMore(page);
  const headingsRow = more.getByRole("button", { name: "Headings", exact: true });
  // Scroll More so Headings sits comfortably in view with room below for its choices (within closed maxScroll).
  await more.evaluate((el) => {
    el.scrollTop = Math.min(120, Math.max(0, el.scrollHeight - el.clientHeight));
  });
  const moreScrollBefore = await more.evaluate((el) => el.scrollTop);
  await headingsRow.click();

  const panel = page.getByRole("dialog", { name: "Headings" });
  await expect(panel).toBeVisible();
  const choices = panel.getByRole("group", { name: "Headings" }).getByRole("button");
  await expect(choices).toHaveCount(3);

  // Press Down through every Headings choice; Headings row and each focused choice stay inside More's visible rect.
  const checkInsideMore = async (label: string) => {
    const res = await more.evaluate((m) => {
      const mb = m.getBoundingClientRect();
      const visTop = mb.top + m.clientTop;
      const visBottom = visTop + m.clientHeight;
      const active = document.activeElement as HTMLElement | null;
      const ab = active?.getBoundingClientRect();
      const hRow = [...m.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent?.trim() === "Headings");
      const hb = hRow?.getBoundingClientRect();
      return {
        visTop,
        visBottom,
        activeText: active?.textContent?.trim() ?? "",
        activeTop: ab?.top ?? -1,
        activeBottom: ab?.bottom ?? -1,
        headingsTop: hb?.top ?? -1,
        headingsBottom: hb?.bottom ?? -1,
      };
    });
    expect(res.headingsTop, `${label}: Headings row top >= More top`).toBeGreaterThanOrEqual(res.visTop - 1);
    expect(res.headingsBottom, `${label}: Headings row bottom <= More bottom`).toBeLessThanOrEqual(res.visBottom + 1);
    expect(res.activeTop, `${label} (${res.activeText}): active choice top >= More top`).toBeGreaterThanOrEqual(
      res.visTop - 1,
    );
    expect(res.activeBottom, `${label} (${res.activeText}): active choice bottom <= More bottom`).toBeLessThanOrEqual(
      res.visBottom + 1,
    );
  };

  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("ArrowDown");
    await checkInsideMore(`Down #${i + 1}`);
  }

  // Escape returns focus to the Headings row with More's scrollTop as before (R6).
  await settle(page);
  const scrollBeforeEscape = await more.evaluate((el) => el.scrollTop);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await settle(page);
  await expect(headingsRow).toBeFocused();
  const afterInfo = await more.evaluate((el) => ({
    scrollTop: el.scrollTop,
    maxScroll: Math.max(0, el.scrollHeight - el.clientHeight),
  }));
  const expectedScroll = Math.min(scrollBeforeEscape, afterInfo.maxScroll);
  expect(
    Math.abs(afterInfo.scrollTop - expectedScroll),
    `beforeOpen=${moreScrollBefore} beforeEscape=${scrollBeforeEscape} afterEscape=${afterInfo.scrollTop} maxScrollClosed=${afterInfo.maxScroll}`,
  ).toBeLessThanOrEqual(2);

  // First and last rows of More are each whole when focused, and the last row's command runs (R8).
  await page.keyboard.press("Home");
  const firstCheck = await more.evaluate((m) => {
    const mb = m.getBoundingClientRect();
    const visTop = mb.top + m.clientTop;
    const visBottom = visTop + m.clientHeight;
    const active = document.activeElement as HTMLElement | null;
    const ab = active?.getBoundingClientRect();
    return {
      text: active?.textContent?.trim() ?? "",
      top: ab?.top ?? -1,
      bottom: ab?.bottom ?? -1,
      visTop,
      visBottom,
    };
  });
  expect(firstCheck.top, `first row (${firstCheck.text}) top >= More top`).toBeGreaterThanOrEqual(firstCheck.visTop - 1);
  expect(firstCheck.bottom, `first row (${firstCheck.text}) bottom <= More bottom`).toBeLessThanOrEqual(
    firstCheck.visBottom + 1,
  );

  await page.keyboard.press("End");
  const lastCheck = await more.evaluate((m) => {
    const mb = m.getBoundingClientRect();
    const visTop = mb.top + m.clientTop;
    const visBottom = visTop + m.clientHeight;
    const active = document.activeElement as HTMLElement | null;
    const ab = active?.getBoundingClientRect();
    return {
      text: active?.textContent?.trim() ?? "",
      top: ab?.top ?? -1,
      bottom: ab?.bottom ?? -1,
      visTop,
      visBottom,
    };
  });
  expect(lastCheck.top, `last row (${lastCheck.text}) top >= More top`).toBeGreaterThanOrEqual(lastCheck.visTop - 1);
  expect(lastCheck.bottom, `last row (${lastCheck.text}) bottom <= More bottom`).toBeLessThanOrEqual(
    lastCheck.visBottom + 1,
  );

  // Run the last row's command (opens its nested panel inside More).
  await page.keyboard.press("Enter");
  await expect(more.locator(".toolbar-popover").first()).toBeVisible();
});

const SHOT_SIZES = [
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
] as const;

test("TB-10 shots: 1240 x 840, 862 x 682, 850 x 600, light and dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await setupProject(page, "TB10 shots");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of SHOT_SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      const more = await openMore(page);
      const headingsRow = more.getByRole("button", { name: "Headings", exact: true });
      await headingsRow.scrollIntoViewIfNeeded();
      await headingsRow.click();
      const panel = page.getByRole("dialog", { name: "Headings" });
      await expect(panel).toBeVisible();
      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`tb10-${size.width}x${size.height}-${scheme}.png`),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    }
  }
});
