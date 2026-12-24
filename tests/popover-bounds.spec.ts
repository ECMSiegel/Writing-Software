import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { showTuckedSidebar } from "./helpers/settings";

async function create(page: any, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

/** The menu is the Popover element (it carries both .popover and .dropdown-menu). */
async function menuRect(page: any) {
  return page
    .locator(".popover:visible")
    .last()
    .evaluate((el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.x + r.width, bottom: r.y + r.height };
    });
}

/**
 * A bounded menu must show every item: the clamped height must fit the wrapped
 * content, so the last item's bottom may not sit below the menu's bottom edge.
 */
async function lastItemBottom(page: any) {
  return page
    .locator(".popover:visible")
    .last()
    .evaluate((el: Element) => {
      const items = [...el.querySelectorAll("[data-popover-item], [role=option]")];
      const last = items[items.length - 1];
      // A menu taller than its 320 px cap scrolls; the last item only has to be reachable.
      last?.scrollIntoView({ block: "nearest" });
      return {
        lastBottom: last ? last.getBoundingClientRect().bottom : null,
        menuBottom: el.getBoundingClientRect().bottom,
      };
    });
}

const within = (
  box: { x: number; y: number; width: number; height: number },
  r: { x: number; y: number; right: number; bottom: number },
  tol = 1,
) =>
  r.x >= box.x - tol &&
  r.y >= box.y - tol &&
  r.right <= box.x + box.width + tol &&
  r.bottom <= box.y + box.height + tol;

// L4: the repeat-citation checkboxes sit in the folded "Citation rules" section.
async function openRules(page: Page) {
  const head = page.getByRole("button", { name: "Citation rules", exact: true });
  if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
}

test("research menus stay inside the research aside scroll container", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Popover bounds");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const aside = page.locator(".research-aside");
  await expect(aside).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const asideBox = (await aside.boundingBox())!;

  // A source must exist before Source type and Note form appear.
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Test source");
  await page.getByLabel("Authors", { exact: true }).fill("A. Writer");
  await page.getByLabel("Year", { exact: true }).fill("2020");
  await openRules(page);
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();

  for (const label of ["Full citation again", "Source type"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator(".popover:visible").last()).toBeVisible();
    await expect.poll(async () => within(asideBox, await menuRect(page))).toBe(true);
    const cut = await lastItemBottom(page);
    expect(cut.lastBottom, `${label} last item is cut`).toBeLessThanOrEqual(
      cut.menuBottom + 1,
    );
    await page.keyboard.press("Escape");
  }

  // A linked footnote carries the Note form menu.
  await page.getByRole("button", { name: "Cite here" }).first().click();
  await page.getByRole("button", { name: "Note form", exact: true }).click();
  await expect(page.locator(".popover:visible").last()).toBeVisible();
  await expect.poll(async () => within(asideBox, await menuRect(page))).toBe(true);
  const noteCut = await lastItemBottom(page);
  expect(noteCut.lastBottom).toBeLessThanOrEqual(noteCut.menuBottom + 1);
  await page.keyboard.press("Escape");
});

// Fable review finding 3: the boundary clamp may only narrow a menu. A 390 px
// aside leaves room for 374 px, but the Dropdown's own CSS cap is 320 px
// (rendered width can still be the trigger's, via min-width: 100%).
test("a menu in the 390 px research aside keeps the Dropdown's 320 px max-width", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.asidePanelWidth", "390");
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Popover cap");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const aside = page.locator(".research-aside");
  await expect(aside).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  expect((await aside.boundingBox())!.width).toBeGreaterThan(380);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Test source");
  await page.getByLabel("Authors", { exact: true }).fill("A. Writer");
  await page.getByLabel("Year", { exact: true }).fill("2020");
  await openRules(page);
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();
  await page.getByRole("button", { name: "Full citation again", exact: true }).click();
  await expect(page.locator(".popover:visible").last()).toBeVisible();
  // The rendered width here is the trigger's (the Dropdown's min-width is
  // 100%), so assert the cap itself: inline max-width must not exceed 320 px.
  const cap = await page.locator(".popover:visible").last().evaluate((el) => parseFloat(getComputedStyle(el).maxWidth));
  expect(cap).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
});

// The 16.png case: at the aside's minimum width (asideMin 260, App.tsx) the
// repeat-rule menu is wider than the panel, so the window end-flip
// right-aligns it and its left part is cut at the aside's left border.
test("repeat-rule menus stay inside a narrow research aside", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.asidePanelWidth", "260");
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Popover bounds narrow");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const aside = page.locator(".research-aside");
  await expect(aside).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const asideBox = (await aside.boundingBox())!;
  expect(asideBox.width).toBeLessThanOrEqual(262);

  await openRules(page);
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();
  for (const label of ["Full citation again", "Back-to-back repeat"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await expect(page.locator(".popover:visible").last()).toBeVisible();
    await expect.poll(async () => within(asideBox, await menuRect(page))).toBe(true);
    const menu = await menuRect(page);
    expect(within(asideBox, menu)).toBe(true);
    // Level with its button on the side it opens from, also 4 px from the panel's edge.
    const button = (await page.locator('.research-aside [aria-haspopup="listbox"][aria-expanded="true"]').boundingBox())!;
    expect(Math.min(Math.abs(menu.x - button.x), Math.abs(menu.right - button.x - button.width)), `${label}: off its button`).toBeLessThanOrEqual(1);
    // The narrow case is where the clamp wraps labels: the wrapped menu must
    // still be tall enough to show its last item (this failed before the fix).
    const cut = await lastItemBottom(page);
    expect(cut.lastBottom, `${label} last item is cut`).toBeLessThanOrEqual(
      cut.menuBottom + 1,
    );
    await page.keyboard.press("Escape");
  }
});

test("toolbar popovers keep their recorded untouched-tree placement", async ({
  page,
}) => {
  const baselinePath =
    process.env.RECTS_BASELINE ??
    join(
      process.cwd(),
      "tests/fixtures/popover-baseline-rects.json",
    );
  // owner decision 2026-12-01 (9): Page view folds into More at 1440; Prose check and Page setup x moved left 37 px (fixture x only). Prose check height 257 -> 113: owner answers 2026-12-01 (2) item 1 moved the prose options to Settings, so the popover is shorter (MY75). Prose check height 113 -> 169: the Checks and Views tab strip (MY53, 56 px; nothing else moved). Page setup height 291 -> 471 (x, y, width unchanged; panel ends at y 584.5 of 900): MY26 four margin fields, Link margins box and presets dropdown.
  // FP24 (2026-12-07): the System interface font changes text widths (Paragraph style width, Page setup x and width) and the Font family list gains the current 'System' row (+32 px).
  // MN-1 (0.7.0, master default D7): a chosen row is a tick at regular weight, no longer semibold, so the Paragraph style menu (sized to its widest row, the chosen "Normal text") is 4 px narrower: width 158.03 -> 154.
  // 0.8.0 (K1, K4, G4, N2): the bar's buttons changed, so every x moved (zoom, style and font +14.5, spacing -32.5, Prose check and Page setup +41.5); Sans is drawn as a listed face, so the Font family list has no extra current row (height 266 -> 234); Prose check, off, says only that it is off (height 169 -> 146).
  // F10: the Page setup and Page view buttons are gone, so the centred bar moved what stands before them 37 px right (fixture x only; Prose check, between the two, did not move).
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8")) as Record<
    string,
    { x: number; y: number; width: number; height: number }
  >;
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Toolbar baseline");
  await page.locator(".ProseMirror").first().click();

  const triggers = await page
    .locator(".format-bar button[aria-haspopup], .format-bar button[aria-expanded]")
    .all();
  const seen: string[] = [];
  for (const t of triggers) {
    const name =
      (await t.getAttribute("aria-label")) || (await t.textContent()) || "?";
    if (!(name in baseline) || !(await t.isVisible())) continue;
    await t.click();
    await page.waitForTimeout(400);
    const pop = page.locator(".popover:visible, .dropdown-menu:visible").last();
    if (!(await pop.count())) continue;
    const b = await pop.boundingBox();
    const want = baseline[name];
    expect.soft(
      Math.abs(b!.x - want.x),
      `${name} x moved`,
    ).toBeLessThanOrEqual(1);
    expect.soft(
      Math.abs(b!.y - want.y),
      `${name} y moved`,
    ).toBeLessThanOrEqual(1);
    expect.soft(
      Math.abs(b!.width - want.width),
      `${name} width changed`,
    ).toBeLessThanOrEqual(1);
    expect.soft(
      Math.abs(b!.height - want.height),
      `${name} height changed`,
    ).toBeLessThanOrEqual(1);
    seen.push(name);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  }
  expect(seen).toEqual(Object.keys(baseline));
});

test("a Dropdown that fits its content does not scroll (FP25d)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Popover fits");
  const scrolls = () =>
    page.locator(".popover:visible").last().evaluate((el: Element) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
  // The toolbar Font family list (taller, but under its 320 px cap at 900 px).
  await page.getByRole("button", { name: "Font family" }).first().click();
  await expect(page.locator(".popover:visible").last()).toBeVisible();
  await page.waitForTimeout(300);
  const font = await scrolls();
  expect(font.scrollHeight).toBeLessThanOrEqual(font.clientHeight);
});

// CB-7: the Source type list (12 kinds, taller than the Dropdown's 320 px cap)
// opens downward when 320 px fit below its button, even with more room above.
// Before the fix the flip measured the uncapped height and opened it upward.
for (const width of [900, 1280, 1600]) {
  test(`a long capped Dropdown opens downward when 320 px fit below it (${width} px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await create(page, `Popover down ${width}`);
    await showTuckedSidebar(page);
    await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await expect(page.locator(".research-aside")).toBeVisible();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill("Test source");
    const trigger = page.getByRole("button", { name: "Source type", exact: true });
    const first = (await trigger.boundingBox())!;
    // Leave about 350 px of window below the button: room for the 320 px cap, not for the whole list.
    await page.setViewportSize({ width, height: Math.round(first.y + first.height + 350) });
    await page.waitForTimeout(200);
    const t = (await trigger.boundingBox())!;
    const height = page.viewportSize()!.height;
    const below = height - (t.y + t.height);
    const asideTop = (await page.locator(".research-aside").boundingBox())!.y;
    expect(below).toBeGreaterThanOrEqual(330);
    expect(below).toBeLessThanOrEqual(400);
    expect(t.y - asideTop, "more room above than below").toBeGreaterThan(below);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await trigger.click();
      const menu = page.locator(".dropdown-menu.dropdown-capped:visible").last();
      await expect(menu).toBeVisible();
      await page.waitForFunction(() => document.getAnimations().length === 0);
      const m = await menu.evaluate((el) => ({
        up: el.classList.contains("popover-up"),
        top: el.getBoundingClientRect().top,
        bottom: el.getBoundingClientRect().bottom,
        natural: el.scrollHeight,
      }));
      expect(m.natural, "the list is taller than its 320 px cap").toBeGreaterThan(320);
      expect(m.up).toBe(false);
      expect(m.top).toBeGreaterThanOrEqual(t.y + t.height - 1);
      expect(m.bottom).toBeLessThanOrEqual(height + 1);
      await page.screenshot({ path: testInfo.outputPath(`cb7-dropdown-down-${width}-${scheme}.png`) });
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
    }
  });
}
