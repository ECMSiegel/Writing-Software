import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { seedSettings } from "./helpers/settings";
import { cssColour } from "./helpers/colour";

// MY08: looks. The default look changes nothing (tests/my-defaults.spec.ts is the guard);
// each built-in look changes --paper; a look file with an unknown token is refused.
test.use({ viewport: { width: 1440, height: 900 } });

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/t420-shots" : "";

const paper = (page: Page) => cssColour(page, "var(--paper)");

for (const scheme of ["light", "dark"] as const) {
  test(`default look: --paper is today's, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    expect(await paper(page)).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(32, 32, 35)");
    expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).not.toContain("--paper");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/default-${scheme}-projects.png` });
  });
}

test("look sepia changes --paper and paints the page", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await seedSettings(page, { "look.id": "sepia" });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  const value = await paper(page);
  // High contrast's day version is white, so the proof is that the look painted its own --paper.
  expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).toContain("--paper");
  await expect(page.locator(".library")).toHaveCSS("background-color", value);
});

test("a stored look with an unknown token is refused: the default look shows", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    const bad = { id: "bad", name: "Bad", base: "light", tokens: { "--paper": "#112233", "--bogus": "#000" } };
    localStorage.setItem("folio.workspace.looks", JSON.stringify([bad]));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": "bad" }) }));
  });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  expect(await paper(page)).toBe("rgb(255, 255, 255)");
  expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).not.toContain("--paper");
});

test("a good stored custom look is applied", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    const ok = { id: "mine", name: "Mine", base: "light", tokens: { "--paper": "#112233" } };
    localStorage.setItem("folio.workspace.looks", JSON.stringify([ok]));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": "mine" }) }));
  });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  expect(await paper(page)).toBe("rgb(17, 34, 51)");
});

test("night follows the Mac: day when light, night when dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await seedSettings(page, { "look.id": "night" });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  const day = await paper(page);
  expect(day).toBe("rgb(244, 246, 251)");
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => paper(page)).toBe("rgb(20, 22, 28)");
});

for (const id of ["paper"] as const) {
  test(`${id} stays put when the Mac goes dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await seedSettings(page, { "look.id": id });
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    const before = await paper(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(300);
    expect(await paper(page)).toBe(before);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("light");
  });
}

async function openAppearance(page: Page, id: string, scheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme: scheme });
  await seedSettings(page, { "look.id": id });
  await page.goto("/");
  await create(page, "Theme row");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
}

for (const id of ["paper", "sepia"] as const) {
  test(`${id}: the Theme row is dimmed and says the look sets it (light)`, async ({ page }) => {
    await openAppearance(page, id, "light");
    const field = page.locator(".settings-field--dimmed");
    await expect(field).toHaveAttribute("aria-disabled", "true");
    await expect(field).toHaveAttribute("inert", "");
    await expect(field).toHaveCSS("opacity", "0.5");
    await expect(page.getByRole("status").filter({ hasText: "Set by the" })).toContainText(`${id === "paper" ? "Paper" : "Sepia"} look`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/theme-row-dimmed-${id}-light.png` });
  });
}

test("a look with two versions gives the Theme row back", async ({ page }) => {
  await openAppearance(page, "night", "light");
  const field = page.locator(".settings-field--dimmed");
  await expect(field).not.toHaveAttribute("inert", "");
  await expect(field).toHaveCSS("opacity", "1");
  await expect(page.getByRole("status").filter({ hasText: "Set by the" })).toHaveCount(0);
});
