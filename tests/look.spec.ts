// The look test over every surface in tests/look-surfaces, then the controls: each fault it exists to catch
// is put into the running app and has to be reported.
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { checkSurface, inside, loadSurfaces, lookTests, uniqueNames, type LookSurface } from "./look-surfaces/types";

const surfaces = await loadSurfaces("tests/look-surfaces");
lookTests(surfaces);

const surface = (name: string) => surfaces.find((s) => s.name === name)!;

async function openSidebar(page: Page): Promise<LookSurface> {
  await page.setViewportSize({ width: 1440, height: 900 });
  const found = surface("seed-sidebar");
  await found.open(page);
  expect(await checkSurface(page, found)).toEqual([]);
  return found;
}

test("control: a folder with no surface file fails, and so does a repeated name", async ({}, testInfo) => {
  const empty = testInfo.outputPath("no-surfaces");
  mkdirSync(empty, { recursive: true });
  await expect(loadSurfaces(empty)).rejects.toThrow("no surface files");
  expect(() => uniqueNames([surface("seed-dialog"), surface("seed-dialog")])).toThrow("seed-dialog");
});

test("control: the second sidebar icon nudged 3 px is reported", async ({ page }) => {
  const found = await openSidebar(page);
  await page.locator(".sidebar .group-title > svg").nth(1).evaluate((el) => { (el as SVGElement).style.transform = "translateX(3px)"; });
  expect((await checkSurface(page, found)).join("\n")).toMatch(/\[edge\] left ink edges differ/);
});

test("control: a row at 40 px is reported", async ({ page }) => {
  const found = await openSidebar(page);
  await page.locator(".sidebar-groups .group-heading").nth(1).evaluate((el) => { (el as HTMLElement).style.minHeight = "40px"; });
  expect((await checkSurface(page, found)).join("\n")).toMatch(/\[rows\] \.sidebar-groups \.group-heading #2 is 40 px high/);
});

test("control: a selector with no visible match is reported", async ({ page }) => {
  await openSidebar(page);
  const nothing: LookSurface = { name: "none", open: async () => {}, checks: [{ kind: "apart", items: [".no-such-thing"] }] };
  expect(await checkSurface(page, nothing)).toEqual(["none [apart] nothing matches .no-such-thing"]);
});

test("control: a cut focus ring is reported; a label with no ring in the same box passes", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    const host = document.body.appendChild(document.createElement("div"));
    host.style.cssText = "position:fixed;inset:100px auto auto 100px;width:200px;z-index:99";
    host.innerHTML = '<div style="overflow:hidden"><button type="button" id="probe-button" style="width:200px">Ring</button></div>'
      + '<div style="overflow:hidden"><label id="probe-label" style="display:block;width:200px">No ring</label></div>'
      + '<div style="width:40px"><span id="probe-text" style="display:block;overflow:hidden;white-space:nowrap">A name far too long</span></div>';
  });
  expect((await inside(page, ["#probe-button"])).join("\n")).toContain("cut by div: left by 3.0");
  expect(await inside(page, ["#probe-label"])).toEqual([]);
  expect((await inside(page, ["#probe-text"])).join("\n")).toContain('text cut: "A name far too long"');
  expect(await inside(page, ["#probe-text"], { shortened: "#probe-text" })).toEqual([]);
});

test("control: a height rule under the Color palette only is reported by the Color run", async ({ page }) => {
  const rule = ':root[data-palette="color"] .sidebar-groups .group-heading { min-height: 40px; }';
  const found = await openSidebar(page);
  await page.addStyleTag({ content: rule });
  expect(await checkSurface(page, found)).toEqual([]);
  await page.addInitScript(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette: "color" })));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  await page.addStyleTag({ content: rule });
  await expect(page.locator(".sidebar-groups .group-heading").first()).toBeVisible();
  expect((await checkSurface(page, found)).join("\n")).toMatch(/\[rows\].*40 px high/);
});
