import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";
import { groupNames } from "./helpers/sidebar";

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await create(page, title);
}

async function editProject(page: Page, fn: (project: any) => void) {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.evaluate((body) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    new Function("project", body)(project);
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
  }, `(${fn.toString()})(project)`);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function readProject(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  });
}

test("seeded hidden Research and Fragments leave the sidebar, and unhiding restores their slot", async ({ page }) => {
  await createProject(page, "Hidden top rows");
  await editProject(page, (project) => {
    project.sidebarOrder = ["manuscript", "research", "fragments"];
    project.sidebarHidden = ["research", "fragments"];
  });

  expect(await groupNames(page)).toEqual(["manuscript"]);
  await expect(page.locator('.sidebar [data-group="research"]')).toHaveCount(0);
  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);

  // Unhiding Research via Settings puts it back in its saved slot (before Fragments once both show).
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Research" }).check();
  await expect.poll(() => groupNames(page)).toEqual(["manuscript", "research"]);
  await dialog.getByRole("checkbox", { name: "Show Fragments" }).check();
  await closeSettings(page);
  expect(await groupNames(page)).toEqual(["manuscript", "research", "fragments"]);
});

test("dragging another header while Research is hidden keeps Research's saved slot", async ({ page }) => {
  await createProject(page, "Keep hidden slot");
  await editProject(page, (project) => {
    project.groups = [{ id: "g1", title: "Appendix" }];
    project.sidebarOrder = ["manuscript", "research", "fragments", "g1"];
    project.sidebarHidden = ["research"];
  });
  expect(await groupNames(page)).toEqual(["manuscript", "fragments", "g1"]);

  const appendix = page.locator('.sidebar-groups [data-group="g1"] .group-title');
  const manuscript = page.locator('.sidebar-groups [data-group="manuscript"]');
  const from = (await appendix.boundingBox())!;
  const target = (await manuscript.boundingBox())!;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, from.y + from.height / 2 - 8, { steps: 3 });
  await page.mouse.move(x, target.y + 2, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => groupNames(page)).toEqual(["g1", "manuscript", "fragments"]);
  const saved = await readProject(page);
  expect(saved.sidebarOrder.slice(0, 4)).toEqual(["g1", "research", "manuscript", "fragments"]);
  expect(saved.sidebarHidden).toEqual(["research"]);

  // Unhiding Research shows it still at slot 2.
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Research" }).check();
  await closeSettings(page);
  expect(await groupNames(page)).toEqual(["g1", "research", "manuscript", "fragments"]);
});

test("Move to Fragments brings a hidden Fragments row back, and one Cmd+Z hides it again", async ({ page }) => {
  await createProject(page, "Move brings fragments");
  await editProject(page, (project) => {
    project.sidebarHidden = ["fragments"];
  });
  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Keep this passage.");
  await editorCaughtUp(editor);
  await page.keyboard.press("Meta+a");
  await editorCaughtUp(editor);
  await page.locator('[data-toolbar-button="fragments"]').click();

  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(1);
  await expect(editor).not.toContainText("Keep this passage.");
  let saved = await readProject(page);
  expect(saved.sidebarHidden ?? []).not.toContain("fragments");

  await editor.click();
  await page.keyboard.press("Meta+z");
  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);
  await expect(editor).toContainText("Keep this passage.");
  saved = await readProject(page);
  expect(saved.sidebarHidden).toContain("fragments");
});

test("palette Go to opens hidden Research and Snapshots & history while leaving their rows hidden", async ({ page }) => {
  await createProject(page, "Go to hidden");
  await editProject(page, (project) => {
    project.sidebarHidden = ["fragments", "research", "history"];
  });
  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);
  await expect(page.locator('.sidebar [data-group="research"]')).toHaveCount(0);
  await expect(page.locator('.sidebar-bottom-groups [data-group="history"]')).toHaveCount(0);

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Go to Research");
  await page.getByRole("option", { name: "Go to Research", exact: true }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await expect(page.locator('.sidebar [data-group="research"]')).toHaveCount(0);

  await editor.click();
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Go to Snapshots & history");
  await page.getByRole("option", { name: "Go to Snapshots & history", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Snapshots & history" })).toBeVisible();
  await expect(page.locator('.sidebar-bottom-groups [data-group="history"]')).toHaveCount(0);
});
