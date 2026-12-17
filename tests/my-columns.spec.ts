import { expect, test, type Page } from "@playwright/test";

const ROOT = "dddd0001-0000-4000-8000-000000000001";
const FIRST = "dddd0002-0000-4000-8000-000000000002";
const DEEP = "dddd0003-0000-4000-8000-000000000003";

const seeds = [
  { id: ROOT, title: "Root draft", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: FIRST, title: "Essay", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z" },
  { id: DEEP, title: "Deep draft", createdAt: "2026-01-03T00:00:00.000Z", updatedAt: "2026-03-03T00:00:00.000Z" },
];

async function chooseColumnMenuItem(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu.locator('[role="menuitem"], [role="menuitemcheckbox"]').allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0) throw new Error(`Column menu item not found: ${label}`);
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

/** Picks one value in the app's Dropdown (a button that opens a listbox), by its accessible label. */
async function chooseDropdown(page: Page, label: string, option: string) {
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("listbox", { name: label, exact: true }).getByRole("option", { name: option, exact: true }).click();
}

async function seed(page: Page) {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  await page.evaluate((projects) => {
    for (const project of projects) {
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify({ ...project, revision: 1, order: [], entries: [] }));
    }
    localStorage.setItem("folio.preview.library", JSON.stringify({
      version: 1,
      folders: [
        { id: "essays", name: "Essays", parent: null },
        { id: "drafts", name: "Drafts", parent: "essays" },
        { id: "empty", name: "Empty", parent: null },
      ],
      placement: {
        "dddd0002-0000-4000-8000-000000000002": "essays",
        "dddd0003-0000-4000-8000-000000000003": "drafts",
      },
      order: {},
    }));
  }, seeds);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);
}

test("property columns edit, sort, filter, resize, reorder and survive reload", async ({ page }, testInfo) => {
  await seed(page);
  const nameHeading = page.locator(".outline-heading.col-name");
  await nameHeading.getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Add column…");
  const editor = page.getByRole("dialog", { name: "Add column" });
  await editor.getByRole("textbox", { name: "Column name" }).fill("Status");
  await chooseDropdown(page, "Column type", "Choice");
  await editor.getByLabel("Column choices").fill("Draft\nDone");
  await editor.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.locator('.outline-header [data-prop]')).toHaveCount(1);
  await chooseDropdown(page, "Status for Root draft", "Draft");
  await chooseDropdown(page, "Status for Essay", "Done");
  await chooseDropdown(page, "Status for Deep draft", "Draft");
  await expect(page.getByRole("button", { name: "Status for Essay", exact: true })).toContainText("Done");

  const statusHeading = page.locator('.outline-heading[data-prop]');
  await statusHeading.getByRole("button", { name: "Status", exact: true }).click();
  await expect(statusHeading).toHaveAttribute("aria-sort", "ascending");
  await statusHeading.getByRole("button", { name: /^Status/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Filter…");
  const filter = page.getByRole("dialog", { name: "Filter by Status" });
  await filter.getByRole("textbox", { name: "Filter by Status" }).fill("done");
  await filter.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(1);
  await expect(page.locator(`[data-project-id="${FIRST}"]`)).toBeVisible();
  await expect(page.locator('[data-folder-id="empty"]')).toHaveCount(0);
  await expect(statusHeading).toHaveAttribute("data-filtered", "");

  await statusHeading.getByRole("button", { name: /^Status/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Clear filter");
  await expect(page.locator(".project-row")).toHaveCount(3);
  await expect(page.locator('[data-folder-id="empty"]')).toBeVisible();

  await page.getByRole("button", { name: "Sort projects" }).click();
  await page.getByRole("menu", { name: "Sort projects" }).getByRole("menuitemradio", { name: "Relative dates", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(`[data-project-id="${ROOT}"] .col-edited`)).not.toHaveText("Mar 1, 2026");

  const propertyId = await statusHeading.getAttribute("data-prop");
  if (!propertyId) throw new Error("Status property id is missing");
  const resize = page.getByRole("separator", { name: "Resize Status column" });
  const statusWidth = Number(await resize.getAttribute("aria-valuenow"));
  await resize.focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");
  await expect(resize).toHaveAttribute("aria-valuenow", String(statusWidth + 40));

  await statusHeading.dragTo(page.locator(".outline-heading.col-added"));
  const headers = await page.locator(".outline-header [role=columnheader]").evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-prop") ?? el.className.match(/col-(edited|words|sections|added)/)?.[1] ?? "name"),
  );
  expect(headers.indexOf("added")).toBeGreaterThan(headers.indexOf(propertyId));
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);
  const rights = await page.locator(`.outline-cell[data-prop="${propertyId}"]`).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
  expect(rights.length).toBe(6);
  for (const right of rights) expect(Math.abs(right - rights[0])).toBeLessThanOrEqual(0.5);
  await page.emulateMedia({ colorScheme: "light" });
  await page.screenshot({ path: testInfo.outputPath("my14-projects-light.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: testInfo.outputPath("my14-projects-dark.png") });
  await page.locator('.outline-heading[data-prop]').getByRole("button", { name: /^Status/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Remove column Status");
  await expect(page.locator(".notice[role=status]")).toContainText("Removed Status");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(`[data-prop="${propertyId}"]`).first()).toBeVisible();
});

test("a column header moves with Alt+Arrow and resizes with Arrow keys", async ({ page }) => {
  await seed(page);
  const labels = () => page.locator(".outline-heading:not(.col-name) .outline-sort-label").allTextContents();
  const before = (await labels()).map((t) => t.replace(/[↑↓]/g, "").trim());
  expect(before.slice(0, 2)).toEqual(["Edited", "Words"]);
  await page.locator(".outline-heading.col-words .outline-sort").focus();
  await page.keyboard.press("Shift+Alt+ArrowLeft");
  await page.keyboard.press("Meta+Alt+ArrowLeft");
  expect((await labels()).map((t) => t.replace(/[↑↓]/g, "").trim()).slice(0, 2)).toEqual(["Edited", "Words"]);
  await page.keyboard.press("Alt+ArrowLeft");
  expect((await labels()).map((t) => t.replace(/[↑↓]/g, "").trim()).slice(0, 2)).toEqual(["Words", "Edited"]);
  await expect(page.getByRole("status").filter({ hasText: "Moved Words" })).toHaveText("Moved Words to position 1 of 4");
  await expect(page.locator(".outline-heading.col-words .outline-sort")).toBeFocused();
  const handle = page.getByRole("separator", { name: "Resize Words column" });
  const w = Number(await handle.getAttribute("aria-valuenow"));
  await handle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  expect(Number(await handle.getAttribute("aria-valuenow"))).toBe(w + 8);
});

const PREFS = "folio.workspace.library";
const props = [
  { id: "status", name: "Status", kind: "choice", options: ["Draft", "Done"] },
  { id: "due", name: "Due", kind: "date" },
];

/** A page with the seed projects, the library overridden by `library` and saved display preferences `prefs`. */
async function seedWith(page: Page, opts: { library?: Record<string, unknown>; prefs?: Record<string, unknown>; width?: number }) {
  await page.setViewportSize({ width: opts.width ?? 1280, height: 850 });
  await page.goto("/");
  await page.evaluate(([projects, library, prefs, key]) => {
    for (const project of projects as typeof seeds)
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify({ ...project, revision: 1, order: [], entries: [] }));
    localStorage.setItem("folio.preview.library", JSON.stringify(library));
    if (prefs) localStorage.setItem(key as string, JSON.stringify(prefs));
  }, [seeds, {
    version: 1,
    folders: [
      { id: "essays", name: "Essays", parent: null },
      { id: "drafts", name: "Drafts", parent: "essays" },
    ],
    placement: { [FIRST]: "essays", [DEEP]: "drafts" },
    order: {},
    ...opts.library,
  }, opts.prefs ?? null, PREFS] as const);
  await page.reload();
}
const withProps = { properties: props, values: { [ROOT]: { status: "Draft", due: "2026-12-24" }, [FIRST]: { status: "Done" } } };
const rowNames = (page: Page) => page.locator(".project-row .outline-title").allTextContents();

test("search finds a project inside a collapsed folder", async ({ page }) => {
  await seedWith(page, {
    library: { folders: [{ id: "essays", name: "Essays", parent: null, collapsed: true }, { id: "drafts", name: "Drafts", parent: "essays" }] },
  });
  await expect(page.locator(".project-row")).toHaveCount(1);
  await page.getByRole("button", { name: "Search projects" }).click();
  await page.getByRole("searchbox").fill("deep");
  await expect(page.locator(".project-row")).toHaveCount(1);
  await expect(page.locator(`[data-project-id="${DEEP}"]`)).toContainText("Essays / Drafts");
});

test("a removed property left in saved preferences hides nothing and is not rewritten", async ({ page }) => {
  const saved = {
    sort: "prop:gone", fallbackSort: "edited", reverse: false, foldersFirst: true,
    columns: ["edited", "prop:gone", "words"], filters: { "prop:gone": "zzz" },
  };
  await seedWith(page, { library: withProps, prefs: saved });
  await expect(page.locator(".project-row")).toHaveCount(3);
  await expect(page.locator('.outline-header [data-prop="gone"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sort projects" })).not.toContainText("Custom");
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), PREFS)).toEqual(saved);
});

test("a library that cannot be read does not let a saved property filter hide every project", async ({ page }) => {
  const saved = { sort: "edited", fallbackSort: "edited", reverse: false, foldersFirst: true, columns: ["edited", "prop:status"], filters: { "prop:status": "done" } };
  await seedWith(page, { library: { version: 99 }, prefs: saved });
  await expect(page.locator(".project-row")).toHaveCount(3);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), PREFS)).toEqual(saved);
});

test("a filter on a hidden column shows, and Clear all filters brings the rows back", async ({ page }) => {
  await seedWith(page, { library: withProps, prefs: { columns: ["edited"], filters: { words: "zzz" } } });
  await expect(page.locator(".project-row")).toHaveCount(0);
  await expect(page.getByText("No matching projects.")).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page.locator(".project-row")).toHaveCount(3);
  // The same state with a visible reminder while some rows still match, cleared from a header menu.
  await page.evaluate(([key]) => localStorage.setItem(key, JSON.stringify({ columns: ["edited"], filters: { "prop:status": "done" } })), [PREFS]);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(1);
  await expect(page.getByRole("status").filter({ hasText: "Filtered by Status" })).toBeVisible();
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Clear all filters");
  await expect(page.locator(".project-row")).toHaveCount(3);
});

test("a filter under 700 px (no header) can still be seen and cleared", async ({ page }) => {
  await seedWith(page, { library: withProps, width: 600, prefs: { filters: { words: "zzz" } } });
  await expect(page.locator(".outline-header")).toBeHidden();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page.locator(".project-row")).toHaveCount(3);
});

test("two custom columns leave the names readable and aligned at every depth", async ({ page }) => {
  // Three folder levels, so the project inside sits at depth 3.
  const threeLevels = {
    ...withProps,
    folders: [
      { id: "essays", name: "Essays", parent: null },
      { id: "drafts", name: "Drafts", parent: "essays" },
      { id: "third", name: "Third level", parent: "drafts" },
    ],
    placement: { [FIRST]: "essays", [DEEP]: "third" },
  };
  for (const width of [1280, 1440]) {
    await seedWith(page, { library: threeLevels, width, prefs: { columns: ["edited", "words", "prop:status", "prop:due", "sections", "added"] } });
    await expect(page.locator(".project-row")).toHaveCount(3);
    const names = await page.locator(".outline-row .outline-title").evaluateAll((els) =>
      els.map((el) => ({ text: el.textContent, clipped: el.scrollWidth > el.clientWidth, left: el.getBoundingClientRect().left, depth: Number(el.closest("[data-depth]")!.getAttribute("data-depth")), kind: el.closest("[data-kind]")!.getAttribute("data-kind") })));
    for (const name of names) expect(name.clipped, `${name.text} at ${width}`).toBe(false);
    const nameWidth = await page.locator(".outline-heading.col-name").evaluate((el) => el.getBoundingClientRect().width);
    expect(nameWidth).toBeGreaterThanOrEqual(120);
    // Every column keeps its right edge at every depth.
    const rights = await page.locator(".outline-row .col-edited").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().right)));
    expect(new Set(rights).size, `Edited right edges at ${width}: ${rights}`).toBe(1);
    const lefts = (kind: string, depth: number) => names.filter((n) => n.kind === kind && n.depth === depth).map((n) => n.left);
    for (const depth of [0, 1]) expect(lefts("project", depth)[0]).toBeCloseTo(lefts("folder", depth)[0], 0);
    const mode = width === 1280 ? "1280" : "1440";
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: `node_modules/.cache/personal-word-beta/t361-shots/two-columns-${mode}-${scheme}.png` });
    }
  }
});

test("a choice value that is not in the list reads as text and is kept", async ({ page }) => {
  await seedWith(page, {
    library: { properties: [props[0]], values: { [ROOT]: { status: "Archived" } } },
    prefs: { columns: ["edited", "prop:status"] },
  });
  const select = page.getByRole("button", { name: "Status for Root draft", exact: true });
  await expect(select).toContainText("Archived");
  await select.focus();
  await page.keyboard.press("Tab");
  await expect(select).toContainText("Archived");
});

test("a filter on Edited matches the date as shown", async ({ page }) => {
  await seedWith(page, { library: withProps });
  await page.locator(".outline-heading.col-edited").getByRole("button", { name: /^Edited/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Filter…");
  const dialog = page.getByRole("dialog", { name: "Filter by Edited" });
  await dialog.getByRole("textbox", { name: "Filter by Edited" }).fill("Mar");
  await dialog.getByRole("button", { name: "Apply", exact: true }).click();
  // Stored as ISO strings ("2026-03-02..."); shown as "Mar 2, 2026" (Feb 28 for the first, in a
  // time zone west of UTC), so "Mar" keeps the two shown in March.
  const shown = await page.locator(".project-row .col-edited").allTextContents();
  expect(shown.length).toBeGreaterThan(0);
  for (const text of shown) expect(text).toContain("Mar");
  await page.locator(".outline-heading.col-edited").getByRole("button", { name: /^Edited/ }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Edit filter…");
  await page.getByRole("textbox", { name: "Filter by Edited" }).fill("Apr");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".project-row")).toHaveCount(0);
});

test("Alt+Arrow moves a header one place either way, and the announcement matches the order", async ({ page }) => {
  await seed(page);
  const names = async () => (await page.locator(".outline-heading:not(.col-name) .outline-sort-label").allTextContents())
    .map((t) => t.replace(/[↑↓]/g, "").trim()).slice(0, 3);
  expect(await names()).toEqual(["Edited", "Words", "Sections"]);
  await page.locator(".outline-heading.col-edited .outline-sort").focus();
  await page.keyboard.press("Alt+ArrowRight");
  expect(await names()).toEqual(["Words", "Edited", "Sections"]);
  await expect(page.getByRole("status").filter({ hasText: "Moved Edited" })).toHaveText("Moved Edited to position 2 of 4");
  await expect(page.locator(".outline-heading.col-edited .outline-sort")).toBeFocused();
  await page.keyboard.press("Alt+ArrowLeft");
  expect(await names()).toEqual(["Edited", "Words", "Sections"]);
  await expect(page.getByRole("status").filter({ hasText: "Moved Edited" })).toHaveText("Moved Edited to position 1 of 4");
});

test("a header moved right past a hidden saved column keeps that column's place", async ({ page }) => {
  // "prop:gone" is saved but not a property any more, so the page does not show it.
  await seedWith(page, { library: withProps, prefs: { columns: ["edited", "prop:gone", "words"] } });
  await expect(page.locator(".project-row")).toHaveCount(3);
  await page.locator(".outline-heading.col-edited .outline-sort").focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(page.locator(".outline-heading:not(.col-name) .outline-sort-label").first()).toHaveText("Words");
  await expect.poll(() => savedColumns(page)).toEqual(["words", "prop:gone", "edited"]);
});

test("a header's resize edge drags with the mouse, from either side of the boundary, and does not move the column", async ({ page }) => {
  await seedWith(page, { library: withProps });
  const heading = page.locator(".outline-heading.col-words");
  const handle = page.getByRole("separator", { name: "Resize Words column" });
  const box = (await handle.boundingBox())!;
  expect(box.width).toBe(8);
  const edge = (await heading.boundingBox())!;
  // Centred on the boundary: 4 px inside the header, 4 px into the next.
  expect(box.x + 4).toBeCloseTo(edge.x + edge.width, 0);
  const order = () => page.locator(".outline-header [role=columnheader]").evaluateAll((els) => els.map((el) => el.getAttribute("data-col")));
  const before = await order();
  const start = edge.width;
  // Press 2 px inside the header and drag 40 px to the right.
  const y = box.y + box.height / 2;
  await page.mouse.move(edge.x + edge.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width + 20, y, { steps: 5 });
  await page.mouse.move(edge.x + edge.width + 38, y, { steps: 5 });
  await page.mouse.up();
  const after = (await heading.boundingBox())!.width;
  expect(after).toBeCloseTo(start + 40, 0);
  expect(await order()).toEqual(before);
  await expect(handle).toHaveAttribute("aria-valuenow", String(Math.round(after)));
  // A press well inside the header is the header's, not the handle's: it sorts.
  await page.mouse.click(edge.x + 20, edge.y + edge.height / 2);
  await expect(heading).toHaveAttribute("aria-sort", /.+/);
});

test("keyboard resize starts from the column's real width", async ({ page }) => {
  await seedWith(page, { library: withProps });
  const heading = page.locator(".outline-heading.col-sections");
  const real = Math.round((await heading.boundingBox())!.width);
  const handle = page.getByRole("separator", { name: "Resize Sections column" });
  await expect(handle).toHaveAttribute("aria-valuenow", String(real));
  await handle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", String(real + 8));
  expect(Math.round((await heading.boundingBox())!.width)).toBe(real + 8);
});

test("a plain click on the resize edge still sorts the header it lands in", async ({ page }) => {
  await seedWith(page, { library: withProps });
  const words = (await page.locator(".outline-heading.col-words").boundingBox())!;
  await page.mouse.click(words.x + words.width - 2, words.y + 2);
  await expect(page.locator(".outline-sort[data-active]")).toHaveText(/Words/);
  const sections = page.locator(".outline-heading.col-sections");
  await page.mouse.click(words.x + words.width + 2, words.y + 2);
  await expect(page.locator(".outline-sort[data-active]")).toHaveText(/Sections/);
  await expect(sections).toHaveAttribute("aria-sort", /.+/);
});

const savedColumns = (page: Page) =>
  page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { columns: string[] }).columns, PREFS);

test("ticking a column keeps a saved property column this page cannot show", async ({ page }) => {
  // The library is unreadable, so "prop:status" is hidden from the page but must stay saved.
  await seedWith(page, { library: { version: 99 }, prefs: { columns: ["edited", "prop:status", "words"] } });
  await expect(page.locator(".project-row")).toHaveCount(3);
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await chooseColumnMenuItem(page, "Sections");
  await expect.poll(() => savedColumns(page)).toEqual(["edited", "prop:status", "words", "sections"]);
});

test("Add column is unavailable while the library cannot be read", async ({ page }) => {
  await seedWith(page, { library: { version: 99 }, prefs: { columns: ["edited"] } });
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Columns" });
  await expect(menu.getByRole("menuitem", { name: /^Add column/ })).toHaveAttribute("aria-disabled", "true");
});

test("a filter whose only match is in a collapsed folder shows the folder and no empty message", async ({ page }) => {
  await seedWith(page, {
    library: { ...withProps, folders: [{ id: "essays", name: "Essays", parent: null, collapsed: true }, { id: "drafts", name: "Drafts", parent: "essays" }] },
    prefs: { columns: ["edited", "prop:status"], filters: { "prop:status": "done" } },
  });
  await expect(page.locator('[data-folder-id="essays"]')).toBeVisible();
  await expect(page.locator(".project-row")).toHaveCount(0);
  await expect(page.getByText("No matching projects.")).toHaveCount(0);
});

test("with no projects, a saved column filter still shows the start-here block", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ columns: ["edited"], filters: { words: "zzz" } })), PREFS);
  await page.reload();
  await expect(page.getByText("Start with a blank page or a template")).toBeVisible();
});
