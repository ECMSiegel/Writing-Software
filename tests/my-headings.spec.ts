import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { create, para, seedBlocks, setPageView } from "./pages-helpers";

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/my25-shots" : "";
const heading = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const blocks = [
  heading(1, "Alpha chapter"),
  ...Array.from({ length: 30 }, (_, i) => para(`Filler line ${i} of the first chapter with a few more words to fill it.`)),
  heading(2, "Beta part"),
  ...Array.from({ length: 30 }, (_, i) => para(`Filler line ${i} of the second part with a few more words to fill it.`)),
  heading(1, "Gamma chapter"),
  para("The end."),
];

async function open(page: Page, title: string) {
  await create(page, title);
  await seedBlocks(page, blocks);
  await setPageView(page, false);
}

// On the bar when it is wide enough, otherwise one click further in the More menu.
async function openHeadings(page: Page) {
  const direct = page.locator(".format-bar").getByRole("button", { name: "Headings", exact: true });
  if (await direct.count()) await direct.click();
  else {
    await page.mouse.move(640, 500); // the icon dock magnifies under a resting pointer
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
    await page.getByRole("dialog", { name: "More formatting" }).getByRole("button", { name: "Headings", exact: true }).click();
  }
  return page.getByRole("dialog", { name: "Headings" });
}

// The toolbar's Headings panel opens from the bar or from More; reduced motion unmounts a popover at once.
for (const reduced of [false, true]) {
  test(`Headings list moves the editor to a heading (Reduce Motion ${reduced ? "on" : "off"})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await open(page, "Outline wide");
    const panel = await openHeadings(page);
    await expect(panel.getByRole("group", { name: "Headings" }).getByRole("button")).toHaveText(["Alpha chapter", "Beta part", "Gamma chapter"]);
    if (SHOTS && !reduced) {
      mkdirSync(SHOTS, { recursive: true });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
        await page.waitForTimeout(500); // the popover fades in
        await page.screenshot({ path: `${SHOTS}/headings-${scheme}.png` });
      }
    }
    await panel.getByRole("button", { name: "Gamma chapter" }).click();
    await expect(page.getByRole("dialog", { name: "Headings" })).toHaveCount(0);
    const selected = () => page.evaluate(() => window.getSelection()?.toString());
    await expect.poll(selected).toBe("Gamma chapter");
    await expect(page.getByRole("heading", { name: "Gamma chapter" })).toBeInViewport();
  });
}

test("Headings list works from the More menu and with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "Outline narrow");
  await expect(page.locator(".format-bar").getByRole("button", { name: "Headings", exact: true })).toHaveCount(0);
  const panel = await openHeadings(page);
  await expect(panel.getByRole("button", { name: "Beta part" })).toBeVisible();
  await panel.getByRole("button", { name: "Beta part" }).focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Beta part");
});

test("the headings list follows edits", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "Outline follow");
  // Choosing a heading selects its text, so typing replaces it.
  await (await openHeadings(page)).getByRole("button", { name: "Gamma chapter" }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Gamma chapter");
  await page.keyboard.type("Delta chapter");
  const panel = await openHeadings(page);
  await expect(panel.getByRole("group", { name: "Headings" }).getByRole("button")).toHaveText(["Alpha chapter", "Beta part", "Delta chapter"]);
});

test("Table of contents is a project setting that is off by default", async ({ page }) => {
  await create(page, "Contents setting");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="page.toc"]');
  const box = row.getByRole("checkbox", { name: "Table of contents" });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
        return key ? JSON.parse(localStorage.getItem(key) ?? "{}").documentSettings?.toc : null;
      }),
    )
    .toBe(true);
});

// New toolbar groups fold into More first (owner, 2026-12-01): every button the bar had before stays on it.
// The bar without the Headings group is the baseline (the group hidden in Settings), at each width.
async function barButtons(page: Page, width: number, reduced: boolean, hideOutline: boolean) {
  await page.setViewportSize({ width, height: 800 });
  await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
  if (hideOutline)
    await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "toolbar.hidden": ["outline"] }) })));
  await open(page, `Bar ${width}`);
  return page.locator(".format-bar").getByRole("button").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? el.textContent ?? ""));
}

for (const width of [1440, 1280]) {
  for (const reduced of [false, true]) {
    test(`at ${width}px the older bar buttons stay and Headings is reachable (Reduce Motion ${reduced ? "on" : "off"})`, async ({ page, browser }) => {
      const other = await browser.newPage();
      const before = await barButtons(other, width, reduced, true);
      await other.close();
      const now = await barButtons(page, width, reduced, false);
      expect(before).not.toContain("Headings");
      for (const name of before) expect(now, name).toContain(name);
      const panel = await openHeadings(page);
      await expect(panel.getByRole("button", { name: "Beta part" })).toBeVisible();
      await panel.getByRole("button", { name: "Beta part" }).focus();
      await page.keyboard.press("Enter");
      await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("Beta part");
    });
  }
}

// At 1500px (sidebar pinned, as my-format uses) Headings and Text colour fold into More formatting
// (owner answer 2026-12-02 (26)); the Alignment buttons and Page view stay on the bar.
const ALIGN_BUTTONS = ["Align"];
const MOVES_TO_MORE = ["Headings", "Text colour and highlight"];
test("at 1500px Headings and Text colour fold into More, and Alignment and Page view stay on the bar", async ({ page, browser }) => {
  const other = await browser.newPage();
  const before = await barButtons(other, 1500, false, true);
  await other.close();
  const now = await barButtons(page, 1500, false, false);
  expect(before).not.toContain("Headings");
  const folded = before.filter((name) => !now.includes(name));
  expect(folded, `folded: ${folded.join(", ")}`).toEqual(["Text colour and highlight"]);
  for (const name of MOVES_TO_MORE) expect(now, name).not.toContain(name);
  for (const name of [...ALIGN_BUTTONS, "Page view"]) expect(now, name).toContain(name);
  const kept = (names: string[]) => names.filter((name) => before.includes(name) && !MOVES_TO_MORE.includes(name));
  expect(kept(now)).toEqual(kept(before));
  expect(now).toContain("More formatting");

  const openMore = async () => {
    const menu = page.getByRole("dialog", { name: "More formatting" });
    if (!(await menu.isVisible())) {
      await page.mouse.move(640, 500); // the icon dock magnifies under a resting pointer
      await page.getByRole("button", { name: "More formatting", exact: true }).click();
    }
    return menu;
  };
  for (const name of MOVES_TO_MORE) {
    await (await openMore()).getByRole("button", { name, exact: true }).click(); // by mouse
    const item = (await openMore()).getByRole("button", { name, exact: true });
    await item.focus(); // by keyboard
    await expect(item).toBeFocused();
    await page.keyboard.press("Enter");
  }
});
