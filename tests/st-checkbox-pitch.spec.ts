import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// J4: every Settings tick row is the one tick row (box on the group's edge, one row high, no gap in a list), every
// setting says its name in one size and colour, and a number box shows where the keyboard is.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
const groupOf = (page: Page, dialog: Locator, name: string) =>
  dialog.locator(".settings-section").filter({ has: page.getByRole("heading", { name, exact: true }) });

async function open(page: Page, tab: string, size = { width: 1440, height: 900 }) {
  await page.setViewportSize(size);
  await create(page, "Tick rows");
  return openSettings(page, tab);
}

/** A length or colour token, as the page resolves it. */
const token = (page: Page, css: "width" | "color", name: string) => page.evaluate(([prop, v]) => {
  const probe = document.querySelector('[role="dialog"]')!.appendChild(document.createElement("div"));
  probe.style.setProperty(prop!, `var(${v})`);
  const got = getComputedStyle(probe).getPropertyValue(prop!);
  probe.remove();
  return got;
}, [css, name]);

const GROUPS = [["Writing", "Focus mode"], ["Writing", "Prose check"], ["Appearance", "Sidebar"]] as const;

test("tick rows in a group are one row apart, their boxes on the heading's left edge", async ({ page }) => {
  const dialog = await open(page, "Writing");
  const row = parseFloat(await token(page, "width", "--row-height"));
  for (const [tab, name] of GROUPS) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const group = groupOf(page, dialog, name);
    const boxes = await group.getByRole("checkbox").evaluateAll((all) => all.map((b) => { const r = b.getBoundingClientRect(); return { x: r.left, y: r.top }; }));
    const edge = await group.getByRole("heading", { level: 2 }).locator(".fold-title").evaluate((el) => el.getBoundingClientRect().left);
    const pitches = boxes.slice(1).map((b, i) => Math.round((b.y - boxes[i]!.y) * 10) / 10);
    console.log(`J4 pitch ${name}: ${JSON.stringify(pitches)}`);
    expect(boxes.length, `${name}: has tick rows`).toBeGreaterThan(1);
    for (const pitch of pitches) expect.soft(Math.abs(pitch - row), `${name}: pitch ${pitches}`).toBeLessThanOrEqual(1);
    for (const b of boxes) expect.soft(Math.abs(b.x - edge), `${name}: box at ${b.x}, heading at ${edge}`).toBeLessThanOrEqual(1);
  }
});

test("a name is one size and colour on every kind of row, boxes hold one text size, and boxes stand --space-1 apart", async ({ page }) => {
  const dialog = await open(page, "Writing");
  const body = await token(page, "width", "--type-body");
  const text = await token(page, "color", "--text");
  const look = (el: Locator) => el.evaluate((n) => [getComputedStyle(n).fontSize, getComputedStyle(n).color]);
  for (const name of [
    dialog.locator('[data-setting="focus.unit"] .settings-label'),
    dialog.locator('[data-setting="prose.longSentence"] .settings-label'),
    dialog.locator('[data-setting="focus.hideToolbar"] label'),
    groupOf(page, dialog, "Prose check").locator("label").first(),
  ]) expect.soft(await look(name), String(name)).toEqual([body, text]);
  for (const tab of ["General", "Appearance", "Writing", "Goals", "Storage"]) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const sizes = await dialog.getByRole("tabpanel")
      .locator('.settings-field input:not([type="checkbox"], [type="range"], [type="color"]), .settings-field .dropdown-button')
      .evaluateAll((all) => [...new Set(all.map((el) => getComputedStyle(el).fontSize))]);
    expect.soft(sizes.filter((s) => s !== body), `${tab}: typed text in boxes`).toEqual([]);
  }
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  const space = parseFloat(await token(page, "width", "--space-1"));
  const at = async (selector: string) => (await dialog.locator(selector).boundingBox())!;
  const [number, words] = [await at('[data-setting="prose.longSentence"] input'), await at('[data-setting="prose.ignore"] input')];
  expect(Math.abs(words.y - number.y - number.height - space), "number box to words box").toBeLessThanOrEqual(0.5);
});

test("Reset shows when the pointer or the keyboard is on its tick row", async ({ page }) => {
  const dialog = await open(page, "Writing");
  const row = dialog.locator('[data-setting="focus.hideToolbar"]');
  const reset = row.getByRole("button", { name: "Reset" });
  const box = row.getByRole("checkbox");
  await box.click();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.mouse.move(0, 0);
  await expect(reset).toHaveCSS("opacity", "0");
  await row.hover();
  await expect(reset).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await box.focus();
  await page.keyboard.press(TAB);
  await expect(reset).toBeFocused();
  await expect(reset).toHaveCSS("opacity", "1");
});

test("a number box shows the keyboard by its bottom edge, like a text field", async ({ page }) => {
  const dialog = await open(page, "Writing");
  const accent = await token(page, "color", "--accent");
  const line = await token(page, "color", "--line");
  const wanted = [line, line, accent, line];
  // Tab to the field from the control before it, with the pointer away (a hovered field draws a grey edge).
  const edges = async (field: Locator) => {
    await field.evaluate((el) => {
      const all = [...document.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), [tabindex]")].filter((e) => e.tabIndex >= 0 && e.getClientRects().length);
      all[all.indexOf(el as HTMLElement) - 1]!.focus();
    });
    await page.mouse.move(0, 0);
    await page.keyboard.press(TAB);
    await expect(field).toBeFocused();
    return field.evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopColor, s.borderRightColor, s.borderBottomColor, s.borderLeftColor]; });
  };
  expect(await edges(dialog.locator('[data-setting="prose.ignore"] input')), "a text field").toEqual(wanted);
  const number = dialog.locator('[data-setting="prose.longSentence"] input');
  expect.soft(await edges(number), "a number box").toEqual(wanted);
  await number.hover();
  await expect.soft(number, "hovered while focused").toHaveCSS("border-bottom-color", accent);
  await dialog.getByRole("tab", { name: "Goals", exact: true }).click();
  expect.soft(await edges(dialog.getByRole("spinbutton", { name: "Total word goal" })), "a word goal").toEqual(wanted);
  // A NumberField outside Settings carries the same look: its markup in the running app.
  await page.evaluate(() => {
    document.querySelector('[role="dialog"]')!.insertAdjacentHTML("beforeend", '<div class="field-row"><button>Before</button><input type="number" class="number-field" aria-label="Outside"></div>');
    document.querySelector('[role="dialog"]')!.classList.remove("project-settings");
  });
  expect.soft(await edges(page.getByRole("spinbutton", { name: "Outside" })), "a number box elsewhere").toEqual(wanted);
});

test("after Custom is chosen the hidden colour input is small and Settings does not scroll sideways", async ({ page }) => {
  const dialog = await open(page, "Appearance");
  await dialog.getByRole("button", { name: "Accent colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom", exact: true }).click();
  const input = dialog.locator('input[type="color"]').first();
  expect((await input.boundingBox())!.width).toBeLessThanOrEqual(2);
  for (const box of [dialog, dialog.getByRole("tabpanel")])
    expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth), "sideways").toBeLessThanOrEqual(0);
});

// No word outside its group and no two rows over each other, on every tab, also at the largest text size.
for (const [width, height] of [[850, 600], [1440, 900], [2330, 1440], [2560, 1440]] as const)
  for (const scale of [1, 1.2]) {
    test(`every tab fits at ${width}x${height}, text ${scale}`, async ({ page }) => {
      await page.addInitScript((s) => localStorage.setItem("folio.workspace.settings", JSON.stringify({ "text.scale": s, "backup.folder": "/Users/someone/Library/CloudStorage/Dropbox/Writing-Software-Backups" })), scale);
      const dialog = await open(page, "General", { width, height });
      for (const tab of ["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"]) {
        await dialog.getByRole("tab", { name: tab, exact: true }).click();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const bad = await dialog.getByRole("tabpanel").evaluate((panel) => {
          const out: string[] = [];
          for (const group of panel.querySelectorAll<HTMLElement>(".settings-section")) {
            const right = group.getBoundingClientRect().right;
            const words = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
            while (words.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(words.currentNode);
              if (range.getBoundingClientRect().right > right + 1) out.push(`past its column: ${words.currentNode.textContent}`);
            }
            const rows = [...group.querySelectorAll<HTMLElement>(".settings-field, .settings-row")].filter((r) => r.getClientRects().length);
            rows.forEach((row, i) => {
              const a = row.getBoundingClientRect();
              if (row.scrollWidth > row.clientWidth + 1) out.push(`row too wide: ${row.textContent}`);
              if (i && a.top < rows[i - 1]!.getBoundingClientRect().bottom - 0.5) out.push(`overlaps the row above: ${row.textContent}`);
              for (const name of row.querySelectorAll<HTMLElement>(":scope > .settings-label"))
                if (name.scrollWidth > name.clientWidth + 1) out.push(`name cut: ${name.textContent}`);
            });
          }
          return out;
        });
        expect.soft(bad, tab).toEqual([]);
      }
    });
  }
