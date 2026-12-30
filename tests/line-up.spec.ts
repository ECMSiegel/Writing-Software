// The line-up check over every window of the app (rule 21 of the interface checklist, docs/design-system.md), then the
// controls: the faults it exists to catch are put into the running app and have to be reported.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { SURFACES } from "./helpers/galleryStates";
import { lineUp } from "./line-up/check";
import { OPENED_BY, STATES, type State } from "./line-up/states";
import { windows } from "./line-up/windows";
import { loadSurfaces } from "./look-surfaces/types";

const looks = (await loadSurfaces("tests/look-surfaces")).map(({ name, open }): State => ({ name, run: open }));
// `from`: the narrowest window with room for it beside the page.
const states: State[] = [...looks, ...SURFACES.map((s) => (["floating-sidebar", "popover-prose-check"].includes(s.name) ? { ...s, from: 1520 } : s)), ...STATES];
// Both sides of the step where Settings goes to two columns (1500 px), and the owner's window.
const SIZES = [[1240, 840], [1520, 900], [2560, 1415]] as const;

test.describe.configure({ mode: "parallel" });

for (const state of states) for (const [width, height] of SIZES.filter(([w]) => w >= (state.from ?? 0)))
  test(`line-up: ${state.name} ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await state.run(page);
    expect(await lineUp(page, windows)).toEqual([]);
  });

test("every source file with a window in it has a state here, or a reason", () => {
  const WINDOW = /<(ModalFrame|Popover|aside)\b|role="(dialog|menu|listbox|toolbar|complementary)"|className="(notice|find-bar)[ "]/;
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".tsx") && !f.includes(".test.")).map((f) => `src/${f}`);
  expect(Object.keys(OPENED_BY).sort()).toEqual(files.filter((f) => WINDOW.test(readFileSync(f, "utf8"))).sort());
  const names = states.map((s) => s.name);
  expect(Object.values(OPENED_BY).filter((by) => !names.includes(by) && !/^none: .{10}/.test(by))).toEqual([]);
});

const open = async (page: Page, name: string, css = "") => {
  await page.setViewportSize({ width: 1520, height: 900 });
  await states.find((s) => s.name === name)!.run(page);
  if (css) await page.addStyleTag({ content: css });
  return (await lineUp(page, windows)).join("\n");
};

// The three faults of 30 December 2026, which every test let through.
test("control: the X of Settings 19 px too high is reported", async ({ page }) => {
  expect(await open(page, "settings Appearance", ".dialog > .dialog-close { translate: 0 -19px; }")).toMatch(/Settings: button\.dialog-close.*not level with a row/);
});

test("control: the X of Settings 11 px too far right is reported", async ({ page }) => {
  expect(await open(page, "settings Appearance", ".dialog > .dialog-close { translate: 11px 0; }")).toMatch(/Settings: button\.dialog-close.*its right side is 11\.\d px right/);
});

test("control: dropdowns 63 px short of the edge are reported", async ({ page }) => {
  expect(await open(page, "settings Appearance", ".settings-field .dropdown { margin-right: 63px; }")).toMatch(/Settings: button\.dropdown-button.*its right side is 6[23]\.\d px left/);
});

test("control: the X of a side panel inside the edge is reported", async ({ page }) => {
  expect(await open(page, "research-source", ".research-aside > header > button { margin: 0 !important; }")).toMatch(/side panel: button "Close research"/);
});

test("control: a window nobody named is reported, and so is an exception with no reason", async ({ page }) => {
  await open(page, "editor-sidebar");
  await page.evaluate(() => { document.body.appendChild(Object.assign(document.createElement("div"), { role: "dialog", textContent: "New" })); });
  expect((await lineUp(page, windows)).join("\n")).toContain("a window with no lines named");
  expect(await lineUp(page, [...windows, { name: "x", is: ".x", off: [{ item: ".y", why: " " }] }])).toContain("x: .y is let off with no reason");
});
