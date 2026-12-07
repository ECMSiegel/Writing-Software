import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";

// MY18: save a setup, defaults for new projects, share looks and templates.
test.use({ viewport: { width: 1440, height: 900 } });
const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/my18-shots" : "";

async function openTab(page: Page, tab: string) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}
const settingsMap = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"));
const restoreTabs = (page: Page) => page.evaluate(() => localStorage.getItem("personal-word.restoreTabs"));
async function resetRow(page: Page, id: string) {
  const row = page.locator(`[data-setting="${id}"]`);
  await row.hover();
  await row.locator("button.settings-reset").click({ force: true });
}
async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png` });
  }
}
async function chooseFile(page: Page, button: string, name: string, text: string) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button }).click();
  await (await chooser).setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
}

test("save a setup, reset the settings, load it, and the values return", async ({ page }) => {
  await create(page, "Setup source");
  await openTab(page, "General");
  await page.getByLabel("When Personal Word opens").click();
  await page.getByRole("option", { name: "Reopen the last project and its tabs" }).click();
  await shot(page, "general-setup");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await page.getByLabel("Hide the toolbar").uncheck();
  await page.getByRole("tab", { name: "General", exact: true }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save my setup..." }).click();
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
  await expect(page.getByLabel("When Personal Word opens")).toContainText("Show the Projects page");

  await chooseFile(page, "Load a setup...", "mine.pwsetup", text);
  await expect(page.locator(".notice")).toContainText("Setup loaded.");
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(page.getByLabel("When Personal Word opens")).toContainText("Reopen the last project and its tabs");
  expect(await restoreTabs(page)).toBe("true");
  expect((await settingsMap(page))["focus.hideToolbar"]).toBe(false);
});

test("a bad setup file changes nothing and says why", async ({ page }) => {
  await create(page, "Setup refuse");
  await openTab(page, "General");
  const setup = page.locator(".settings-section").filter({
    has: page.getByRole("button", { name: "Save my setup..." }),
  });
  const before = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  await chooseFile(page, "Load a setup...", "bad.pwsetup",
    JSON.stringify({ format: "personal-word-setup", version: 2, settings: {}, shortcuts: {}, looks: [] }));
  await expect(setup.locator(".settings-status")).toContainText("Nothing was changed. This setup was saved by a newer version");
  await chooseFile(page, "Load a setup...", "bad2.pwsetup",
    JSON.stringify({ format: "personal-word-setup", version: 1, settings: { "focus.hideToolbar": false, "no.such": 1 }, shortcuts: {}, looks: [] }));
  await expect(setup.locator(".settings-status")).toContainText("Nothing was changed.");
  // The retired ids typing.smart and toolbar.mode are accepted and dropped; a bad value for one is refused.
  await chooseFile(page, "Load a setup...", "old2.pwsetup",
    JSON.stringify({ format: "personal-word-setup", version: 1, settings: { "typing.smart": "yes" }, shortcuts: {}, looks: [] }));
  await expect(setup.locator(".settings-status")).toContainText("Nothing was changed.");
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).toBe(before);
  await chooseFile(page, "Load a setup...", "old.pwsetup",
    JSON.stringify({ format: "personal-word-setup", version: 1, settings: { "typing.smart": false, "toolbar.mode": "selection" }, shortcuts: {}, looks: [] }));
  await expect(page.locator(".notice")).toContainText("Setup loaded.");
});

async function makeProject(page: Page, template: string, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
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
  await openTab(page, "General");
  await page.getByRole("button", { name: "Use this project's page and export settings for new projects" }).click();
  const saved = (await settingsMap(page))["newProject.defaults"];
  expect(saved.documentSettings.lineSpacing).toBe(1);
  expect(saved.pageLayout.mode).toBe("pages");
  await page.getByRole("button", { name: "Clear" }).click();
  expect((await settingsMap(page))["newProject.defaults"]).toEqual({});
  await page.getByRole("button", { name: "Use this project's page and export settings for new projects" }).click();
  await page.keyboard.press("Escape");
  // Blank takes the saved single spacing and font; a template the person picks (Chicago, double spaced) keeps its own.
  expect(await makeProject(page, "Blank", "Defaults target")).toMatchObject({ lineSpacing: 1, font: "mono" });
  expect((await makeProject(page, "Chicago", "Chicago target"))?.lineSpacing).toBe(2);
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
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": "mine", "focus.hideToolbar": false }));
  }, [MINE, SWAP] as const);
}
const state = (page: Page) => page.evaluate(() => ({
  settings: JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"),
  shortcuts: localStorage.getItem("folio.workspace.shortcuts"),
  looks: localStorage.getItem("folio.workspace.looks"),
}));

test("Undo after loading a setup puts the settings, shortcuts, looks and chosen look back", async ({ page }) => {
  await seed(page);
  await create(page, "Setup undo");
  await openTab(page, "General");
  const before = await state(page);
  expect(JSON.parse(before.shortcuts!)).toEqual(SWAP);
  await chooseFile(page, "Load a setup...", "friend.pwsetup", INCOMING);
  // The load runs after the file is read, so wait for it to land.
  await expect.poll(async () => (await state(page)).settings["focus.hideToolbar"]).toBe(true);
  const loaded = await state(page);
  expect(loaded.settings["focus.hideToolbar"]).toBe(true);
  expect(loaded.settings["look.id"]).toBe("mine-2");
  expect(JSON.parse(loaded.shortcuts!)).toEqual({ focusMode: { key: "g", meta: true, shift: true } });
  expect(JSON.parse(loaded.looks!)).toHaveLength(2);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await shot(page, "general-setup-undo");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText("Setup put back as it was.")).toBeVisible();
  const after = await state(page);
  expect(after.settings["focus.hideToolbar"]).toBe(false);
  expect(after.settings["look.id"]).toBe("mine");
  expect(JSON.parse(after.shortcuts!)).toEqual(SWAP);
  expect(after.looks).toBe(before.looks);
});

test("the Undo notice event: the app may take it; if nothing does, the block shows its own Undo", async ({ page }) => {
  await seed(page);
  // Stands in for App.tsx: registered before the app, so it runs first and can keep the event from the app.
  await page.addInitScript(() => {
    const w = window as unknown as { notices: string[]; take: boolean; undo?: () => void };
    w.notices = [];
    w.take = false;
    window.addEventListener("personal-word:setup-notice", (e) => {
      const d = (e as CustomEvent<{ text: string; action?: { label: string; run: () => void } }>).detail;
      w.notices.push(d.action ? `${d.text} [${d.action.label}]` : d.text);
      if (w.take) { w.undo = d.action?.run; e.preventDefault(); }
      e.stopImmediatePropagation();
    });
  });
  await create(page, "Setup notice");
  await openTab(page, "General");
  const block = page.locator('[data-setting="setup.file"]');
  const notices = () => page.evaluate(() => (window as unknown as { notices: string[] }).notices);

  // Nothing takes it: the block's own Undo button and status.
  await chooseFile(page, "Load a setup...", "friend.pwsetup", INCOMING);
  await expect.poll(notices).toEqual(["Setup loaded. [Undo]"]);
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(block.locator(".settings-status")).toHaveText("Setup put back as it was.");
  expect((await state(page)).settings["focus.hideToolbar"]).toBe(false);

  // The app takes it: no button in the block; the app's Undo puts it back and the result goes to the app too.
  await page.evaluate(() => { (window as unknown as { take: boolean }).take = true; });
  await chooseFile(page, "Load a setup...", "friend.pwsetup", INCOMING);
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0);
  await expect.poll(async () => (await state(page)).settings["focus.hideToolbar"]).toBe(true);
  await page.evaluate(() => (window as unknown as { undo: () => void }).undo());
  expect((await state(page)).settings["focus.hideToolbar"]).toBe(false);
  expect(await notices()).toEqual(["Setup loaded. [Undo]", "Setup put back as it was.", "Setup loaded. [Undo]", "Setup put back as it was."]);
});

test("a setup file over 1 MB says it is too large", async ({ page }) => {
  await create(page, "Setup large");
  await openTab(page, "General");
  const setup = page.locator(".settings-section").filter({
    has: page.getByRole("button", { name: "Save my setup..." }),
  });
  await chooseFile(page, "Load a setup...", "big.pwsetup", " ".repeat(1_100_000));
  await expect(setup.locator(".settings-status")).toHaveText("Nothing was changed. The file is over 1 MB.");
});

test("save and load a look; a bad look file is refused", async ({ page }) => {
  await create(page, "Look file");
  await openTab(page, "Appearance");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save this look..." }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pwlook$/);
  const look = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111122" } };
  await chooseFile(page, "Load a look...", "mine.pwlook", JSON.stringify({ format: "personal-word-look", version: 1, look }));
  await expect(page.locator(".settings-status")).toContainText("Loaded the Mine look");
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.looks") ?? "[]"));
  expect(stored[0].darkTokens).toEqual({ "--paper": "#111122" });
  await shot(page, "appearance-look");
  await chooseFile(page, "Load a look...", "bad.pwlook", JSON.stringify({ format: "personal-word-look", version: 1, look: { ...look, tokens: { "--nope": "#fff" } } }));
  await expect(page.locator(".settings-status")).toContainText("Nothing was changed.");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.looks") ?? "[]").length)).toBe(1);
});

test("save and load a template", async ({ page }) => {
  await create(page, "Template file");
  await openTab(page, "Writing");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save template..." }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pwtemplate$/);
  const template = { name: "Thesis", description: "Chapters.", sections: [{ title: "Chapter 1", content: { type: "doc", content: [{ type: "paragraph" }] } }] };
  await chooseFile(page, "Load a template...", "t.pwtemplate", JSON.stringify({ format: "personal-word-template", version: 1, template }));
  await expect(page.locator(".settings-status")).toContainText("Loaded the Thesis template");
  // App.tsx's own listener stores it: it lands in saved templates and in the Writing tab's list.
  await expect.poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem("personal-word.templates") ?? "[]") as { name: string }[]).map((t) => t.name))).toContain("Thesis");
  await expect(page.getByText("Thesis", { exact: true }).first()).toBeVisible();
  await shot(page, "writing-templates");
  await chooseFile(page, "Load a template...", "bad.pwtemplate", JSON.stringify({ format: "personal-word-template", version: 1, template: { ...template, sections: [] } }));
  await expect(page.locator(".settings-status")).toContainText("Nothing was changed.");
});

// FP17: a loaded look gets a free name; a custom look can be deleted (and Undo brings it back).
test("a look loaded twice gets a new name; Delete this look removes it and Undo restores it", async ({ page }, testInfo) => {
  await create(page, "Look delete");
  await openTab(page, "Appearance");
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
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp17-delete-look-${scheme}.png`) });
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Delete this look" }).click();
  expect(await names()).toEqual(["Mine"]);
  expect(await chosen()).toBe("default");
  await expect(page.getByRole("button", { name: "Delete this look" })).toHaveCount(0);
  // FP17b: in a project the app's own notice still carries it.
  await expect(page.locator(".notice")).toContainText("Deleted the look Mine 2");
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await names()).toEqual(["Mine", "Mine 2"]);
  expect(await chosen()).toBe("mine-2");
  await expect(page.getByRole("button", { name: "Delete this look" })).toBeVisible();
});

// FP17b: in the Projects-page Settings dialog the app's notice sits behind the backdrop, so the block shows its own Undo.
async function openDialogTab(page: Page, tab: string) {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("tab", { name: tab, exact: true }).click();
  return dialog;
}
async function dialogShots(page: Page, name: string, testInfo: TestInfo) {
  for (const width of [900, 1280, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`fp17b-${name}-${width}-${scheme}.png`) });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
}

test("in the Projects-page Settings dialog, Delete this look shows its Undo in the dialog and Undo brings the look back", async ({ page }, testInfo) => {
  await seed(page);
  const dialog = await openDialogTab(page, "Appearance");
  const block = dialog.locator('[data-setting="look.file"]');
  await block.getByRole("button", { name: "Delete this look" }).click();
  await expect.poll(async () => (await state(page)).settings["look.id"]).toBe("default");
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(block.locator(".settings-status")).toHaveText("Deleted the look Mine");
  await expect(page.locator(".notice").filter({ hasText: "Deleted the look" })).toHaveCount(0);
  await dialogShots(page, "look", testInfo);
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(block.locator(".settings-status")).toHaveText("Put back the Mine look.");
  const after = await state(page);
  expect(after.settings["look.id"]).toBe("mine");
  expect(JSON.parse(after.looks!)).toEqual([MINE]);
  await expect(block.getByRole("button", { name: "Delete this look" })).toBeVisible();
  await expect(page.locator(".notice").filter({ hasText: "Put back" })).toHaveCount(0);
});

test("in the Projects-page Settings dialog, Setup loaded shows its Undo in the dialog and Undo puts the setup back", async ({ page }, testInfo) => {
  await seed(page);
  const dialog = await openDialogTab(page, "General");
  const block = dialog.locator('[data-setting="setup.file"]');
  await expect(block).toBeVisible();
  const before = await state(page);
  await chooseFile(page, "Load a setup...", "friend.pwsetup", INCOMING);
  await expect.poll(async () => (await state(page)).settings["focus.hideToolbar"]).toBe(true);
  await expect(block.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(block.locator(".settings-status")).toHaveText("Setup loaded.");
  await expect(page.locator(".notice").filter({ hasText: "Setup loaded." })).toHaveCount(0);
  await dialogShots(page, "setup", testInfo);
  await block.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(block.locator(".settings-status")).toHaveText("Setup put back as it was.");
  const after = await state(page);
  expect(after.settings["focus.hideToolbar"]).toBe(false);
  expect(after.settings["look.id"]).toBe("mine");
  expect(JSON.parse(after.shortcuts!)).toEqual(SWAP);
  expect(after.looks).toBe(before.looks);
  await expect(page.locator(".notice").filter({ hasText: "Setup put back" })).toHaveCount(0);
});
