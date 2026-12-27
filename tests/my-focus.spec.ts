import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings, seedSettings } from "./helpers/settings";

// MY39: Focus mode options are rows on Settings, Writing tab (group "Focus mode"); the toolbar button only
// turns Focus mode on and off. Defaults are today's Focus mode.
test.use({ viewport: { width: 1440, height: 900 } });

async function start(page: Page, title: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First paragraph.");
  await editor.press("Enter");
  await editor.pressSequentially("One is here. Two is here. Three is here.");
  return editor;
}
async function writingTab(page: Page) {
  await openSettings(page, "Writing");
}
async function focusOn(page: Page) {
  const button = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await button.isVisible().catch(() => false))) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await button.click();
}

test("Dimmed text opacity is a slider: arrows and Home/End move it, the value shows, the editor follows, Reset gives 0.35", async ({ page }) => {
  const editor = await start(page, "Focus slider");
  await writingTab(page);
  const panel = page.getByRole("tabpanel");
  const slider = panel.getByLabel("Dimmed text opacity");
  await expect(slider).toHaveAttribute("type", "range");
  await expect(slider).toHaveAttribute("min", "0.1");
  await expect(slider).toHaveAttribute("max", "0.6");
  await expect(slider).toHaveAttribute("step", "0.05");
  await expect(slider).toHaveValue("0.35");
  const row = page.locator('[data-setting="focus.dim"]');
  await expect(row).toContainText("35%");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveValue("0.4");
  // Keyboard focus draws the shared focus ring around the slider, not the page-wide 1 px line under inputs.
  const ring = await slider.evaluate((el) => {
    const s = getComputedStyle(el);
    return { matches: el.matches(":focus-visible"), outline: `${s.outlineStyle} ${s.outlineWidth}`, borderBottom: s.borderBottomWidth };
  });
  expect(ring).toEqual({ matches: true, outline: "solid 2px", borderBottom: "0px" });
  await expect(row).toContainText("40%");
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--focus-dim"))).toBe("0.4");
  await page.keyboard.press("End");
  await expect(slider).toHaveValue("0.6");
  await page.keyboard.press("Home");
  await expect(slider).toHaveValue("0.1");
  await row.getByRole("button", { name: "Reset" }).click();
  await expect(slider).toHaveValue("0.35");
  await closeSettings(page);
  // Caret at the end of the last paragraph, so the first paragraph is the dimmed one.
  await editor.locator("p").nth(1).click();
  await editor.press("ControlOrMeta+End");
  await focusOn(page);
  await expect.poll(() => editor.locator("p").nth(0).evaluate((el) => getComputedStyle(el).opacity)).toBe("0.35");
});

test("sidebar and footer hiding follow their rows only while Focus mode is on", async ({ page }) => {
  await seedSettings(page, { "focus.hideSidebar": true, "focus.hideFooter": true, "focus.hideToolbar": false });
  await start(page, "Focus hide");
  const root = page.locator("html");
  await expect(root).not.toHaveAttribute("data-focus-hide-sidebar", "");
  await expect(page.locator(".pane-footer").first()).toBeVisible();
  await focusOn(page);
  await expect(root).toHaveAttribute("data-focus-hide-sidebar", "");
  await expect(page.locator(".pane-footer").first()).toBeHidden();
  await expect(page.locator(".sidebar-shell").first()).toBeHidden();
  // The toolbar stays: "Hide the toolbar" is off.
  await expect(page.locator(".writer > .format-bar").first()).toBeVisible();
  await expect(page.locator(".writer > .format-bar").first()).toHaveCSS("opacity", "1");
});

// Round 2, area 3, fault 1: a hidden field takes no keyboard, so the letters went into the writing.
test("Find in project shows a sidebar that Focus mode hides, and it hides again when the keyboard leaves", async ({ page }) => {
  await seedSettings(page, { "focus.hideSidebar": true, "focus.hideToolbar": false });
  const editor = await start(page, "Focus find");
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Harbour");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".sidebar .entry-main").filter({ hasText: "Harbour" })).toBeVisible();
  await page.locator(".sidebar .entry-main").filter({ hasText: "Opening" }).click();
  await expect(editor).toContainText("First paragraph.");
  await focusOn(page);
  const shell = page.locator(".sidebar-shell").first();
  await expect(shell).toBeHidden();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  const words = await editor.innerText();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("One");
  const field = page.getByLabel("Search project");
  await expect(field).toHaveValue("One");
  await expect(field).toBeFocused();
  await expect(field).toBeVisible();
  expect(await editor.innerText()).toBe(words);
  // Escape empties the field, a second one gives the writing back.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(shell).toBeHidden();
  // A result can be pressed: the press lands, and the writing it opens takes the keyboard.
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("Harbour");
  await page.locator(".sidebar .entry-main").filter({ hasText: "Harbour" }).click();
  await expect(editor).not.toContainText("First paragraph.");
  await expect(shell).toBeHidden();
  // A press in the writing does the same.
  await page.keyboard.press("ControlOrMeta+k");
  await expect(field).toBeVisible();
  await editor.click();
  await expect(shell).toBeHidden();
});

test("hiding the sidebar applies only while an editor is on screen, so the Contents page keeps it", async ({ page }) => {
  await seedSettings(page, { "focus.hideSidebar": true, "focus.hideToolbar": false });
  await start(page, "Focus contents");
  await focusOn(page);
  await expect(page.locator(".sidebar-shell").first()).toBeHidden();
  // The sidebar is hidden by Focus here, so go to Contents (a heading makes it) through the command palette.
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Alt+1");
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("Go to Contents");
  await page.keyboard.press("Enter");
  await expect(page.locator(".writer")).toHaveCount(0);
  await expect(page.locator(".sidebar-shell").first()).toBeVisible();
});

test("changing Keep bright in Settings changes the dimming at once", async ({ page }) => {
  const editor = await start(page, "Focus live");
  await focusOn(page);
  await expect(editor.locator("span.focus-dim")).toHaveCount(0);
  await writingTab(page);
  await page.getByRole("tabpanel").getByLabel("Keep bright").click();
  await page.getByRole("option", { name: "Sentence" }).click();
  await closeSettings(page);
  // Back in the writing area, put the caret at the end of the last paragraph.
  await editor.locator("p").nth(1).click();
  await editor.press("ControlOrMeta+End");
  await expect(editor.locator("span.focus-dim")).toHaveCount(1);
});

test("with Hide the toolbar off, Focus keeps the toolbar usable and the page where it was", async ({ page }) => {
  await seedSettings(page, { "focus.hideToolbar": false });
  const editor = await start(page, "Focus keep bar");
  const pageTop = () => editor.evaluate((el) => el.getBoundingClientRect().top);
  const topOff = await pageTop();
  await focusOn(page);
  const bar = page.locator(".writer > .format-bar").first();
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS("opacity", "1");
  // The page does not move when Focus turns on.
  expect(Math.abs((await pageTop()) - topOff)).toBeLessThanOrEqual(1);
  // Bold works from the kept toolbar.
  await editor.locator("p").nth(1).click();
  await editor.press("ControlOrMeta+a");
  await bar.getByRole("button", { name: /^Bold/ }).click();
  await expect(editor.locator("strong").first()).toBeVisible();
  // Bold gives the focus back to the editor a frame later.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  // Escape inside the toolbar leaves focus where it is; it does not jump to the editor.
  await bar.getByRole("button", { name: /^Bold/ }).focus();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest(".writer > .format-bar"))).toBe(true);
});

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function seedLibraryWithTextColumn(page: Page) {
  await page.goto("/");
  await page.evaluate(() => {
    const id = "eeee0001-0000-4000-8000-000000000001";
    localStorage.setItem(
      `folio.preview.project.${id}`,
      JSON.stringify({
        id,
        title: "Focus draft",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-03-01T00:00:00.000Z",
        revision: 1,
        order: [],
        entries: [],
      }),
    );
    localStorage.setItem(
      "folio.preview.library",
      JSON.stringify({
        version: 1,
        folders: [],
        placement: {},
        order: {},
        properties: [{ id: "note", name: "Notes", kind: "text" }],
        values: { [id]: { note: "Draft" } },
      }),
    );
    localStorage.setItem("folio.workspace.library", JSON.stringify({ columns: ["edited", "prop:note"] }));
  });
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(1);
}

async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  await target.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(target).toBeFocused();
}

async function expectAccentBottomEdge(target: ReturnType<Page["locator"]>) {
  const result = await target.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--accent)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(el);
    return {
      accent,
      outlineStyle: s.outlineStyle,
      borderTopColor: s.borderTopColor,
      borderRightColor: s.borderRightColor,
      borderBottomColor: s.borderBottomColor,
      borderLeftColor: s.borderLeftColor,
      boxShadow: s.boxShadow,
    };
  });
  expect(result.outlineStyle).toBe("none");
  expect(result.borderTopColor).not.toBe(result.accent);
  expect(result.borderRightColor).not.toBe(result.accent);
  expect(result.borderLeftColor).not.toBe(result.accent);
  const hasBottomBorder = result.borderBottomColor === result.accent;
  const hasInsetShadow =
    result.boxShadow.includes(result.accent) &&
    result.boxShadow.includes("inset") &&
    result.boxShadow.includes("-1px");
  expect(hasBottomBorder || hasInsetShadow).toBe(true);
}

test("text fields show the accent bottom edge on focus with no outline ring", async ({ page }) => {
  await seedLibraryWithTextColumn(page);

  await page.getByRole("button", { name: "Search projects", exact: true }).click();
  const searchInput = page.getByRole("searchbox", { name: "Filter projects by title" });
  await tabTo(page, searchInput);
  await expectAccentBottomEdge(page.locator(".library-search-field"));
  await expect(searchInput).toHaveCSS("outline-style", "none");

  const propInput = page.getByRole("textbox", { name: "Notes for Focus draft" });
  await tabTo(page, propInput);
  await expectAccentBottomEdge(propInput);

  await start(page, "Focus text fields");

  const fileInput = page.locator('.format-bar input[type="file"][accept*="image"]');
  await fileInput.setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG_1X1 });
  const altInput = page.getByRole("textbox", { name: "Image alternative text" });
  await expect(altInput).toBeVisible();
  await tabTo(page, altInput);
  await expectAccentBottomEdge(altInput);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("ControlOrMeta+f");
  const findInput = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(findInput).toBeVisible();
  await tabTo(page, findInput);
  await expectAccentBottomEdge(findInput);
});
