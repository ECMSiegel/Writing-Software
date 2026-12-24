import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { closeSettings, openSettings } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

const SHOTS = process.env.L9_SHOTS;

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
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

const topGroups = (page: Page) =>
  page.locator(".sidebar-groups > .sidebar-group").evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-group")),
  );

test("seeded hidden Research and Fragments leave the sidebar and Tab order, and unhiding restores their slot", async ({ page }) => {
  await createProject(page, "Hidden top rows");
  await editProject(page, (project) => {
    project.sidebarOrder = ["manuscript", "research", "fragments"];
    project.sidebarHidden = ["research", "fragments"];
  });

  expect(await topGroups(page)).toEqual(["manuscript"]);
  await expect(page.locator('.sidebar [data-group="research"]')).toHaveCount(0);
  await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);
  await expect(page.locator('.sidebar .spy-rail[aria-label="Research"]')).toHaveCount(0);
  await expect(page.locator('.sidebar .spy-rail[aria-label="Fragments"]')).toHaveCount(0);

  // Walking with Tab inside .sidebar-groups never lands on a hidden header.
  const msTitle = page.locator('.sidebar [data-group="manuscript"] .group-title');
  await msTitle.focus();
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press(tabKey(page));
    const hit = await page.evaluate(() => {
      const el = document.activeElement;
      const group = el?.closest(".sidebar-group");
      return {
        inGroups: !!el?.closest(".sidebar-groups"),
        group: group?.getAttribute("data-group") ?? null,
      };
    });
    if (hit.group) seen.push(hit.group);
    if (!hit.inGroups) break;
  }
  expect(seen).not.toContain("research");
  expect(seen).not.toContain("fragments");

  // Unhiding Research via Settings puts it back in its saved slot (before Fragments once both show).
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Research" }).check();
  await expect.poll(() => topGroups(page)).toEqual(["manuscript", "research"]);
  await dialog.getByRole("checkbox", { name: "Show Fragments" }).check();
  await closeSettings(page);
  expect(await topGroups(page)).toEqual(["manuscript", "research", "fragments"]);
});

test("dragging another header while Research is hidden keeps Research's saved slot", async ({ page }) => {
  await createProject(page, "Keep hidden slot");
  await editProject(page, (project) => {
    project.groups = [{ id: "g1", title: "Appendix" }];
    project.sidebarOrder = ["manuscript", "research", "fragments", "g1"];
    project.sidebarHidden = ["research"];
  });
  expect(await topGroups(page)).toEqual(["manuscript", "fragments", "g1"]);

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

  await expect.poll(() => topGroups(page)).toEqual(["g1", "manuscript", "fragments"]);
  const saved = await readProject(page);
  expect(saved.sidebarOrder.slice(0, 4)).toEqual(["g1", "research", "manuscript", "fragments"]);
  expect(saved.sidebarHidden).toEqual(["research"]);

  // Unhiding Research shows it still at slot 2.
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Research" }).check();
  await closeSettings(page);
  expect(await topGroups(page)).toEqual(["g1", "research", "manuscript", "fragments"]);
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
    project.sidebarHidden = ["research", "history"];
  });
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

test.describe("L9 sidebar pictures", () => {
  test.skip(!SHOTS, "set L9_SHOTS to capture sidebar pictures");
  for (const size of [
    { width: 1440, height: 900, label: "1440x900" },
    { width: 2560, height: 1440, label: "2560x1440" },
  ]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`sidebar states ${size.label} ${scheme}`, async ({ page }) => {
        await mkdir(SHOTS!, { recursive: true });
        await page.setViewportSize({ width: size.width, height: size.height });
        await page.emulateMedia({ colorScheme: scheme });
        await createProject(page, "Sidebar rows");
        await page.locator(".sidebar").screenshot({
          path: `${SHOTS}/both-shown-${size.label}-${scheme}.png`,
        });

        await editProject(page, (project) => {
          project.sidebarHidden = ["research"];
        });
        await expect(page.locator('.sidebar [data-group="research"]')).toHaveCount(0);
        await page.locator(".sidebar").screenshot({
          path: `${SHOTS}/research-hidden-${size.label}-${scheme}.png`,
        });

        await editProject(page, (project) => {
          project.sidebarHidden = ["fragments"];
        });
        await expect(page.locator('.sidebar [data-group="fragments"]')).toHaveCount(0);
        await page.locator(".sidebar").screenshot({
          path: `${SHOTS}/fragments-hidden-${size.label}-${scheme}.png`,
        });
      });
    }
  }
});
