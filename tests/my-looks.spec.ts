import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY08: looks. The default look changes nothing (tests/my-defaults.spec.ts is the guard);
// each built-in look changes --paper; a look file with an unknown token is refused.
test.use({ viewport: { width: 1440, height: 900 } });

const LOOKS = ["paper", "sepia", "night", "high-contrast"] as const;
const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/t420-shots" : "";

async function chooseLook(page: Page, id: string) {
  await page.addInitScript((value) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": value }) }));
  }, id);
}
const paper = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    probe.style.color = "var(--paper)";
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });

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

for (const id of LOOKS) {
  test(`look ${id} changes --paper and paints the page`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await chooseLook(page, id);
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    const value = await paper(page);
    // High contrast's day version is white, so the proof is that the look painted its own --paper.
    expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).toContain("--paper");
    await expect(page.locator(".library")).toHaveCSS("background-color", value);
    await create(page, `Look ${id}`);
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await expect(editor).toBeVisible();
    await editor.fill("A paragraph written in this look.");
    if (SHOTS) {
      // Let the editor's dimming transition finish before the picture.
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/${id}-light-writing.png` });
    }
  });
}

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

const dual = ["night", "high-contrast"] as const;
const night = { "--paper": "rgb(20, 22, 28)" } as const;

for (const id of ["default", ...LOOKS]) {
  test(`look ${id}: dark scheme writing page screenshot`, async ({ page }) => {
    test.skip(!SHOTS, "pictures only");
    await page.emulateMedia({ colorScheme: "dark" });
    await chooseLook(page, id);
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    await create(page, `Dark ${id}`);
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await editor.fill("A paragraph written in this look.");
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/${id}-dark-writing.png` });
  });
}

test("default look: light writing page screenshot", async ({ page }) => {
  test.skip(!SHOTS, "pictures only");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await create(page, "Light default");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("A paragraph written in this look.");
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/default-light-writing.png` });
});

for (const id of dual) {
  test(`${id} follows the Mac: day when light, night when dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await chooseLook(page, id);
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    const day = await paper(page);
    expect(day).toBe(id === "night" ? "rgb(244, 246, 251)" : "rgb(255, 255, 255)");
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined();
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => paper(page)).toBe(id === "night" ? night["--paper"] : "rgb(0, 0, 0)");
  });
}

for (const id of ["paper", "sepia"] as const) {
  test(`${id} stays put when the Mac goes dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await chooseLook(page, id);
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
  await chooseLook(page, id);
  await page.goto("/");
  await create(page, "Theme row");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
}

for (const id of ["paper", "sepia"] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${id}: the Theme row is dimmed and says the look sets it (${scheme})`, async ({ page }) => {
      await openAppearance(page, id, scheme);
      const field = page.locator(".settings-field--dimmed");
      await expect(field).toHaveAttribute("aria-disabled", "true");
      await expect(field).toHaveAttribute("inert", "");
      await expect(field).toHaveCSS("opacity", "0.5");
      await expect(page.getByRole("status").filter({ hasText: "Set by the" })).toContainText(`${id === "paper" ? "Paper" : "Sepia"} look`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/theme-row-dimmed-${id}-${scheme}.png` });
    });
  }
}

test("a look with two versions gives the Theme row back", async ({ page }) => {
  await openAppearance(page, "night", "light");
  const field = page.locator(".settings-field--dimmed");
  await expect(field).not.toHaveAttribute("inert", "");
  await expect(field).toHaveCSS("opacity", "1");
  await expect(page.getByRole("status").filter({ hasText: "Set by the" })).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/theme-row-active-night-light.png` });
});
