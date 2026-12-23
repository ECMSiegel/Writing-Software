import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { closeSettings as closeSettingsDialog, openSettings } from "./helpers/settings";

// MY56: caret colour and blink, selection colour and the current-line tint are app settings (Appearance tab,
// group "Caret and selection"). Defaults leave the page as it was.
test.use({ viewport: { width: 1440, height: 900 } });

async function start(page: Page, title: string) {
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First paragraph.");
  await editor.press("Enter");
  await editor.pressSequentially("Second paragraph here.");
  await page.waitForTimeout(250);
  return editor;
}

// HS-10: the page variables are set inline on the scroll area (the viewport's parent) since 0.7.0.
const viewportStyle = (page: Page, name: string) =>
  page.locator(".writer-scroll").first().evaluate((el, n) => (el as HTMLElement).style.getPropertyValue(n), name);

test("defaults add no caret or selection colour and no tint", async ({ page }) => {
  const editor = await start(page, "Surface defaults");
  await expect.poll(() => viewportStyle(page, "--caret-colour")).toBe("");
  await expect.poll(() => viewportStyle(page, "--selection-colour")).toBe("");
  await expect(page.locator(".editor-viewport")).not.toHaveClass(/show-current-line/);
  await expect(page.locator(".editor-viewport")).not.toHaveClass(/caret-steady/);
  await editor.click();
  await expect(editor.locator(".current-line")).toHaveCount(1);
  await expect(editor.locator(".current-line")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});

test("caret colour, selection colour, current line and blink follow their settings", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "folio.workspace.settings",
      JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "caret.colour": "#ff0000", "selection.colour": "#00ff00", currentLine: true, "caret.blink": false }) }),
    );
  });
  const editor = await start(page, "Surface set");
  await editor.click();
  await expect.poll(() => viewportStyle(page, "--caret-colour")).toBe("#ff0000");
  await expect.poll(() => viewportStyle(page, "--selection-colour")).toBe("#00ff00");
  await expect(editor).toHaveCSS("caret-color", "rgb(255, 0, 0)");
  await expect(page.locator(".editor-viewport")).toHaveClass(/show-current-line/);
  await expect(editor.locator(".current-line")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".editor-viewport")).toHaveClass(/caret-steady/);
});

// Settings > tab name, then the choice in the named dropdown (or the tick box / colour row by label).
async function openSettingsTab(page: Page, tab: string) {
  if (await page.getByRole("dialog", { name: "Settings" }).count()) await page.getByRole("tab", { name: tab, exact: true }).click();
  else await openSettings(page, tab);
  return page;
}

// Escape only closes a picker; the X closes Settings.
async function closeSettings(page: Page) {
  await page.keyboard.press("Escape");
  if (await page.getByRole("dialog", { name: "Settings" }).count()) await closeSettingsDialog(page);
  await expect(page.locator(".editor-viewport")).toBeVisible();
}
async function pickParagraphLook(page: Page, option: string) {
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Paragraph look" }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await closeSettings(page);
}

// A serif on-screen typeface too, so the document font is not the interface font (a new project's is).
async function pickLineLength(page: Page, option: string) {
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Line length", exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
  await dialog.getByRole("button", { name: "On-screen typeface", exact: true }).click();
  await page.getByRole("option", { name: "Serif (Times New Roman)" }).click();
  await closeSettings(page);
}

// The top ruler switch (in Page setup when the toolbar has no room), as tests/of3-rulers.spec.ts does it.
async function setRuler(page: Page, on: boolean) {
  const toggle = page.getByRole("button", { name: "Ruler", exact: true });
  let opened = false;
  if (!(await toggle.isVisible())) {
    await page.getByRole("button", { name: "Page setup", exact: true }).click();
    opened = true;
  }
  if ((await toggle.getAttribute("aria-pressed")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", String(on));
  if (opened) await page.keyboard.press("Escape");
}

const storedPageLayout = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).pageLayout as unknown;
  });

// MY56 owner answer 41: the line length choice sets the continuous column's width in characters.
test("line length sets the continuous column width, and the paper follows it", async ({ page }) => {
  const editor = await start(page, "Surface line length");
  await setPageView(page, false);
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Line length", exact: true }).click();
  await page.getByRole("option", { name: "50 characters", exact: true }).click();
  await closeSettings(page);
  await expect.poll(() => viewportStyle(page, "--line-paper-width")).not.toBe("");
  const width = await page.locator(".editor-paper").evaluate((paper) => {
    const probe = document.createElement("div");
    const surface = paper.querySelector(".writing-surface") as HTMLElement;
    const cs = getComputedStyle(surface);
    probe.style.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    probe.style.width = "50ch";
    probe.style.position = "absolute";
    probe.textContent = "";
    paper.appendChild(probe);
    const ch = probe.getBoundingClientRect().width;
    probe.remove();
    const pcs = getComputedStyle(paper);
    return { paper: paper.getBoundingClientRect().width, expected: ch + parseFloat(pcs.paddingLeft) + parseFloat(pcs.paddingRight) };
  });
  expect(Math.abs(width.paper - width.expected)).toBeLessThan(2);
});

test("line length 110 widens the continuous column past the page width", async ({ page }) => {
  await start(page, "Surface line wide");
  await setPageView(page, false);
  const before = await page.locator(".editor-paper").evaluate((el) => el.getBoundingClientRect().width);
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Line length", exact: true }).click();
  await page.getByRole("option", { name: "110 characters", exact: true }).click();
  await closeSettings(page);
  await expect.poll(() => page.locator(".editor-paper").evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(before);
});

// MY56 review: a project with no pageLayout (the Settings pick must still store the value).
test("line length pick stores a value on a project with no page layout", async ({ page }) => {
  await start(page, "Surface no layout");
  // A new project has a page layout: take it out of the stored project and reopen it.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    delete project.pageLayout;
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await storedPageLayout(page)).toBeUndefined();
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Line length", exact: true }).click();
  await page.getByRole("option", { name: "50 characters", exact: true }).click();
  await closeSettings(page);
  await expect.poll(() => viewportStyle(page, "--line-paper-width")).not.toBe("");
  await expect.poll(async () => ((await storedPageLayout(page)) as { lineLength?: number } | undefined)?.lineLength).toBe(50);
});

test("paragraph look 'Space between paragraphs' spaces paragraphs by one font size and leaves list items alone", async ({ page }) => {
  const editor = await start(page, "Surface space look");
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("button", { name: "Paragraph look" }).click();
  await page.getByRole("option", { name: "Space between paragraphs", exact: true }).click();
  await closeSettings(page);
  const p = editor.locator("p").first();
  await expect.poll(() => p.evaluate((el) => {
    const cs = getComputedStyle(el);
    return parseFloat(cs.marginBottom) - parseFloat(cs.fontSize);
  })).toBeCloseTo(0, 1);
  await expect(p).toHaveCSS("margin-top", "0px");
  // A list item's paragraph keeps margin 0 under the look.
  await editor.evaluate((el) => {
    const ed = (el as HTMLElement & { editor: { state: { doc: { content: { size: number } } }; commands: { insertContentAt(at: number, html: string): boolean } } }).editor;
    ed.commands.insertContentAt(ed.state.doc.content.size, "<ul><li><p>A list item</p></li></ul>");
  });
  const item = editor.locator("li p").first();
  await expect(item).toHaveText("A list item");
  await expect(item).toHaveCSS("margin-bottom", "0px");
  await expect(item).toHaveCSS("margin-top", "0px");
});

test("paragraph look 'First-line indent' indents body paragraphs by half an inch", async ({ page }) => {
  const editor = await start(page, "Surface indent look");
  const p = editor.locator("p").first();
  await pickParagraphLook(page, "Space between paragraphs");
  await expect(p).toHaveCSS("text-indent", "0px");
  await pickParagraphLook(page, "First-line indent");
  await expect(p).toHaveCSS("text-indent", "48px");
});

test("a paragraph's own space after and first-line indent win over the paragraph look", async ({ page }) => {
  const editor = await start(page, "Surface own attrs");
  await pickParagraphLook(page, "Space between paragraphs");
  await editor.evaluate((el) => {
    const ed = (el as HTMLElement & { editor: { commands: { setTextSelection(at: number): boolean; updateAttributes(type: string, attrs: object): boolean } } }).editor;
    ed.commands.setTextSelection(2);
    ed.commands.updateAttributes("paragraph", { spaceAfter: "24pt", firstLineIndent: "0.5in" });
  });
  const own = editor.locator("p").first();
  const plain = editor.locator("p").nth(1);
  await expect(own).toHaveCSS("margin-bottom", "32px");
  await expect(own).toHaveCSS("text-indent", "48px");
  // Its neighbour still takes the look.
  await expect(plain).toHaveCSS("text-indent", "0px");
  expect(await plain.evaluate((el) => parseFloat(getComputedStyle(el).marginBottom) - parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(0, 1);
});

// Opus review 2: with a line length the ruler's numbers stay interface text, and its ticks run its whole width.
test("with line length 110 the ruler numbers use the interface font and the ticks reach the ruler's right end", async ({ page }) => {
  await start(page, "Surface ruler");
  await setPageView(page, false);
  await setRuler(page, true);
  await pickLineLength(page, "110 characters");
  await expect.poll(() => viewportStyle(page, "--line-paper-width")).not.toBe("");
  const m = await page.locator(".document-ruler").evaluate((ruler) => {
    const probe = document.createElement("div");
    probe.style.fontFamily = "var(--ui-font)";
    document.body.appendChild(probe);
    const uiFont = getComputedStyle(probe).fontFamily;
    probe.remove();
    const box = ruler.getBoundingClientRect();
    const lefts = Array.from(ruler.querySelectorAll(".ruler-tick"))
      .map((t) => t.getBoundingClientRect().left)
      .filter((x) => x <= box.right);
    return {
      uiFont,
      tickFont: getComputedStyle(ruler.querySelector(".ruler-tick.is-inch")!).fontFamily,
      documentFont: getComputedStyle(document.querySelector(".writing-surface")!).fontFamily,
      width: box.width,
      gap: box.right - Math.max(...lefts),
    };
  });
  // Only meaningful while the document font is not the interface font.
  expect(m.documentFont).not.toBe(m.uiFont);
  expect(m.tickFont).toBe(m.uiFont);
  expect(m.width).toBeGreaterThan(900);
  expect(m.gap).toBeLessThanOrEqual(12);
});

test("hyphenate words switches on hyphens: auto in the editor", async ({ page }) => {
  const editor = await start(page, "Surface hyphenate");
  const dialog = await openSettingsTab(page, "Writing");
  await dialog.getByRole("checkbox", { name: "Hyphenate words" }).check();
  await closeSettings(page);
  await expect(page.locator(".editor-viewport")).toHaveClass(/hyphenate-on/);
  await expect(editor).toHaveCSS("hyphens", "auto");
});

test("selected text is painted in the selection colour with readable text", async ({ page }) => {
  const editor = await start(page, "Surface selection paint");
  const dialog = await openSettingsTab(page, "Appearance");
  await dialog.getByRole("button", { name: "Selection colour", exact: true }).click();
  await page.getByRole("option", { name: "Custom", exact: true }).click();
  await dialog.getByLabel("Selection colour custom colour value").evaluate((el) => {
    (el as HTMLInputElement).value = "#222222";
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await closeSettings(page);
  await editor.click();
  await page.keyboard.press("Control+a");
  const style = await editor.locator("p").first().evaluate((el) => {
    const cs = getComputedStyle(el, "::selection");
    return { background: cs.backgroundColor, color: cs.color };
  });
  expect(style.background).toBe("rgb(34, 34, 34)");
  expect(style.color).toBe("rgb(255, 255, 255)");
});

test("a colour row at its default says Default; choosing Custom starts from the colour in use, not black", async ({ page }) => {
  await start(page, "Surface swatch");
  const dialog = await openSettingsTab(page, "Appearance");
  for (const name of ["Caret colour", "Selection colour"]) {
    const row = dialog.getByRole("button", { name, exact: true });
    await expect(row).toContainText("Default");
    await row.click();
    await page.getByRole("option", { name: "Custom", exact: true }).click();
    await expect(dialog.getByLabel(`${name} custom colour value`)).not.toHaveValue("#000000");
  }
});

// Ruler shots at line length 50 and 110, continuous view, light and dark (MY_SHOTS).
for (const scheme of ["light", "dark"] as const) {
  for (const length of [50, 110]) {
    test(`ruler at line length ${length}, ${scheme}`, async ({ page }) => {
      test.skip(!process.env.MY_SHOTS, "MY_SHOTS not set");
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, `Surface ruler ${length} ${scheme}`);
      await setPageView(page, false);
      await setRuler(page, true);
      await pickLineLength(page, `${length} characters`);
      await expect.poll(() => viewportStyle(page, "--line-paper-width")).not.toBe("");
      await page.screenshot({ path: `${process.env.MY_SHOTS}/T408-ruler-${length}-${scheme}.png` });
    });
  }
}

// Screenshots for the notes: set MY_SHOTS to a folder to save light and dark pictures of the tint and caret colour.
for (const scheme of ["light", "dark"] as const) {
  test(`writing surface with the settings on, ${scheme}`, async ({ page }) => {
    test.skip(!process.env.MY_SHOTS, "MY_SHOTS not set");
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(() => {
      localStorage.setItem(
        "folio.workspace.settings",
        JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "caret.colour": "#e0457b", "selection.colour": "#ffd54f", currentLine: true }) }),
      );
    });
    const editor = await start(page, `Surface shots ${scheme}`);
    await editor.click();
    await page.screenshot({ path: `${process.env.MY_SHOTS}/T408-${scheme}.png` });
    const dialog = await openSettingsTab(page, "Appearance");
    await dialog.getByRole("button", { name: "Caret colour", exact: true }).waitFor();
    await page.screenshot({ path: `${process.env.MY_SHOTS}/T408-settings-writing-${scheme}.png` });
    await openSettingsTab(page, "Writing");
    await page.getByRole("button", { name: "Line length", exact: true }).waitFor();
    await page.screenshot({ path: `${process.env.MY_SHOTS}/T408-settings-page-${scheme}.png` });
  });
}
