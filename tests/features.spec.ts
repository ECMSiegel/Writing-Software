import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { closeSettings } from "./helpers/settings";
async function create(page: any, title: string, template = "Blank") {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}
test("daily goal shows progress in the status line", async ({ page }) => {
  await page.goto("/");
  await create(page, "Daily writing");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  const goal = page.getByLabel("Daily word goal", { exact: true });
  await expect(goal).toBeVisible();
  await goal.fill("10");
  await closeSettings(page);
  await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill("one two three four five six seven eight nine ten eleven twelve");
  await expect(page.getByLabel("Writing goals", { exact: true })).toContainText("12 of 10 today");
});

test("exports the project as Markdown", async ({ page }) => {
  await page.goto("/");
  await create(page, "Portable writing", "Chicago");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Evidence to preserve.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote text", { exact: true }).fill("A supporting note.");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await page.locator(".export-menu-button").click();
  const button = page.getByRole("menuitem", { name: "Markdown", exact: true });
  await expect(button).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await button.click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe("Portable writing.md");
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString("utf8");
  expect(text).not.toContain("Introduction"); // a section's name is for the sidebar only
  expect(text).toContain("[^1]");
  expect(text).toContain("A supporting note.");
});
test("projects default startup, tabs, no card view in the sidebar, and durable formatting", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Alpha");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("A paragraph to preserve.");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await create(page, "Beta");
  await page
    .locator(".project-tabs")
    .getByRole("button", { name: "Alpha", exact: true })
    .click();
  await expect(editor).toContainText("A paragraph to preserve.");
  await page.locator('.sidebar-group[data-group="manuscript"] > .group-heading').hover();
  // FP37: there is no card/list toggle under the heading, and the group is a list.
  await expect(page.locator('.sidebar-group[data-group="manuscript"] > .group-heading').getByRole("button", { name: /^Show .* (cards|list)$/ })).toHaveCount(0);
  await expect(page.locator(".sidebar-group.cards-view")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await page
    .locator(".project-row")
    .filter({ hasText: "Alpha" })
    .getByRole("button")
    .first()
    .click();
  await expect(editor).toContainText("A paragraph to preserve.");
  await page.screenshot({ path: "test-results/personal-word-workspace.png" });
});
test("a stored cards view opens as a list, and synopsis and status survive a save, a reload and a JSON export", async ({ page }) => {
  await page.goto("/");
  await create(page, "Keeps notes");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const id = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.entries[0].synopsis = "A synopsis that must survive.";
    p.entries[0].draftStatus = "revised";
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem(`personal-word.views.${p.id}`, '{"manuscript":true,"fragments":true,"research":true}');
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
    return p.id as string;
  });
  await page.reload();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  await expect(page.locator(".sidebar-group.cards-view")).toHaveCount(0);
  await expect(page.locator('[data-group="manuscript"].list-view')).toHaveCount(1);
  // A save after the reload must not drop them.
  await editor.fill("Words that make a save happen.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const stored = () =>
    page.evaluate((id) => {
      const e = JSON.parse(localStorage.getItem(`folio.preview.project.${id}`)!).entries[0];
      return { synopsis: e.synopsis, draftStatus: e.draftStatus };
    }, id);
  expect(await stored()).toEqual({ synopsis: "A synopsis that must survive.", draftStatus: "revised" });
  await page.reload();
  await expect(editor).toContainText("Words that make a save happen.");
  expect(await stored()).toEqual({ synopsis: "A synopsis that must survive.", draftStatus: "revised" });
  // And in the complete project file.
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  const stream = await (await downloaded).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  const zip = await JSZip.loadAsync(Buffer.concat(chunks));
  const text = await zip.file("project.json")!.async("string");
  expect(text).toContain("A synopsis that must survive.");
  expect(text).toContain('"draftStatus"');
  expect(text).toContain("revised");
});
test("research notes, footnote insertion, comments, and export route", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Research");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page
    .locator(".group-title")
    .filter({ hasText: /^Research$/ })
    .click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page
    .getByLabel("Footnote text", { exact: true })
    .fill("A supporting note.");
  await expect(editor.locator("[data-footnote-id]")).toHaveText("1");
  await page
    .getByRole("button", { name: "Close research", exact: true })
    .click();
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Note", { exact: true }).fill("Check this claim");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page
    .locator(".group-title")
    .filter({ hasText: /^Comments$/ })
    .click();
  await expect(
    page.getByText("Check this claim", { exact: true }).last(),
  ).toBeVisible();
  await page.locator(".export-menu-button").click();
  await expect(page.getByRole("menuitem", { name: "Word (.docx)" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Word (.docx)" }).click();
  expect((await download).suggestedFilename()).toBe("Research.docx");
});

async function toolbarButton(page: any, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.count()))
    await page.getByRole("button", { name: "More formatting" }).click();
  return button;
}
test("page layout stacks long paragraphs vertically and preserves undo and formatting", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Page layout test");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(
    "A long sentence with enough words to flow across paper. ".repeat(300),
  );
  await editor.press("ControlOrMeta+a");
  await (await toolbarButton(page, "Line and paragraph spacing")).click();
  await page.getByRole("button", { name: "Double", exact: true }).click();
  await page.keyboard.press("Escape");
  await setPageView(page, true);
  await expect(page.getByLabel("Page count")).toContainText(/of [2-9]/);
  // Pages stack vertically: one paragraph taller than a page runs down across
  // the gap (it is never split into columns), and nothing scrolls sideways.
  await expect
    .poll(() =>
      page.locator(".editor-paper").evaluate((el) => el.offsetHeight),
    )
    .toBeGreaterThan(2 * 1056);
  const viewport = page.locator(".editor-viewport");
  expect(
    await viewport.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0);
  expect(
    await editor.locator("p").first().evaluate((el) => el.getClientRects().length),
  ).toBe(1);
  await setPageView(page, false);
  await editor.fill("Before");
  await page.waitForTimeout(600);
  await editor.press("End");
  await page.keyboard.insertText(" added");
  await setPageView(page, true);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor).toHaveText("Before");
  await page.screenshot({ path: "test-results/personal-word-pages.png" });
});


test("invalid extended-year goal deadlines never replace the saved deadline", async ({ page }) => {
  await page.goto("/");
  await create(page, "Deadline safety");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  const deadline = page.getByLabel("Deadline", { exact: true });
  await deadline.fill("2028-02-29");
  await expect(deadline).toHaveValue("2028-02-29");
  await deadline.fill("10000-01-01");
  await expect(page.getByRole("alert")).toContainText("Enter a valid deadline date.");
  await expect(deadline).toHaveValue("2028-02-29");
  await closeSettings(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.reload();
  await page.locator(".project-row").filter({ hasText: "Deadline safety" }).getByRole("button").first().click();
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  await expect(deadline).toHaveValue("2028-02-29");
  await deadline.fill("");
  await expect(deadline).toHaveValue("");
});

test("Settings has no paragraph captions under the startup or goals controls", async ({ page }) => {
  await page.goto("/");
  await create(page, "No captions");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  await expect(page.getByLabel("Daily word goal", { exact: true })).toBeVisible();
  await expect(page.getByText("Default startup opens Projects.")).toHaveCount(0);
  await expect(page.getByText(/Daily progress starts when you first open/)).toHaveCount(0);
  await expect(page.getByText(/Current baseline:/)).toBeVisible();
});

test("Settings Goals pickers use the interface font and square corners", async ({ page }) => {
  await page.goto("/");
  await create(page, "Goal pickers");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  const ui = await page.locator(".project-settings .settings-label").first().evaluate((el) => getComputedStyle(el).fontFamily);
  await expect(page.getByLabel("Goal day", { exact: true })).toHaveCount(0);
  for (const name of ["Goal scope"]) {
    const control = page.getByLabel(name, { exact: true });
    await expect(control).toBeVisible();
    const style = await control.evaluate((el) => {
      const s = getComputedStyle(el);
      return { font: s.fontFamily, radius: s.borderRadius };
    });
    expect(style.font, `${name} font`).toBe(ui);
    expect(style.radius, `${name} corners`).toBe("0px");
  }
});

test("a new project opens in Page view; a stored project with no page layout stays continuous", async ({ page }) => {
  await page.goto("/");
  await create(page, "Opens in pages");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(await toolbarButton(page, "Page view")).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    delete p.pageLayout;
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await expect(await toolbarButton(page, "Page view")).toHaveAttribute("aria-pressed", "false");
});
