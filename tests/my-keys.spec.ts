import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { openAllGroups } from "./helpers/settings";
import { create } from "./pages-helpers";

async function openShortcuts(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await openAllGroups(section);
  return section;
}

test("rebind Bold and persist the new key", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await create(page, "Rebind Bold");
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
});

test("a conflicting per-action reset is refused and its key set reloads", async ({
  page,
}) => {
  const initial = {
    save: { key: "g", meta: true, shift: true },
    focusMode: { key: "s", meta: true },
  };
  await page.addInitScript((shortcuts) => {
    // Once only: a later load must not put back the keys that "Load key set..." is checked to bring.
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem(
      "folio.workspace.shortcuts",
      JSON.stringify(shortcuts),
    );
  }, initial);
  await create(page, "Conflicting reset");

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

  await page.evaluate(() => localStorage.removeItem("folio.workspace.shortcuts"));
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

test("a formatting default held by an old saved key shows no key; target actions are not listed", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "folio.workspace.shortcuts",
      JSON.stringify({ focusMode: { key: "8", meta: true, shift: true } }),
    ),
  );
  await create(page, "Old key");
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
  await expect(section.getByText(/^Duplicate /)).toHaveCount(0);
});
