import { test, expect } from "@playwright/test";
import { closeSettings as closeSettingsDialog } from "./helpers/settings";
import { backTabKey, tabKey } from "./helpers/tab";

test("system appearance changes live and the writing area scrolls on its own", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await expect(page).toHaveTitle(/Writing Software/);
  await expect(page.locator(".brand")).toHaveAttribute("aria-label", "Writing Software");
  await expect(page.locator(".library")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expect(page.locator(".library")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 35)",
  );
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Appearance check");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".workspace")).toHaveCSS(
    "background-color",
    "rgb(32, 32, 35)",
  );
  await page
    .getByRole("textbox", { name: "Writing editor" })
    .fill("A paragraph of writing.\n\n".repeat(100));
  await page.locator(".writer-scroll").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect
    .poll(() => page.locator(".writer-scroll").evaluate((el) => el.scrollTop))
    .toBeGreaterThan(100);
  await expect(
    page.getByRole("toolbar", { name: "Formatting" }),
  ).toBeInViewport();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Second section$/ }).click();
  await expect(page.locator(".breadcrumb")).toContainText("Second section");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.screenshot({ path: "test-results/personal-word-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator(".workspace")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.screenshot({ path: "test-results/personal-word-light.png" });
});

test("controls show hover, focus, pressed, disabled and selected states", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("States check");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const snapshot = page.getByRole("button", { name: "Snapshot", exact: true });
  await snapshot.hover();
  // No grey box: hover keeps the fill clear and only the colour changes.
  await expect(snapshot).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(snapshot).toHaveCSS("color", "rgb(36, 36, 40)");
  await page.mouse.down();
  await expect(snapshot).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // A pressed text control uses the press scale without growing on hover.
  await expect(snapshot).toHaveCSS("transform", "matrix(0.99, 0, 0, 0.99, 0, 0)");
  await page.mouse.up();
  await page.mouse.move(0, 0);
  const sidebarButton = page.locator(".sidebar button:visible").first();
  await sidebarButton.focus();
  await page.keyboard.press(tabKey(page));
  await page.keyboard.press(backTabKey(page));
  await expect(sidebarButton).toBeFocused();
  await expect(sidebarButton).toHaveCSS("outline-width", "2px");
  // Wave 5 A2: the sidebar has no move arrows (reorder is drag or Option+Up/Down).
  await expect(page.locator('.sidebar button[aria-label^="Move "]')).toHaveCount(0);
  const selected = page.locator(".sidebar .entry-row.selected").first();
  await expect(selected).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(selected).toHaveCSS("font-weight", "400");
  const selectedEntry = page.locator(".sidebar .entry-row.selected .entry-main").first();
  const selectedBox = await selectedEntry.boundingBox();
  expect(selectedBox).not.toBeNull();
  await page.mouse.move(selectedBox!.x + selectedBox!.width / 2, selectedBox!.y + selectedBox!.height / 2);
  await page.mouse.down();
  await expect(selectedEntry).toHaveCSS("color", "rgb(36, 36, 40)");
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".group-chevron").first()).toHaveCSS(
    "transition-duration",
    "0s",
  );
});

async function openSettings(page: import("@playwright/test").Page, title: string, tab = "Appearance") {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: tab, exact: true }).click();
}

const KEY = "folio.workspace.appearance";

test("choosing Dark under a light system sticks across a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openSettings(page, "Dark choice");
  const dark = page.getByRole("button", { name: "Dark", exact: true });
  await dark.click();
  await expect(dark).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".workspace")).toHaveCSS("background-color", "rgb(32, 32, 35)");
  await page.screenshot({ path: "test-results/appearance-forced-dark.png" });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".library")).toHaveCSS("background-color", "rgb(32, 32, 35)");
  const stored = await page.evaluate((key) => localStorage.getItem(key), KEY);
  expect(JSON.parse(stored!)).toEqual({
    theme: "dark",
    palette: "plain",
    sections: { manuscript: "blue", fragments: "green", research: "orange" },
  });
});

test("choosing Light under a dark system overrides the system", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openSettings(page, "Light choice");
  await page.getByRole("button", { name: "Light", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".workspace")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.screenshot({ path: "test-results/appearance-forced-light.png" });
});

test("choosing System again follows the operating system live", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openSettings(page, "System choice");
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator(".workspace")).toHaveCSS("background-color", "rgb(32, 32, 35)");
  const system = page.getByRole("button", { name: "System", exact: true });
  await system.click();
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
  await expect(page.locator(".workspace")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".workspace")).toHaveCSS("background-color", "rgb(32, 32, 35)");
});

test("Cmd/Ctrl+Shift+L flips between Light and Dark on the Projects screen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator(".library")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await expect(page.locator(".library")).toHaveCSS("background-color", "rgb(32, 32, 35)");
  await page.keyboard.press("ControlOrMeta+Shift+L");
  await expect(page.locator(".library")).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("the Appearance row has no caption and its buttons use arrow keys", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openSettings(page, "Row check");
  const row = page.locator(".settings-field").filter({ has: page.getByRole("group", { name: "Appearance" }) });
  await expect(row.locator(".settings-help")).toHaveCount(0);
  await expect(row.locator(".settings-label")).toHaveText("Appearance");
  await expect(row.locator("button")).toHaveText(["System", "Light", "Dark"]);
  await expect(row.locator("button").first()).toHaveCSS("border-radius", "0px");
  const system = page.getByRole("button", { name: "System", exact: true });
  await system.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(system).toBeFocused();
  await expect(system).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Light", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Light", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("ArrowRight");
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.*/);
  await page.screenshot({ path: "test-results/appearance-focus-ring.png" });
});

test("a segmented choice is weight and colour, not a fill, and Home/End jump the ends", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openSettings(page, "Segmented keys");
  const group = page.getByRole("group", { name: "Appearance" });
  const system = group.getByRole("button", { name: "System", exact: true });
  const dark = group.getByRole("button", { name: "Dark", exact: true });
  // The pressed segment: semibold accent text on no fill; the sliding box is gone.
  await expect(group.locator(".segmented-highlight")).toHaveCount(0);
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await expect(system).toHaveCSS("font-weight", "600");
  await expect(system).toHaveCSS("color", "rgb(0, 105, 217)");
  await expect(system).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  // Roving tabindex: only the chosen segment is in the tab order.
  await expect(system).toHaveAttribute("tabindex", "0");
  await expect(dark).toHaveAttribute("tabindex", "-1");
  await system.focus();
  await page.keyboard.press("End");
  await expect(dark).toBeFocused();
  await expect(dark).toHaveAttribute("aria-pressed", "true");
  await expect(dark).toHaveAttribute("tabindex", "0");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Home");
  await expect(system).toBeFocused();
  await expect(system).toHaveAttribute("aria-pressed", "true");
});

// ---- Palette: Plain / Color -------------------------------------------------

async function openProject(page: import("@playwright/test").Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

async function choosePalette(page: import("@playwright/test").Page, name: "Plain" | "Color") {
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("group", { name: "Palette" }).getByRole("button", { name, exact: true }).click();
}

test("Plain palette keeps today's blue primary button", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  const save = page.getByRole("button", { name: /^(Save|Create)$/ });
  await expect(page.locator("html")).not.toHaveAttribute("data-palette", /.*/);
  await expect(save).toHaveCSS("background-color", "rgb(0, 105, 217)");
  await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
});

test("the Palette row sits under Appearance with no caption and Plain selected", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openProject(page, "Palette row");
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const row = page.locator(".settings-field").filter({ has: page.getByRole("group", { name: "Palette" }) });
  await expect(row.locator(".settings-help")).toHaveCount(0);
  await expect(row.locator(".settings-label")).toHaveText("Palette");
  await expect(row.locator("button")).toHaveText(["Plain", "Color"]);
  await expect(page.getByRole("button", { name: "Plain", exact: true })).toHaveAttribute("aria-pressed", "true");
  const labels = await page.locator(".settings-field .settings-label").allTextContents();
  expect(labels.indexOf("Palette")).toBe(labels.indexOf("Appearance") + 1);
});

test("Color palette tints the interface in light and keeps the document colours", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
  await page.emulateMedia({ colorScheme: "light" });
  await openProject(page, "Color light");
  await choosePalette(page, "Color");
  await expect(page.getByRole("button", { name: "Color", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  expect(JSON.parse((await page.evaluate((k) => localStorage.getItem(k), KEY))!)).toEqual({
    theme: "system",
    palette: "color",
    sections: { manuscript: "blue", fragments: "green", research: "orange" },
  });
  await closeSettingsDialog(page);
  // Saved check is green.
  await expect(page.locator(".save-status.saved svg")).toHaveCSS("color", "rgb(30, 116, 52)");
  // Section icons carry the tint; Read, Comments, History and Settings stay accent blue.
  const group = (id: string) => page.locator(`.sidebar-group[data-group="${id}"]`);
  await expect(group("manuscript").locator(".group-title svg").first()).toHaveCSS("color", "rgb(0, 98, 205)");
  await expect(group("fragments").locator(".group-title svg").first()).toHaveCSS("color", "rgb(30, 116, 52)");
  await expect(group("research").locator(".group-title svg").first()).toHaveCSS("color", "rgb(149, 86, 0)");
  // Selected rows (W7): the Manuscript heading is bold in the text colour (icons keep the tint),
  // the entry is regular in the text colour.
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').first().click();
  const selected = page.locator(".sidebar .entry-row.selected").first();
  await expect(selected).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(selected.locator(".entry-main")).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(selected.locator(".entry-main")).toHaveCSS("font-weight", "400");
  await expect(group("manuscript").locator(".group-title")).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(group("manuscript").locator(".group-title")).toHaveCSS("font-weight", "700");
  await group("research").locator(".group-title").click();
  await expect(group("research").locator(".group-title")).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(group("research").locator(".group-title")).toHaveCSS("font-weight", "700");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  // Settings is a popover and never "open"; Comments is a switch, drawn in the accent while on.
  await page.locator(".group-title").filter({ hasText: /^Comments$/ }).click();
  await expect(group("comments").locator(".group-title")).toHaveCSS("color", "rgb(0, 98, 205)");
  await expect(group("comments").locator(".group-title")).toHaveCSS("font-weight", "600");
  // Fragments: a selected fragment bolds its heading in the text colour (W7); its icon keeps the tint.
  const addFragment = page.getByRole("button", { name: "New fragment", exact: true });
  await group("fragments").hover();
  await expect(addFragment).toBeVisible();
  await addFragment.click();
  const title = page.getByLabel("Title", { exact: true });
  if (await title.count()) {
    await title.fill("Tint fragment");
    await page.getByRole("button", { name: "Save", exact: true }).click();
  }
  await expect(page.locator('.sidebar-group[data-group="fragments"] .entry-row.selected')).toHaveCSS(
    "color",
    "rgb(36, 36, 40)",
  );
  await expect(group("fragments").locator(".group-title")).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(group("fragments").locator(".group-title")).toHaveCSS("font-weight", "700");
  // The document area keeps today's accent and danger colours.
  await page.locator(".writer-scroll").first().waitFor();
  const docAccent = await page.locator(".writer-scroll").first().evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--accent").trim(),
  );
  expect(docAccent).toBe("#0069d9");
  const docDanger = await page.locator(".writer-scroll").first().evaluate((el) =>
    getComputedStyle(el).getPropertyValue("--danger").trim(),
  );
  expect(docDanger).toBe("#b42318");
  // Active toolbar toggle is the Color blue.
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Bold me");
  await page.getByRole("textbox", { name: "Writing editor" }).press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+b");
  const bold = page.getByRole("toolbar", { name: "Formatting" }).locator('button[aria-pressed="true"]').first();
  await expect(bold).toHaveCSS("color", "rgb(0, 98, 205)");
  await page.screenshot({ path: "test-results/palette-color-light.png" });
  // Reload keeps Color.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
});

test("Color palette fills primary buttons blue; Move to Recently deleted has no confirm and shows Undo", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Fill check");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await choosePalette(page, "Color");
  // Danger stays red: the Settings reset confirm's destructive button (the delete-project confirm it
  // used to be checked on no longer exists, MY77). Cancel resets nothing.
  await page.getByRole("tab", { name: "General", exact: true }).click();
  await page.getByRole("button", { name: "Reset everything", exact: true }).click();
  const resetDialog = page.getByRole("dialog", { name: "Reset everything to defaults?" });
  const resetConfirm = resetDialog.getByRole("button", { name: "Reset everything", exact: true });
  await expect(resetConfirm).toHaveCSS("background-color", "rgb(237, 13, 0)");
  await expect(resetConfirm).toHaveCSS("color", "rgb(255, 255, 255)");
  await resetDialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(resetDialog).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  await closeSettingsDialog(page);
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  const save = page.getByRole("button", { name: /^(Save|Create)$/ });
  await expect(save).toHaveCSS("background-color", "rgb(0, 114, 239)");
  await expect(save).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Delete project Fill check" }).click();
  // The red destructive confirm button is gone with its dialog (MY77): the project goes to Trash at once.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(page.locator(".project-row").filter({ hasText: "Fill check" })).toHaveCount(0);
});

test("Color palette in dark uses the dark tints", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openProject(page, "Color dark");
  await choosePalette(page, "Color");
  await closeSettingsDialog(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').first().click();
  await expect(page.locator(".sidebar .entry-row.selected").first()).toHaveCSS("color", "rgb(237, 237, 240)");
  await expect(
    page.locator('.sidebar-group[data-group="manuscript"] > .group-heading .group-title'),
  ).toHaveCSS("color", "rgb(237, 237, 240)");
  await expect(page.locator(".save-status.saved svg")).toHaveCSS("color", "rgb(48, 209, 88)");
  await expect(
    page.locator('.sidebar-group[data-group="research"] .group-title svg').first(),
  ).toHaveCSS("color", "rgb(255, 159, 10)");
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await expect(page.getByRole("button", { name: /^(Save|Create)$/ })).toHaveCSS(
    "background-color",
    "rgb(0, 116, 232)",
  );
  await page.screenshot({ path: "test-results/palette-color-dark.png" });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
});

test("Choosing Plain again restores Plain selected text color", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openProject(page, "Back to plain");
  await choosePalette(page, "Color");
  await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  await page.getByRole("button", { name: "Plain", exact: true }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-palette", /.*/);
  await closeSettingsDialog(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').first().click();
  await expect(page.locator(".sidebar .entry-row.selected").first()).toHaveCSS("color", "rgb(36, 36, 40)");
  await expect(page.locator('.sidebar-group[data-group="research"] .group-title svg').first()).toHaveCSS(
    "color",
    "rgb(36, 36, 40)",
  );
});

test("a selected entry is regular and its section title is bold in the text colour; no highlight box shows (W7)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Doubling check");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();

  const entry = page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').first();
  await entry.click();
  const selectedRow = page.locator('.sidebar-group[data-group="manuscript"] .entry-row.selected');
  await expect(selectedRow.locator(".entry-main")).toHaveCSS("font-weight", "400");
  await expect(selectedRow.locator(".entry-main")).toHaveCSS("color", "rgb(36, 36, 40)");
  const title = page.locator('.sidebar-group[data-group="manuscript"] .group-title');
  await expect(title).toHaveCSS("font-weight", "700");
  await expect(title).toHaveCSS("color", "rgb(36, 36, 40)");
  for (const box of await page.locator(".sidebar-highlight, .segmented-highlight").all()) {
    await expect(box).toBeHidden();
  }
});

for (const mode of [
  { name: "light", colorScheme: "light" as const, purple: "rgb(154, 40, 212)", plain: "rgb(36, 36, 40)" },
  { name: "dark", colorScheme: "dark" as const, purple: "rgb(202, 117, 244)", plain: "rgb(237, 237, 240)" },
]) {
  test(`header colours come from the header menu, persist per project and Plain hides them in ${mode.name}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode.colorScheme });
    await openProject(page, `Section swatches ${mode.name}`);
    await choosePalette(page, "Color");
    // T12: Settings no longer has a Header colours row; the colours live in each header's menu.
    await expect(page.locator(".project-settings").getByText("Header colours", { exact: true })).toHaveCount(0);
    await closeSettingsDialog(page);
    const heading = page.locator('.sidebar-group[data-group="manuscript"] .group-title');
    await heading.click({ button: "right" });
    await page.getByRole("menu").getByRole("group", { name: "Colour" }).getByRole("menuitemradio", { name: "Purple", exact: true }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-tint-manuscript", "purple");
    await expect(heading.locator("svg").first()).toHaveCSS("color", mode.purple);
    // Stored in the project, not app-wide.
    const saved = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), KEY))!);
    expect(saved.sections).toEqual({ manuscript: "blue", fragments: "green", research: "orange" });
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.reload();
    await page.locator(".project-row").filter({ hasText: `Section swatches ${mode.name}` }).getByRole("button").first().click();
    await expect(page.locator("html")).toHaveAttribute("data-tint-manuscript", "purple");
    await expect(heading.locator("svg").first()).toHaveCSS("color", mode.purple);
    await choosePalette(page, "Plain");
    await closeSettingsDialog(page);
    await expect(heading.locator("svg").first()).toHaveCSS("color", mode.plain);
    await heading.click({ button: "right" });
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menu").getByRole("menuitemradio")).toHaveCount(0);
  });
}

// Icon-only buttons: hover/focus -> text, pressed -> accent, trash hover and
// keyboard focus -> danger. These fail when the base muted rule out-ranks the
// state rules (a specificity bug the old Snapshot-hover check could not see).
async function tokenColor(page: import("@playwright/test").Page, token: string) {
  return page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, token);
}

for (const scheme of ["light", "dark"] as const) {
  test(`icon buttons recolour on hover, focus and press (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Icon colours");
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    const text = await tokenColor(page, "--text");
    const muted = await tokenColor(page, "--muted");
    const accent = await tokenColor(page, "--accent");
    const danger = await tokenColor(page, "--danger");
    expect(new Set([text, muted, accent, danger]).size).toBe(4);

    // Open-beside icon on a sidebar row: muted at rest, text on hover. Since KB-9 (0.7.0) it is dimmed on the only
    // open section, so a second section is added and the row whose button is live is used.
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Second");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator(".sidebar .entry-row")).toHaveCount(2);
    const row = page.locator(".sidebar .entry-row").filter({ has: page.locator(".open-beside:not([disabled])") }).first();
    await row.hover();
    const arrow = row.locator(".open-beside");
    await expect(arrow).toBeVisible();
    await arrow.hover();
    await expect.soft(arrow).toHaveCSS("color", text);

    // Pressed icon: the pinned-sidebar toggle reads accent when aria-pressed.
    const pin = page.locator(".sidebar-pin");
    if ((await pin.getAttribute("aria-pressed")) !== "true") await pin.click();
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(600, 400);
    await expect.soft(pin).toHaveCSS("color", accent);
    await pin.click(); // restore the default
    await page.mouse.move(600, 400);
    await expect.soft(pin).toHaveCSS("color", muted);

    // Trash on the Projects screen: muted, danger on hover and on keyboard focus.
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    const trash = page.locator(".project-row .delete-entry").first();
    await page.locator(".project-row").first().hover();
    await trash.hover();
    await expect.soft(trash).toHaveCSS("color", danger);
    await page.mouse.move(0, 0);
    await trash.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(trash).toBeFocused();
    await expect.soft(trash).toHaveCSS("color", danger);
  });
}

const SIDEBAR_PREFS_KEY = "folio.workspace.sidebar";
const sidebarPrefs = (page: import("@playwright/test").Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), SIDEBAR_PREFS_KEY);

test("floating sidebar and research: off by default, sits under the hover row, toggles and survives a reload", async ({
  page,
}) => {
  // Restore the tab so the sidebar (and Settings) is there after the reload.
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await openSettings(page, "Floating pref", "Appearance");
  const row = page.getByLabel("Floating sidebar and research");
  await expect(row).toBeVisible();
  await expect(row).not.toBeChecked();
  // Directly below "Reveal sidebar on hover".
  const hoverRow = page.getByLabel("Reveal sidebar on hover");
  const rowBox = (await row.boundingBox())!;
  const hoverBox = (await hoverRow.boundingBox())!;
  expect(rowBox.y).toBeGreaterThan(hoverBox.y);
  expect(Math.abs(rowBox.x - hoverBox.x)).toBeLessThan(2);

  await row.check();
  await expect(row).toBeChecked();
  await expect.poll(async () => (await sidebarPrefs(page)).floating).toBe(true);
  // The write must not drop the sidebar's own fields.
  const stored = await sidebarPrefs(page);
  expect(stored.width).toBeGreaterThan(0);
  expect(stored.pinned).toBe(true);
  expect(stored.hover).toBe(true);

  await page.reload();
  await expect.poll(async () => (await sidebarPrefs(page)).floating).toBe(true);
  // The reload restores the project tab, not the Settings destination: open it again.
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(page.getByLabel("Floating sidebar and research")).toBeChecked();
});

test("settings has a centered column and a dedicated Sidebar section", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await openSettings(page, "Settings layout", "Appearance");
  // Settings is a popover: its column sits in the middle of the window.
  const settings = page.getByRole("dialog", { name: "Settings" });
  const settingsBox = (await settings.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(Math.abs((settingsBox.x + settingsBox.width / 2) - viewport.width / 2)).toBeLessThanOrEqual(1);
  const sidebar = settings.getByRole("tabpanel");
  await expect(sidebar.getByRole("heading", { name: "Bottom rows", exact: true })).toHaveCount(0);
  await expect(sidebar.getByLabel("Reveal sidebar on hover")).toBeVisible();
  await expect(sidebar.getByLabel("Floating sidebar and research")).toBeVisible();
  await expect(sidebar.getByLabel("Show Contents")).toBeVisible();
  await expect(sidebar.getByLabel("Show Read manuscript")).toBeVisible();
  await expect(sidebar.getByLabel("Show Comments")).toBeVisible();
  await expect(sidebar.getByLabel("Show Snapshots & history")).toBeVisible();

  await closeSettingsDialog(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
  const dialogSidebar = dialog.getByRole("tabpanel");
  await expect(dialogSidebar.getByLabel("Reveal sidebar on hover")).toBeVisible();
  await expect(dialogSidebar.getByLabel("Floating sidebar and research")).toBeVisible();
  await expect(dialog.getByRole("checkbox", { name: /^Show / })).toHaveCount(0);
  // Each section after the first, in every dialog tab that has two or more, keeps the --space-5 gap
  // between the previous section's last control and its own heading (the dialog once zeroed section spacing).
  const gaps: { heading: string | null; gap: number; token: number }[] = [];
  for (const name of await dialog.getByRole("tab").allTextContents()) {
    await dialog.getByRole("tab", { name, exact: true }).click();
    gaps.push(...(await dialog.getByRole("tabpanel").locator(":scope section.settings-section").evaluateAll((sections) => {
      const token = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-5"));
      return sections.slice(1).map((section, i) => {
        const controls = Array.from(sections[i].querySelectorAll("button, input, select, li"));
        const lastBottom = Math.max(...controls.map((c) => c.getBoundingClientRect().bottom));
        const h2 = section.querySelector("h2")!;
        return { heading: h2.textContent, gap: h2.getBoundingClientRect().top - lastBottom, token };
      });
    })));
  }
  expect(gaps.length).toBeGreaterThanOrEqual(2);
  for (const g of gaps) expect(g.gap, `${g.heading} heading gap ${JSON.stringify(gaps)}`).toBeGreaterThanOrEqual(g.token);
});

test("Remove and Delete this look are one red text button; Save, Load and Add font are quiet blue ones", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSettings(page, "Button looks");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.locator('input[type="file"][accept=".ttf,.otf"]').setInputFiles("/System/Library/Fonts/Supplemental/Trebuchet MS.ttf");
  const chooser = page.waitForEvent("filechooser");
  await dialog.getByRole("button", { name: "Load a look...", exact: true }).click();
  const look = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" }, darkTokens: { "--paper": "#111122" } };
  await (await chooser).setFiles({ name: "mine.pwlook", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ format: "personal-word-look", version: 1, look })) });

  /** Colour, size, border and the lines its words take. */
  const looks = (name: string) => dialog.getByRole("button", { name, exact: true }).evaluate((el) => {
    const cs = getComputedStyle(el);
    const words = document.createRange();
    words.selectNodeContents(el);
    const token = (value: string) => {
      const probe = el.parentElement!.appendChild(document.createElement("span"));
      probe.style.color = value;
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    };
    return {
      colour: cs.color === token("var(--accent)") ? "accent" : cs.color === token("var(--danger)") ? "danger" : cs.color,
      size: cs.fontSize,
      border: ["Top", "Right", "Bottom", "Left"].some((side) => cs[`border${side}Style` as "borderTopStyle"] !== "none" && parseFloat(cs[`border${side}Width` as "borderTopWidth"]) > 0),
      lines: new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size,
    };
  });
  /** A row's name and its first button stand on one line. */
  const offLine = (id: string, button: string) => dialog.locator(`[data-setting="${id}"]`).evaluate((row, name) => {
    const middle = (el: Element) => { const box = el.getBoundingClientRect(); return box.top + box.height / 2; };
    const first = [...row.querySelectorAll("button")].find((b) => b.textContent === name)!;
    return Math.abs(middle(row.querySelector(".settings-label")!) - middle(first));
  }, button);
  expect(await offLine("look.file", "Save this look..."), "Look file").toBeLessThanOrEqual(2);
  const remove = await looks("Remove");
  expect(remove).toMatchObject({ colour: "danger", border: false, lines: 1 });
  expect(await looks("Delete this look")).toEqual(remove);
  const quiet = { colour: "accent", size: remove.size, border: false, lines: 1 };
  for (const width of [1440, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ["Save this look...", "Load a look...", "Add font..."]) expect(await looks(name), `${name} at ${width}`).toEqual(quiet);
    expect((await looks("Delete this look")).lines, `Delete this look at ${width}`).toBe(1);
  }
  // The smallest window, and the narrowest two columns with the largest text: the buttons stay in their row.
  await dialog.getByRole("button", { name: "Interface text size", exact: true }).click();
  await page.getByRole("option", { name: "Largest", exact: true }).click();
  for (const [width, height] of [[850, 600], [2316, 900]] as const) {
    await page.setViewportSize({ width, height });
    const past = await dialog.locator('[data-setting="look.file"]').evaluate((row) => {
      const right = row.getBoundingClientRect().right;
      return [...row.querySelectorAll("button")].filter((b) => b.getClientRects().length && b.getBoundingClientRect().right > right + 0.5).map((b) => b.textContent);
    });
    expect(past, `past the row at ${width}`).toEqual([]);
    for (const name of ["Save this look...", "Delete this look", "Load a look..."]) expect((await looks(name)).lines, `${name} at ${width}, largest text`).toBe(1);
  }
  await dialog.getByRole("button", { name: "Interface text size", exact: true }).click();
  await page.getByRole("option", { name: "Default", exact: true }).click();
  await dialog.getByRole("button", { name: "Delete this look", exact: true }).click();
  expect((await looks("Undo")).colour).toBe("accent");
  await dialog.getByRole("tab", { name: "General", exact: true }).click();
  for (const name of ["Save...", "Load...", "Clear", "Save template...", "Load a template..."]) {
    const found = await looks(name);
    expect({ ...found, colour: name === "Clear" ? "accent" : found.colour }, name).toEqual(quiet);
  }
  expect((await looks("Use this project's settings")).border, "a job done at once keeps its box").toBe(true);
  expect(await offLine("setup.file", "Save..."), "Setup").toBeLessThanOrEqual(2);
});
