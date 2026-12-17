import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { closeSettings, openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";

// SC-4, SC-18: "Scroll through sections" is declared, kept in the project, and (since SC-18) has its row on
// Writing > Page. Only a stored `true` turns it on.
test.skip(process.env.VITE_SC_DISABLED === "1", "a build with VITE_SC_DISABLED=1 has no row (tests/sc-disabled.spec.ts)");
const KEY = "writing.scrollThroughSections";

type Stored = { id: string; title: string; settings?: Record<string, unknown> };
const storedProjects = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Stored),
  );

// Real keyboard focus (as st-setting-tips does): focus the control before the target without scrolling, then press Tab,
// so the browser itself moves focus. WebKit on a Mac passes over checkboxes with a plain Tab: Option+Tab visits them.
async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  const browserName = page.context().browser()?.browserType().name();
  const ok = await target.evaluate((el) => {
    const sel = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const all = [...document.querySelectorAll<HTMLElement>(sel)].filter((e) => e.tabIndex >= 0 && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden");
    const i = all.indexOf(el as HTMLElement);
    if (i < 1) return false;
    all[i - 1].focus({ preventScroll: true });
    return true;
  });
  expect(ok, "the control has a tabbable neighbour before it").toBe(true);
  await page.keyboard.press(browserName === "webkit" ? "Alt+Tab" : "Tab");
  await expect(target).toBeFocused();
}

test("Settings > Writing: the row sits under Page with the This project mark; ticking it stores true in this project only and the scroll appears; unticking returns the ordinary writer", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3 });
  const [first] = await storedProjects(page);
  // A second project, open now: the tick must reach it and not the first.
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second project");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const second = (await storedProjects(page)).find((p) => p.id !== first.id)!;
  await expect(page.locator(".section-scroll")).toHaveCount(0);

  const dialog = await openSettings(page, "Writing");
  const panel = dialog.getByRole("tabpanel");
  const row = panel.locator(`[data-setting="${KEY}"]`);
  await expect(row).toBeVisible();
  // Under the heading "Page" (the section's own h2), and it says it is for this project.
  const section = row.locator("xpath=ancestor::section[contains(@class,'settings-section')][1]");
  await expect(section.locator("h2")).toHaveText("Page");
  await expect(section.locator("[data-setting]")).toHaveCount(1); // no extra heading, no second row
  await expect(row.locator(".settings-reach")).toHaveText("This project");
  await expect(row.getByRole("checkbox")).not.toBeChecked();
  await row.scrollIntoViewIfNeeded();

  await row.getByRole("checkbox").check();
  await expect.poll(async () => (await storedProjects(page)).find((p) => p.id === second.id)!.settings?.[KEY]).toBe(true);
  expect((await storedProjects(page)).find((p) => p.id === first.id)!.settings?.[KEY]).toBeUndefined();
  await closeSettings(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1); // the scroll appears

  const again = await openSettings(page, "Writing"); // reopening shows it ticked
  await expect(again.getByRole("tabpanel").locator(`[data-setting="${KEY}"]`).getByRole("checkbox")).toBeChecked();
  await again.getByRole("searchbox", { name: "Search settings" }).fill("scroll");
  const results = again.getByRole("region", { name: "Search results" });
  await expect(results.locator(`[data-setting="${KEY}"]`)).toHaveCount(1);
  await again.getByRole("searchbox", { name: "Search settings" }).fill("all sections"); // a keyword
  await expect(results.locator(`[data-setting="${KEY}"]`)).toHaveCount(1);
  await again.getByRole("searchbox", { name: "Search settings" }).fill("one after another"); // the explanation
  await expect(results.locator(`[data-setting="${KEY}"]`)).toHaveCount(1);
  await again.getByRole("searchbox", { name: "Search settings" }).fill("");
  await again.getByRole("tabpanel").locator(`[data-setting="${KEY}"]`).getByRole("checkbox").uncheck();
  await expect.poll(async () => (await storedProjects(page)).find((p) => p.id === second.id)!.settings?.[KEY]).toBe(false);
  await closeSettings(page);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible(); // today's writer
});

// T1078 finding 2 (SD10, card step 6, R6): unticking the row returns the ordinary writer at the caret, not at the start of
// the caret's section. Section 25 runs to several sheets; the caret is at its end, far below its top.
test("unticking the row returns the ordinary writer at the caret, at the end of a far section, in view", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  const words = (k: number) => Array.from({ length: 120 }, (_, i) => `t${k}w${i}`).join(" ");
  await seedSections(page, {
    count: 30, scroll: true,
    blocks: (i) => (i === 24 ? Array.from({ length: 8 }, (_, k) => ({ type: "paragraph", content: [{ type: "text", text: words(k) }] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }]),
  });
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').filter({ hasText: /^Section 25$/ }).click();
  const body = page.getByRole("textbox", { name: "Writing editor, Section 25", exact: true });
  await expect(body).toBeFocused();
  await editorCaughtUp(body);
  await body.evaluate((el: any) => el.editor.commands.setTextSelection(el.editor.state.doc.content.size - 1));
  await editorCaughtUp(body);

  const dialog = await openSettings(page, "Writing");
  await dialog.getByRole("tabpanel").locator(`[data-setting="${KEY}"]`).getByRole("checkbox").uncheck();
  await closeSettings(page);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  const ordinary = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(ordinary).toContainText("t7w119");
  await expect.poll(() => ordinary.evaluate((el: any) => {
    const { state } = el.editor;
    return { atEnd: state.selection.empty && state.selection.from === state.doc.content.size - 1, before: state.doc.textBetween(state.selection.from - 6, state.selection.from) };
  }), { message: "the ordinary writer's caret is at the end of Section 25" }).toEqual({ atEnd: true, before: "t7w119" });
  await expect.poll(() => ordinary.evaluate((el: any) => {
    const view = el.editor.view;
    const c = view.coordsAtPos(view.state.selection.head);
    const b = (el.closest(".writer-scroll") as HTMLElement).getBoundingClientRect();
    return c.top >= b.top - 1 && c.bottom <= b.bottom + 1;
  }), { message: "the caret is in view" }).toBe(true);
});

test("the row's explanation shows by pointer and by keyboard, is described to the control, and Escape hides it", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3 });
  const dialog = await openSettings(page, "Writing");
  const row = dialog.getByRole("tabpanel").locator(`[data-setting="${KEY}"]`);
  const tip = page.getByRole("tooltip");
  const words = /Shows every manuscript section one after another in one scroll/;
  await row.scrollIntoViewIfNeeded();
  await row.locator(".settings-check").hover();
  await expect(tip).toHaveText(words);
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);

  const check = row.getByRole("checkbox");
  await tabTo(page, check);
  await expect(check).toBeFocused();
  await expect(tip).toHaveText(words);
  const tipId = await tip.getAttribute("id");
  expect(tipId).toBeTruthy();
  await expect(check).toHaveAttribute("aria-describedby", new RegExp(`(^|\\s)${tipId}(\\s|$)`));
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible(); // Escape closed the tip, not Settings
  await expect(check).toBeFocused();
});

test("a stored true survives a reload and an edit elsewhere in the project; a second project is unaffected", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true });
  const [seeded] = await storedProjects(page);
  expect(seeded.settings?.[KEY]).toBe(true);

  await page.reload();
  // Since SC-7 a stored `true` draws the scrolling view, where each section's editor carries its title.
  const editor = page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true });
  await expect(editor).toBeVisible();
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type("Edited ");
  // Wait for the edit itself to be saved, then check the value is still there.
  await expect
    .poll(async () => JSON.stringify((await storedProjects(page)).find((p) => p.id === seeded.id)))
    .toContain("Edited ");
  const after = (await storedProjects(page)).find((p) => p.id === seeded.id)!;
  expect(after.settings?.[KEY]).toBe(true);

  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second project");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect.poll(async () => (await storedProjects(page)).length).toBe(2);
  const all = await storedProjects(page);
  const second = all.find((p) => p.id !== seeded.id)!;
  expect(second.settings?.[KEY]).toBeUndefined();
  expect(all.find((p) => p.id === seeded.id)!.settings?.[KEY]).toBe(true);
});

// SHOTS (1): Settings > Writing scrolled to "Page", at rest and with keyboard focus on the row. Question for the reviewer:
// "Under which heading is the row, and does it say it is for this project?"
for (const [w, h] of [[2560, 1415], [1240, 840]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`pictures: the Page group of Settings > Writing at ${w} x ${h}, ${scheme}, at rest and with keyboard focus on the row`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: w, height: h });
      await seedSections(page, { count: 3 });
      const dialog = await openSettings(page, "Writing");
      const row = dialog.getByRole("tabpanel").locator(`[data-setting="${KEY}"]`);
      await row.scrollIntoViewIfNeeded();
      await dialog.getByRole("tabpanel").locator("h2", { hasText: /^Page$/ }).scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      await page.mouse.move(0, 0);
      await page.screenshot({ path: testInfo.outputPath(`page-group-rest-${w}-${scheme}.png`) });
      const check = row.getByRole("checkbox");
      await tabTo(page, check); // real keyboard focus on the checkbox, so the ring and the tip show
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`page-group-focus-${w}-${scheme}.png`) });
    });
  }
}
