import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";
import { cssColour } from "./helpers/colour";

async function openGoals(page: Page, title: string) {
  await create(page, title);
  await openSettings(page, "Goals");
  await expect(page.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();
}

test("Goals baseline uses Dec 12, 2026 form, number fields show Not set + words, and empty Deadline is muted", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openGoals(page, "ST-10 Goals check");

  const expectedDay = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date()),
  );
  const baseline = page.locator(".settings-help").filter({ hasText: "Current baseline:" });
  await expect(baseline).toBeVisible();
  const baselineText = (await baseline.textContent()) ?? "";
  expect(baselineText).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(baselineText).toMatch(/Current baseline: [\d,]+ words on [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
  expect(baselineText).toContain(`on ${expectedDay}.`);

  for (const label of ["Total word goal", "Daily word goal"]) {
    const row = page.locator(".settings-field").filter({ hasText: label });
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toHaveAttribute("placeholder", "Not set");
    await expect(row.locator(".settings-unit")).toHaveText("words");
  }

  const deadline = page.getByLabel("Deadline", { exact: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(deadline).toHaveValue("");
    await expect(deadline).toHaveAttribute("data-empty", "");

    const mutedColor = await cssColour(page, "var(--muted)");
    const textColor = await cssColour(page, "var(--text)");
    const emptyColor = await deadline.evaluate((el) => getComputedStyle(el).color);
    expect(emptyColor, `${scheme} empty Deadline color`).toBe(mutedColor);

    await deadline.fill("2026-12-31");
    await deadline.press("Enter");
    await expect(deadline).not.toHaveAttribute("data-empty");
    const filledColor = await deadline.evaluate((el) => getComputedStyle(el).color);
    expect(filledColor, `${scheme} filled Deadline color`).toBe(textColor);

    const deadlineRow = page.locator(".settings-field").filter({ hasText: "Deadline" });
    await deadlineRow.hover();
    await deadlineRow.locator("button.settings-reset").click();
    await expect(deadline).toHaveValue("");
    await expect(deadline).toHaveAttribute("data-empty", "");
  }
});

test("At 862 x 682 in Futura and System, each words unit sits within one gap of its input on the same line inside its row", async ({ page }) => {
  await page.setViewportSize({ width: 862, height: 682 });
  await openGoals(page, "ST-10 Geometry");

  for (const fontName of ["Futura", "System"] as const) {
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("button", { name: "Interface font" }).click();
    await page.getByRole("option", { name: fontName, exact: true }).click();
    await page.getByRole("tab", { name: "Goals", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();

    for (const label of ["Total word goal", "Daily word goal"]) {
      const row = page.locator(".settings-field").filter({ hasText: label });
      const metrics = await row.evaluate((rowEl) => {
        const input = rowEl.querySelector<HTMLInputElement>('input[type="number"]');
        const unit = rowEl.querySelector<HTMLElement>(".settings-unit");
        const trail = rowEl.querySelector<HTMLElement>(".row-trail");
        if (!input || !unit || !trail) return null;
        const r = rowEl.getBoundingClientRect();
        const i = input.getBoundingClientRect();
        const u = unit.getBoundingClientRect();
        const t = trail.getBoundingClientRect();
        const gap = parseFloat(getComputedStyle(rowEl).columnGap || getComputedStyle(rowEl).gap || "0");
        return {
          row: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
          input: { left: i.left, right: i.right, top: i.top, bottom: i.bottom, height: i.height },
          unit: { left: u.left, right: u.right, top: u.top, bottom: u.bottom, height: u.height },
          trail: { left: t.left },
          gap,
        };
      });
      expect(metrics, `${fontName} ${label} elements present`).not.toBeNull();
      const m = metrics!;
      const distance = m.unit.left - m.input.right;
      expect(distance, `${fontName} ${label} unit right of input`).toBeGreaterThanOrEqual(0);
      expect(distance, `${fontName} ${label} unit within one gap (${m.gap}px)`).toBeLessThanOrEqual(m.gap + 2);
      const inputMid = (m.input.top + m.input.bottom) / 2;
      const unitMid = (m.unit.top + m.unit.bottom) / 2;
      expect(Math.abs(unitMid - inputMid), `${fontName} ${label} same line`).toBeLessThanOrEqual(2);
      expect(m.unit.height, `${fontName} ${label} single line`).toBeLessThanOrEqual(m.input.height + 2);
      expect(m.unit.left, `${fontName} ${label} inside row left`).toBeGreaterThanOrEqual(m.row.left - 1);
      expect(m.unit.right, `${fontName} ${label} inside row right`).toBeLessThanOrEqual(m.row.right + 1);
      expect(m.unit.right, `${fontName} ${label} clear of trail`).toBeLessThanOrEqual(m.trail.left + 1);
    }
  }
});

test("a refused goal is told beside its box, goes when the next value is right or empty, and never reaches the banner", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openGoals(page, "ST-10 Refused goal");
  const total = page.getByLabel("Total word goal", { exact: true });
  const daily = page.getByLabel("Daily word goal", { exact: true });
  const beside = (label: string) => page.locator(`.settings-field:has([aria-label="${label}"]) + .settings-status`);
  const lines = page.locator(".project-settings .settings-status");
  const said = "Writing goals must be positive whole numbers.";
  const enter = async (box: Locator, text: string) => { await box.fill(text); await box.press("Enter"); };

  await enter(total, "0");
  await expect(beside("Total word goal")).toHaveText(said);
  await expect(page.getByRole("alert")).toHaveCount(0);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`refused-goal-${scheme}.png`) });
  }
  await enter(total, "500");
  await expect(lines).toHaveCount(0);
  await expect(total).toHaveValue("500");

  await enter(total, "-5");
  await expect(beside("Total word goal")).toHaveText(said);
  await expect(total).toHaveValue("500");
  await enter(total, "");
  await expect(lines).toHaveCount(0);

  await enter(daily, "1.5");
  await expect(beside("Daily word goal")).toHaveText(said);
  await enter(daily, "20");
  await expect(lines).toHaveCount(0);

  // Left as it is: nothing is waiting over the writing, and Settings opens clean.
  await enter(daily, "0");
  await expect(beside("Daily word goal")).toHaveText(said);
  await closeSettings(page);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await openSettings(page, "Goals");
  await expect(daily).toHaveValue("20");
  await expect(lines).toHaveCount(0);
});

const beside = (page: Page, label: string) => page.locator(`.settings-field:has([aria-label="${label}"]) + .settings-status`);

test("a goal typed by hand is saved on Enter or on leaving the box, and a refused entry leaves the saved one alone", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openGoals(page, "ST-10 Typed goal");
  const said = "Writing goals must be positive whole numbers.";
  const lines = page.locator(".project-settings .settings-status");
  // The writer's own keys: fill() would skip the states between them.
  const retype = async (box: Locator, text: string, last = "Enter") => {
    await box.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(text);
    await page.keyboard.press(last);
  };
  for (const label of ["Total word goal", "Daily word goal"]) {
    const box = page.getByLabel(label, { exact: true });
    await retype(box, "500");
    await expect(box).toHaveValue("500");
    for (const entry of ["-5", "1.5", "-", "1e"]) {
      await retype(box, entry);
      await expect(box, `${label} ${entry}`).toHaveValue("500");
      await expect(beside(page, label), `${label} ${entry}`).toHaveText(said);
    }
    await retype(box, "0700", "Tab");
    await expect(box).toHaveValue("700");
    await expect(lines).toHaveCount(0);
    await retype(box, "9", "Escape");
    await expect(box).toHaveValue("700");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await retype(box, "");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await expect(box).toHaveValue("");
    await expect(lines).toHaveCount(0);
    // Into an empty box: the half number does not stay behind.
    await retype(box, "-", "Tab");
    await expect(beside(page, label)).toHaveText(said);
    expect(await box.evaluate((el: HTMLInputElement) => el.validity.badInput)).toBe(false);
  }
});

test("a click straight from a goal box onto Goal scope opens it, whether the line under the box comes or goes", async ({ page }) => {
  await openGoals(page, "Goal click");
  const daily = page.getByLabel("Daily word goal", { exact: true });
  const line = page.locator(".settings-form .settings-status");
  for (const [typed, lines] of [["-5", 1], ["300", 0]] as const) {
    await daily.fill(typed);
    // A person's click takes a moment: the box is left at the press.
    await page.getByRole("button", { name: "Goal scope", exact: true }).click({ delay: 120 });
    await expect(page.getByRole("option", { name: "Manuscript and fragments", exact: true })).toBeVisible();
    await expect(line).toHaveCount(lines);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("option")).toHaveCount(0);
  }
});

test("a half-typed deadline leaves the saved one alone", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openGoals(page, "ST-10 Typed deadline");
  const said = "Enter a valid deadline date.";
  const deadline = page.getByLabel("Deadline", { exact: true });
  // The caret goes to the month, then on to the part that is typed in.
  const press = async (...keys: string[]) => { for (const key of keys) await page.keyboard.press(key); };
  const month = async () => { await deadline.focus(); await press("ArrowLeft", "ArrowLeft"); };
  await deadline.fill("2028-12-31");
  await press("Enter");
  await expect(deadline).toHaveValue("2028-12-31");

  // A year typed half way, and a month taken out.
  await month();
  await press("ArrowRight", "ArrowRight");
  await page.keyboard.type("20");
  await press("Enter");
  await expect(deadline).toHaveValue("2028-12-31");
  await expect(beside(page, "Deadline")).toHaveText(said);
  await month();
  await press("Delete", "Enter");
  await expect(deadline).toHaveValue("2028-12-31");
  await expect(beside(page, "Deadline")).toHaveText(said);

  await month();
  await page.keyboard.type("01");
  await press("Escape");
  await expect(deadline).toHaveValue("2028-12-31");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();

  await month();
  await press("Delete", "ArrowRight", "Delete", "ArrowRight", "Delete", "Enter");
  await expect(deadline).toHaveValue("");
  await expect(page.locator(".project-settings .settings-status")).toHaveCount(0);
  await closeSettings(page);
  await openSettings(page, "Goals");
  await expect(deadline).toHaveValue("");
});
