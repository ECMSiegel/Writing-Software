import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";

// WebKit's plain Tab skips buttons, as Safari does.
const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

// J1: Settings groups fold by their names and stay folded. A search, a row used in the results and a "show me"
// link from the results all open the group they land in.

const KEY = "personal-word.settingsFolded";
const SHOTS = process.env.ST_FOLD_SHOTS;

const heading = (dialog: Locator, name: string) => dialog.getByRole("heading", { level: 2, name, exact: true });
const fold = (dialog: Locator, name: string) => heading(dialog, name).getByRole("button");
const group = (dialog: Locator, name: string) =>
  dialog.locator("section.settings-section").filter({ has: dialog.page().getByRole("heading", { level: 2, name, exact: true }) });
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);
const results = (dialog: Locator) => dialog.getByRole("region", { name: "Search results" });

/** Writes nothing; true when the element lies wholly inside the panel that scrolls it. */
const inPanel = (target: Locator) =>
  target.evaluate((el) => {
    const panel = el.closest(".tabs-panel")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return box.height > 0 && box.top >= panel.top - 0.5 && box.bottom <= panel.bottom + 0.5;
  });

async function open(page: Page, title: string, tab: string) {
  await create(page, title);
  return openSettings(page, tab);
}

test("a group folds by its name, stays folded and leaves the Tab order", async ({ page }) => {
  let dialog = await open(page, "Fold memory", "Writing");
  const toolbarRow = dialog.getByLabel("Hide the toolbar");
  await expect(toolbarRow).toBeVisible();
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("region", { name: "Focus mode" })).toBeVisible();
  await fold(dialog, "Focus mode").click();
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "false");
  await expect(toolbarRow).toBeHidden();

  // Tab goes from the folded heading straight to the next heading.
  await fold(dialog, "Focus mode").focus();
  await page.keyboard.press(TAB);
  await expect(fold(dialog, "Toolbar and strip")).toBeFocused();
  // Space and Enter fold and open by key, and focus stays on the heading.
  await page.keyboard.press("Space");
  await expect(fold(dialog, "Toolbar and strip")).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(fold(dialog, "Toolbar and strip")).toHaveAttribute("aria-expanded", "true");
  await expect(fold(dialog, "Toolbar and strip")).toBeFocused();

  await closeSettings(page);
  dialog = await openSettings(page, "Writing");
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "false");
  await expect(dialog.getByLabel("Hide the toolbar")).toBeHidden();
  expect(JSON.parse((await stored(page))!)).toEqual({ "writing:Focus mode": true, "writing:Toolbar and strip": false });

  // Still folded after a reload: it is kept with the app, not with the window.
  await page.reload();
  await page.getByRole("button", { name: /Fold memory/ }).first().click();
  dialog = await openSettings(page, "Writing");
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "false");
});

test("the arrow turns after a click and is simply turned after a key", async ({ page }) => {
  const dialog = await open(page, "Fold arrow", "Writing");
  // Slow the turn, so that a running one cannot end before it is counted.
  await page.evaluate(() => document.documentElement.style.setProperty("--duration-fast", "10s"));
  const button = fold(dialog, "Focus mode");
  // Counts, then ends the turn so that the next step starts at rest.
  const turns = () => button.locator(".group-chevron").evaluate((el) => {
    const running = el.getAnimations();
    for (const a of running) a.finish();
    return running.length;
  });
  for (const [how, open, count] of [["click", "false", 1], ["Enter", "true", 0], ["Space", "false", 0], ["click", "true", 1]] as const) {
    if (how === "click") await button.click();
    else {
      await button.focus();
      await page.keyboard.press(how);
    }
    await expect(button, how).toHaveAttribute("aria-expanded", open);
    expect(await turns(), how).toBe(count);
  }
});

test("the blocks are groups too, and each folds", async ({ page }) => {
  const dialog = await open(page, "Fold blocks", "General");
  for (const [tab, name] of [["General", "Updates"], ["General", "Reset"], ["Goals", "Goals"], ["Storage", "Storage"]] as const) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    await expect(fold(dialog, name), name).toHaveAttribute("aria-expanded", "true");
    const rows = group(dialog, name).getByRole("region", { name });
    await expect(rows, name).toBeVisible();
    await fold(dialog, name).click();
    await expect(fold(dialog, name), name).toHaveAttribute("aria-expanded", "false");
    await expect(group(dialog, name).locator("input, button:not(.fold-row)").filter({ visible: true }), name).toHaveCount(0);
  }
});

test("with no project open the dialog has no empty group", async ({ page }) => {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(fold(dialog, "Sidebar")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /^Show / })).toHaveCount(0);
  await dialog.getByRole("tab", { name: "Storage", exact: true }).click();
  await expect(fold(dialog, "Storage")).toBeVisible();
});

test("a row used in the search opens its folded group when the search is cleared", async ({ page }) => {
  const dialog = await open(page, "Fold search", "Writing");
  const search = dialog.getByRole("searchbox", { name: "Search settings" });
  const target = () => dialog.locator('[data-setting="prose.longSentence"]');
  for (const how of ["backspace", "escape"] as const) {
    await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
    await fold(dialog, "Prose check").click();
    await expect(target()).toBeHidden();
    await search.fill("long sentence");
    // Used by mouse (pointer down) for Backspace, by key (focus) for Escape.
    const control = results(dialog).locator('[data-setting="prose.longSentence"]').locator("input, button").first();
    if (how === "backspace") await control.click();
    else await control.focus();
    await search.focus();
    if (how === "backspace") await search.fill("");
    else await page.keyboard.press("Escape");
    await expect(fold(dialog, "Prose check"), how).toHaveAttribute("aria-expanded", "true");
    await expect(target(), how).toBeVisible();
    await expect.poll(() => inPanel(target()), { message: how }).toBe(true);
    if (how === "backspace") await expect(search).toBeFocused();
    else expect(await target().evaluate((row) => row.contains(document.activeElement)), "focus is in the row").toBe(true);
  }
  // And a group that was open stays open and is landed on.
  await search.fill("long sentence");
  await results(dialog).locator('[data-setting="prose.longSentence"]').locator("input, button").first().focus();
  await search.focus();
  await page.keyboard.press("Escape");
  await expect(fold(dialog, "Prose check")).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => inPanel(target())).toBe(true);
});

// The first search is left by clearing it, or by pressing a tab.
for (const left of ["cleared", "tab"] as const) test(`a later search that uses no row leaves a folded group folded (first ${left})`, async ({ page }) => {
  const dialog = await open(page, `Fold unused ${left}`, "Writing");
  const search = dialog.getByRole("searchbox", { name: "Search settings" });
  await search.fill("long sentence");
  await results(dialog).locator('[data-setting="prose.longSentence"]').locator("input, button").first().focus();
  await search.focus();
  if (left === "cleared") await search.fill("");
  else await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  await expect(results(dialog)).toHaveCount(0);
  await fold(dialog, "Prose check").click();
  const kept = await stored(page);
  for (const how of ["backspace", "escape"] as const) {
    await search.fill("caret");
    await expect(results(dialog)).toBeVisible();
    if (how === "backspace") await search.fill("");
    else await page.keyboard.press("Escape");
    await expect(results(dialog), how).toHaveCount(0);
    await expect(fold(dialog, "Prose check"), how).toHaveAttribute("aria-expanded", "false");
    expect(await stored(page), how).toBe(kept);
  }
});

test("a show-me link in the results opens its folded group and lands on it, by mouse and by key", async ({ page }) => {
  const dialog = await open(page, "Fold links", "Appearance");
  const search = dialog.getByRole("searchbox", { name: "Search settings" });
  await page.setViewportSize({ width: 1240, height: 560 });
  for (const [query, link, tab, name] of [
    ["sidebar rows", "Sidebar rows", "Appearance", "Sidebar"],
    ["typeface", "Interface font", "Appearance", "Font and size"],
    ["folder", "Storage location", "Storage", "Storage"],
    ["deadline", "Goals", "Goals", "Goals"],
  ] as const) {
    for (const how of ["mouse", "key"] as const) {
      await dialog.getByRole("tab", { name: tab, exact: true }).click();
      if ((await fold(dialog, name).getAttribute("aria-expanded")) === "true") await fold(dialog, name).click();
      await dialog.getByRole("tab", { name: "General", exact: true }).click();
      await search.fill(query);
      const button = results(dialog).getByRole("button", { name: link, exact: true });
      if (how === "mouse") await button.click();
      else {
        await button.focus();
        await page.keyboard.press("Enter");
      }
      await expect(dialog.getByRole("tab", { name: tab, exact: true }), `${link} ${how}`).toHaveAttribute("aria-selected", "true");
      await expect(fold(dialog, name), `${link} ${how}`).toHaveAttribute("aria-expanded", "true");
      await expect.poll(() => inPanel(heading(dialog, name)), { message: `${link} ${how}` }).toBe(true);
      await expect.poll(() => inPanel(group(dialog, name).getByRole("region", { name }).locator("button, input").first()), { message: `${link} ${how}: a row` }).toBe(true);
      if (how === "key") await expect(fold(dialog, name), `${link} by key`).toBeFocused();
    }
  }
});

test("the fade follows a fold", async ({ page }) => {
  // Tall enough that Appearance with every group folded fits, and short enough that it does not when open.
  await page.setViewportSize({ width: 1240, height: 840 });
  const dialog = await open(page, "Fold fade", "Writing");
  const panel = dialog.getByRole("tabpanel");
  await expect(panel).toHaveAttribute("data-scroll-bottom", "1");
  for (const button of await panel.locator(".fold-row").all()) await button.click();
  // The template list is not a group (card J7 removes it), so it may keep the panel long.
  const fits = () => panel.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop <= 1);
  await panel.evaluate((el) => { el.scrollTop = 0; });
  await expect.poll(async () => (await panel.getAttribute("data-scroll-bottom")) === null).toBe(await fits());
  // Appearance has no such block: folding every group there ends the fade.
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(panel).toHaveAttribute("data-scroll-bottom", "1");
  for (const button of await panel.locator(".fold-row").all()) await button.click();
  await expect(panel).not.toHaveAttribute("data-scroll-bottom", /./);
});

test("the heading row: size, width, left edge, whole names, and --space-6 between groups", async ({ page }) => {
  const dialog = await open(page, "Fold look", "Writing");
  for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const m = await dialog.getByRole("tabpanel").evaluate((panel) => {
      const probe = panel.appendChild(document.createElement("span"));
      probe.style.cssText = "font-size:var(--type-body);display:block;width:var(--space-6)";
      const body = getComputedStyle(probe).fontSize;
      const space = probe.getBoundingClientRect().width;
      probe.remove();
      const sections = [...panel.querySelectorAll<HTMLElement>("section.settings-section")];
      const out = sections.map((section) => {
        const h2 = section.querySelector("h2");
        const button = h2?.querySelector("button");
        const title = button?.querySelector<HTMLElement>(".fold-title");
        const label = section.querySelector<HTMLElement>(".settings-field > .settings-label:not([aria-hidden])");
        return {
          name: h2?.textContent ?? "", size: h2 && getComputedStyle(h2).fontSize, buttonSize: button && getComputedStyle(button).fontSize,
          widthGap: button ? section.getBoundingClientRect().width - button.getBoundingClientRect().width : null,
          edge: title && label ? title.getBoundingClientRect().left - label.getBoundingClientRect().left : null,
          cut: title ? title.scrollWidth - title.clientWidth : 0,
          // The space under a group is its own foot (layout.css, .columns-2), so measure from what it holds.
          top: section.getBoundingClientRect().top, bottom: section.lastElementChild!.getBoundingClientRect().bottom,
        };
      });
      return { body, space, out };
    });
    for (const s of m.out.filter((s) => s.name)) {
      expect(s.size, `${tab} ${s.name}`).toBe(m.body);
      expect(s.buttonSize, `${tab} ${s.name}`).toBe(m.body);
      expect(Math.abs(s.widthGap!), `${tab} ${s.name} button width`).toBeLessThanOrEqual(0.5);
      if (s.edge !== null) expect(Math.abs(s.edge), `${tab} ${s.name} left edge`).toBeLessThanOrEqual(0.5);
      expect(s.cut, `${tab} ${s.name} whole`).toBeLessThanOrEqual(0);
    }
    for (let i = 1; i < m.out.length; i++) expect(Math.abs(m.out[i]!.top - m.out[i - 1]!.bottom - m.space), `${tab} ${m.out[i]!.name} space above`).toBeLessThanOrEqual(0.5);
  }
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  const box = (await fold(dialog, "Focus mode").boundingBox())!;
  await page.mouse.click(box.x + box.width - 3, box.y + box.height / 2);
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "false");
  // A search result's heading has the same size.
  await dialog.getByRole("searchbox", { name: "Search settings" }).fill("sidebar");
  const sizes = await results(dialog).getByRole("heading", { level: 2 }).evaluateAll((all) => all.map((h) => getComputedStyle(h).fontSize));
  const body = await results(dialog).evaluate((el) => {
    const probe = el.appendChild(document.createElement("span"));
    probe.style.fontSize = "var(--type-body)";
    const size = getComputedStyle(probe).fontSize;
    probe.remove();
    return size;
  });
  expect(new Set(sizes)).toEqual(new Set([body]));
});

test("a focused heading shows its whole ring round its name, the first one too", async ({ page }) => {
  const dialog = await open(page, "Fold ring", "General");
  await dialog.getByRole("tab", { name: "General", exact: true }).focus();
  await page.keyboard.press(TAB);
  const first = dialog.getByRole("tabpanel").locator(".fold-row").first();
  await expect(first).toBeFocused();
  const m = await first.evaluate((el) => {
    const title = el.querySelector(".fold-title")!;
    const s = getComputedStyle(title);
    const panel = el.closest(".tabs-panel")!.getBoundingClientRect();
    const box = title.getBoundingClientRect();
    const reach = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
    return {
      row: getComputedStyle(el).outlineColor,
      drawn: s.outlineStyle !== "none" && s.outlineColor !== "rgba(0, 0, 0, 0)",
      clear: parseFloat(s.outlineOffset), top: box.top - reach - panel.top, left: box.left - reach - panel.left,
    };
  });
  expect(m.drawn, JSON.stringify(m)).toBe(true);
  expect(m.row, "the ring is round the name, not the row").toBe("rgba(0, 0, 0, 0)");
  expect(m.clear, "the ring does not cross the name").toBeGreaterThan(0);
  for (const side of ["top", "left"] as const) expect(m[side], `${side} ${JSON.stringify(m)}`).toBeGreaterThanOrEqual(-0.5);
});

test("Reset everything leaves folds alone, and the setup file does not hold them", async ({ page }) => {
  const dialog = await open(page, "Fold reset", "Writing");
  await fold(dialog, "Focus mode").click();
  const kept = await stored(page);
  await dialog.getByRole("tab", { name: "General", exact: true }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save..." }).click();
  const text = readFileSync((await (await download).path())!, "utf8");
  expect(text).not.toContain("settingsFolded");
  expect(text).not.toContain("writing:Focus mode");
  await dialog.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: /Undo/ })).toBeVisible();
  expect(await stored(page)).toBe(kept);
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  await expect(fold(dialog, "Focus mode")).toHaveAttribute("aria-expanded", "false");
});

// Pictures: every tab with one group folded, at the three widths of the card. ST_FOLD_SHOTS=1.
for (const size of [{ width: 2560, height: 1440 }, { width: 1240, height: 840 }, { width: 850, height: 600 }]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`J1 shots at ${size.width} x ${size.height}, ${scheme}`, async ({ page }, testInfo) => {
      test.skip(!SHOTS, "set ST_FOLD_SHOTS=1 to save the pictures");
      await page.setViewportSize({ width: 1240, height: 840 });
      await page.emulateMedia({ colorScheme: scheme });
      await create(page, `Fold shots ${size.width} ${scheme}`);
      const dialog = await openSettings(page, "General");
      await page.setViewportSize(size);
      for (const tab of ["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"]) {
        await dialog.getByRole("tab", { name: tab, exact: true }).click();
        await page.mouse.move(0, 0);
        await page.screenshot({ path: testInfo.outputPath(`j1-${tab}-${size.width}-${scheme}.png`) });
        const second = dialog.getByRole("tabpanel").locator(".fold-row").nth(1);
        if (await second.count()) {
          await second.click();
          await page.mouse.move(0, 0);
          await page.screenshot({ path: testInfo.outputPath(`j1-${tab}-folded-${size.width}-${scheme}.png`), animations: "disabled" });
          await second.click();
        }
        const end = dialog.getByRole("tabpanel");
        if (await end.evaluate((el) => el.scrollHeight > el.clientHeight + 1)) {
          await end.evaluate((el) => { el.scrollTop = el.scrollHeight; });
          await page.screenshot({ path: testInfo.outputPath(`j1-${tab}-end-${size.width}-${scheme}.png`) });
          await end.evaluate((el) => { el.scrollTop = 0; });
        }
      }
      await dialog.getByRole("tab", { name: "General", exact: true }).click();
      await dialog.getByRole("tab", { name: "General", exact: true }).focus();
      await page.keyboard.press(TAB);
      await page.screenshot({ path: testInfo.outputPath(`j1-focus-first-${size.width}-${scheme}.png`) });
      await dialog.getByRole("searchbox", { name: "Search settings" }).fill("sidebar");
      await page.screenshot({ path: testInfo.outputPath(`j1-search-${size.width}-${scheme}.png`) });
    });
  }
}
