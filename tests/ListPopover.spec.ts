import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// J10: Settings > Writing shows "Customise toolbar" and "Footer items" as a "Choose..." button that opens the list.

const LISTS = [
  { id: "toolbar.order", name: "Customise toolbar", row: "data-toolbar-setting-group" },
  { id: "footer.items", name: "Footer items", row: "data-footer-item" },
] as const;

const setting = (dialog: Locator, id: string) => dialog.locator(`[data-setting="${id}"]`);
const choose = (dialog: Locator, id: string) => setting(dialog, id).getByRole("button", { name: /^Choose\.\.\./ });
const list = (dialog: Locator, id: string) => setting(dialog, id).locator(".popover");
const order = (rows: Locator, attr: string) => rows.evaluateAll((all, a) => all.map((r) => r.getAttribute(a)), attr);
const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const settled = async (page: Page) => {
  await frames(page);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
};

async function open(page: Page, settings: Record<string, unknown> = {}, size = { width: 1440, height: 900 }, folded: string[] = []) {
  await page.addInitScript(([s, f]) => {
    if (Object.keys(s).length) localStorage.setItem("folio.workspace.settings", JSON.stringify(s));
    if (f.length) localStorage.setItem("personal-word.settingsFolded", JSON.stringify(Object.fromEntries(f.map((name) => [`writing:${name}`, true]))));
  }, [settings, folded] as const);
  await page.setViewportSize(size);
  await create(page, "Choose lists");
  return openSettings(page, "Writing");
}

/** The open list's rows: their heights, the distance from one to the next, and where their boxes stand. */
const rowsOf = (popup: Locator) => popup.getByRole("listitem").evaluateAll((all) => all.map((row) => {
  const r = row.getBoundingClientRect();
  return { top: r.top, height: r.height, box: row.querySelector("input")!.getBoundingClientRect().left };
}));

async function evenRows(popup: Locator, what: string) {
  const rows = await rowsOf(popup);
  expect(rows.length, `${what}: rows`).toBeGreaterThan(5);
  for (const [i, row] of rows.entries()) {
    expect(Math.abs(row.height - 32), `${what}: row ${i} is ${row.height} high`).toBeLessThan(0.5);
    expect(Math.abs(row.box - rows[0]!.box), `${what}: box ${i}`).toBeLessThan(0.5);
    if (i) expect(Math.abs(row.top - rows[i - 1]!.top - 32), `${what}: pitch at ${i}`).toBeLessThan(0.5);
  }
}

for (const density of ["regular", "compact"] as const) {
  test(`each list opens from its Choose... button, rows 32 apart, the first box taken (${density})`, async ({ page }) => {
    const dialog = await open(page, density === "compact" ? { "appearance.density": "compact" } : {});
    expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--density"))).toBe(density === "compact" ? "0.9" : "");
    for (const { id, name, row } of LISTS) {
      await expect(choose(dialog, id)).toHaveText("Choose...");
      await expect(choose(dialog, id)).toHaveAttribute("aria-expanded", "false");
      await expect(setting(dialog, id).locator(`[${row}]`)).toHaveCount(0);
      await choose(dialog, id).click();
      await expect(choose(dialog, id)).toHaveAttribute("aria-expanded", "true");
      const popup = list(dialog, id);
      await expect(popup).toHaveAttribute("aria-label", name);
      await expect(popup.locator("input:not([disabled])").first()).toBeFocused();
      await settled(page);
      await evenRows(popup, name);
      const [button, box] = [(await choose(dialog, id).boundingBox())!, (await popup.boundingBox())!];
      expect(Math.abs(box.x - button.x), `${name}: left edge`).toBeLessThan(0.5);
      // The button is the toggle: a second press shuts the list and does not open it again.
      await choose(dialog, id).click();
      await expect(popup).toHaveCount(0);
      await expect(choose(dialog, id)).toHaveAttribute("aria-expanded", "false");
    }
  });
}

test("by keyboard: Enter opens, Alt+Arrows reorder, Escape shuts only the list and goes back to the button", async ({ page }) => {
  const dialog = await open(page);
  for (const { id, name, row } of LISTS) {
    const button = choose(dialog, id);
    await button.focus();
    await page.keyboard.press("Enter");
    const popup = list(dialog, id);
    const first = popup.locator("input:not([disabled])").first();
    await expect(first).toBeFocused();
    expect(await first.evaluate((el) => el.matches(":focus-visible")), `${name}: ring on the first box`).toBe(true);
    // The row's own explanation must not lie over the list it opened.
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    const rows = popup.locator(`[${row}]`);
    const before = await order(rows, row);
    // The row of the first box that can be had (History cannot be switched off).
    const at = await rows.evaluateAll((all) => all.findIndex((r) => !r.querySelector("input")!.disabled));
    const swapped = [...before];
    [swapped[at], swapped[at + 1]] = [swapped[at + 1]!, swapped[at]!];
    await page.keyboard.press("Alt+ArrowDown");
    await expect.poll(() => order(rows, row)).toEqual(swapped);
    await frames(page);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(button).toBeFocused();
    expect(await button.evaluate((el) => el.matches(":focus-visible")), `${name}: ring on the button`).toBe(true);
    // What was ordered is kept: it is there when the list is opened again.
    await page.keyboard.press("Enter");
    await expect(first).toBeFocused();
    // The row's explanation, up again on the button, has gone and has let go of Escape.
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await frames(page);
    expect(await order(rows, row)).toEqual(swapped);
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
  }
});

test("Escape shuts only the list after a press on a box and after a press on the list's own edge", async ({ page }) => {
  const dialog = await open(page);
  // Footer items first: its row has an explanation, which takes one Escape when the keyboard is on the row.
  for (const { id } of [...LISTS].reverse()) {
    const popup = list(dialog, id);
    for (const where of ["box", "edge"] as const) {
      await choose(dialog, id).click();
      await settled(page);
      if (where === "box") {
        const box = popup.locator("input:not([disabled])").nth(1);
        await box.click();
        await box.click();
      } else await popup.click({ position: { x: 3, y: 3 } });
      await expect(popup).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(popup, where).toHaveCount(0);
      await expect(dialog, where).toBeVisible();
      await expect(choose(dialog, id)).toBeFocused();
    }
  }
  // With the list shut, Escape is Settings' again.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("a press outside shuts the list and presses nothing under it", async ({ page }) => {
  const dialog = await open(page);
  const general = dialog.getByRole("tab", { name: "General", exact: true });
  const writing = dialog.getByRole("tab", { name: "Writing", exact: true });
  await choose(dialog, "footer.items").click();
  await general.click();
  await expect(list(dialog, "footer.items")).toHaveCount(0);
  await expect(writing).toHaveAttribute("aria-selected", "true");
  await expect(choose(dialog, "footer.items")).toBeFocused();
  // A box of the page, clear of the list.
  const box = setting(dialog, "focus.hideToolbar").getByRole("checkbox");
  const was = await box.isChecked();
  await choose(dialog, "footer.items").click();
  await settled(page);
  await box.click();
  await expect(list(dialog, "footer.items")).toHaveCount(0);
  expect(await box.isChecked()).toBe(was);
  // The next press is an ordinary one.
  await general.click();
  await expect(general).toHaveAttribute("aria-selected", "true");
});

test("the toolbar and the footer change at once, by a tick and by a drag", async ({ page }) => {
  const dialog = await open(page);
  const bold = page.locator(".format-bar").getByRole("button", { name: /^Bold/ });
  await expect(bold).toHaveCount(1);
  await choose(dialog, "toolbar.order").click();
  const toolbar = list(dialog, "toolbar.order");
  await toolbar.getByRole("checkbox", { name: "Show Marks" }).uncheck();
  await expect(bold).toHaveCount(0);
  await settled(page);
  const rows = toolbar.locator("[data-toolbar-setting-group]");
  const before = await order(rows, "data-toolbar-setting-group");
  const [from, to] = [(await rows.nth(3).boundingBox())!, (await rows.first().boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y - 12, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 3, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await order(rows, "data-toolbar-setting-group"))[0]).toBe(before[3]);
  await expect(toolbar).toBeVisible();
  await page.keyboard.press("Escape");

  await choose(dialog, "footer.items").click();
  await list(dialog, "footer.items").getByRole("checkbox", { name: "Character count" }).check();
  await expect(page.locator(".pane-footer").first()).toHaveText(/character/);
});

// The list is whole, and every row can be reached: in a low window, in the window at its least height, on a big
// screen, at the largest text and with Compact on; with the button near the panel's top and near its bottom.
const FOLDED = ["Focus mode", "PDF", "Prose check", "Page", "Reading", "This document"];
const CASES = [
  { name: "1440x700", size: { width: 1440, height: 700 }, settings: {}, folded: [] },
  { name: "1440x700 largest text, Compact", size: { width: 1440, height: 700 }, settings: { "text.scale": 1.2, "appearance.density": "compact" }, folded: [] },
  { name: "850x600 largest text", size: { width: 850, height: 600 }, settings: { "text.scale": 1.2 }, folded: [] },
  { name: "1440x900 least height, largest text", size: { width: 1440, height: 900 }, settings: { "text.scale": 1.2 }, folded: FOLDED },
  { name: "2560x1440", size: { width: 2560, height: 1440 }, settings: {}, folded: [] },
  { name: "2560x1440 least height", size: { width: 2560, height: 1440 }, settings: {}, folded: FOLDED },
];
for (const { name, size, settings, folded } of CASES) {
  test(`the open list is whole and every row can be reached (${name})`, async ({ page }) => {
    const dialog = await open(page, settings, size, folded);
    for (const { id } of LISTS)
      for (const at of ["start", "end"] as const) {
        const what = `${id}, button at the ${at}`;
        const button = choose(dialog, id);
        await button.evaluate((el, block) => el.scrollIntoView({ block }), at);
        await button.click();
        const popup = list(dialog, id);
        await settled(page);
        const [box, frame] = [(await popup.boundingBox())!, (await dialog.boundingBox())!];
        const panel = (await dialog.getByRole("tabpanel").boundingBox())!;
        for (const [outer, label] of [[{ x: 0, y: 0, ...size }, "the window"], [frame, "the dialog"], [panel, "the panel"]] as const) {
          expect(box.x, `${what}: left of ${label}`).toBeGreaterThanOrEqual(outer.x - 0.5);
          expect(box.y, `${what}: above ${label}`).toBeGreaterThanOrEqual(outer.y - 0.5);
          expect(box.x + box.width, `${what}: right of ${label}`).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
          expect(box.y + box.height, `${what}: below ${label}`).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
        }
        expect(box.height, `${what}: room for at least two rows`).toBeGreaterThan(80);
        await evenRows(popup, what);
        expect(await popup.evaluate((el) => el.scrollWidth - el.clientWidth), `${what}: sideways`).toBeLessThanOrEqual(0);
        const boxes = popup.getByRole("checkbox");
        for (let i = 0; i < (await boxes.count()); i++) {
          const reached = await boxes.nth(i).evaluate((input) => {
            input.closest('[role="listitem"]')!.scrollIntoView({ block: "nearest" });
            const r = input.getBoundingClientRect();
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return hit === input;
          });
          expect(reached, `${what}: row ${i} can be reached`).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(popup).toHaveCount(0);
      }
  });
}
