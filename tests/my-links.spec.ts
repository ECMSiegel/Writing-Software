import { expect, test, type Page } from "@playwright/test";

// MY42b: personalword://open links reach App through the overlay. In the browser preview the page
// stands in for the Mac's "open link" event (window event "personal-word:preview-open-link").

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function toProjects(page: Page) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
}

// The id, and the section ids, of the stored preview project with this title.
async function stored(page: Page, title: string) {
  return page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title === t) return { id: p.id as string, sections: p.entries.map((e: { id: string }) => e.id) as string[] };
    }
    return null;
  }, title);
}

async function sendLink(page: Page, project: string, section?: string) {
  const url = `personalword://open?project=${project}` + (section ? `&section=${section}` : "");
  await page.evaluate((u) => window.dispatchEvent(new CustomEvent("personal-word:preview-open-link", { detail: [u] })), url);
}

const UNKNOWN = "11111111-2222-4333-8444-555555555555";

async function twoProjects(page: Page) {
  await page.goto("/");
  await createProject(page, "Link one");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Words in one");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second part");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Words in second part");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await toProjects(page);
  await createProject(page, "Link two");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("a link opens its section", async ({ page }) => {
  await twoProjects(page);
  await toProjects(page);
  const one = (await stored(page, "Link one"))!;
  await sendLink(page, one.id, one.sections[1]);
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("Words in second part");
});

test("a link to a section that is not there opens the project and says so", async ({ page }) => {
  await twoProjects(page);
  await toProjects(page);
  const one = (await stored(page, "Link one"))!;
  await sendLink(page, one.id, UNKNOWN);
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await expect(page.locator(".notice")).toContainText("that section was not found");
});

test("an unknown project id gives a notice and nothing else", async ({ page }) => {
  await twoProjects(page);
  await sendLink(page, UNKNOWN);
  await expect(page.locator(".notice")).toContainText("not in your list");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await page.evaluate((id) => localStorage.getItem("folio.preview.project." + id), UNKNOWN)).toBeNull();
});

test("a project in the Trash is not reopened from a leftover recovery journal", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  // Set aside the way the Trash does it, leaving a recovery journal behind.
  await page.evaluate((id) => {
    const raw = localStorage.getItem("folio.preview.project." + id)!;
    localStorage.setItem("folio.recovery." + id, raw);
    localStorage.removeItem("folio.preview.project." + id);
  }, one.id);
  await page.reload();
  await toProjects(page);
  await sendLink(page, one.id);
  await expect(page.locator(".notice")).toContainText("not in your list");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toHaveCount(0);
  expect(await page.evaluate((id) => localStorage.getItem("folio.preview.project." + id), one.id)).toBeNull();
});

test("a link while a dialog is open keeps the dialog, and the notice says why once it is closed", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await expect(page.getByLabel("Snapshot name")).toBeVisible();
  await sendLink(page, one.id);
  // No notice is drawn over a dialog: it waits (M2).
  await expect(page.locator(".notice")).toHaveCount(0);
  await expect(page.getByLabel("Snapshot name")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Snapshot name")).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Finish what is open first");
});

test("a link while only Settings is open opens its project, and Settings goes", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings).toBeVisible();
  await sendLink(page, one.id);
  await expect(page.locator(".project-switch")).toContainText("Link one");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("Words in");
  await expect(settings).toHaveCount(0);
  await expect(page.getByText("Finish what is open first")).toHaveCount(0);
});

test("a link keeps the number that was being typed in Settings", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  const settings = page.getByRole("dialog", { name: "Settings" });
  const number = async () => {
    await settings.getByRole("searchbox", { name: "Search settings" }).fill("Long sentence");
    return settings.locator("input.number-field").first();
  };
  await (await number()).fill("77");
  await sendLink(page, one.id);
  await expect(settings).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  await expect(await number()).toHaveValue("77");
});

test("a link while a dialog stands over Settings changes nothing, and the notice says why once both are closed", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await expect(page.getByLabel("Snapshot name")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  await expect(page.getByRole("dialog")).toHaveCount(2);
  const title = await page.locator(".project-switch").textContent();
  await sendLink(page, one.id);
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(2);
  await expect(page.locator(".project-switch")).toHaveText(title!);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Finish what is open first");
});

test("unsaved edits in the open project are saved before a link switches projects", async ({ page }) => {
  await twoProjects(page);
  const one = (await stored(page, "Link one"))!;
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Typed just before the link");
  await sendLink(page, one.id);
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("Words in");
  await toProjects(page);
  await page.getByRole("button", { name: /Link two/ }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("Typed just before the link");
});

test("Settings does not reopen by itself when the Projects page comes back", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await createProject(page, "Settings stays shut");
  await toProjects(page);
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  // And a new request still opens it.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("a link to the project already open selects the section and keeps its undo history", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Link same");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First words");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second part");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("Second words");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const mine = (await stored(page, "Link same"))!;
  await page.getByRole("button", { name: "Delete section", exact: true }).click();
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await sendLink(page, mine.id, mine.sections[0]);
  await expect(editor).toContainText("First words");
  // The deleted section is still undoable: the link did not clear the history.
  await editor.press("ControlOrMeta+z");
  await expect(page.locator('[data-group="manuscript"] .entry-row')).toHaveCount(2);
  // A link to a section that is not there says so and changes nothing.
  await sendLink(page, mine.id, UNKNOWN);
  await expect(page.locator(".notice")).toContainText("section was not found");
  await expect(editor).toBeVisible();
});

test("a rename does not reload the editor: its undo keeps typing history", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "No remount");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Typed words");
  await page.getByRole("button", { name: "Rename section" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Renamed");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Renamed");
  await editor.press("ControlOrMeta+z");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Opening");
  await expect(editor).toHaveText("Typed words");
  await editor.press("ControlOrMeta+z");
  await expect(editor).not.toContainText("Typed words");
});
