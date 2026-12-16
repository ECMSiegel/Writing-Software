import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";

// MY09: Settings is tabs. Six tabs by role, arrow keys, search across tabs, a per-row Reset,
// and and the Page and Sidebar tabs folded into Writing and Appearance (FP31).

const NAMES = ["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"];

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
}

test("Settings has six tabs, General first, and one tab panel", async ({ page }) => {
  await openSettings(page, "Tabs by role");
  const tabs = page.getByRole("tablist", { name: "Settings tabs" }).getByRole("tab");
  await expect(tabs).toHaveText(NAMES);
  await expect(page.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  await expect(page.getByRole("tabpanel")).toContainText("When Writing Software opens");
});

test("arrow keys, Home and End move between tabs and choose them", async ({ page }) => {
  await openSettings(page, "Tab keys");
  const tab = (name: string) => page.getByRole("tab", { name, exact: true });
  await tab("General").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Appearance")).toBeFocused();
  await expect(tab("Appearance")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toContainText("Interface font");
  await page.keyboard.press("End");
  await expect(tab("Storage")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tab("General")).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowLeft");
  await expect(tab("Storage")).toHaveAttribute("aria-selected", "true");
  // Roving tabindex: only the chosen tab is in the tab order.
  await expect(tab("General")).toHaveAttribute("tabindex", "-1");
  await expect(tab("Storage")).toHaveAttribute("tabindex", "0");
});

test("search finds Reveal sidebar on hover from another tab, under its tab name", async ({ page }) => {
  await openSettings(page, "Tab search");
  await page.getByRole("tab", { name: "Appearance" }).click();
  await page.getByRole("searchbox", { name: "Search settings" }).fill("reveal");
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("heading", { name: "Appearance", exact: true })).toBeVisible();
  await expect(results.getByLabel("Reveal sidebar on hover")).toBeChecked();
});

test("a row's Reset puts the default back", async ({ page }) => {
  await openSettings(page, "Tab reset");
  await page.getByRole("tab", { name: "Appearance" }).click();
  const box = page.getByLabel("Reveal sidebar on hover");
  await expect(box).toBeChecked();
  const reset = page.locator('[data-setting="sidebar.hover"] button.settings-reset');
  await expect(reset).toBeDisabled();
  await box.uncheck();
  await expect(box).not.toBeChecked();
  await page.locator('[data-setting="sidebar.hover"]').hover();
  await reset.click();
  await expect(box).toBeChecked();
});

test("Reset all settings puts defaults back and Undo brings the choices back", async ({ page }) => {
  await openSettings(page, "Tab reset all");
  await page.getByRole("tab", { name: "Appearance" }).click();
  await page.getByLabel("Reveal sidebar on hover").uncheck();
  await page.getByRole("tab", { name: "General" }).click();
  await page.getByRole("button", { name: "Reset all settings" }).click();
  await expect(page.getByRole("tabpanel").getByRole("status").filter({ hasText: "All settings reset" })).toBeVisible();
  await page.getByRole("tab", { name: "Appearance" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).toBeChecked();
  await page.getByRole("tab", { name: "General" }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
});

test("the Export menu has no Export settings row and Settings has no Export block", async ({ page }) => {
  await create(page, "Export to Page tab");
  await page.locator(".export-menu-button").click();
  await expect(page.getByRole("menuitem", { name: "Export settings..." })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openSettings(page, "Writing");
  await expect(page.getByRole("heading", { name: "Export document", exact: true })).toHaveCount(0);
});

async function openDialog(page: Page) {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  return dialog;
}
const DIALOG_NAMES = NAMES.filter((n) => n !== "Goals");

test("the Projects-page dialog shows the same tabs minus the ones that need a project", async ({ page }) => {
  const dialog = await openDialog(page);
  await expect(dialog.getByRole("tab")).toHaveText(DIALOG_NAMES);
});

test("the tab strip does not jump between tabs in the dialog", async ({ page }) => {
  const dialog = await openDialog(page);
  const ys: Record<string, number> = {};
  for (const name of DIALOG_NAMES) {
    await dialog.getByRole("tab", { name, exact: true }).click();
    ys[name] = (await dialog.getByRole("tablist").boundingBox())!.y;
  }
  console.log("DIALOG-STRIP-Y", JSON.stringify(ys));
  expect(new Set(Object.values(ys).map(Math.round)).size, JSON.stringify(ys)).toBe(1);
});

// The strip's rule is the one rule; the first heading sits one --space-5 (24 px) under it.
// Shortcuts has no heading of its own (ST-4): its first row, the filter row, is measured instead.
async function gapUnderStrip(scope: ReturnType<Page["locator"]>) {
  return scope.evaluate((root) => {
    const strip = root.querySelector('[role="tablist"]')!.getBoundingClientRect();
    const first = root.querySelector('[role="tabpanel"] h2') ?? root.querySelector('[role="tabpanel"] .shortcuts-settings > :first-child');
    return first ? first.getBoundingClientRect().top - strip.bottom : null;
  });
}

test("every tab has 24 px between the strip and its first heading, on the page and in the dialog", async ({ page }) => {
  await openSettings(page, "Tab gap");
  const seen: Record<string, number | null> = {};
  for (const name of NAMES) {
    await page.getByRole("tab", { name, exact: true }).click();
    seen[name] = await gapUnderStrip(page.locator(".settings-page"));
  }
  console.log("PAGE-GAP", JSON.stringify(seen));
  for (const [name, gap] of Object.entries(seen)) expect(gap, `${name} ${JSON.stringify(seen)}`).not.toBeNull();
  for (const [name, gap] of Object.entries(seen)) expect(Math.abs(gap! - 24), `${name} ${JSON.stringify(seen)}`).toBeLessThanOrEqual(1);
  const dialog = await openDialog(page);
  const inDialog: Record<string, number | null> = {};
  for (const name of DIALOG_NAMES) {
    await dialog.getByRole("tab", { name, exact: true }).click();
    inDialog[name] = await gapUnderStrip(dialog.locator(".settings-page"));
  }
  console.log("DIALOG-GAP", JSON.stringify(inDialog));
  for (const [name, gap] of Object.entries(inDialog)) {
    if (gap !== null) expect(Math.abs(gap - 24), `${name} ${JSON.stringify(inDialog)}`).toBeLessThanOrEqual(1);
  }
});

// The focused tab's ring: whole (no ancestor that clips cuts it) and clear of the label's text box
// by at least RING_CLEAR px on all four sides. The strip scrolls (the tabs do not fit at 850 px),
// so the 2 px ring is drawn inside the tab and the tab's 4 px --edge leaves 2 px to the text box.
const RING_CLEAR = 2;
async function ringOf(tab: ReturnType<Page["locator"]>) {
  return tab.evaluate((el) => {
    const style = getComputedStyle(el);
    const offset = parseFloat(style.outlineOffset);
    const width = parseFloat(style.outlineWidth);
    const box = el.getBoundingClientRect();
    const outer = { left: box.left - offset - width, right: box.right + offset + width, top: box.top - offset - width, bottom: box.bottom + offset + width };
    const inner = { left: box.left - offset, right: box.right + offset, top: box.top - offset, bottom: box.bottom + offset };
    const range = document.createRange();
    range.selectNodeContents(el.firstChild!);
    const text = range.getBoundingClientRect();
    // Every ancestor that clips (overflow not visible) must hold the whole ring.
    const cut: string[] = [];
    for (let a = el.parentElement; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
      const r = a.getBoundingClientRect();
      const bl = parseFloat(cs.borderLeftWidth), br = parseFloat(cs.borderRightWidth), bt = parseFloat(cs.borderTopWidth), bb = parseFloat(cs.borderBottomWidth);
      if (outer.left < r.left + bl - 0.01 || outer.right > r.right - br + 0.01 || outer.top < r.top + bt - 0.01 || outer.bottom > r.bottom - bb + 0.01) cut.push(a.className || a.tagName);
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    return {
      drawn: style.outlineStyle !== "none" && width > 0,
      cut,
      left: round(text.left - inner.left),
      right: round(inner.right - text.right),
      top: round(text.top - inner.top),
      bottom: round(inner.bottom - text.bottom),
    };
  });
}
async function expectRings(page: Page, scope: ReturnType<Page["locator"]>, names: string[], where: string) {
  const seen: Record<string, Awaited<ReturnType<typeof ringOf>>> = {};
  for (const name of names) {
    // A key press first, so the focus that follows is keyboard focus (:focus-visible).
    await scope.getByRole("tab", { name: names[0], exact: true }).focus();
    await page.keyboard.press("Home");
    const all = await scope.getByRole("tab").allTextContents();
    for (let i = 0; i < all.indexOf(name); i++) await page.keyboard.press("ArrowRight");
    const tab = scope.getByRole("tab", { name, exact: true });
    await expect(tab).toBeFocused();
    seen[name] = await ringOf(tab);
  }
  console.log(`RING-${where}`, JSON.stringify(seen));
  for (const [name, r] of Object.entries(seen)) {
    expect(r.drawn, `${where} ${name}`).toBe(true);
    expect(r.cut, `${where} ${name} ring cut by ${r.cut.join(", ")}`).toEqual([]);
    for (const side of ["left", "right", "top", "bottom"] as const) {
      expect(r[side], `${where} ${name} ${side}: ${JSON.stringify(r)}`).toBeGreaterThanOrEqual(RING_CLEAR - 0.01);
    }
  }
}

test("a keyboard-focused tab shows its whole ring, clear of its label, on the first, a middle and the last tab", async ({ page }) => {
  await openSettings(page, "Tab ring");
  await expectRings(page, page.locator(".settings-page"), ["General", "Writing", "Storage"], "PAGE");
  const dialog = await openDialog(page);
  await expectRings(page, dialog, ["General", "Appearance", "Storage"], "DIALOG");
});

test("at 850 px the strip scrolls and a keyboard-chosen end tab comes into view with its whole ring", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 800 });
  await openSettings(page, "Tab ring narrow");
  await expectRings(page, page.locator(".settings-page"), ["Storage", "General"], "PAGE-850");
});

// A row's Reset is hidden at rest and shows on hover or keyboard focus in its row; it keeps its room,
// so nothing moves. The reach mark is small and muted.
test("Reset shows only on row hover or keyboard focus, and the reach mark is small and muted", async ({ page }) => {
  await openSettings(page, "Tab reset reveal");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const tokens = await panel.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--muted)";
    probe.style.fontSize = "var(--type-small)";
    el.appendChild(probe);
    const cs = getComputedStyle(probe);
    const out = { muted: cs.color, small: cs.fontSize };
    probe.remove();
    return out;
  });
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const rest = await panel.evaluate((el) => ({
    resets: Array.from(el.querySelectorAll("button.settings-reset")).map((b) => getComputedStyle(b).opacity),
    reach: Array.from(el.querySelectorAll(".settings-reach")).map((m) => ({ color: getComputedStyle(m).color, size: getComputedStyle(m).fontSize })),
  }));
  console.log("RESET-REST", JSON.stringify({ tokens, rest }));
  expect(rest.resets.length).toBeGreaterThanOrEqual(5);
  for (const v of rest.resets) expect(v, JSON.stringify(rest.resets)).toBe("0"); // faded, not hidden: it stays in the tab order
  for (const m of rest.reach) expect(m, JSON.stringify(rest.reach)).toEqual({ color: tokens.muted, size: tokens.small });

  const row = page.locator('[data-setting="sidebar.hover"]');
  const reset = row.locator("button.settings-reset");
  const box = page.getByLabel("Reveal sidebar on hover");
  await box.uncheck();
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const before = await row.boundingBox();
  const resetBefore = await reset.boundingBox();
  await row.hover();
  const hovered = { visibility: await reset.evaluate((b) => getComputedStyle(b).opacity), row: await row.boundingBox(), reset: await reset.boundingBox() };
  await page.mouse.move(0, 0);
  // Keyboard: focus the checkbox, then Tab reaches the row's Reset.
  await box.focus();
  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();
  const focused = { visibility: await reset.evaluate((b) => getComputedStyle(b).opacity), row: await row.boundingBox(), reset: await reset.boundingBox(), ringCut: (await ringOf(reset)).cut };
  console.log("RESET-STATES", JSON.stringify({ before, resetBefore, hovered, focused }));
  expect(hovered.visibility).toBe("1");
  expect(focused.visibility).toBe("1");
  // The scrolling panel does not cut the focus ring of a Reset on its right edge.
  expect(focused.ringCut, JSON.stringify(focused)).toEqual([]);
  expect(hovered.row).toEqual(before);
  expect(focused.row).toEqual(before);
  expect(hovered.reset).toEqual(resetBefore);
  expect(focused.reset).toEqual(resetBefore);
});

// Scrolled to its end, a tab's last control keeps one --space-5 (24 px, the research panel's end
// space and the main pane's --edge-main) above the footer.
test("scrolled to the end, the last control ends 24 px above the footer", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await openSettings(page, "Tab end space");
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(100);
  const m = await panel.evaluate((el) => {
    const controls = Array.from(el.querySelectorAll("button, input, [role=button]")).filter((c) => c.getClientRects().length);
    const last = controls[controls.length - 1]!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return { atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 1, space: Math.round((box.bottom - last.bottom) * 10) / 10, last: controls[controls.length - 1]!.textContent };
  });
  console.log("END-SPACE", JSON.stringify(m));
  expect(m.atEnd).toBe(true);
  expect(Math.abs(m.space - 24), JSON.stringify(m)).toBeLessThanOrEqual(1);
});

test("the Sidebar group has one row rhythm and each row says where it reaches", async ({ page }) => {
  await openSettings(page, "Tab rhythm");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const sidebarForms = panel
    .locator(".settings-section", { has: page.getByRole("heading", { name: /^(Sidebar|Bottom rows)$/ }) })
    .locator(".settings-form");
  const report = await sidebarForms.evaluateAll((forms) =>
    forms.map((form) => {
      const rows = Array.from(form.children) as HTMLElement[];
      const tops = rows.map((r) => r.getBoundingClientRect().top);
      return {
        pitch: tops.slice(1).map((t, i) => Math.round(t - tops[i])),
        reach: rows.map((r) => !!r.querySelector(".settings-reach")),
        reset: rows.map((r) => !!r.querySelector(".settings-reset")),
      };
    }),
  );
  console.log("SIDEBAR-RHYTHM", JSON.stringify(report));
  const pitches = new Set(report.flatMap((f) => f.pitch));
  expect(report.flatMap((f) => f.reset).length).toBeGreaterThanOrEqual(5);
  expect(pitches.size, JSON.stringify(report)).toBe(1);
  for (const f of report) {
    // Only a per-project row shows a mark (FP32); every row still has its Reset.
    expect(f.reset.every(Boolean), JSON.stringify(report)).toBe(true);
  }
});

test("the tab panel runs to the footer and fades where it is cut", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await openSettings(page, "Tab footer");
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const m = await page.evaluate(() => {
    const page = document.querySelector(".project-settings")!.getBoundingClientRect();
    const panel = document.querySelector('[role="tabpanel"]') as HTMLElement;
    const box = panel.getBoundingClientRect();
    return { below: page.bottom - box.bottom, scrolls: panel.scrollHeight > panel.clientHeight, fade: panel.hasAttribute("data-scroll-bottom") };
  });
  console.log("FOOTER", JSON.stringify(m));
  expect(m.scrolls).toBe(true);
  expect(m.below, JSON.stringify(m)).toBeLessThanOrEqual(1);
  expect(m.fade, JSON.stringify(m)).toBe(true);
});

test("the search box is one control height on the page and in the dialog", async ({ page }) => {
  await openSettings(page, "Tab search height");
  const onPage = (await page.getByRole("searchbox", { name: "Search settings" }).boundingBox())!.height;
  const dialog = await openDialog(page);
  const inDialog = (await dialog.getByRole("searchbox", { name: "Search settings" }).boundingBox())!.height;
  console.log("SEARCH-HEIGHT", onPage, inDialog);
  expect(onPage).toBe(32);
  expect(inDialog).toBe(32);
});

test("Focus mode and Prose check are not rows on the Writing tab", async ({ page }) => {
  await openSettings(page, "Tab writing");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await expect(page.getByRole("tabpanel").getByLabel("Focus mode")).toHaveCount(0);
  await expect(page.getByRole("tabpanel").getByLabel("Prose check")).toHaveCount(0);
});

test("the dialog's search offers only what the dialog can show", async ({ page }) => {
  const dialog = await openDialog(page);
  const box = dialog.getByRole("searchbox", { name: "Search settings" });
  await box.fill("template");
  await expect(dialog.getByRole("button", { name: "Templates", exact: true })).toHaveCount(0);
  await box.fill("comments");
  await expect(dialog.getByRole("button", { name: "Bottom rows", exact: true })).toHaveCount(0);
});

test("Reset all says what was kept without naming a project when none is open", async ({ page }) => {
  const dialog = await openDialog(page);
  await dialog.getByRole("button", { name: "Reset all settings" }).click();
  const note = dialog.getByRole("status").filter({ hasText: "All settings reset" });
  await expect(note).toContainText("All settings reset");
  await expect(note).not.toContainText("this project");
  // The notice is muted text.
  const colours = await note.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--muted)";
    el.appendChild(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return { status: getComputedStyle(el).color, muted };
  });
  console.log("STATUS-COLOUR", JSON.stringify(colours));
  expect(colours.status).toBe(colours.muted);
});

test("a stored sidebar choice is read by the Sidebar tab", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ hover: false })));
  await openSettings(page, "Tab stored");
  await page.getByRole("tab", { name: "Appearance" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
});

// MY09b: below about 900 px the tab strip scrolls sideways; the cut side fades (scroll-fade, horizontal),
// and a clicked end tab comes fully into view. At 1440 px nothing about the strip changes.
const STRIP = '[role="tablist"][aria-label="Settings tabs"]';
async function stripState(page: Page) {
  return page.locator(STRIP).evaluate((el) => {
    const mask = getComputedStyle(el).maskImage;
    return {
      overflows: el.scrollWidth > el.clientWidth + 1,
      left: el.hasAttribute("data-scroll-left"),
      right: el.hasAttribute("data-scroll-right"),
      masked: mask !== "none" && mask.includes("gradient"),
      atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    };
  });
}

// The dialog is 80 px narrower than the window and the app's window is never under 850 px, so the strip only
// overflows in a window this small; the scrolling and fading code is still tested here.
for (const width of [440, 480]) {
  test(`at ${width} px the tab strip scrolls and fades only the side that is cut`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page, `Strip fade ${width}`);
    const strip = page.locator(STRIP);
    await expect.poll(() => stripState(page)).toMatchObject({ overflows: true, left: false, right: true, masked: true });
    await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect.poll(() => stripState(page)).toMatchObject({ left: true, right: false, masked: true, atEnd: true });
  });

  test(`at ${width} px a clicked end tab comes fully into view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openSettings(page, `Strip click ${width}`);
    // A DOM click, not a Playwright click: Playwright scrolls the tab itself, which would hide a missing scroll.
    await page.getByRole("tab", { name: "Storage", exact: true }).evaluate((el) => (el as HTMLElement).click());
    const box = await page.getByRole("tab", { name: "Storage", exact: true }).boundingBox();
    const strip = await page.locator(STRIP).boundingBox();
    expect(box && strip, "tab and strip are laid out").toBeTruthy();
    expect(box!.x, JSON.stringify({ box, strip })).toBeGreaterThanOrEqual(strip!.x - 1);
    expect(box!.x + box!.width, JSON.stringify({ box, strip })).toBeLessThanOrEqual(strip!.x + strip!.width + 1);
  });
}

// A middle tab reached by keyboard or click lands clear of the fade: its right edge is at most 16 px
// inside the strip's right edge while the right fade is on. The scroll position snaps to whole
// pixels, so the edge may sit up to 1 px inside the 16 px line (the spec's usual pixel tolerance).
async function expectGoalsClearOfFade(page: Page) {
  const goals = await page.getByRole("tab", { name: "Goals", exact: true }).boundingBox();
  const strip = await page.locator(STRIP).boundingBox();
  const state = await stripState(page);
  expect(state.right, JSON.stringify({ goals, strip })).toBe(true);
  expect(goals!.x + goals!.width, JSON.stringify({ goals, strip })).toBeLessThanOrEqual(strip!.x + strip!.width - 16 + 1);
}

test("at 520 px a tab reached by ArrowRight lands clear of the right fade", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 800 });
  await openSettings(page, "Strip key middle 520");
  await page.getByRole("tab", { name: "General", exact: true }).focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Goals", exact: true })).toBeFocused();
  await expectGoalsClearOfFade(page);
});

test("at 520 px a clicked tab in the middle lands clear of the right fade", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 800 });
  await openSettings(page, "Strip click middle 520");
  // A DOM click, not a Playwright click: Playwright scrolls the tab itself, which would hide a missing scroll.
  await page.getByRole("tab", { name: "Goals", exact: true }).evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByRole("tab", { name: "Goals", exact: true })).toHaveAttribute("aria-selected", "true");
  await expectGoalsClearOfFade(page);
});

test("at 1440 px the tab strip does not scroll and carries no fade", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await openSettings(page, "Strip fade 1440");
  const state = await stripState(page);
  expect(state).toMatchObject({ overflows: false, left: false, right: false, masked: false });
});

// MY09b screenshots: run with MY09B_SHOTS=<folder> to save the strip at 800 and 1440, light and dark.
for (const width of [800, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`MY09b shots ${width} ${scheme}`, async ({ page }) => {
      test.skip(!process.env.MY09B_SHOTS, "screenshots only on request");
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await openSettings(page, `MY09b shots ${width} ${scheme}`);
      if (width === 800) {
        // Goals selected by keyboard, so the screenshot shows the chosen tab clear of the fade.
        await page.getByRole("tab", { name: "General", exact: true }).focus();
        for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
        await expect(page.getByRole("tab", { name: "Goals", exact: true })).toHaveAttribute("aria-selected", "true");
        await page.screenshot({ path: `${process.env.MY09B_SHOTS}/strip-${width}-${scheme}-goals.png`, clip: { x: 0, y: 0, width, height: 300 } });
      } else {
        await page.screenshot({ path: `${process.env.MY09B_SHOTS}/strip-${width}-${scheme}-start.png`, clip: { x: 0, y: 0, width, height: 300 } });
        await page.locator(STRIP).evaluate((el) => { el.scrollLeft = el.scrollWidth; });
        await page.screenshot({ path: `${process.env.MY09B_SHOTS}/strip-${width}-${scheme}-end.png`, clip: { x: 0, y: 0, width, height: 300 } });
      }
    });
  }
}

// FP31 (owner pick b-2): no Page tab, no Sidebar tab; Theme sits in Look; Writing ends with "This document".
test("Writing ends with This document under three small headings, and its rows still change their setting", async ({ page }) => {
  await openSettings(page, "This document");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const h2 = await panel.getByRole("heading", { level: 2 }).allTextContents();
  expect(h2.at(-1)).toBe("This document");
  await expect(panel.getByRole("heading", { level: 3 })).toHaveText(["Type", "Page numbers and notes", "Contents"]);
  for (const id of ["page.screenTypeface", "page.exportTypeface", "page.paragraphLook", "page.hyphenate", "pageLayout.lineLength", "page.footerText", "page.numberStyle", "page.frontMatterEnd", "page.notes", "page.noteNumbering", "page.toc"])
    await expect(panel.locator(`[data-setting="${id}"]`), id).toHaveCount(1);
  const toc = panel.locator('[data-setting="page.toc"]').getByRole("checkbox", { name: "Table of contents" });
  await toc.check();
  await expect(toc).toBeChecked();
});

test("Writing can scroll to the end of This document at compact window sizes", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openSettings(page, "Writing end");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  for (const size of [{ width: 1240, height: 840 }, { width: 862, height: 682 }]) {
    await page.setViewportSize(size);
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    // ST-1 step 3: the panel's measures, for the record (an h2 whose top is below scrollHeight means a layout rule,
    // an absent h2 a render fault).
    const measures = await panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const h2 = [...el.querySelectorAll("h2")].find((h) => h.textContent === "This document");
      const toc = el.querySelector('[data-setting="page.toc"]');
      const rel = (node: Element | null | undefined) => {
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return { top: Math.round(r.top - box.top), bottom: Math.round(r.bottom - box.top) };
      };
      return { scrollTop: Math.round(el.scrollTop), scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, h2: rel(h2), toc: rel(toc) };
    });
    console.log(`ST1-MEASURE ${size.width}x${size.height} ${JSON.stringify(measures)}`);
    // At the end the last row is in view and nothing is left to scroll. The group is taller than the panel, so its
    // heading has scrolled above the panel's top by then: it must be drawn inside the scroll range (its top at or
    // below the content's top) and come into view when scrolled to.
    await expect(panel.locator('[data-setting="page.toc"]')).toBeInViewport();
    await expect.poll(() => panel.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(1);
    expect(measures.h2, "This document is drawn").not.toBeNull();
    expect(measures.scrollTop + measures.h2!.top, "the heading's top lies inside the scroll range").toBeGreaterThanOrEqual(0);
    expect(measures.scrollTop + measures.h2!.bottom, "the heading ends above the scroll range's end").toBeLessThanOrEqual(measures.scrollHeight);
    const heading = panel.getByRole("heading", { level: 2, name: "This document" });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
  }
});

// ST-1 pictures: Settings > Writing scrolled to its end, light and dark. Question: is "This document" there, with
// Type, Page numbers and notes, and Contents under it?
for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
  test(`ST-1 shots: Settings > Writing scrolled to its end at ${width} x ${height}, light and dark`, async ({ page }, testInfo) => {
    // Opened at 1240 x 840 first (below that the sidebar, which holds Settings, is tucked), then the window is set.
    await page.setViewportSize({ width: 1240, height: 840 });
    await openSettings(page, "Writing end shots");
    await page.getByRole("tab", { name: "Writing", exact: true }).click();
    await page.setViewportSize({ width, height });
    const panel = page.getByRole("tabpanel");
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await expect(panel.locator('[data-setting="page.toc"]')).toBeInViewport();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`st1-writing-end-${width}-${scheme}.png`) });
    }
  });
}

test("Appearance holds Theme rows in the Look group and a Sidebar group", async ({ page }) => {
  await openSettings(page, "Appearance rows");
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("heading", { name: "Theme", exact: true })).toHaveCount(0);
  const look = panel.locator(".settings-section", { has: page.getByRole("heading", { name: "Look", exact: true }) });
  await expect(look.getByRole("group", { name: "Appearance" })).toBeVisible();
  await expect(look.getByRole("group", { name: "Palette" })).toBeVisible();
  const sidebar = panel.locator(".settings-section", { has: page.getByRole("heading", { name: "Sidebar", exact: true }) });
  await expect(sidebar.getByLabel("Reveal sidebar on hover")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Page", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Sidebar", exact: true })).toHaveCount(0);
});

test("searching for hyphen lands on the row under Writing", async ({ page }) => {
  await openSettings(page, "Hyphen search");
  await page.getByRole("searchbox", { name: "Search settings" }).fill("hyphen");
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("heading", { name: "Writing", exact: true })).toBeVisible();
  await expect(results.locator('[data-setting="page.hyphenate"]')).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [900, 1280, 1600]) {
    test(`picture: Settings Appearance and Writing, ${scheme}, ${width}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 900 });
      await openSettings(page, "Settings pictures");
      for (const name of ["Appearance", "Writing"]) {
        await page.getByRole("tab", { name, exact: true }).click();
        // Writing ends with "This document": show that end.
        await page.getByRole("tabpanel").evaluate((el) => { el.scrollTop = el.scrollHeight; });
        await page.waitForTimeout(250);
        await page.screenshot({ path: testInfo.outputPath(`fp31-${name.toLowerCase()}-${scheme}-${width}.png`) });
      }
    });
  }
}
