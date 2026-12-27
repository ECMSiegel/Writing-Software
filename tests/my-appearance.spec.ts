import { expect, test, type Page } from "@playwright/test";
import { create, para, seedBlocks } from "./pages-helpers";
import { closeSettings, openSettingsGroup, seedSettings, showTuckedSidebar } from "./helpers/settings";
import { contrastRatio } from "./helpers/contrast";

test("appearance controls override the selected look and restore its defaults", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await create(page, "MY17 appearance controls");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();

  const root = page.locator("html");
  const token = (name: string) => root.evaluate((el, key) => getComputedStyle(el).getPropertyValue(key).trim(), name);
  const defaultPaper = await token("--paper");
  const defaultSurface = await token("--surface");
  const pick = async (label: string, option: string) => {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(page.getByRole("listbox", { name: label })).toBeHidden();
    await expect(page.locator('.popover[data-state="closing"]')).toHaveCount(0);
  };
  await pick("Accent colour", "System");
  await expect.poll(() => token("--accent-plain")).toBe("AccentColor");
  await pick("Accent colour", "Custom");
  await page.locator('[data-setting="accent"] input[type="color"]').fill("#123456");
  await expect.poll(() => token("--accent-plain")).toBe("#123456");

  await pick("Page colour", "Custom");
  await page.locator('[data-setting="page.colour"] input[type="color"]').fill("#eeddcc");
  await expect.poll(() => token("--page")).toBe("#eeddcc");
  await expect.poll(() => token("--page-scheme")).toBe("light");
  await expect.poll(() => root.evaluate((el) => el.style.colorScheme)).toBe("");
  await pick("Desk colour", "Custom");
  await page.locator('[data-setting="desk.colour"] input[type="color"]').fill("#112233");
  await expect.poll(() => token("--desk")).toBe("#112233");

  await page.locator('[data-setting="page.whiteInDark"] input[type="checkbox"]').check();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => token("--page")).toBe("#ffffff");
  await expect.poll(() => token("--page-scheme")).toBe("light");
  await expect.poll(() => root.evaluate((el) => el.style.colorScheme)).toBe("");

  await pick("Interface density", "Roomy");
  await expect.poll(() => token("--density")).toBe("1.1");
  await pick("Interface text size", "Largest");
  await expect.poll(() => token("--type-scale")).toBe("1.2");

  await pick("Interface text size", "Default");
  await expect(page.locator('[data-setting="page.colour"]')).toHaveCSS("opacity", "1");
  await expect(page.locator(".popover")).toHaveCount(0);
  await pick("Interface density", "Compact");
  await page.emulateMedia({ colorScheme: "light" });
  await pick("Interface density", "Roomy");

  await pick("Accent colour", "Default");
  await page.locator('[data-setting="page.whiteInDark"] input[type="checkbox"]').uncheck();
  await pick("Page colour", "Default");
  await pick("Desk colour", "Default");
  await expect.poll(() => token("--accent-plain")).toBe("#0069d9");
  await expect.poll(() => token("--page")).toBe(defaultPaper);
  await expect.poll(() => token("--desk")).toBe(defaultSurface);
});

const channels = (hex: string) => ({ r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });
const contrastOf = (a: string, b: string) => contrastRatio(channels(a), channels(b));
const rgbHex = (css: string) => "#" + (css.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");

// A paragraph, a blockquote, a link and a rule: every kind of text a sheet carries.
const sheetBlocks = [
  para("Readable on any page"),
  { type: "blockquote", content: [para("A quoted line stays readable")] },
  { type: "paragraph", content: [{ type: "text", text: "a link", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }] },
  { type: "horizontalRule" },
];
/** Colours on the first sheet: text colours, the rule lines, and the sheet itself, as #rrggbb. */
const sheetColours = async (page: Page) => {
  const surface = page.locator(".writing-surface").first();
  const css = (selector: string, prop: string) =>
    surface.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop).then(rgbHex);
  return {
    paragraph: await css("p", "color"),
    blockquote: await css("blockquote p", "color"),
    link: await css("a", "color"),
    quoteRule: await css("blockquote", "border-left-color"),
    hr: await css("hr", "border-top-color"),
    paper: rgbHex(await page.locator(".page-sheet").first().evaluate((el) => getComputedStyle(el).backgroundColor)),
  };
};
const surfaceToken = (page: Page, name: string) =>
  page.locator(".writing-surface").first().evaluate((el, key) => getComputedStyle(el).getPropertyValue(key).trim(), name);

for (const [name, scheme, settings] of [
  ["a dark page colour in light mode", "light", { "page.colour": "#222222" }],
  ["keep the page white in dark mode", "dark", { "page.whiteInDark": true }],
] as const) {
  test(`page text stays readable: ${name}`, async ({ page }) => {
    await page.addInitScript((map) => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...(map) })), settings);
    await page.emulateMedia({ colorScheme: scheme });
    await create(page, "MY17 page text");
    await page.getByText("Opening", { exact: true }).first().click();
    await seedBlocks(page, sheetBlocks);
    const c = await sheetColours(page);
    for (const kind of ["paragraph", "blockquote", "link"] as const)
      expect.soft(contrastOf(c[kind], c.paper), `${kind} ${c[kind]} on page ${c.paper}`).toBeGreaterThanOrEqual(4.5);
    // Rule lines are not text: 3:1 (WCAG 1.4.11, non-text contrast).
    for (const kind of ["quoteRule", "hr"] as const)
      expect.soft(contrastOf(c[kind], c.paper), `${kind} ${c[kind]} on page ${c.paper}`).toBeGreaterThanOrEqual(3);
    // Inside the sheet the text tokens are the page's own (controls.ts), not the interface's.
    const pageText = await page.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--page-text").trim());
    expect.soft(await surfaceToken(page, "--text")).toBe(pageText);
    // The interface outside the sheet keeps its own scheme.
    await expect.poll(() => page.locator("html").evaluate((el) => el.style.colorScheme)).toBe("");
  });
}

// At defaults the sheet keeps exactly the interface text colour it had before MY17 (styles.css --text).
for (const [scheme, text] of [["light", "#242428"], ["dark", "#ededf0"]] as const) {
  test(`default page text is unchanged: ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await create(page, "MY17 default text");
    await seedBlocks(page, sheetBlocks);
    const rootText = await page.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--text").trim());
    expect(rootText).toBe(text);
    const c = await sheetColours(page);
    expect(c.paragraph).toBe(text);
    expect(c.blockquote).toBe(text);
    // The re-scoped tokens resolve (no var() cycle) to the interface's own: an invalid --muted would
    // turn the rule lines to currentcolor, an invalid --text would be hidden by inheritance.
    const rootMuted = await page.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--muted").trim());
    expect(await surfaceToken(page, "--text")).toBe(text);
    expect(await surfaceToken(page, "--muted")).toBe(rootMuted);
    expect(c.hr).toBe(rootMuted);
    expect(c.quoteRule).toBe(rootMuted);
  });
}

const groupNamed = (page: Page, title: string) =>
  page.locator(".sidebar-group").filter({ has: page.locator(".group-title", { hasText: title }) }).first();

/** A new project in Color with a header "Notes"; Notes and Manuscript both given the very dark green. */
async function darkGreenHeaders(page: Page, title: string) {
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await closeSettings(page);
  await page.getByRole("button", { name: "Add header", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  // Very dark green: fine on the white paper, far under 4.5:1 on the dark one unless repainted.
  for (const title of ["Notes", "Manuscript"]) {
    await groupNamed(page, title).locator(".group-title").first().click({ button: "right" });
    await page.getByRole("menuitemradio", { name: "Custom colour" }).click();
    const input = page.getByLabel("Choose custom colour");
    await input.evaluate((el) => {
      const element = el as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, "#1a3a1a");
    });
    if (title === "Notes") {
      // A drag in the panel fires `input` only: nothing is saved until the native `change`.
      await input.evaluate((el) => el.dispatchEvent(new Event("input", { bubbles: true })));
      await expect(groupNamed(page, "Notes")).not.toHaveAttribute("data-tint", "#1a3a1a");
    }
    await input.evaluate((el) => el.dispatchEvent(new Event("change", { bubbles: true })));
    if (title === "Notes") await expect(groupNamed(page, "Notes")).toHaveAttribute("data-tint", "#1a3a1a");
    // Manuscript's menu stays open behind the native picker; close it before the next one.
    if (await page.locator(".context-menu").count()) await page.keyboard.press("Escape");
    await expect(page.locator(".context-menu")).toHaveCount(0);
  }
  await expect(page.locator("html")).toHaveAttribute("style", /--tint-manuscript: #1a3a1a/);
}

// Custom header colours are painted at 4.5:1 for the mode showing; a Mac light/dark switch repaints them.
test("custom header colours follow a Mac light/dark switch", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await darkGreenHeaders(page, "MY17 header scheme");
  const html = page.locator("html");
  const tints = async () => ({
    paper: await html.evaluate((el) => getComputedStyle(el).getPropertyValue("--paper").trim()),
    notes: await groupNamed(page, "Notes").evaluate((el) => getComputedStyle(el).getPropertyValue("--tint").trim()),
    manuscript: await html.evaluate((el) => getComputedStyle(el).getPropertyValue("--tint-manuscript").trim()),
  });
  const readable = async () => {
    const t = await tints();
    return Math.min(contrastOf(t.notes, t.paper), contrastOf(t.manuscript, t.paper));
  };
  await expect.poll(readable).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(async () => (await tints()).paper).toBe("#202023");
  await expect.poll(readable, { timeout: 3000 }).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(async () => (await tints()).paper).toBe("#ffffff");
  await expect.poll(readable, { timeout: 3000 }).toBeGreaterThanOrEqual(4.5);
});

test("a header's own colour is painted for what shows: the Settings switch, the shortcut, a change of Look, the Mac", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.looks", JSON.stringify([{ id: "ink", name: "Ink", base: "dark", tokens: { "--paper": "#101014" } }]));
  });
  await darkGreenHeaders(page, "MY17 header paint");
  const painted = () => Promise.all([
    groupNamed(page, "Notes").evaluate((el) => getComputedStyle(el).getPropertyValue("--tint").trim()),
    page.locator("html").evaluate((el) => getComputedStyle(el).getPropertyValue("--tint-manuscript").trim()),
  ]);
  // Light shows the green as chosen; dark needs it lightened until it reads on the dark paper.
  const forLight = (after: string) => expect.poll(painted, { message: after, timeout: 3000 }).toEqual(["#1a3a1a", "#1a3a1a"]);
  const forDark = (after: string) => expect.poll(async () => Math.min(...(await painted()).map((tint) => contrastOf(tint, "#202023"))), { message: after, timeout: 3000 }).toBeGreaterThanOrEqual(4.5);
  const appearanceTab = async () => {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  };
  const theme = (name: string) => page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name, exact: true }).click();
  const look = async (name: string) => {
    await page.getByRole("button", { name: "Look", exact: true }).click();
    await page.getByRole("option", { name, exact: true }).click();
    await expect(page.getByRole("listbox", { name: "Look" })).toBeHidden();
  };

  await forLight("as chosen");
  await appearanceTab();
  await theme("Dark");
  await forDark("Settings: Dark");
  await theme("Light");
  await forLight("Settings: Light");
  await closeSettings(page);
  await page.keyboard.press("Meta+Shift+L");
  await forDark("shortcut to dark");
  await page.keyboard.press("Meta+Shift+L");
  await forLight("shortcut to light");
  await page.keyboard.press("Meta+Shift+L");
  await forDark("shortcut to dark again");

  await appearanceTab();
  await look("Paper");
  await forLight("to Paper, always light");
  await look("Default");
  await forDark("back from Paper");
  await theme("Light");
  await look("Ink");
  await forDark("to a look that is always dark");
  await look("Default");
  await forLight("back from it");

  await theme("System");
  await look("Paper");
  await page.emulateMedia({ colorScheme: "dark" });
  await forLight("the Mac goes dark under Paper");
  await look("Default");
  await forDark("Default with the Mac dark");
  await page.emulateMedia({ colorScheme: "light" });
  await forLight("the Mac goes light");

  // A restart with a Look that says otherwise than the Theme choice.
  await theme("Dark");
  await look("Paper");
  await closeSettings(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.reload();
  await page.locator(".project-row").filter({ hasText: "MY17 header paint" }).getByRole("button").first().click();
  await forLight("after a restart, Paper over Theme Dark");
});

// The Mac hangs its colour panel on the input itself, and shows none while the input is outside the window.
test("a Custom colour's input lies over its square, however far Settings is scrolled", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await seedSettings(page, { accent: "#17439b", "desk.colour": "#e0e0e0", "caret.colour": "#000000" });
  await page.goto("/");
  await openSettingsGroup(page, "Appearance", "Page and accent colours");
  await openSettingsGroup(page, "Appearance", "Caret and selection");
  for (const id of ["accent", "desk.colour", "caret.colour"]) {
    const square = page.locator(`[data-setting="${id}"] .context-menu-swatch`);
    await square.scrollIntoViewIfNeeded();
    const input = page.locator(`[data-setting="${id}"] input[type="color"]`);
    expect(await input.boundingBox(), id).toEqual(await square.boundingBox());
    await expect(input).toHaveCSS("clip", "auto");
    await square.click({ trial: true });
  }
});

// The Mac's colour wheel says `change` at every colour it passes, and closes when its input is taken away.
test("a Custom colour keeps its input while colours are picked", async ({ page }) => {
  await seedSettings(page, { accent: "#17439b" });
  await page.goto("/");
  const group = await openSettingsGroup(page, "Appearance", "Page and accent colours");
  const input = group.locator('[data-setting="accent"] input[type="color"]');
  const first = await input.elementHandle();
  for (const [colour, shown] of [["#ff8000", "rgb(255, 128, 0)"], ["#008040", "rgb(0, 128, 64)"]] as const) {
    await first!.evaluate((el, value) => { (el as HTMLInputElement).value = value; el.dispatchEvent(new Event("change", { bubbles: true })); }, colour);
    await expect(group.locator('[data-setting="accent"] .swatch-chip')).toHaveCSS("background-color", shown);
    expect(await first!.evaluate((el) => el.isConnected), colour).toBe(true);
  }
  await expect(input).toHaveValue("#008040");
});

test("a header's Custom colour has its input over the square that was clicked, docked and as an overlay", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Header colour well");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await closeSettings(page);
  for (const width of [1440, 850]) {
    await page.setViewportSize({ width, height: 900 });
    await showTuckedSidebar(page);
    await groupNamed(page, "Manuscript").locator(".group-title").first().click({ button: "right" });
    const square = page.getByRole("menuitemradio", { name: "Custom colour" });
    await square.hover();
    const at = await square.boundingBox();
    await square.click();
    expect(await page.getByLabel("Choose custom colour").boundingBox(), `${width} wide`).toEqual(at);
    await expect(page.locator(".context-menu")).toHaveCount(0);
  }
});
