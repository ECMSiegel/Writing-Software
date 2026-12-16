import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";

/** Groups start closed: open every one so any row can be reached. */
async function openAllGroups(section: Locator) {
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
}

async function openShortcuts(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await openAllGroups(section);
  return section;
}

test("rebind Bold, persist the new key, and save/load a key set", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Rebind Bold");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  const section = await openShortcuts(page);
  await section.getByLabel("Filter shortcuts").fill("Bold");
  const row = section.locator('[data-shortcut="bold"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Shift+g");
  await expect(row.locator(".shortcut-chord")).toHaveText("⇧⌘G");
  await page.reload();
  await page
    .getByRole("button", { name: "Manuscript", exact: true })
    .first()
    .click();
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+g");
  await page.keyboard.type("bold");
  await expect(page.locator(".ProseMirror strong")).toContainText("bold");
  const download = page.waitForEvent("download");
  await openShortcuts(page);
  await page.getByRole("button", { name: "Save key set..." }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toMatch(/\.pwkeys$/);
  const section2 = page.getByRole("region", { name: "Shortcuts" });
  const chooseFile = page.waitForEvent("filechooser");
  await section2.getByRole("button", { name: "Load key set..." }).click();
  const fileChooser = await chooseFile;
  await fileChooser.setFiles({
    name: "roundtrip.pwkeys",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "personal-word-keys",
        version: 1,
        shortcuts: { bold: { key: "g", meta: true, shift: true } },
      }),
    ),
  });
  await expect(section2.getByRole("status")).toContainText("Loaded 1 shortcut");
  await section2.getByLabel("Filter shortcuts").fill("");
  // Undo and Redo show in the list but cannot be changed.
  for (const id of ["edit.undo", "redo"]) {
    const fixed = section2.locator(`[data-shortcut="${id}"]`);
    await expect(fixed).toContainText("Not editable");
    await expect(fixed.getByRole("button", { name: "Change" })).toHaveCount(0);
  }
  if (process.env.MY_SHOTS) {
    const dir = "node_modules/.cache/personal-word-beta/MY15-shots";
    const dismiss = page.getByRole("button", { name: "Dismiss notification" });
    if (await dismiss.count()) await dismiss.first().click();
    await page.setViewportSize({ width: 1100, height: 2600 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({
        path: `${dir}/my15-shortcuts-${scheme}.png`,
        fullPage: true,
      });
    }
  }
});

test("a conflicting per-action reset is refused and its key set reloads", async ({
  page,
}) => {
  const initial = {
    save: { key: "g", meta: true, shift: true },
    focusMode: { key: "s", meta: true },
  };
  await page.addInitScript((shortcuts) => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem(
      "folio.workspace.shortcuts",
      JSON.stringify(shortcuts),
    );
  }, initial);
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Conflicting reset");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const section = await openShortcuts(page);
  const save = section.locator('[data-shortcut="save"]');
  await save.getByRole("button", { name: "Reset" }).click();
  await expect(save.getByRole("alert")).toHaveText(
    "Focus mode: That shortcut is taken by Save.",
  );
  await expect(save.locator(".shortcut-chord")).toHaveText("⇧⌘G");
  await expect(
    section.locator('[data-shortcut="focusMode"] .shortcut-chord'),
  ).toHaveText("⌘S");

  const downloadPromise = page.waitForEvent("download");
  await section.getByRole("button", { name: "Save key set..." }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(download.suggestedFilename()).toMatch(/\.pwkeys$/);
  expect(path).toBeTruthy();
  const saved = await readFile(path!, "utf8");
  expect(JSON.parse(saved).shortcuts).toEqual(initial);

  await page.reload();
  const afterReload = await openShortcuts(page);
  const chooseFile = page.waitForEvent("filechooser");
  await afterReload.getByRole("button", { name: "Load key set..." }).click();
  const fileChooser = await chooseFile;
  await fileChooser.setFiles({
    name: "reset-roundtrip.pwkeys",
    mimeType: "application/json",
    buffer: Buffer.from(saved),
  });
  await expect(afterReload.getByRole("status")).toContainText(
    "Loaded 2 shortcuts",
  );
  await expect(
    afterReload.locator('[data-shortcut="save"] .shortcut-chord'),
  ).toHaveText("⇧⌘G");
  await expect(
    afterReload.locator('[data-shortcut="focusMode"] .shortcut-chord'),
  ).toHaveText("⌘S");
});

test("a new shortcut cannot take a formatting action's default key", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("folio.workspace.shortcuts", "{}"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Protect formatting keys");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const section = await openShortcuts(page);
  const focusMode = section.locator('[data-shortcut="focusMode"]');

  await focusMode.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+b");

  await expect(focusMode.getByRole("alert")).toHaveText(
    "Focus mode: That shortcut is taken by Bold.",
  );
  // The refused row stays in recording mode on purpose, so check the stored state first.
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(localStorage.getItem("folio.workspace.shortcuts") ?? "{}"),
      ),
    )
    .toEqual({});
  await expect(
    section.locator('[data-shortcut="bold"] .shortcut-chord'),
  ).toHaveText("⌘B");
  await page.keyboard.press("Escape");
  await expect(focusMode.locator(".shortcut-chord")).toHaveText("⇧⌘F");
});

test("a formatting default held by an old saved key shows no key; target actions are not listed", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "folio.workspace.shortcuts",
      JSON.stringify({ focusMode: { key: "8", meta: true, shift: true } }),
    ),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Old key");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("text");
  await page.keyboard.press("Meta+Shift+8");
  await expect(page.locator(".ProseMirror ul")).toHaveCount(0);
  const section = await openShortcuts(page);
  await expect(
    section.locator('[data-shortcut="focusMode"] .shortcut-chord'),
  ).toHaveText("⇧⌘8");
  const bullet = section.locator('[data-shortcut="bulletList"]');
  await expect(bullet.locator(".shortcut-chord")).toHaveText("None");
  await expect(bullet.getByRole("button", { name: "Change" })).toBeEnabled();
  await expect(section.locator("li", { hasText: /^Duplicate/ })).toHaveCount(0);
  await expect(section.getByText(/^Duplicate /)).toHaveCount(0);
});
