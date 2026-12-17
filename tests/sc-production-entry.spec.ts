import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// SC-21 step 1: an ordinary build (no VITE_SC_TRIAL=1) holds no copy of the trial harness, and a page that sets the
// harness's global before the scripts run still gets the App.
test.skip(process.env.VITE_SC_TRIAL === "1", "ordinary builds only");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

test("SC-21 production entry: no trial chunk or marker in the build, and a spoofed harness global still gets the App", async ({ page }) => {
  const out = process.env.PW_OUTDIR || "dist";
  const scripts = files(out).filter((f) => f.endsWith(".js"));
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.filter((f) => /sectionTrial/i.test(f)), "no trial chunk").toEqual([]);
  expect(scripts.filter((f) => readFileSync(f, "utf-8").includes("sc-trial-harness")), "no trial marker").toEqual([]);
  expect(scripts.filter((f) => readFileSync(f, "utf-8").includes("__scTrial")), "no trial report").toEqual([]);

  await page.addInitScript(() => {
    (window as unknown as { __SC_TRIAL__: unknown }).__SC_TRIAL__ = {
      sections: [{ id: "s1", content: { type: "doc", content: [{ type: "paragraph" }] } }],
      cap: 1,
      layout: "pages",
    };
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  expect(await page.evaluate(() => "__scTrial" in window)).toBe(false);
  expect(await page.locator("#root").getAttribute("data-sc-trial")).toBeNull();
});
