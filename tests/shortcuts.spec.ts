import { test, expect, type Page, type Locator } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

/** Groups start closed: open every one so any row can be reached. */
async function openAllGroups(section: Locator) {
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
}

async function createProject(page: Page, title: string) {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

const focusStored = (page: Page) =>
  page.evaluate(() => localStorage.getItem("personal-word.focus-mode"));

async function openShortcuts(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  await openAllGroups(section);
  return section;
}

test("rebinding Focus mode moves the chord, the menu hint and survives reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await createProject(page, "Shortcut test");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.press("Meta+Shift+f");
  expect(await focusStored(page)).toBe("true");
  await editor.press("Meta+Shift+f");
  expect(await focusStored(page)).toBe("false");

  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Shift+g");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘G");

  await page.keyboard.press("Escape"); // Settings is a dialog now: close it before using the page
  await showTuckedSidebar(page);
  await page
    .getByRole("button", { name: "Manuscript", exact: true })
    .first()
    .click();
  await editor.click();
  await editor.press("Meta+Shift+f");
  expect(await focusStored(page)).toBe("false");
  await editor.press("Meta+Shift+g");
  expect(await focusStored(page)).toBe("true");
  await editor.press("Meta+Shift+g");

  await page
    .getByRole("toolbar", { name: "Formatting" })
    .getByRole("button", { name: "More formatting", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "More formatting" })
      .getByRole("button", { name: "Focus mode" })
      .locator(".popover-shortcut"),
  ).toHaveText("⇧⌘G");

  await page.reload();
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+g");
  expect(await focusStored(page)).toBe("true");
});

test("recording a reserved or taken chord is refused; Reset all restores", async ({
  page,
}) => {
  await createProject(page, "Shortcut refusals");
  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+c");
  await expect(section.getByRole("status")).toHaveText(
    "Focus mode: That shortcut is reserved by macOS.",
  );
  await page.keyboard.press("Meta+s");
  await expect(section.getByRole("status")).toHaveText(
    "Focus mode: That shortcut is taken by Save.",
  );
  await page.keyboard.press("Meta+Shift+g");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘G");
  await section.getByRole("button", { name: "Reset all" }).click();
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘F");
  await expect(
    section.locator('[data-shortcut="insertPageBreak"] .shortcut-chord'),
  ).toHaveText("⇧↩");
});

test("Option+Cmd+S takes one snapshot and does not save", async ({ page }) => {
  await createProject(page, "Snapshot chord");
  // Freeze page timers so the 250 ms autosave cannot flip the status by itself.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("unsaved words");
  await expect(page.getByText("Unsaved edits", { exact: true })).toBeVisible();
  await page.keyboard.press("Alt+Meta+s");
  await expect(page.getByRole("dialog")).toContainText("Snapshot name");
  await expect(page.getByText("Unsaved edits", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toHaveCount(0);
});

test("Escape cancels recording and leaves the old chord", async ({ page }) => {
  await createProject(page, "Escape recording");
  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await expect(row.locator(".shortcut-chord")).toHaveText("Press keys…");
  await page.keyboard.press("Escape");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘F");
  await expect(row.getByRole("button", { name: "Change" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Reset" })).toBeDisabled();
  // Recording is over: a chord pressed now must not rebind anything.
  await page.keyboard.press("Meta+Shift+g");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘F");
  expect(
    (await page.evaluate(() =>
      localStorage.getItem("folio.workspace.shortcuts"),
    )) ?? "",
  ).not.toContain("focusMode");
});

test("a chord with no Command, Control or Option is refused with a reason", async ({
  page,
}) => {
  await createProject(page, "Bare chord");
  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="save"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("g");
  await expect(section.getByRole("status")).toHaveText(
    "Save: Add Command, Control or Option to that shortcut.",
  );
  await expect(row.locator(".shortcut-chord")).toHaveText("Press keys…");
  await page.keyboard.press("Escape");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌘S");
  expect(
    (await page.evaluate(() =>
      localStorage.getItem("folio.workspace.shortcuts"),
    )) ?? "",
  ).not.toContain("save");
  // Control+S is the same press as Command+S, so another action cannot take it.
  const other = section.locator('[data-shortcut="newSection"]');
  await other.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Control+s");
  await expect(section.getByRole("status")).toHaveText(
    "New section: That shortcut is taken by Save.",
  );
});

test("Go to formatting bar is listed with its default chord and obeys the chord rules", async ({
  page,
}) => {
  await createProject(page, "Toolbar chord");
  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="focusToolbar"]');
  await expect(row.locator(".shortcut-chord")).toHaveText("⌥⌘T");
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+c");
  await expect(section.getByRole("status")).toHaveText(
    "Go to formatting bar: That shortcut is reserved by macOS.",
  );
  await page.keyboard.press("Meta+Shift+f");
  await expect(section.getByRole("status")).toHaveText(
    "Go to formatting bar: That shortcut is taken by Focus mode.",
  );
  await page.keyboard.press("Meta+Alt+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌥⌘J");
});

test("FP33: groups start closed, remember what is open, search opens matches, hidden actions have no row", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  const heads = section.locator("h3 button");
  expect(await heads.count()).toBeGreaterThan(3);
  for (const head of await heads.all()) await expect(head).toHaveAttribute("aria-expanded", "false");
  await expect(section.locator("[data-shortcut]")).toHaveCount(0);
  const shots = (name: string) => page.screenshot({ path: test.info().outputPath(name) });
  await shots("shortcuts-closed.png");

  await section.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(section.getByRole("button", { name: "Edit", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(section.locator('[data-shortcut="edit.undo"]')).toBeVisible();
  await shots("shortcuts-one-open.png");
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  await expect(section.getByRole("button", { name: "Edit", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(section.getByRole("button", { name: "File", exact: true })).toHaveAttribute("aria-expanded", "false");

  await section.getByLabel("Filter shortcuts").fill("bold");
  await expect(section.getByRole("button", { name: "Format", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(section.locator('[data-shortcut="bold"]')).toBeVisible();
  await expect(section.getByRole("button", { name: "Edit", exact: true })).toHaveCount(0);
  await shots("shortcuts-search.png");
  await section.getByLabel("Filter shortcuts").fill("highlight");
  await expect(section.locator('[data-shortcut^="format.highlight"]')).toHaveCount(0);
  await section.getByLabel("Filter shortcuts").fill("align");
  await expect(section.locator('[data-shortcut^="format.align"]')).toHaveCount(0);

  // The palette still lists a hidden action.
});

test("FP33: a group name lines up with its rows and shows a fold chevron", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  const format = section.getByRole("button", { name: "Format", exact: true });
  await expect(format.locator("svg.lucide-chevron-right")).toHaveCount(1);
  await expect(format.locator("svg.lucide-chevron-down")).toHaveCount(0);
  await expect(format.locator("svg")).toHaveAttribute("aria-hidden", "true");
  await format.click();
  await expect(format.locator("svg.lucide-chevron-down")).toHaveCount(1);
  await expect(format.locator("svg.lucide-chevron-right")).toHaveCount(0);
  // The left edge of the drawn text, not of the box.
  const textLeft = (loc: Locator) =>
    loc.evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      range.selectNodeContents(walker.nextNode()!);
      return range.getBoundingClientRect().left;
    });
  const head = await textLeft(format);
  const row = await textLeft(section.locator('[data-shortcut="bold"] > span').first());
  expect(Math.abs(head - row), `heading text at ${head}, row text at ${row}`).toBeLessThanOrEqual(0.5);
});

test("FP33: the palette still lists Highlight yellow although Settings does not", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await createProject(page, "Palette hidden");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("highlight yellow");
  await expect(palette.getByRole("option").filter({ hasText: "Highlight yellow" })).toHaveCount(1);
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [900, 1280, 1600]) {
    test(`FP33 shots: Shortcuts closed, one group open, and a search, ${scheme} ${width}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
      const section = page.getByRole("region", { name: "Shortcuts" });
      await page.screenshot({ path: test.info().outputPath(`fp33-closed-${scheme}-${width}.png`) });
      await section.getByRole("button", { name: "Format", exact: true }).click();
      await page.screenshot({ path: test.info().outputPath(`fp33-open-${scheme}-${width}.png`) });
      await section.getByLabel("Filter shortcuts").fill("bold");
      await page.screenshot({ path: test.info().outputPath(`fp33-search-${scheme}-${width}.png`) });
    });
  }
}

// FP44 FAIL 6: the filter field was about 46 px tall beside the 30 px Search settings box.
test("the Shortcuts filter field is as tall as the Search settings box", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  const filter = (await section.getByLabel("Filter shortcuts").boundingBox())!;
  const search = (await page.getByRole("searchbox", { name: "Search settings" }).boundingBox())!;
  expect(Math.round(filter.height)).toBe(Math.round(search.height));
});
