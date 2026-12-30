import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";

// MY18: save a setup, defaults for new projects, share looks and templates.
test.use({ viewport: { width: 1440, height: 900 } });

const settingsMap = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"));
const restoreTabs = (page: Page) => page.evaluate(() => localStorage.getItem("personal-word.restoreTabs"));
async function resetRow(page: Page, id: string) {
  const row = page.locator(`[data-setting="${id}"]`);
  await row.hover();
  await row.locator("button.settings-reset").click();
}
async function chooseFile(page: Page, button: string, name: string, text: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button, exact: true }).click();
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
}

test("save a setup, reset the settings, load it, and the values return", async ({ page }) => {
  await create(page, "Setup source");
  await openSettings(page, "General");
  await page.getByLabel("When Writing Software opens").click();
  await page.getByRole("option", { name: "Reopen the last project and its tabs" }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.getByLabel("Hide the toolbar").uncheck();
  await page.getByRole("tab", { name: "General", exact: true }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Copy settings to a file...", exact: true }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toMatch(/\.pwsetup$/);
  const text = readFileSync((await saved.path())!, "utf8");
  const file = JSON.parse(text);
  expect(file.format).toBe("personal-word-setup");
  expect(JSON.stringify(file)).not.toContain("Setup source");

  await resetRow(page, "general.launch");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await resetRow(page, "focus.hideToolbar");
  await expect(page.getByLabel("Hide the toolbar")).toBeChecked();
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await expect(page.getByLabel("When Writing Software opens")).toContainText("Show the Projects page");

  await chooseFile(page, "Bring settings in...", "mine.pwsetup", text);
  // Settings is always a dialog, so the block keeps its own note and Undo.
  await expect(page.locator('[data-setting="setup.file"]').locator(".settings-status")).toHaveText("Settings brought in.");
  await expect(page.locator('[data-setting="setup.file"]').getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(page.getByLabel("When Writing Software opens")).toContainText("Reopen the last project and its tabs");
  expect(await restoreTabs(page)).toBe("true");
  expect((await settingsMap(page))["focus.hideToolbar"]).toBe(false);
});

test("a bad setup file changes nothing and says why", async ({ page }) => {
  await create(page, "Setup refuse");
  await openSettings(page, "General");
  const setup = page.locator(".settings-section").filter({
    has: page.getByRole("button", { name: "Copy settings to a file...", exact: true }),
  });
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  await chooseFile(page, "Bring settings in...", "bad.pwsetup",
    JSON.stringify({ format: "personal-word-setup", version: 2, settings: {}, shortcuts: {}, looks: [] }));
  await expect(setup.locator(".settings-status")).toContainText("Nothing was changed. This setup was saved by a newer version");
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
});

async function makeProject(page: Page, template: string, title: string) {
  await create(page, title, template);
  return page.evaluate((t) => {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(k)!);
      if (p.title === t) return p.documentSettings as { lineSpacing: number; font: string };
    }
    return null;
  }, title);
}

test("this project's page and export settings become the start of new projects", async ({ page }) => {
  // A Screenplay source (single spacing, monospace): values Blank (1.5, sans) and Chicago (double) do not have.
  expect((await makeProject(page, "Screenplay", "Defaults source"))?.lineSpacing).toBe(1);
  await openSettings(page, "General");
  await page.getByRole("button", { name: "Start them like this project" }).click();
  const saved = (await settingsMap(page))["newProject.defaults"];
  expect(saved.documentSettings.lineSpacing).toBe(1);
  expect(saved.pageLayout.mode).toBe("pages");
  await page.getByRole("button", { name: "Back to standard" }).click();
  expect((await settingsMap(page))["newProject.defaults"]).toEqual({});
  await page.getByRole("button", { name: "Start them like this project" }).click();
  await page.keyboard.press("Escape");
  // Blank takes the saved single spacing and font.
  expect(await makeProject(page, "Blank", "Defaults target")).toMatchObject({ lineSpacing: 1, font: "mono" });
});

// T365 repair: Undo after a load. The person starts with a swapped pair of shortcuts, their own look chosen and the toolbar hiding off in Focus mode.
const MINE = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111122" } };
const SWAP = { save: { key: "s", meta: true, alt: true }, snapshot: { key: "s", meta: true } };
const INCOMING = JSON.stringify({
  format: "personal-word-setup", version: 1,
  settings: { "focus.hideToolbar": true, "look.id": "mine" },
  shortcuts: { focusMode: { key: "g", meta: true, shift: true } },
  looks: [{ ...MINE, name: "From a friend", tokens: { "--paper": "#eeeeee" } }],
});
async function seed(page: Page) {
  await page.addInitScript(([mine, swap]) => {
    if (localStorage.getItem("t365.seeded")) return;
    localStorage.setItem("t365.seeded", "1");
    localStorage.setItem("folio.workspace.looks", JSON.stringify([mine]));
    localStorage.setItem("folio.workspace.shortcuts", JSON.stringify(swap));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": "mine", "focus.hideToolbar": false }) }));
  }, [MINE, SWAP] as const);
}
const state = (page: Page) => page.evaluate(() => ({
  settings: JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"),
  shortcuts: localStorage.getItem("folio.workspace.shortcuts"),
  looks: localStorage.getItem("folio.workspace.looks"),
}));

test("a setup file that holds only shortcuts leaves the chosen accent colour on", async ({ page }) => {
  await create(page, "Setup keys only");
  const accent = () => page.evaluate(() => document.documentElement.style.getPropertyValue("--accent-plain"));
  await openSettings(page, "Appearance");
  await page.getByRole("button", { name: "Accent colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom", exact: true }).click();
  await page.locator('[data-setting="accent"] input[type="color"]').fill("#123456");
  await expect.poll(accent).toBe("#123456");
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await chooseFile(page, "Bring settings in...", "keys.pwsetup", JSON.stringify({ format: "personal-word-setup", version: 1, settings: {}, shortcuts: {}, looks: [] }));
  await expect(page.getByText("Settings brought in.")).toBeVisible();
  expect(await accent()).toBe("#123456");
});

test("a setup file over 10 MB says it is too large", async ({ page }) => {
  await create(page, "Setup large");
  await openSettings(page, "General");
  const setup = page.locator(".settings-section").filter({
    has: page.getByRole("button", { name: "Copy settings to a file...", exact: true }),
  });
  await chooseFile(page, "Bring settings in...", "big.pwsetup", " ".repeat(10_100_000));
  await expect(setup.locator(".settings-status")).toHaveText("Nothing was changed. The file is over 10 MB.");
});

test("save and load a look", async ({ page }) => {
  await create(page, "Look file");
  await openSettings(page, "Appearance");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save this look..." }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pwlook$/);
  const look = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111122" } };
  await chooseFile(page, "Load a look...", "mine.pwlook", JSON.stringify({ format: "personal-word-look", version: 1, look }));
  await expect(page.locator(".settings-status")).toContainText("Loaded the Mine look");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.looks") ?? "[]"));
  expect(stored[0].darkTokens).toEqual({ "--paper": "#111122" });
});

// The settings file is the one way to another Mac, so it carries the templates of one's own.
// CR2: an APA template keeps its citation style on the way.
test("own templates travel in the settings file, once, and Undo takes back only what it brought", async ({ page }) => {
  const names = () => page.evaluate(() => (JSON.parse(localStorage.getItem("personal-word.templates") ?? "[]") as { name: string }[]).map((t) => t.name));
  await create(page, "APA source", "APA 7 student paper");
  await openSettings(page, "General");
  await page.getByRole("button", { name: "Make one from this project", exact: true }).click();
  const ask = page.getByRole("dialog", { name: "Save reusable template" });
  await ask.getByLabel("Template name").fill("My APA");
  await ask.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(ask).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Copy settings to a file...", exact: true }).click();
  const text = readFileSync((await (await download).path())!, "utf8");
  expect(JSON.parse(text).templates.map((t: { name: string; citationStyle: string }) => [t.name, t.citationStyle])).toEqual([["My APA", "apa"]]);

  // Where the template already is, it is not added again.
  await chooseFile(page, "Bring settings in...", "mine.pwsetup", text);
  const block = page.locator('[data-setting="setup.file"]');
  await expect(block.locator(".settings-status")).toHaveText("Settings brought in.");
  expect(await names()).toEqual(["My APA"]);

  // The other Mac: no template yet.
  await page.getByRole("button", { name: "Delete template", exact: true }).click();
  await expect.poll(names).toEqual([]);
  await expect(page.getByRole("button", { name: "My templates", exact: true })).toHaveCount(0);
  await chooseFile(page, "Bring settings in...", "mine.pwsetup", text);
  await expect.poll(names).toEqual(["My APA"]);
  await expect(page.getByRole("button", { name: "My templates", exact: true })).toHaveText("My APA");
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(names).toEqual([]);
  await expect(page.getByRole("button", { name: "My templates", exact: true })).toHaveCount(0);

  await chooseFile(page, "Bring settings in...", "mine.pwsetup", text);
  await expect.poll(names).toEqual(["My APA"]);
  await create(page, "From the file", "My APA");
  const styleOf = () => page.evaluate(() => Object.keys(localStorage)
    .filter((key) => key.startsWith("folio.preview.project."))
    .map((key) => JSON.parse(localStorage.getItem(key)!))
    .find((project) => project.title === "From the file")?.research?.citationStyle);
  await expect.poll(styleOf).toBe("apa");
});

// FP17: a loaded look gets a free name; a custom look can be deleted (and Undo brings it back).
test("a look loaded twice gets a new name; Delete this look removes it and Undo restores it", async ({ page }) => {
  await create(page, "Look delete");
  await openSettings(page, "Appearance");
  const look = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111122" } };
  const text = JSON.stringify({ format: "personal-word-look", version: 1, look });
  await expect(page.getByRole("button", { name: "Delete this look" })).toHaveCount(0);
  await chooseFile(page, "Load a look...", "mine.pwlook", text);
  await chooseFile(page, "Load a look...", "mine2.pwlook", text);
  await expect(page.locator(".settings-status")).toContainText("Loaded the Mine 2 look");
  const names = () => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.looks") ?? "[]").map((l: { name: string }) => l.name));
  expect(await names()).toEqual(["Mine", "Mine 2"]);
  const chosen = () => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}")["look.id"]);
  expect(await chosen()).toBe("mine-2");
  await page.getByRole("button", { name: "Delete this look" }).click();
  expect(await names()).toEqual(["Mine"]);
  expect(await chosen()).toBe("default");
  await expect(page.getByRole("button", { name: "Delete this look" })).toHaveCount(0);
  // FP30: Settings is always a dialog, so the block carries the note and its Undo.
  await expect(page.locator(".settings-status")).toContainText("Deleted the look Mine 2");
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Undo", exact: true }).click();
  expect(await names()).toEqual(["Mine", "Mine 2"]);
  expect(await chosen()).toBe("mine-2");
  await expect(page.getByRole("button", { name: "Delete this look" })).toBeVisible();
});

// FP17b: in the Projects-page Settings dialog the app's notice sits behind the backdrop, so the block shows its own Undo.
test("in the Projects-page Settings dialog, Delete this look shows its Undo in the dialog and Undo brings the look back", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  const dialog = await openSettings(page, "Appearance");
  const block = dialog.locator('[data-setting="look.file"]');
  await block.getByRole("button", { name: "Delete this look" }).click();
  await expect.poll(async () => (await state(page)).settings["look.id"]).toBe("default");
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(block.locator(".settings-status")).toHaveText("Deleted the look Mine");
  await expect(page.locator(".notice").filter({ hasText: "Deleted the look" })).toHaveCount(0);
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(block.locator(".settings-status")).toHaveText("Put back the Mine look.");
  const after = await state(page);
  expect(after.settings["look.id"]).toBe("mine");
  expect(JSON.parse(after.looks!)).toEqual([MINE]);
  await expect(block.getByRole("button", { name: "Delete this look" })).toBeVisible();
  await expect(page.locator(".notice").filter({ hasText: "Put back" })).toHaveCount(0);
});

test("in the Projects-page Settings dialog, Setup loaded shows its Undo in the dialog and Undo puts the setup back", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  const dialog = await openSettings(page, "General");
  const block = dialog.locator('[data-setting="setup.file"]');
  await expect(block).toBeVisible();
  const before = await state(page);
  await chooseFile(page, "Bring settings in...", "friend.pwsetup", INCOMING);
  await expect.poll(async () => (await state(page)).settings["focus.hideToolbar"]).toBe(true);
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(block.locator(".settings-status")).toHaveText("Settings brought in.");
  await expect(page.locator(".notice").filter({ hasText: "Settings brought in." })).toHaveCount(0);
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(block.locator(".settings-status")).toHaveText("Settings put back as they were.");
  const after = await state(page);
  expect(after.settings["focus.hideToolbar"]).toBe(false);
  expect(after.settings["look.id"]).toBe("mine");
  expect(JSON.parse(after.shortcuts!)).toEqual(SWAP);
  expect(after.looks).toBe(before.looks);
  await expect(page.locator(".notice").filter({ hasText: "Settings put back" })).toHaveCount(0);
});
