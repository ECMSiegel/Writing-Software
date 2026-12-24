import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { create } from "./pages-helpers";

const SHOT_DIR = path.resolve("node_modules/.cache/personal-word-beta/v7/ST-10-shots");

async function openGoals(page: Page, title: string) {
  await create(page, title);
  const settingsBtn = page.getByRole("button", { name: "Settings", exact: true });
  if (!(await settingsBtn.isVisible())) {
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  }
  await settingsBtn.click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Goals", exact: true })).toBeVisible();
}

async function resolveTokenColor(page: Page, token: string): Promise<string> {
  return page.evaluate((varName) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${varName})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}

async function settleAnimations(page: Page) {
  await page.evaluate(async () => {
    for (const anim of document.getAnimations()) {
      try {
        anim.finish();
      } catch {
        // ignore infinite animations
      }
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test("Goals baseline uses Dec 12, 2026 form, number fields show Not set + words, and empty Deadline is muted", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await openGoals(page, "ST-10 Goals check");

  // 1. Baseline line reads "Dec 12, 2026"-form (not ISO 2026-12-12) and matches local today.
  const expectedDay = await page.evaluate(() =>
    new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date()),
  );
  const baseline = page.locator(".settings-help").filter({ hasText: "Current baseline:" });
  await expect(baseline).toBeVisible();
  const baselineText = (await baseline.textContent()) ?? "";
  expect(baselineText).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  expect(baselineText).toMatch(/Current baseline: [\d,]+ words on [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
  expect(baselineText).toContain(`on ${expectedDay}.`);

  // 2. Both number inputs have placeholder "Not set" and a "words" unit beside them.
  for (const label of ["Total word goal", "Daily word goal"]) {
    const row = page.locator(".settings-field").filter({ hasText: label });
    const input = page.getByLabel(label, { exact: true });
    await expect(input).toHaveAttribute("placeholder", "Not set");
    await expect(row.locator(".settings-unit")).toHaveText("words");
  }

  // 3. Empty Deadline carries data-empty and its digits/separators use --muted in light and dark; filled clears data-empty and uses --text.
  const deadline = page.getByLabel("Deadline", { exact: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expect(deadline).toHaveValue("");
    await expect(deadline).toHaveAttribute("data-empty", "");

    const mutedColor = await resolveTokenColor(page, "--muted");
    const textColor = await resolveTokenColor(page, "--text");
    const emptyColor = await deadline.evaluate((el) => getComputedStyle(el).color);
    expect(emptyColor, `${scheme} empty Deadline color`).toBe(mutedColor);

    await deadline.fill("2026-12-31");
    await expect(deadline).not.toHaveAttribute("data-empty");
    const filledColor = await deadline.evaluate((el) => getComputedStyle(el).color);
    expect(filledColor, `${scheme} filled Deadline color`).toBe(textColor);

    // Clear back via Reset and verify data-empty + muted return.
    const deadlineRow = page.locator(".settings-field").filter({ hasText: "Deadline" });
    await deadlineRow.hover();
    await deadlineRow.locator("button.settings-reset").click();
    await expect(deadline).toHaveValue("");
    await expect(deadline).toHaveAttribute("data-empty", "");
  }
});

test("Goals has no Goal day row", async ({ page }) => {
  await openGoals(page, "No goal day");
  await expect(page.getByLabel("Goal scope", { exact: true })).toBeVisible();
  await expect(page.getByRole("tabpanel").getByText("Goal day")).toHaveCount(0);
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

test("Goals screenshots at 2560 x 1415 and 1240 x 840, empty and filled, light and dark", async ({ page }) => {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  await openGoals(page, "ST-10 Shots");

  for (const vp of [
    { name: "2560", width: 2560, height: 1415 },
    { name: "1240", width: 1240, height: 840 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });

      // Empty state
      await page.getByLabel("Total word goal", { exact: true }).fill("");
      await page.getByLabel("Daily word goal", { exact: true }).fill("");
      await page.getByLabel("Deadline", { exact: true }).fill("");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await settleAnimations(page);
      await page.screenshot({
        path: path.join(SHOT_DIR, `goals-${vp.name}-empty-${scheme}.png`),
        animations: "disabled",
      });

      // Filled state
      await page.getByLabel("Total word goal", { exact: true }).fill("50000");
      await page.getByLabel("Daily word goal", { exact: true }).fill("1000");
      await page.getByLabel("Deadline", { exact: true }).fill("2026-12-31");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await settleAnimations(page);
      await page.screenshot({
        path: path.join(SHOT_DIR, `goals-${vp.name}-filled-${scheme}.png`),
        animations: "disabled",
      });
    }
  }
});
