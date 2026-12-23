import { test, expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { insertAction } from "./helpers/toolbarMenus";

// MN-1 (docs/agent-work/2026-12-13-0.7.0/PLAN-MN.md; ledger MN-i, MN-i+, RD-j; master default D7):
// keyboard focus in a menu draws no ring, neither round the whole menu nor round the keyboard row; the
// keyboard row is bold by the shared faux-bold rule (src/styles.css, --emph-bold); a chosen row is a tick
// at the same weight as every other row. Each menu is opened with the keyboard (focus the trigger, then
// Enter or Shift+F10) and Down is pressed once before reading the computed styles. Browser preview storage
// only (`folio.preview.*`).

test.use({ viewport: { width: 1700, height: 1000 } });

const ALPHA = "cccc0001-0000-4000-8000-000000000001";
const BETA = "cccc0002-0000-4000-8000-000000000002";

/** Two projects and one folder in browser storage, then the Projects page. */
async function seedProjects(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ({ ids }) => {
      ids.forEach((id, n) => {
        const entry = {
          id: `${id.slice(0, 8)}-0000-4000-8000-000000000000`,
          kind: "section",
          title: "Opening",
          content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Some words here." }] }] },
          text: "Some words here.",
          updatedAt: `2026-1${n}-01T12:00:00.000Z`,
          origin: null,
        };
        localStorage.setItem(
          "folio.preview.project." + id,
          JSON.stringify({
            id,
            title: n === 0 ? "Alpha" : "Beta",
            createdAt: "2026-09-01T12:00:00.000Z",
            updatedAt: entry.updatedAt,
            revision: 1,
            order: [entry.id],
            entries: [entry],
          }),
        );
      });
      localStorage.setItem(
        "folio.preview.library",
        JSON.stringify({ version: 1, folders: [{ id: "f-mid", name: "Mid", parent: null }], placement: {}, order: {} }),
      );
    },
    { ids: [ALPHA, BETA] },
  );
  await page.reload();
  await expect(page.locator("[data-project-id]")).toHaveCount(2);
}

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await editor(page).fill("Evidence here. Another sentence follows it.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
}

/** One source entered by hand, so the Bibliography page has an order menu. */
async function addSource(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Atlas of Tides");
  await page.getByLabel("Authors", { exact: true }).fill("Ana Brook");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
}

/** A control on the formatting bar, or inside More formatting when the bar is too narrow for it. */
async function barControl(page: Page, name: string): Promise<Locator> {
  const onBar = page.locator(".format-bar").getByRole("button", { name, exact: true });
  if (await onBar.isVisible()) return onBar;
  const more = page.getByRole("dialog", { name: "More formatting" });
  if (!(await more.isVisible())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  return more.getByRole("button", { name, exact: true });
}

/** Opens a menu from its trigger with the keyboard (a key press first, so focus is keyboard-driven). */
async function openByKey(page: Page, trigger: Locator, key = "Enter") {
  await trigger.focus();
  await page.keyboard.press("Shift");
  await page.keyboard.press(key);
}

/** Some menus move focus in on the next frame (Align, the create menu), and Align's trigger may itself sit in the
 *  More popover: wait until focus is inside the newest open popover and is not a trigger, so Down reaches the menu. */
async function focusInMenu(page: Page, label: string) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const boxes = Array.from(document.querySelectorAll<HTMLElement>(".popover")).filter(
            (b) => b.getAttribute("data-state") !== "closing" && b.getClientRects().length > 0,
          );
          const active = document.activeElement;
          return !!active && active.closest(".popover") === boxes[boxes.length - 1] && !active.matches("[aria-haspopup], [aria-expanded]");
        }),
      `${label}: focus is in the menu`,
    )
    .toBe(true);
}

type Look = {
  box: string;
  boxOutline: string;
  row: string;
  rowOutline: string;
  rowShadow: string;
  chosen: string | null;
  chosenWeight: string | null;
  otherWeight: string | null;
  chosenTick: boolean | null;
};

/** The open menu's box, its keyboard row, and (where there is one) its chosen row and an unchosen row. */
function readLook(page: Page): Promise<Look> {
  return page.evaluate(() => {
    const ROW = '[data-popover-item], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="option"]';
    const boxes = Array.from(document.querySelectorAll<HTMLElement>(".popover")).filter(
      (b) => b.getAttribute("data-state") !== "closing" && b.getClientRects().length > 0,
    );
    const box = boxes[boxes.length - 1];
    if (!box) throw new Error("no open menu");
    const active = document.activeElement as HTMLElement | null;
    let row: HTMLElement | null = active && active !== box && box.contains(active) ? (active.closest<HTMLElement>(ROW) ?? active) : null;
    row ??= box.querySelector<HTMLElement>("[data-highlighted], .is-highlighted");
    if (!row) throw new Error("no keyboard row in " + (box.getAttribute("aria-label") ?? box.className));
    const chosenEl = box.querySelector<HTMLElement>('[aria-checked="true"], [aria-selected="true"]');
    const rows = Array.from(box.querySelectorAll<HTMLElement>('[role="option"], [role="menuitemradio"]'));
    const other = rows.find((r) => r !== chosenEl && r !== row) ?? null;
    const name = (el: Element) => (el.textContent ?? "").trim().slice(0, 40);
    return {
      box: box.getAttribute("aria-label") ?? box.className,
      boxOutline: getComputedStyle(box).outlineStyle,
      row: name(row),
      rowOutline: getComputedStyle(row).outlineStyle,
      rowShadow: getComputedStyle(row).textShadow,
      chosen: chosenEl ? name(chosenEl) : null,
      chosenWeight: chosenEl ? getComputedStyle(chosenEl).fontWeight : null,
      otherWeight: other ? getComputedStyle(other).fontWeight : null,
      chosenTick: chosenEl ? !!chosenEl.querySelector(".dropdown-check svg") : null,
    };
  });
}

/** Down once, then the step-1 assertions; `chosen` says the menu has a chosen row. */
async function expectNoRing(page: Page, label: string, chosen: boolean) {
  await focusInMenu(page, label);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(150);
  const look = await readLook(page);
  expect.soft(look.boxOutline, `${label}: the menu box (${look.box}) draws no ring`).toBe("none");
  expect.soft(look.rowOutline, `${label}: the keyboard row "${look.row}" draws no ring`).toBe("none");
  expect.soft(look.rowShadow, `${label}: the keyboard row "${look.row}" is bold by the shared rule`).not.toBe("none");
  if (chosen) {
    expect.soft(look.chosen, `${label}: a chosen row exists`).not.toBeNull();
    expect.soft(look.chosenWeight, `${label}: the chosen row "${look.chosen}" has the weight of an unchosen row`).toBe(look.otherWeight);
    expect.soft(look.chosenTick, `${label}: the chosen row "${look.chosen}" shows a tick`).toBe(true);
  }
  return look;
}

test.describe("menus draw no ring; the keyboard row is bold; a chosen row is a tick", () => {
  test("the create menu (Projects page)", async ({ page }) => {
    await seedProjects(page);
    await openByKey(page, page.getByRole("button", { name: "Start new project" }));
    await expect(page.getByRole("group", { name: "Start new project" })).toBeVisible();
    await expectNoRing(page, "create menu", false);
  });

  test("the Sort menu (Projects page)", async ({ page }) => {
    await seedProjects(page);
    await openByKey(page, page.getByRole("button", { name: "Sort projects" }));
    await expect(page.getByRole("menu", { name: "Sort projects" })).toBeVisible();
    await expectNoRing(page, "Sort", true);
  });

  test("a Projects row menu", async ({ page }) => {
    await seedProjects(page);
    await openByKey(page, page.locator(`[data-project-id="${ALPHA}"] .outline-open`), "Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoRing(page, "Projects row menu", false);
  });

  test("a section row menu", async ({ page }) => {
    await createProject(page, "Section menu");
    await openByKey(page, page.locator('[data-group="manuscript"] .entry-main').first(), "Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoRing(page, "section row menu", false);
  });

  test("a header menu", async ({ page }) => {
    await createProject(page, "Header menu");
    await openByKey(page, page.locator('.sidebar-groups [data-group="manuscript"] .group-title'), "Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible();
    await expectNoRing(page, "header menu", false);
  });

  for (const name of ["Font family", "Paragraph style", "Editor zoom"]) {
    test(`the ${name} menu`, async ({ page }) => {
      await createProject(page, `${name} menu`);
      await openByKey(page, await barControl(page, name));
      await expect(page.getByRole("listbox", { name, exact: true })).toBeVisible();
      await expectNoRing(page, name, true);
    });
  }

  test("the Align menu", async ({ page }) => {
    await createProject(page, "Align menu");
    await openByKey(page, await barControl(page, "Align"));
    await expect(page.getByRole("menu", { name: "Align" })).toBeVisible();
    await expectNoRing(page, "Align", true);
  });

  test("the Bibliography order menu", async ({ page }) => {
    await createProject(page, "Bibliography menu");
    await addSource(page);
    await page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: /^Bibliography$/ }).click();
    await expect(page.locator(".bibliography-page")).toBeVisible();
    await openByKey(page, page.getByRole("button", { name: "Bibliography order", exact: true }));
    await expect(page.getByRole("listbox", { name: "Bibliography order", exact: true })).toBeVisible();
    await expectNoRing(page, "Bibliography order", true);
  });

  test("the Read display menu", async ({ page }) => {
    await createProject(page, "Read display menu");
    await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    const read = page.locator(".manuscript-read");
    await expect(read).toBeVisible();
    await read.getByRole("checkbox", { name: "Page view" }).uncheck();
    const bar = page.getByRole("toolbar", { name: "Reading display" });
    await openByKey(page, bar.getByRole("button", { name: "Font" }));
    await expect(page.getByRole("listbox", { name: "Font", exact: true })).toBeVisible();
    await expectNoRing(page, "Read display", true);
  });

  test("a source row menu (its Down lands on the danger row)", async ({ page }) => {
    await createProject(page, "Source menu");
    await addSource(page);
    const row = page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: "Atlas of Tides" });
    await openByKey(page, row, "Shift+F10");
    await expect(page.getByRole("menu")).toBeVisible();
    const look = await expectNoRing(page, "source row menu", false);
    expect(look.row).toBe("Delete source");
  });

  test("the Projects peek draws no ring", async ({ page }) => {
    await seedProjects(page);
    await openByKey(page, page.locator(`[data-project-id="${ALPHA}"] .outline-open`), "Space");
    const peek = page.locator(".project-peek-popover");
    await expect(peek).toBeVisible();
    await expect(peek).toBeFocused();
    expect(await peek.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
  });

  test("the Export popover", async ({ page }) => {
    await createProject(page, "Export menu");
    await openByKey(page, page.locator(".topbar").getByRole("button", { name: "Export", exact: true }));
    await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
    await expectNoRing(page, "Export", false);
  });

  test("the table menu keeps the selected cells, and Down then Escape gives them back to the editor", async ({ page }) => {
    await createProject(page, "Table menu");
    await editor(page).press("ControlOrMeta+End");
    await insertAction(page, "Insert table");
    if (await page.getByRole("dialog", { name: "More formatting" }).isVisible()) await page.keyboard.press("Escape");
    const cells = editor(page).locator("table td");
    await expect(cells).toHaveCount(6);
    // Drag across two cells of the second row: a cell selection.
    const a = (await cells.nth(0).boundingBox())!;
    const b = (await cells.nth(1).boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    const selected = editor(page).locator(".selectedCell");
    await expect(selected).toHaveCount(2);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: "right" });
    const menu = page.getByRole("menu", { name: "Table actions" });
    await expect(menu).toBeVisible();
    await expect(selected).toHaveCount(2);
    // At least one selected cell is not wholly under the menu.
    const covered = await page.evaluate(() => {
      const m = document.querySelector(".table-context-menu")!.getBoundingClientRect();
      return Array.from(document.querySelectorAll(".selectedCell")).map((c) => {
        const r = c.getBoundingClientRect();
        return r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom;
      });
    });
    expect(covered.some((c) => !c), `cells wholly under the menu: ${JSON.stringify(covered)}`).toBe(true);
    await page.keyboard.press("Shift");
    await expectNoRing(page, "table menu", false);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(selected).toHaveCount(2);
    await expect(editor(page)).toBeFocused();
  });
});

// SHOTS (Decision 8): each menu of the hand check's pictures, opened with the keyboard and Down pressed once,
// at 2560 x 1415 first, then 1240 x 840, 862 x 682 and 850 x 600, light and dark, Plain and Color. The
// pictures go to the test's output folder; the list (size, start, action, question) is in notes/MN-1.md.
type Scene = { id: string; where: "projects" | "writing" | "bibliography" | "read"; open: (page: Page) => Promise<void> };

const SCENES: Scene[] = [
  { id: "L006-create", where: "projects", open: (p) => openByKey(p, p.getByRole("button", { name: "Start new project" })) },
  { id: "L007-sort", where: "projects", open: (p) => openByKey(p, p.getByRole("button", { name: "Sort projects" })) },
  { id: "L008-column", where: "projects", open: (p) => openByKey(p, p.locator('.outline-header [data-col="name"] .outline-sort'), "Shift+F10") },
  { id: "L009-project-row", where: "projects", open: (p) => openByKey(p, p.locator(`[data-project-id="${ALPHA}"] .outline-open`), "Shift+F10") },
  { id: "L010-folder-row", where: "projects", open: (p) => openByKey(p, p.locator('[data-folder-id="f-mid"] .folder-chevron'), "Shift+F10") },
  { id: "L014-peek", where: "projects", open: (p) => openByKey(p, p.locator(`[data-project-id="${ALPHA}"] .outline-open`), "Space") },
  {
    id: "L015-move-to-folder",
    where: "projects",
    open: async (p) => {
      await openByKey(p, p.locator(`[data-project-id="${ALPHA}"] .outline-open`), "Shift+F10");
      await p.getByRole("menuitem", { name: "Move to folder…" }).click();
    },
  },
  { id: "L027-section-row", where: "writing", open: (p) => openByKey(p, p.locator('[data-group="manuscript"] .entry-main').first(), "Shift+F10") },
  { id: "L028-custom-header", where: "writing", open: (p) => openByKey(p, p.locator('.sidebar-groups [data-group-kind="manuscript"]:not([data-group="manuscript"]) .group-title'), "Shift+F10") },
  { id: "L029-source-row", where: "writing", open: (p) => openByKey(p, p.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: "Atlas of Tides" }), "Shift+F10") },
  {
    id: "L039-table",
    where: "writing",
    open: async (p) => {
      const cells = editor(p).locator("table td");
      const a = (await cells.nth(0).boundingBox())!;
      const b = (await cells.nth(1).boundingBox())!;
      await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await p.mouse.down();
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await p.mouse.up();
      await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: "right" });
      await p.keyboard.press("Shift");
    },
  },
  { id: "L044-font", where: "writing", open: async (p) => openByKey(p, await barControl(p, "Font family")) },
  { id: "L045-paragraph-style", where: "writing", open: async (p) => openByKey(p, await barControl(p, "Paragraph style")) },
  { id: "L055-zoom", where: "writing", open: async (p) => openByKey(p, await barControl(p, "Editor zoom")) },
  { id: "MN1-align", where: "writing", open: async (p) => openByKey(p, await barControl(p, "Align")) },
  { id: "MN1-export", where: "writing", open: (p) => openByKey(p, p.locator(".topbar").getByRole("button", { name: "Export", exact: true })) },
  { id: "L092-bibliography-order", where: "bibliography", open: (p) => openByKey(p, p.getByRole("button", { name: "Bibliography order", exact: true })) },
  { id: "L094-read-display", where: "read", open: (p) => openByKey(p, p.getByRole("toolbar", { name: "Reading display" }).getByRole("button", { name: "Font" })) },
];

/** Puts the page where a scene starts: the Projects page, the project's text, its Bibliography, or Read. */
async function goTo(page: Page, where: Scene["where"]) {
  await page.keyboard.press("Escape");
  await page.mouse.click(2, 2);
  if (where === "projects") {
    await page.locator(".project-tabs .tabs-library").click();
    await expect(page.locator("[data-project-id]").first()).toBeVisible();
    return;
  }
  const tab = page.locator(".project-tab").filter({ hasText: "Menu pictures" }).locator("button").first();
  if (await tab.count()) await tab.click();
  await showTuckedSidebar(page);
  await expect(page.locator(".sidebar")).toBeVisible();
  if (where === "writing") {
    await page.locator('[data-group="manuscript"] .entry-main').first().click();
    await expect(editor(page)).toBeVisible();
  } else if (where === "bibliography") {
    await page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: /^Bibliography$/ }).click();
    await expect(page.locator(".bibliography-page")).toBeVisible();
  } else {
    await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
    const read = page.locator(".manuscript-read");
    await expect(read).toBeVisible();
    await read.getByRole("checkbox", { name: "Page view" }).uncheck();
  }
}

async function buildScene(page: Page) {
  await seedProjects(page);
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Menu pictures");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await editor(page).fill("Evidence here. Another sentence follows it.");
  await editor(page).press("ControlOrMeta+End");
  await insertAction(page, "Insert table");
  if (await page.getByRole("dialog", { name: "More formatting" }).isVisible()) await page.keyboard.press("Escape");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Add header", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Part two");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await addSource(page);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
}

async function shoot(page: Page, testInfo: TestInfo, name: string) {
  await page.waitForTimeout(350); // the opening animation
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
}

for (const [width, height] of [
  [2560, 1415],
  [1240, 840],
  [862, 682],
  [850, 600],
] as const) {
  test(`pictures: every menu at ${width} x ${height}, light and dark, Plain and Color`, async ({ page }, testInfo) => {
    test.setTimeout(600_000);
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width, height });
    await buildScene(page);
    const missing: string[] = [];
    for (const palette of ["plain", "color"] as const) {
      await page.evaluate((p) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: p })), palette);
      await page.reload();
      for (const scene of SCENES) {
        try {
          await goTo(page, scene.where);
          await scene.open(page);
          await focusInMenu(page, scene.id);
          await page.keyboard.press("ArrowDown");
          for (const scheme of ["light", "dark"] as const) {
            await page.emulateMedia({ colorScheme: scheme });
            await shoot(page, testInfo, `${scene.id}--${width}x${height}--${palette}--${scheme}`);
          }
          await page.emulateMedia({ colorScheme: "light" });
        } catch (e) {
          missing.push(`${scene.id} ${palette}: ${String((e as Error).message).split("\n")[0]}`);
          await page.emulateMedia({ colorScheme: "light" });
        }
      }
    }
    expect(missing, "every menu picture was taken").toEqual([]);
  });
}
