import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY09: Settings is tabs. Eight tabs by role, arrow keys, search across tabs, a per-row Reset,
// and the Export menu's "Export settings..." landing on the Page tab.

const NAMES = ["General", "Appearance", "Writing", "Page", "Sidebar", "Shortcuts", "Goals", "Storage"];

async function openSettings(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
}

test("Settings has eight tabs, General first, and one tab panel", async ({ page }) => {
  await openSettings(page, "Tabs by role");
  const tabs = page.getByRole("tablist", { name: "Settings tabs" }).getByRole("tab");
  await expect(tabs).toHaveText(NAMES);
  await expect(page.getByRole("tab", { name: "General" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  await expect(page.getByRole("tabpanel")).toContainText("Restore open project tabs at launch");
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
  await expect(results.getByRole("heading", { name: "Sidebar", exact: true })).toBeVisible();
  await expect(results.getByLabel("Reveal sidebar on hover")).toBeChecked();
});

test("a row's Reset puts the default back", async ({ page }) => {
  await openSettings(page, "Tab reset");
  await page.getByRole("tab", { name: "Sidebar" }).click();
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
  await page.getByRole("tab", { name: "Sidebar" }).click();
  await page.getByLabel("Reveal sidebar on hover").uncheck();
  await page.getByRole("tab", { name: "General" }).click();
  await page.getByRole("button", { name: "Reset all settings" }).click();
  await expect(page.getByRole("tabpanel").getByRole("status")).toContainText("All settings reset");
  await page.getByRole("tab", { name: "Sidebar" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).toBeChecked();
  await page.getByRole("tab", { name: "General" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("tab", { name: "Sidebar" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
});

test("Export settings... in the Export menu opens the Page tab", async ({ page }) => {
  await create(page, "Export to Page tab");
  await page.locator(".export-menu-button").click();
  await page.getByRole("menuitem", { name: "Export settings..." }).click();
  await expect(page.getByRole("tab", { name: "Page" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("heading", { name: "Export document", exact: true })).toBeVisible();
});

async function openDialog(page: Page) {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  return dialog;
}
const DIALOG_NAMES = NAMES.filter((n) => n !== "Page" && n !== "Goals" && n !== "Writing");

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
async function gapUnderStrip(scope: ReturnType<Page["locator"]>) {
  return scope.evaluate((root) => {
    const strip = root.querySelector('[role="tablist"]')!.getBoundingClientRect();
    const h2 = root.querySelector('[role="tabpanel"] h2');
    return h2 ? h2.getBoundingClientRect().top - strip.bottom : null;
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
// by at least RING_CLEAR px on all four sides. The strip scrolls (eight tabs do not fit at 850 px),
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
  await expectRings(page, page.locator(".settings-page"), ["General", "Page", "Storage"], "PAGE");
  const dialog = await openDialog(page);
  await expectRings(page, dialog, ["General", "Sidebar", "Storage"], "DIALOG");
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
  await page.getByRole("tab", { name: "Sidebar", exact: true }).click();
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
    resets: Array.from(el.querySelectorAll("button.settings-reset")).map((b) => getComputedStyle(b).visibility),
    reach: Array.from(el.querySelectorAll(".settings-reach")).map((m) => ({ color: getComputedStyle(m).color, size: getComputedStyle(m).fontSize })),
  }));
  console.log("RESET-REST", JSON.stringify({ tokens, rest }));
  expect(rest.resets.length).toBeGreaterThanOrEqual(5);
  for (const v of rest.resets) expect(v, JSON.stringify(rest.resets)).toBe("hidden");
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
  const hovered = { visibility: await reset.evaluate((b) => getComputedStyle(b).visibility), row: await row.boundingBox(), reset: await reset.boundingBox() };
  await page.mouse.move(0, 0);
  // Keyboard: focus the checkbox, then Tab reaches the row's Reset.
  await box.focus();
  await page.keyboard.press("Tab");
  await expect(reset).toBeFocused();
  const focused = { visibility: await reset.evaluate((b) => getComputedStyle(b).visibility), row: await row.boundingBox(), reset: await reset.boundingBox(), ringCut: (await ringOf(reset)).cut };
  console.log("RESET-STATES", JSON.stringify({ before, resetBefore, hovered, focused }));
  expect(hovered.visibility).toBe("visible");
  expect(focused.visibility).toBe("visible");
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

test("the Sidebar tab has one row rhythm and each row says where it reaches", async ({ page }) => {
  await openSettings(page, "Tab rhythm");
  await page.getByRole("tab", { name: "Sidebar", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const report = await panel.locator(".settings-form").evaluateAll((forms) =>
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
  expect(report.flatMap((f) => f.reach).length).toBeGreaterThanOrEqual(5);
  expect(pitches.size, JSON.stringify(report)).toBe(1);
  for (const f of report) {
    expect(f.reach.every(Boolean), JSON.stringify(report)).toBe(true);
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
  const note = dialog.getByRole("status");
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
  await page.getByRole("tab", { name: "Sidebar" }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
});
