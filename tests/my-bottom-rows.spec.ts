import { mkdir } from "node:fs/promises";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { closeSettings, openSettings } from "./helpers/settings";

const SHOTS = process.env.MY_SHOTS;
const SCHEME = process.env.MY_SCHEME === "dark" ? "dark" : "light";

async function createProject(page: Page) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Bottom row order");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function createProjectFromLibrary(page: Page, title: string) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

const bottomRows = (page: Page) =>
  page.locator(".sidebar-bottom-groups > [data-group]").evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-group")),
  );

/** A heading in the first section: the sidebar has a Contents row only while the text has one. */
async function giveHeading(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const section = project.entries.find((e: any) => e.kind === "section");
    section.content = { type: "doc", content: [{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "One" }] }] };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

test("Settings ticks each sidebar row that can be switched off: unticked it is gone, Reset brings it back", async ({ page }) => {
  await createProject(page);
  await giveHeading(page);
  const rows: [string, Locator][] = [
    ["Show Contents", page.locator(".sidebar").getByRole("button", { name: "Contents", exact: true })],
    ["Show Fragments", page.locator('.sidebar-groups > [data-group="fragments"]')],
    ["Show Research", page.locator('.sidebar-groups > [data-group="research"]')],
    ["Show Comments", page.locator('.sidebar-bottom-groups > [data-group="comments"]')],
    ["Show Snapshots & history", page.locator('.sidebar-bottom-groups > [data-group="history"]')],
  ];
  const dialog = await openSettings(page, "Appearance");
  const group = dialog.locator('[data-group="appearance:Sidebar"]');
  expect(await group.getByRole("checkbox").evaluateAll((all) => all.map((box) => box.closest("label")!.textContent)))
    .toEqual(["Reveal sidebar on hover", "Floating sidebar and research", ...rows.map(([label]) => label)]);
  await expect(group.getByRole("heading")).toHaveText(["Sidebar"]);
  for (const [label, inSidebar] of rows) {
    const tick = group.getByRole("checkbox", { name: label });
    const line = group.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: label }) });
    await expect(line.locator(".settings-reach")).toHaveText("This project");
    await expect(line.getByRole("button", { name: "Reset" })).toBeDisabled();
    await expect(inSidebar, label).toHaveCount(1);
    await tick.uncheck();
    await expect(inSidebar, label).toHaveCount(0);
    await line.hover();
    await line.getByRole("button", { name: "Reset" }).click();
    await expect(tick).toBeChecked();
    await expect(inSidebar, label).toHaveCount(1);
  }
});

test("unticking Contents while its page is open goes back to the writing", async ({ page }) => {
  await createProject(page);
  await giveHeading(page);
  await page.locator(".sidebar").getByRole("button", { name: "Contents", exact: true }).click();
  const contents = page.getByRole("region", { name: "Contents", exact: true });
  await expect(contents).toBeVisible();
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Contents" }).uncheck();
  await closeSettings(page);
  await expect(contents).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
});

test("bottom rows reorder by drag and persist for this project", async ({ page }) => {
  await page.emulateMedia({ colorScheme: SCHEME });
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  await createProject(page);
  expect(await bottomRows(page)).toEqual(["comments", "history", "settings"]);
  const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
  const comments = page.locator('.sidebar-bottom-groups > [data-group="comments"]');
  const from = (await history.boundingBox())!;
  const target = (await comments.boundingBox())!;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, from.y + from.height / 2 - 8, { steps: 3 });
  await page.mouse.move(x, target.y + 2, { steps: 8 });
  await expect(page.locator('.sidebar-bottom-groups [data-group="history"][data-drag-state="lifted"]')).toHaveCount(1);
  await expect(page.locator('.sidebar-bottom-groups > [data-drag-edge="top"]')).toHaveAttribute("data-group", "comments");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/bottom-rows-${SCHEME}.png` });
  await page.mouse.up();
  expect(await bottomRows(page)).toEqual(["history", "comments", "settings"]);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const goOptions = await page.getByRole("dialog", { name: "Command palette" }).getByRole("option").evaluateAll((els) =>
    els.map((el) => (el.querySelector(".command-palette-label")?.textContent ?? "").trim()).filter((label) =>
      ["Go to Snapshots & history", "Go to Settings"].includes(label),
    ),
  );
  expect(goOptions).toEqual(["Go to Snapshots & history", "Go to Settings"]);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await bottomRows(page)).toEqual(["history", "comments", "settings"]);
  await createProjectFromLibrary(page, "Another project");
  expect(await bottomRows(page)).toEqual(["comments", "history", "settings"]);
});

test("bottom rows reorder by Option+Up and the context menu", async ({ page }) => {
  await createProject(page);
  const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
  await history.focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await bottomRows(page)).toEqual(["history", "comments", "settings"]);
  await expect(page.locator('.sidebar [role="status"]')).toHaveText("Moved Snapshots & history to position 1 of 3");
  await expect(history).toBeFocused();

  await history.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move down", exact: true }).click();
  expect(await bottomRows(page)).toEqual(["comments", "history", "settings"]);
  await expect(page.locator('.sidebar [role="status"]')).toHaveText("Moved Snapshots & history to position 2 of 3");
});

// 0.7.0 had a Read row and Read settings. What it stored is skipped, not written over.
test("a stored order holding the old Read row opens without it, and keeps it through a reorder", async ({ page }) => {
  const reader = '{"font":"Georgia, serif","size":20,"spacing":1.5,"paged":false}';
  await createProject(page);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.evaluate((reader) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.bottomOrder = ["history", "read", "comments", "settings"];
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.reader", reader);
  }, reader);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  const stored = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return { order: JSON.parse(localStorage.getItem(key)!).bottomOrder, reader: localStorage.getItem("personal-word.reader") };
  });
  expect(await bottomRows(page)).toEqual(["history", "comments", "settings"]);
  await expect(page.locator(".sidebar").getByText("Read manuscript")).toHaveCount(0);
  expect(await stored()).toEqual({ order: ["history", "read", "comments", "settings"], reader });

  await page.locator('.sidebar-bottom-groups [data-group="history"] .group-title').focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await bottomRows(page)).toEqual(["comments", "history", "settings"]);
  await expect.poll(stored).toEqual({ order: ["comments", "history", "settings", "read"], reader });
});

// 0.7.0 kept the place itself in memory only. On disk it left the names and values planted here; `mode` and `destination`
// it never wrote, and they stand for a file that has them all the same.
test("a 0.7.0 project last left in Read opens in the manuscript, and an edit loses nothing of what it stored", async ({ page }) => {
  await createProject(page);
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Written in 0.7.0.");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    Object.assign(project, {
      sidebarHidden: ["read"], mode: "read", destination: "read",
      documentSettings: { ...project.documentSettings, sectionHeadings: false },
    });
    const put = (name: string, value: unknown) => localStorage.setItem(name, JSON.stringify(value));
    put(key, project);
    put("personal-word.tabs", [{ id: project.id, title: project.title, mode: "read", destination: "read" }]);
    put("personal-word.reader", { font: "Georgia, serif", size: 20, spacing: 1.5, paged: false });
    put("folio.workspace.settings", { "read.sectionHeadings": false });
    put("folio.workspace.shortcuts", { "go:read": { key: "r", meta: true, alt: true } });
    localStorage.setItem("folio.lastProject", project.id);
  });
  const stored = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const { sidebarHidden, mode, destination, documentSettings, entries } = JSON.parse(localStorage.getItem(key)!);
    const app = ["personal-word.tabs", "personal-word.reader", "folio.workspace.settings", "folio.workspace.shortcuts"];
    return {
      sidebarHidden, mode, destination, sectionHeadings: documentSettings.sectionHeadings, text: entries[0].text,
      app: app.map((name) => JSON.parse(localStorage.getItem(name)!)),
    };
  });
  const before = await stored();
  // Opening a project has always written its tab anew as its id and title.
  before.app[0] = before.app[0].map(({ id, title }: { id: string; title: string }) => ({ id, title }));
  await page.reload();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toHaveText("Written in 0.7.0.");
  await expect(page.locator(".breadcrumb")).not.toContainText("Read");
  expect(await bottomRows(page)).toEqual(["comments", "history", "settings"]);
  expect(await stored()).toEqual(before);
  await editor.press("ControlOrMeta+End");
  await page.keyboard.type(" And in 0.8.0.");
  await expect.poll(stored).toEqual({ ...before, text: "Written in 0.7.0. And in 0.8.0." });
});
