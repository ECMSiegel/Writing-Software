import { test, expect } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { closeSettings, openList, openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";

test.use({ viewport: { width: 1440, height: 900 } });
const SHOTS = process.env.MY_SHOTS ? "my12-shots" : "";

test("toolbar settings reorder and hide groups, and a hidden group stays in the command palette", async ({ page }) => {
  const editor = await openProjectWithEntry(page, "Toolbar options");

  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  const settings = page.locator(".settings-page");
  await settings.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "toolbar.order");
  const customise = settings.getByRole("region", { name: "Customise toolbar" });
  await expect(customise).toBeVisible();

  const rows = customise.locator("[data-toolbar-setting-group]");
  await expect(customise.getByRole("checkbox", { name: "Show History" })).toBeDisabled();
  for (const name of ["Show Comment", "Show Move to Fragments"])
    await expect(customise.getByRole("checkbox", { name, exact: true })).toBeEnabled();
  const fontRow = rows.filter({ has: page.getByText("Font", { exact: true }) });
  await fontRow.dragTo(rows.first());
  await expect(rows.first()).toHaveAttribute("data-toolbar-setting-group", "font");
  await rows.filter({ has: page.getByText("Marks", { exact: true }) }).getByRole("checkbox").uncheck();
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".format-bar")).toBeVisible();
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "toolbar.order");
  await expect(page.getByRole("region", { name: "Customise toolbar" }).locator("[data-toolbar-setting-group]").first())
    .toHaveAttribute("data-toolbar-setting-group", "font");
  await page.keyboard.press("Escape");
  await closeSettings(page);
  await page.locator(".sidebar .entry-main").first().click();

  // A hidden group's action remains available through the command palette.
  // CI-3b: selectText gives focus and selects at once; the editor's post-focus timer would put its old caret back, and
  // the palette takes focus before the editor has read the selection (GitHub run 48915936716). Focus first, let the
  // timer pass, select, and wait until the editor has read it.
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.selectText("opening paragraph");
  await editorCaughtUp(editor);
  expect(await editor.evaluate((el: any) => el.editor.state.doc.textBetween(el.editor.state.selection.from, el.editor.state.selection.to))).toContain("opening paragraph");
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await palette.getByRole("combobox", { name: "Search commands" }).fill("Bold");
  await palette.getByRole("option", { name: /^Bold/ }).click();
  await expect(palette).toHaveCount(0);

  await expect(editor.locator("strong")).toContainText("opening paragraph");
});

test("Comment view is a button the writer switches on: off for an old list of hidden groups, kept over a reload, gone after Reset everything", async ({ page }) => {
  await openProjectWithEntry(page, "Comment view button");
  const bar = page.locator(".format-bar");
  const button = bar.getByRole("button", { name: "Comment view", exact: true });
  const settings = page.getByRole("dialog", { name: "Settings" });
  const list = async () => {
    await openSettings(page, "Writing");
    await openList(page, "toolbar.order");
    return page.getByRole("region", { name: "Customise toolbar" });
  };
  const shut = async () => {
    await page.keyboard.press("Escape"); // the list, then the dialog
    await closeSettings(page);
  };
  await expect(bar).toBeVisible();
  await expect(button).toHaveCount(0);
  let customise = await list();
  // A list of hidden groups written before this group existed does not switch it on.
  await customise.getByRole("checkbox", { name: "Show Zoom", exact: true }).uncheck();
  const shown = customise.getByRole("checkbox", { name: "Show Comment view", exact: true });
  await expect(shown).not.toBeChecked();
  await expect(button).toHaveCount(0);
  await shown.check();
  await expect(button).toHaveCount(1);
  await shut();
  await page.reload();
  await expect(bar).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".comment-rail, .comment-layer").first()).toBeAttached();
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await openSettings(page, "General");
  await settings.getByRole("button", { name: "Reset everything", exact: true }).click();
  await page.getByRole("dialog", { name: "Reset everything to defaults?" }).getByRole("button", { name: "Reset everything", exact: true }).click();
  await expect(button).toHaveCount(0);
});

// TB-4: Bold folds into More last, so this row is there only at a narrow window (520 px).
// WS-17: at 520 px the workspace fit tucks the sidebar (WS-1) and the bar gets the whole window; "Toggle sidebar"
// brings it back docked for the session (W3), so the bar is narrow enough for Bold to fold.
test("the More menu closes after a row action", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 800 });
  await openProjectWithEntry(page, "More menu close");
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  await more.click();
  const menu = page.getByRole("dialog", { name: "More formatting" });
  await expect(menu).toBeVisible();
  await menu.getByRole("button", { name: "Bold" }).click();
  await expect(menu).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`toolbar controls fit the ${scheme} appearance`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openProjectWithEntry(page, `Toolbar ${scheme}`);
    await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
    await page.getByRole("tab", { name: "Writing", exact: true }).click();
    await openList(page, "toolbar.order");
    const customise = page.getByRole("region", { name: "Customise toolbar" });
    await expect(customise).toBeVisible();
    // Bring the newest rows (Text colour, Alignment) into view for the picture.
    await customise.getByText("Alignment", { exact: true }).scrollIntoViewIfNeeded();
    await expect(customise.getByText("Text colour", { exact: true })).toBeInViewport();
    if (SHOTS) await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/customise-${scheme}.png`) });
  });
}
