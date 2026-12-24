import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey, backTabKey } from "./helpers/tab";

async function createProject(page: Page, title: string) {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
}

const row = (page: Page, title: string) =>
  page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: title });
const anySection = (page: Page, title: string) =>
  page.locator(".sidebar-group .entry-row").filter({ hasText: title });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Shift-click selects a range and Shift+Cmd-click toggles one row", async ({ page }) => {
  await createProject(page, "Sidebar multi selection");
  await addSection(page, "Second section");
  await addSection(page, "Third section");

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  await third.click({ modifiers: ["Shift"] });

  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  const shots = process.env.MY_SHOTS;
  if (shots) {
    await page.screenshot({ path: `${shots}/sidebar-selection-light.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/sidebar-selection-dark.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "light" });
  }

  await second.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await expect(second).toHaveAttribute("aria-selected", "false");
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(first).toHaveAttribute("aria-selected", "false");
  await expect(third).toHaveAttribute("aria-selected", "false");
});

test("Cmd-click keeps opening beside instead of selecting", async ({ page }) => {
  await createProject(page, "Sidebar open beside");
  await addSection(page, "Second section");
  const target = row(page, "Second section").locator(".entry-main");

  await row(page, "Opening").locator(".entry-main").click();
  await target.click({ modifiers: ["ControlOrMeta"] });

  await expect(page.locator('.split-pane[data-side="right"] .split-pane-title')).toHaveText("Second section");
  await expect(target).toHaveAttribute("aria-selected", "false");
});

test("dragging one selected section moves the selected block together", async ({ page }) => {
  await createProject(page, "Sidebar multi drag");
  await addSection(page, "Second section");
  await addSection(page, "Third section");

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });

  const from = (await first.boundingBox())!;
  const to = (await third.boundingBox())!;
  await page.mouse.move(from.x + 24, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 24, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();

  await expect(page.locator('[data-group="manuscript"] .entry-row .entry-main > span')).toHaveText([
    "Third section",
    "Opening",
    "Second section",
  ]);
});

test("a selected range offers one plural delete action", async ({ page }) => {
  await createProject(page, "Sidebar multi menu");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete 2 sections", exact: true })).toBeVisible();
});

test("Shift+Enter picks a range from the keyboard and Shift+Cmd+Enter toggles one row", async ({ page }) => {
  await createProject(page, "Sidebar multi keyboard");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  const third = row(page, "Third section").locator(".entry-main");
  await first.click();
  // A real keydown with no click behind it, so only the row's key handler can pick
  // (Chromium's Enter click carries the modifiers; WebKit's does not).
  const enter = (el: HTMLElement, meta: boolean) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, metaKey: meta, bubbles: true, cancelable: true }));
  await third.focus();
  await third.evaluate(enter, false);
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(third).toHaveAttribute("aria-selected", "true");
  await second.focus();
  await second.evaluate(enter, true);
  await expect(second).toHaveAttribute("aria-selected", "false");
  await expect(third).toHaveAttribute("aria-selected", "true");
});

test("the sidebar has no card view: no toggle under any heading, and a stored cards view opens as a list", async ({ page }, testInfo) => {
  // A project saved with the old per-project "cards" view must still open, as a list.
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (key.startsWith("personal-word.views.")) return '{"manuscript":true,"fragments":true,"research":true}';
      return get.call(this, key);
    };
  });
  await createProject(page, "Sidebar no cards");
  await addSection(page, "Second section");
  await expect(page.locator(".sidebar-group.cards-view")).toHaveCount(0);
  for (const heading of await page.locator(".sidebar-group > .group-heading").all()) {
    await heading.hover();
    await expect(heading.getByRole("button", { name: /^Show .* (cards|list)$/ })).toHaveCount(0);
  }
  await expect(page.locator(".sidebar .entry-preview, .sidebar .entry-details")).toHaveCount(0);
  await expect(page.locator('[data-group="manuscript"].list-view')).toHaveCount(1);
  // FP37 screenshots: the list at three window widths, light and dark, with the 190 px sidebar.
  await page.evaluate(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: 190, pinned: true, hover: true })));
  await page.reload();
  for (const width of [900, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.mouse.move(width - 10, 700);
      await showTuckedSidebar(page);
      await page.locator(".sidebar").screenshot({ path: testInfo.outputPath(`FP37-sidebar-${width}-${scheme}.png`) });
    }
  }
});

test("right-clicking a picked row opens a menu that offers the plural delete, never an empty one", async ({ page }) => {
  await createProject(page, "Sidebar multi context menu");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await second.click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Delete 2 sections", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem").first()).toBeVisible();
});

test("a pick that the search hides is dropped from the selection", async ({ page }) => {
  await createProject(page, "Sidebar multi search");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  const first = row(page, "Opening").locator(".entry-main");
  await first.click();
  await row(page, "Third section").locator(".entry-main").click({ modifiers: ["Shift"] });
  await page.getByLabel("Search project").fill("Third");
  await page.getByLabel("Search project").fill("");
  await expect(row(page, "Opening").locator(".entry-main")).toHaveAttribute("aria-selected", "false");
  await expect(row(page, "Second section").locator(".entry-main")).toHaveAttribute("aria-selected", "false");
  await expect(row(page, "Third section").locator(".entry-main")).toHaveAttribute("aria-selected", "true");
});

test("the selection menu moves every chosen section to another header", async ({ page }) => {
  await createProject(page, "Sidebar multi move");
  await addSection(page, "Second section");
  await page.getByRole("button", { name: "Add header" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Research notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Research notes" }).click();

  const destination = page.locator(".sidebar-group").filter({
    has: page.getByRole("button", { name: "Research notes", exact: true }),
  });
  await expect(destination.locator(".entry-row")).toHaveCount(2);
});

test("Shift+Cmd can add a section from another header to the selection", async ({ page }) => {
  await createProject(page, "Sidebar cross-header selection");
  await addSection(page, "Second section");
  await page.getByRole("button", { name: "Add header" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Research notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Research notes" }).click();

  const first = row(page, "Opening").locator(".entry-main");
  const second = anySection(page, "Second section").locator(".entry-main");
  await first.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await second.click({ modifiers: ["Shift", "ControlOrMeta"] });
  await expect(first).toHaveAttribute("aria-selected", "true");
  await expect(second).toHaveAttribute("aria-selected", "true");
  await anySection(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Move to Manuscript" }).click();
  await expect(page.locator('[data-group="manuscript"] .entry-row')).toHaveCount(2);
});

test("one multi-delete takes one snapshot and offers one Undo", async ({ page }) => {
  await createProject(page, "Sidebar multi delete");
  await addSection(page, "Second section");
  const first = row(page, "Opening").locator(".entry-main");
  const second = row(page, "Second section").locator(".entry-main");
  await first.click();
  await second.click({ modifiers: ["Shift"] });
  await row(page, "Second section").getByRole("button", { name: "More actions for Second section" }).click();
  await page.getByRole("menuitem", { name: "Delete 2 sections" }).click();
  await expect(row(page, "Opening")).toHaveCount(0);
  await expect(row(page, "Second section")).toHaveCount(0);
  // One Undo brings both rows back.
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(row(page, "Opening")).toHaveCount(1);
  await expect(row(page, "Second section")).toHaveCount(1);
  // And the delete took exactly one safety snapshot.
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before deleting 2 sections/ })).toHaveCount(1);
});

// KB-8 (review V5, "Selection deserves a separate check"): with a search that matches every row and
// long names that start alike, the picked look, the open look and the focus ring are on the right
// rows and no two of the three look the same; no row has a fill.
test("picked, open and focused rows each look different and none has a fill", async ({ page }) => {
  await createProject(page, "Sidebar selection looks");
  const titles = ["Harbour chapter one: the long evening of lamps", "Harbour chapter two: the long evening of nets", "Harbour chapter three: the long evening of ropes", "Harbour chapter four: the long evening of tides", "Harbour chapter five: the long evening of salt"];
  for (const title of titles) await addSection(page, title);
  await page.getByLabel("Search project").fill("Harbour");
  const main = (i: number) => row(page, titles[i]).locator(".entry-main");
  await main(0).click(); // open
  await main(1).click({ modifiers: ["Shift", "ControlOrMeta"] }); // picked
  await main(2).click({ modifiers: ["Shift", "ControlOrMeta"] }); // picked
  await page.mouse.move(700, 500);
  await page.keyboard.press("Shift");
  await main(3).focus(); // keyboard focus
  // Away and back with the keys: WebKit does not count a focus() after mouse work as keyboard focus.
  await page.keyboard.press(tabKey(page));
  await page.keyboard.press(backTabKey(page));
  await expect(main(3)).toBeFocused();
  expect(await main(3).evaluate((el) => el.matches(":focus-visible"))).toBe(true);

  const look = (i: number) =>
    row(page, titles[i]).evaluate((rowEl) => {
      const el = rowEl.querySelector(".entry-main")!;
      const s = getComputedStyle(el);
      const r = getComputedStyle(rowEl);
      return {
        color: s.color,
        weight: s.fontWeight,
        outline: `${s.outlineStyle} ${s.outlineWidth}`,
        fill: s.backgroundColor,
        rowFill: r.backgroundColor,
        picked: el.getAttribute("aria-selected"),
        open: rowEl.hasAttribute("data-open"),
      };
    });
  const [open, pickedA, pickedB, focused, plain] = await Promise.all([0, 1, 2, 3, 4].map(look));
  // Each state is on the right rows.
  expect([open.picked, pickedA.picked, pickedB.picked, focused.picked, plain.picked]).toEqual(["false", "true", "true", "false", "false"]);
  expect(open.open).toBe(true);
  expect([pickedA.open, pickedB.open, focused.open, plain.open]).toEqual([false, false, false, false]);
  expect(focused.outline).not.toMatch(/^none/);
  expect([open.outline, pickedA.outline, plain.outline].every((o) => /^none/.test(o))).toBe(true);
  // No fill on any row.
  for (const l of [open, pickedA, pickedB, focused, plain]) {
    expect(l.fill).toBe("rgba(0, 0, 0, 0)");
    expect(l.rowFill).toBe("rgba(0, 0, 0, 0)");
  }
  // The three states do not look the same.
  const sig = (l: typeof open) => `${l.color}|${l.weight}|${l.outline}`;
  expect(sig(pickedA)).toBe(sig(pickedB));
  expect(new Set([sig(open), sig(pickedA), sig(focused)]).size).toBe(3);
  expect(sig(plain)).not.toBe(sig(pickedA));
});
