import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY39: Focus mode options are rows on Settings, Writing tab (group "Focus mode"); the toolbar button only
// turns Focus mode on and off. Defaults are today's Focus mode.
test.use({ viewport: { width: 1440, height: 900 } });

async function start(page: Page, title: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First paragraph.");
  await editor.press("Enter");
  await editor.pressSequentially("One is here. Two is here. Three is here.");
  await page.waitForTimeout(250);
  return editor;
}
async function writingTab(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
}
async function closeSettings(page: Page) {
  await page.getByRole("button", { name: "Manuscript", exact: true }).first().click().catch(() => undefined);
}
async function focusOn(page: Page) {
  const button = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await button.isVisible().catch(() => false))) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await button.click();
}

test("the Focus mode rows are on the Writing tab with today's defaults", async ({ page }) => {
  await start(page, "Focus rows");
  await writingTab(page);
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Focus mode");
  await expect(panel.getByLabel("Keep bright")).toBeVisible();
  await expect(panel.getByLabel("Dimmed text opacity")).toHaveValue("0.35");
  await expect(panel.getByLabel("Hide the toolbar")).toBeChecked();
  await expect(panel.getByLabel("Hide the sidebar")).not.toBeChecked();
  await expect(panel.getByLabel("Hide the footer")).not.toBeChecked();
});

test("sentence mode dims the other sentences; a stronger dim shows in the style; both are live", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.unit": "sentence", "focus.dim": 0.2 }));
  });
  const editor = await start(page, "Focus sentence");
  await focusOn(page);
  // Caret is at the end of the last paragraph's last sentence.
  const dimmed = editor.locator("p").nth(1).locator("span.focus-dim");
  await expect(dimmed).toHaveCount(1);
  await expect(dimmed).toContainText("One is here. Two is here.");
  await expect(editor.locator("p").nth(0)).toHaveClass(/focus-dim/);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--focus-dim"))).toBe("0.2");
  await expect.poll(() => dimmed.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.2");
});

test("sidebar and footer hiding follow their rows only while Focus mode is on", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.hideSidebar": true, "focus.hideFooter": true, "focus.hideToolbar": false }));
  });
  await start(page, "Focus hide");
  const root = page.locator("html");
  await expect(root).not.toHaveAttribute("data-focus-on", "");
  await expect(page.locator(".pane-footer").first()).toBeVisible();
  await focusOn(page);
  await expect(root).toHaveAttribute("data-focus-hide-sidebar", "");
  await expect(page.locator(".pane-footer").first()).toBeHidden();
  await expect(page.locator(".sidebar-shell").first()).toBeHidden();
  // The toolbar stays: "Hide the toolbar" is off.
  await expect(page.locator(".writer > .format-bar").first()).toBeVisible();
  await expect(page.locator(".writer > .format-bar").first()).toHaveCSS("opacity", "1");
});

test("hiding the sidebar applies only while an editor is on screen, so Read keeps it", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.hideSidebar": true, "focus.hideToolbar": false }));
  });
  await start(page, "Focus read");
  await focusOn(page);
  await expect(page.locator(".sidebar-shell").first()).toBeHidden();
  // The sidebar is hidden by Focus here, so go to Read through the command palette.
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Go to Read");
  await page.getByRole("option", { name: "Go to Read", exact: true }).click();
  await expect(page.locator(".manuscript-read").first()).toBeVisible();
  await expect(page.locator(".sidebar-shell").first()).toBeVisible();
});

test("default focus mode is unchanged: paragraph unit, toolbar hidden, sidebar and footer shown", async ({ page }) => {
  const editor = await start(page, "Focus default");
  await focusOn(page);
  await expect(editor.locator("p").nth(0)).toHaveClass(/focus-dim/);
  await expect(editor.locator("p").nth(1)).not.toHaveClass(/focus-dim/);
  await expect(editor.locator("span.focus-dim")).toHaveCount(0);
  await expect(page.locator(".writer > .format-bar[data-focus-hidden]").first()).toHaveCSS("opacity", "0");
  await expect(page.locator(".pane-footer").first()).toBeVisible();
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
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.hideToolbar": false }));
  });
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
  // Escape inside the toolbar leaves focus where it is; it does not jump to the editor.
  await bar.getByRole("button", { name: /^Bold/ }).focus();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest(".writer > .format-bar"))).toBe(true);
});

// Screenshots for the reviewer (only when asked for).
for (const scheme of ["light", "dark"] as const) {
  test(`screenshots ${scheme}`, async ({ page }) => {
    test.skip(!process.env.MY39_SHOTS, "set MY39_SHOTS=<folder>");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.unit": "sentence", "focus.dim": 0.2 }));
    });
    const editor = await start(page, `Focus shots ${scheme}`);
    await focusOn(page);
    await expect(editor.locator("span.focus-dim")).toHaveCount(1);
    await page.screenshot({ path: `${process.env.MY39_SHOTS}/focus-sentence-${scheme}.png` });
    await writingTab(page);
    await expect(page.getByRole("tabpanel").getByLabel("Hide the footer")).toBeVisible();
    await page.screenshot({ path: `${process.env.MY39_SHOTS}/settings-rows-${scheme}.png` });
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`toolbar kept screenshots ${scheme}`, async ({ page }) => {
    test.skip(!process.env.MY39_SHOTS, "set MY39_SHOTS=<folder>");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.hideToolbar": false }));
    });
    await start(page, `Focus kept bar shots ${scheme}`);
    await focusOn(page);
    await expect(page.locator(".writer > .format-bar").first()).toBeVisible();
    await page.screenshot({ path: `${process.env.MY39_SHOTS}/focus-toolbar-kept-${scheme}.png` });
  });
}

// Screenshots for the reviewer: Focus with the sidebar hidden in the editor, and Read with the sidebar showing.
for (const scheme of ["light", "dark"] as const) {
  test(`sidebar screenshots ${scheme}`, async ({ page }) => {
    test.skip(!process.env.MY39_SHOTS, "set MY39_SHOTS=<folder>");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ "focus.hideSidebar": true, "focus.hideToolbar": false }));
    });
    await start(page, `Focus sidebar shots ${scheme}`);
    await focusOn(page);
    await expect(page.locator(".sidebar-shell").first()).toBeHidden();
    await page.screenshot({ path: `${process.env.MY39_SHOTS}/focus-sidebar-hidden-${scheme}.png` });
    await page.getByRole("textbox", { name: "Writing editor" }).click();
    await page.keyboard.press("Meta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Go to Read");
    await page.getByRole("option", { name: "Go to Read", exact: true }).click();
    await expect(page.locator(".sidebar-shell").first()).toBeVisible();
    await page.screenshot({ path: `${process.env.MY39_SHOTS}/read-sidebar-shown-${scheme}.png` });
  });
}
