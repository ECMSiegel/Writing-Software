import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings } from "./helpers/settings";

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
  await openSettings(page, "Writing");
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

// MY60f: Dimmed text opacity is a slider (0.1 to 0.6, step 0.05) with its value shown as text.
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

test("sentence mode dims the other sentences; a stronger dim shows in the style; both are live", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.unit": "sentence", "focus.dim": 0.2 }) }));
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
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.hideSidebar": true, "focus.hideFooter": true, "focus.hideToolbar": false }) }));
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
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.hideSidebar": true, "focus.hideToolbar": false }) }));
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
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.hideToolbar": false }) }));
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
  // Bold gives the focus back to the editor a frame later.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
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
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.unit": "sentence", "focus.dim": 0.2 }) }));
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
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.hideToolbar": false }) }));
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
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "focus.hideSidebar": true, "focus.hideToolbar": false }) }));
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

// MY60f-b screenshots for the reviewer (only when MY_SHOTS is set): the Focus mode rows, light and dark, at 1440 and 900 px.
for (const width of [1440, 900] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`focus slider screenshots ${width} ${scheme}`, async ({ page }) => {
      test.skip(!process.env.MY_SHOTS, "set MY_SHOTS=<folder>");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, `Focus slider shots ${width} ${scheme}`);
      await writingTab(page);
      const row = page.locator('[data-setting="focus.dim"]');
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      await page.screenshot({ path: `${process.env.MY_SHOTS}/focus-dim-slider-${width}-${scheme}.png` });
    });
  }
}
// MY60f-b repair 1: the slider with keyboard focus (focus ring), light and dark, at 1440 px.
for (const scheme of ["light", "dark"] as const) {
  test(`focus slider keyboard-focused screenshot ${scheme}`, async ({ page }) => {
    test.skip(!process.env.MY_SHOTS, "set MY_SHOTS=<folder>");
    await page.emulateMedia({ colorScheme: scheme });
    await start(page, `Focus slider focused ${scheme}`);
    await writingTab(page);
    const row = page.locator('[data-setting="focus.dim"]');
    await row.scrollIntoViewIfNeeded();
    const slider = page.getByRole("tabpanel").getByLabel("Dimmed text opacity");
    await slider.focus();
    await page.keyboard.press("ArrowRight");
    await expect(slider).toHaveValue("0.4");
    await page.screenshot({ path: `${process.env.MY_SHOTS}/focus-dim-slider-focused-${scheme}.png` });
  });
}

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

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`text-field focus screenshots ${size.width}x${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });

      await seedLibraryWithTextColumn(page);
      await page.getByRole("button", { name: "Search projects", exact: true }).click();
      await tabTo(page, page.getByRole("searchbox", { name: "Filter projects by title" }));
      await page.screenshot({ path: testInfo.outputPath(`focus-search-${size.width}x${size.height}-${scheme}.png`) });

      await tabTo(page, page.getByRole("textbox", { name: "Notes for Focus draft" }));
      await page.screenshot({ path: testInfo.outputPath(`focus-property-${size.width}x${size.height}-${scheme}.png`) });

      await start(page, `Focus shots ${size.width} ${scheme}`);
      const fileInput = page.locator('.format-bar input[type="file"][accept*="image"]');
      await fileInput.setInputFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG_1X1 });
      const altInput = page.getByRole("textbox", { name: "Image alternative text" });
      await expect(altInput).toBeVisible();
      await tabTo(page, altInput);
      await page.screenshot({ path: testInfo.outputPath(`focus-alt-${size.width}x${size.height}-${scheme}.png`) });
      await page.getByRole("button", { name: "Cancel", exact: true }).click();

      await page.getByRole("textbox", { name: "Writing editor" }).click();
      await page.keyboard.press("ControlOrMeta+f");
      const findInput = page.getByRole("textbox", { name: "Find", exact: true });
      await expect(findInput).toBeVisible();
      await tabTo(page, findInput);
      await page.screenshot({ path: testInfo.outputPath(`focus-find-${size.width}x${size.height}-${scheme}.png`) });
    });
  }
}
