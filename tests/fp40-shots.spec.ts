import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";
const APP_VERSION: string = JSON.parse(readFileSync("package.json", "utf8")).version;

// FP40 screenshots (runs only with FP40_SHOTS=1): the Projects page, the app menu model, About, What's new
// and one dialog, light and dark. Saved through testInfo.outputPath.
test.skip(!process.env.FP40_SHOTS, "FP40 screenshots: run with FP40_SHOTS=1");
const SCHEMES = ["light", "dark"] as const;

test("Projects page, About, What's new and a dialog say Writing Software", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await create(page, "Logo check");
  await page.goto("/");
  await expect(page.locator(".brand")).toHaveAttribute("aria-label", "Writing Software");
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp40-projects-${scheme}.png`) });
    await page.locator(".brand").screenshot({ path: testInfo.outputPath(`fp40-logo-${scheme}.png`) });
  }
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  // Dialogs now show the small logo where "WRITING SOFTWARE" was (owner, 2026-12-07).
  await expect(page.getByRole("dialog").getByRole("img", { name: "Writing Software" })).toBeVisible();
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp40-dialog-${scheme}.png`) });
  }
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText(`Writing Software ${APP_VERSION}`)).toBeVisible();
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp40-about-${scheme}.png`) });
  }
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  await expect(page.getByRole("dialog", { name: `What's new in Writing Software ${APP_VERSION}` })).toBeVisible();
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp40-whatsnew-${scheme}.png`) });
  }
});

test("the app menu model, drawn from the real menu definition", async ({ page }, testInfo) => {
  // menu-app.json is the first group of buildMenuModel(allActions(), ...), dumped by a one-off unit test
  // (the action registry needs Vite's import.meta.glob, which a Playwright spec cannot load).
  const app = JSON.parse(readFileSync("node_modules/.cache/personal-word-beta/fp/FP40/menu-app.json", "utf8")) as {
    title: string; items: { label: string; accelerator?: string; separator?: boolean }[];
  };
  expect(app.title).toBe("Writing Software");
  const rows = app.items.map((i) => (i.separator ? "<hr/>" : `<div class="row"><span>${i.label}</span><span>${i.accelerator ?? ""}</span></div>`)).join("");
  for (const scheme of SCHEMES) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setContent(`<style>:root{color-scheme:light dark}body{font:13px -apple-system,sans-serif;padding:16px}.m{width:260px;border:1px solid #8886;padding:8px}.row{display:flex;justify-content:space-between;padding:3px 8px}h3{margin:0 0 6px;font-size:13px}</style><div class="m"><h3>${app.title}</h3>${rows}</div>`);
    await page.locator(".m").screenshot({ path: testInfo.outputPath(`fp40-menu-${scheme}.png`) });
  }
});
