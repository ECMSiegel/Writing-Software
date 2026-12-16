import { test, expect, type Page } from "@playwright/test";

// MY58 (docs/agent-work/2026-12-01-make-it-yours/PLAN.md): several rows on the Projects page.
// Cmd-click toggles a row, Shift-click selects a range from the last Cmd-click, Escape clears,
// the row menu on a selection offers "Move to folder..." (one write for the whole selection), and
// dragging a selected row moves the whole selection. Browser preview storage only, seeded per test.

type Seed = { id: string; title: string; createdAt: string; updatedAt: string };
const A = "dddd0001-0000-4000-8000-000000000001";
const B = "dddd0002-0000-4000-8000-000000000002";
const C = "dddd0003-0000-4000-8000-000000000003";
const D = "dddd0004-0000-4000-8000-000000000004";
// Created oldest first: Delta, Bravo, Alpha, Charlie. Name reads Alpha, Bravo, Charlie, Delta.
const projects: Seed[] = [
  { id: D, title: "Delta", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-04-01T00:00:00.000Z" },
  { id: B, title: "Bravo", createdAt: "2026-02-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: A, title: "Alpha", createdAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: C, title: "Charlie", createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
];

type Library = { version: 1; folders: { id: string; name: string; parent: string | null }[]; placement: Record<string, string>; order: Record<string, string[]> };

async function seed(page: Page, folder: boolean | Library = true, sort = "name") {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.evaluate(
    ({ projects, folder, sort }) => {
      for (const s of projects)
        localStorage.setItem(
          "folio.preview.project." + s.id,
          JSON.stringify({ ...s, revision: 1, order: [], entries: [] }),
        );
      localStorage.setItem("folio.workspace.library", JSON.stringify({ sort, reverse: false }));
      localStorage.setItem(
        "folio.preview.library",
        JSON.stringify(
          typeof folder === "object"
            ? folder
            : {
                version: 1,
                folders: folder ? [{ id: "f-essays", name: "Essays", parent: null }] : [],
                placement: {},
                order: {},
              },
        ),
      );
    },
    { projects, folder, sort },
  );
  await page.reload();
  await expect(page.locator(".project-row").first()).toBeVisible();
}

const row = (page: Page, title: string) => page.locator(".project-row").filter({ hasText: title });
const selected = (page: Page) =>
  page.locator(".outline-row[data-selected]").evaluateAll((rows) =>
    rows.map((r) => r.querySelector(".project-name, .folder-name")!.textContent!.trim()),
  );
const names = (page: Page, container = "root") =>
  page.locator(`.outline-row[data-container="${container}"]`).evaluateAll((rows) =>
    rows.map((r) => r.querySelector(".folder-name, .project-name")!.textContent!.trim()),
  );
const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.library") ?? "null"));
const menuItem = (page: Page, name: string) => page.getByRole("menu").getByRole("menuitem", { name, exact: true });
const SHOTS = "node_modules/.cache/personal-word-beta/T410-shots";

test("Cmd-click toggles, Shift-click selects a range, Escape clears", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha"]);
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
  // Cmd-click again removes Bravo.
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha"]);
  // Shift-click Charlie selects the range from the last Cmd-click (Bravo, toggled off just now) to
  // Charlie; as in the sidebar, the range replaces the visible selection.
  await row(page, "Charlie").locator(".outline-open").click({ modifiers: ["Shift"] });
  expect(await selected(page)).toEqual(["Bravo", "Charlie"]);
  // A Cmd-click now starts a fresh anchor; Shift-click from Alpha takes Alpha to Charlie.
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Charlie").locator(".outline-open").click({ modifiers: ["Shift"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo", "Charlie"]);
  if (process.env.MY_SHOTS) {
    await page.screenshot({ path: `${SHOTS}/multiselect-light.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${SHOTS}/multiselect-dark.png`, fullPage: true });
    await page.emulateMedia({ colorScheme: "light" });
  }
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);
});

test("the row menu on a selection moves every selected project to a folder in one step", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Alpha").click({ button: "right" });
  await menuItem(page, "Move 2 items to folder…").click();
  await menuItem(page, "Essays").click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({ [A]: "f-essays", [B]: "f-essays" });
  expect(await names(page)).toEqual(["Essays", "Charlie", "Delta"]);
  expect(await names(page, "f-essays")).toEqual(["Alpha", "Bravo"]);
  // One notice for the whole move, and its one Undo puts both projects back where they were.
  await expect(page.getByText("Moved 2 items to Essays", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({});
  expect(await names(page)).toEqual(["Essays", "Alpha", "Bravo", "Charlie", "Delta"]);
  expect(await names(page, "f-essays")).toEqual([]);
});

// Top level is offered while any selected row is inside a folder, and disabled only when every
// selected row is already at the top level.
test("the row menu on a selection moves it to Top level, and Undo puts it back", async ({ page }) => {
  await seed(page, {
    version: 1,
    folders: [{ id: "f-essays", name: "Essays", parent: null }],
    placement: { [A]: "f-essays" },
    order: {},
  });
  await row(page, "Charlie").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Delta").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Charlie").click({ button: "right" });
  await menuItem(page, "Move 2 items to folder…").click();
  await expect(menuItem(page, "Top level")).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
  await row(page, "Alpha").click({ button: "right" });
  await menuItem(page, "Move 2 items to folder…").click();
  await menuItem(page, "Top level").click();
  await expect(page.getByText("Moved 2 items to Top level", { exact: true })).toBeVisible();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({});
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({ [A]: "f-essays" });
  expect(await names(page, "f-essays")).toEqual(["Alpha"]);
});

// Undo after the old parent changed during the notice: it puts a folder back only where moveFolder
// allows, so a deleted parent or one now inside the folder leaves it where it is (no loop, no orphan).
for (const change of ["deleted", "moved into it"] as const) {
  test(`Undo of a selection move leaves a folder where it is when its old parent was ${change}`, async ({ page }) => {
    await seed(page, {
      version: 1,
      folders: [
        { id: "f-essays", name: "Essays", parent: null },
        { id: "f-drafts", name: "Drafts", parent: "f-essays" },
        { id: "f-notes", name: "Notes", parent: null },
      ],
      placement: { [A]: "f-essays" },
      order: {},
    });
    const folderRow = (name: string) =>
      page.locator(".outline-row", { has: page.locator(".folder-name", { hasText: name }) });
    await folderRow("Drafts").locator(".folder-chevron").focus();
    await page.keyboard.press("Shift+Space");
    await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
    await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
    expect(await selected(page)).toEqual(["Drafts", "Alpha", "Bravo"]);
    await row(page, "Alpha").click({ button: "right" });
    await menuItem(page, "Move 3 items to folder…").click();
    await menuItem(page, "Notes").click();
    await expect(page.getByText("Moved 3 items to Notes", { exact: true })).toBeVisible();
    await folderRow("Essays").click({ button: "right" });
    if (change === "deleted") {
      // By keyboard: while a selection exists this menu is taller than the dropdown's max-height, so
      // "Delete folder" (its last row) is clipped, and a click would first scroll the menu, which
      // closes it (ContextMenu, task T491).
      await expect(menuItem(page, "Delete folder")).toBeAttached();
      await page.keyboard.press("End");
      await expect(page.getByRole("menu").locator("[data-highlighted]")).toHaveText("Delete folder");
      await page.keyboard.press("Enter");
      await expect(folderRow("Essays")).toHaveCount(0);
    } else {
      await menuItem(page, "Move to folder…").click();
      await menuItem(page, "Notes / Drafts").click();
    }
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    // Bravo started at top level, so its placement going away shows the Undo ran.
    await expect.poll(async () => (await stored(page))?.placement?.[B]).toBeUndefined();
    const lib = await stored(page);
    const parentOf = (id: string) => lib.folders.find((f: { id: string }) => f.id === id)?.parent;
    expect(parentOf("f-drafts")).toBe("f-notes");
    if (change === "moved into it") expect(parentOf("f-essays")).toBe("f-drafts");
    else expect(lib.placement[A]).toBe("f-notes");
    await expect(folderRow("Drafts")).toBeVisible();
    await expect(row(page, "Alpha")).toBeVisible();
  });
}

// The row menu on a selection of several holds only the selection's items: the single-row
// Duplicate, Copy link and Move to Recently deleted would act on the clicked row alone.
test("the row menu on a selection has no single-row items", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Alpha").click({ button: "right" });
  await expect(menuItem(page, "Move 2 items to folder…")).toBeVisible();
  const items = await page.getByRole("menu").getByRole("menuitem").allTextContents();
  expect(items.map((t) => t.trim())).toEqual(["Move 2 items to folder…", "Move 2 to Recently deleted", "Deselect"]);
});

// MN-23: "Move" names how many it moves. On a picked row the first row says the count before the menu goes any
// further; the destination menu, the move and the notice agree, and Undo puts both back (there and back). On a row
// that is not picked, the row's own "Move to folder…" moves that row only (a command names what it acts on).
test("MN-23: on a picked row the first row reads \"Move 2 items to folder…\" and moves both; Undo puts both back", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").click({ button: "right" });
  await expect(page.getByRole("menu").getByRole("menuitem").first()).toHaveText("Move 2 items to folder…");
  await menuItem(page, "Move 2 items to folder…").click();
  await expect(page.getByRole("menu", { name: "Move 2 items to" })).toBeVisible();
  await menuItem(page, "Essays").click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({ [A]: "f-essays", [B]: "f-essays" });
  expect(await names(page, "f-essays")).toEqual(["Alpha", "Bravo"]);
  await expect(page.getByText("Moved 2 items to Essays", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({});
  expect(await names(page)).toEqual(["Essays", "Alpha", "Bravo", "Charlie", "Delta"]);
  expect(await names(page, "f-essays")).toEqual([]);
});

test("MN-23: with two picked, a right-click on a third, unpicked row reads \"Move to folder…\" and moves that row only", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Charlie").click({ button: "right" });
  const items = (await page.getByRole("menu").getByRole("menuitem").allTextContents()).map((t) => t.trim());
  expect(items).toContain("Move to folder…");
  expect(items.filter((t) => /^Move \d+ items to folder…$/.test(t))).toEqual([]);
  await menuItem(page, "Move to folder…").click();
  await expect(page.getByRole("menu", { name: "Move Charlie to" })).toBeVisible();
  await menuItem(page, "Essays").click();
  await expect.poll(async () => (await stored(page))?.placement).toEqual({ [C]: "f-essays" });
  expect(await names(page, "f-essays")).toEqual(["Charlie"]);
  expect(await names(page)).toEqual(["Essays", "Alpha", "Bravo", "Delta"]);
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
});

// MN-23 SHOTS (Decision 8): the Projects page with Alpha and Bravo picked, Charlie and Delta not; a right-click on
// Bravo, then Move. Questions: before choosing, can you tell how many projects will move, and which
// rows are picked?
for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
] as const) {
  test(`MN-23 screenshots: a picked row's menu and its Move menu, ${size.width}x${size.height} light and dark`, async ({ page }, testInfo) => {
    await seed(page);
    await page.setViewportSize(size);
    await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
    await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await row(page, "Bravo").click({ button: "right" });
      await expect(page.getByRole("menu")).toHaveCSS("opacity", "1");
      await expect(page.getByRole("menu").getByRole("menuitem").first()).toHaveText("Move 2 items to folder…");
      await page.screenshot({ path: testInfo.outputPath(`mn23-menu-${size.width}x${size.height}-${scheme}.png`) });
      await menuItem(page, "Move 2 items to folder…").click();
      await expect(page.getByRole("menu", { name: "Move 2 items to" })).toHaveCSS("opacity", "1");
      await page.screenshot({ path: testInfo.outputPath(`mn23-move-${size.width}x${size.height}-${scheme}.png`) });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
      expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
    }
  });
}

// MY58b: the selection's Trash row sets every selected project aside, with one notice and one Undo.
// Both projects sit in a folder, in a hand-made order that differs from name order, so the check
// that Undo gives back the same folder and order can fail.
const inEssays: Library = {
  version: 1,
  folders: [{ id: "f-essays", name: "Essays", parent: null }],
  placement: { [A]: "f-essays", [B]: "f-essays" },
  order: { "items:root": ["f:f-essays", `p:${D}`, `p:${C}`], "items:f-essays": [`p:${B}`, `p:${A}`] },
};
async function trashAlphaAndBravo(page: Page) {
  await seed(page, inEssays, "custom");
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Alpha").click({ button: "right" });
  await menuItem(page, "Move 2 to Recently deleted").click();
  await expect(page.locator(".notice")).toHaveCount(1);
  await expect(page.locator(".notice")).toContainText("Moved 2 projects to Recently deleted");
  await expect(page.locator(".project-row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /Recently deleted \(2\)/ })).toBeVisible();
}

test("the row menu on a selection moves several projects to the Trash with one Undo", async ({ page }) => {
  await seed(page, inEssays, "custom");
  // The seed took: the hand-made order, not name order.
  expect(await names(page)).toEqual(["Essays", "Delta", "Charlie"]);
  expect(await names(page, "f-essays")).toEqual(["Bravo", "Alpha"]);
  const libraryBefore = await stored(page);
  expect(libraryBefore).toEqual(inEssays);
  await trashAlphaAndBravo(page);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  // MY58d: Undo closes its notice, so a second click cannot run the restore again.
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.locator(".project-row")).toHaveCount(4);
  await expect(page.getByText("Could not restore")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Recently deleted \(/ })).toHaveCount(0);
  expect(await stored(page)).toEqual(libraryBefore);
  expect(await names(page)).toEqual(["Essays", "Delta", "Charlie"]);
  expect(await names(page, "f-essays")).toEqual(["Bravo", "Alpha"]);
});

// One project that cannot be brought back does not stop the others: Undo restores the rest, says
// how many it could not restore, and leaves that one in the Trash.
test("Undo of a selection Trash restores the others when one cannot be restored", async ({ page }) => {
  await trashAlphaAndBravo(page);
  // A live project with Alpha's identity makes Alpha's restore refuse (the preview's own guard).
  // Alpha is restored first: the list is newest edit first.
  await page.evaluate((id) => {
    const set = localStorage.getItem("folio.preview.trash.project." + id)!;
    localStorage.setItem("folio.preview.project." + id, set);
  }, A);
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Could not restore 1 project; it is still in Recently deleted.")).toBeVisible();
  const keys = await page.evaluate(() => Object.keys(localStorage));
  expect(keys).toContain("folio.preview.project." + B);
  expect(keys).not.toContain("folio.preview.trash.project." + B);
  expect(keys).toContain("folio.preview.trash.project." + A);
});

test("dragging a selected row moves the whole selection", async ({ page }) => {
  await seed(page, false);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  const from = row(page, "Alpha");
  const to = row(page, "Delta");
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 3, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 3 + 6, a.y + a.height / 2 + 6, { steps: 2 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.85, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(["Charlie", "Delta", "Alpha", "Bravo"]);
});

test("Shift+Space on a focused folder selects it without opening or closing it", async ({ page }) => {
  await seed(page);
  const essays = page.locator(".outline-row", { has: page.locator(".folder-name", { hasText: "Essays" }) });
  await essays.locator(".folder-chevron").focus();
  await page.keyboard.press("Shift+Space");
  expect(await selected(page)).toEqual(["Essays"]);
  await expect(essays.locator(".folder-chevron")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);
});

test("keyboard path: Shift+Space selects the focused row, Shift+Space again deselects it, Escape clears", async ({ page }) => {
  await seed(page);
  await row(page, "Charlie").locator(".outline-open").focus();
  await page.keyboard.press("Shift+Space");
  expect(await selected(page)).toEqual(["Charlie"]);
  await page.keyboard.press("Shift+Space");
  expect(await selected(page)).toEqual([]);
  await page.keyboard.press("Shift+Space");
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);
});

// MY58 visible check: light and dark, two widths, a folder and projects selected, and the row menu.
test("screenshots of a selection at two widths (MY_SHOTS)", async ({ page }) => {
  test.skip(!process.env.MY_SHOTS, "screenshots only with MY_SHOTS");
  for (const width of [1280, 900]) {
    await seed(page);
    await page.setViewportSize({ width, height: 900 });
    const essays = page.locator(".outline-row", { has: page.locator(".folder-name", { hasText: "Essays" }) });
    await essays.locator(".folder-chevron").focus();
    await page.keyboard.press("Shift+Space");
    await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
    await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: `${SHOTS}/w${width}-${scheme}.png`, fullPage: true });
      await row(page, "Alpha").click({ button: "right" });
      await expect(menuItem(page, "Move 3 items to folder…")).toBeVisible();
      // Wait out the menu's fade-in so the shot shows it as the user sees it.
      await expect(page.getByRole("menu")).toHaveCSS("opacity", "1");
      await page.screenshot({ path: `${SHOTS}/w${width}-${scheme}-menu.png`, fullPage: true });
      await page.keyboard.press("Escape");
    }
    await page.emulateMedia({ colorScheme: "light" });
  }
});

// FP44 FAIL 3: macOS WebKit does not focus what a click lands on, so focus stays on the page body and a
// key handler on <main> never hears Escape. With focus on the body, Escape must still clear the picks.
test("Escape clears the picks when focus is on the page body", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);
});

// KB-8: the written rules (user guide "Several rows at once"): Cmd-click adds a row, Shift-click
// selects a range. On a fresh page there is no anchor yet: Shift-click must pick the row, not open it.
test("Shift-click on a fresh page picks the row and does not open it; Cmd-click then adds another", async ({ page }) => {
  await seed(page);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Shift"] });
  expect(await selected(page)).toEqual(["Alpha"]);
  await row(page, "Charlie").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Charlie"]);
  // Nothing opened: still on the Projects page, with no project tab.
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Alpha" })).toHaveCount(0);
});

/** The number the bulk menu names ("Move N to Recently deleted"), read from a picked row's menu. */
async function bulkCount(page: Page): Promise<number> {
  if ((await selected(page)).length === 0) return 0;
  await page.locator(".outline-row[data-selected]").first().click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  const items = (await page.getByRole("menu").getByRole("menuitem").allTextContents()).map((t) => t.trim());
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  const named = items.map((t) => /^Move (\d+) to Recently deleted$/.exec(t)).find(Boolean);
  return named ? Number(named[1]) : 1;
}

test("two picked projects stay picked when focus moves to a third, and the bulk menu still names two", async ({ page }) => {
  await seed(page, false);
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Charlie").locator(".outline-open").focus();
  await page.keyboard.press("ArrowDown");
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
  expect(await bulkCount(page)).toBe(2);
});

test("the bulk menu's count equals the picked rows after a folder collapses and after a search is cleared", async ({ page }, testInfo) => {
  await seed(page, {
    version: 1,
    folders: [{ id: "f-essays", name: "Essays", parent: null }],
    placement: { [A]: "f-essays" },
    order: {},
  });
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
  expect(await bulkCount(page)).toBe(2);

  // Collapse the folder that holds Alpha, by keyboard (a plain click on the chevron clears the picks).
  await page.locator(".outline-row", { has: page.locator(".folder-name", { hasText: "Essays" }) }).locator(".folder-chevron").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(row(page, "Alpha")).toHaveCount(0);
  const afterCollapse = { marked: (await selected(page)).length, menu: await bulkCount(page) };
  expect(afterCollapse.menu).toBe(afterCollapse.marked);

  // Open the folder again, pick two, then search (which hides rows) and clear it.
  await page.locator(".outline-row", { has: page.locator(".folder-name", { hasText: "Essays" }) }).locator(".folder-chevron").focus();
  await page.keyboard.press("ArrowRight");
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await page.getByRole("button", { name: "Search projects", exact: true }).click();
  const box = page.getByRole("searchbox", { name: "Filter projects by title" });
  await box.fill("Alpha");
  await box.fill("");
  await expect(row(page, "Bravo")).toBeVisible();
  const afterSearch = { marked: (await selected(page)).length, menu: await bulkCount(page) };
  expect(afterSearch.menu).toBe(afterSearch.marked);
  testInfo.annotations.push({ type: "counts", description: JSON.stringify({ afterCollapse, afterSearch }) });
  console.log("KB-8 counts", JSON.stringify({ afterCollapse, afterSearch }));
});
