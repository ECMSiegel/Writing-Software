import { expect, test, type Page } from "@playwright/test";
import { create, para, seedBlocks } from "./pages-helpers";
import { closeSettings } from "./helpers/settings";

test("appearance controls override the selected look and restore its defaults", async ({ page }, testInfo) => {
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

  const evidence = "MY17-shots";
  await pick("Interface text size", "Default");
  await expect(page.locator('[data-setting="page.colour"]')).toHaveCSS("opacity", "1");
  await expect(page.locator(".popover")).toHaveCount(0);
  const shot = async (name: string) => {
    if (process.env.MY_SHOTS) await page.screenshot({ path: testInfo.outputPath(`${evidence}/${name}.png`), fullPage: true });
  };
  await shot("roomy-dark");
  await pick("Interface density", "Compact");
  await shot("compact-dark");
  await page.emulateMedia({ colorScheme: "light" });
  await shot("compact-light");
  await pick("Interface density", "Roomy");
  await shot("roomy-light");

  await pick("Accent colour", "Default");
  await page.locator('[data-setting="page.whiteInDark"] input[type="checkbox"]').uncheck();
  await pick("Page colour", "Default");
  await pick("Desk colour", "Default");
  await expect.poll(() => token("--accent-plain")).toBe("#0069d9");
  await expect.poll(() => token("--page")).toBe(defaultPaper);
  await expect.poll(() => token("--desk")).toBe(defaultSurface);
});

test("a custom header colour can be chosen from its accessible swatch row", async ({ page }) => {
  await create(page, "MY17 custom header");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await closeSettings(page);

  await page.getByRole("button", { name: "Add header", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const group = page.locator(".sidebar-group").filter({ has: page.locator(".group-title", { hasText: "Notes" }) }).first();
  await group.locator(".group-title").click({ button: "right" });
  const custom = page.getByRole("menuitemradio", { name: "Custom colour" });
  await custom.focus();
  await page.keyboard.press("Enter");
  const input = page.getByLabel("Choose custom colour");
  await input.evaluate((el) => {
    const element = el as HTMLInputElement;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(element, "#12ab34");
    // A drag in the panel fires `input` only: nothing is saved until the native `change`.
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(group).not.toHaveAttribute("data-tint", "#12ab34");
  await input.evaluate((el) => el.dispatchEvent(new Event("change", { bubbles: true })));
  await expect(group).toHaveAttribute("data-tint", "#12ab34");
  // The stored hex stays; what is painted keeps 4.5:1 against the paper.
  await expect.poll(async () =>
    contrastOf(await group.evaluate((el) => getComputedStyle(el).getPropertyValue("--tint").trim()), "#ffffff"))
    .toBeGreaterThanOrEqual(4.5);
});

const contrastOf = (a: string, b: string) => {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const x = parseInt(hex.slice(i, i + 2), 16) / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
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
  test(`page text stays readable: ${name}`, async ({ page }, testInfo) => {
    await page.addInitScript((map) => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...(map) })), settings);
    await page.emulateMedia({ colorScheme: scheme });
    await create(page, "MY17 page text");
    await page.getByText("Opening", { exact: true }).first().click();
    const surface = page.locator(".writing-surface").first();
    // The empty-paragraph placeholder is drawn in the muted colour: it must stay readable too.
    const empty = surface.locator("p.is-editor-empty").first();
    await expect(empty).toHaveCount(1);
    const placeholder = rgbHex(await empty.evaluate((el) => getComputedStyle(el, "::before").color));
    const sheetPaper = rgbHex(await page.locator(".page-sheet").first().evaluate((el) => getComputedStyle(el).backgroundColor));
    expect.soft(contrastOf(placeholder, sheetPaper), `placeholder ${placeholder} on page ${sheetPaper}`).toBeGreaterThanOrEqual(4.5);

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
    if (process.env.MY_SHOTS) {
      await page.screenshot({ path: testInfo.outputPath(`MY17-shots/page-${scheme}-${Object.keys(settings)[0]}.png`) });
    }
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

// Custom header colours are painted at 4.5:1 for the mode showing; a Mac light/dark switch repaints them.
test("custom header colours follow a Mac light/dark switch", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await create(page, "MY17 header scheme");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByRole("button", { name: "Color", exact: true }).click();
  await closeSettings(page);
  await page.getByRole("button", { name: "Add header", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const groupNamed = (title: string) =>
    page.locator(".sidebar-group").filter({ has: page.locator(".group-title", { hasText: title }) }).first();
  // Very dark green: fine on the white paper, far under 4.5:1 on the dark one unless repainted.
  for (const title of ["Notes", "Manuscript"]) {
    await groupNamed(title).locator(".group-title").first().click({ button: "right" });
    await page.getByRole("menuitemradio", { name: "Custom colour" }).focus();
    await page.keyboard.press("Enter");
    await page.getByLabel("Choose custom colour").evaluate((el) => {
      const element = el as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, "#1a3a1a");
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // Manuscript's menu stays open behind the native picker; close it before the next one.
    if (await page.locator(".context-menu").count()) await page.keyboard.press("Escape");
    await expect(page.locator(".context-menu")).toHaveCount(0);
  }
  const html = page.locator("html");
  const tints = async () => ({
    paper: await html.evaluate((el) => getComputedStyle(el).getPropertyValue("--paper").trim()),
    notes: await groupNamed("Notes").evaluate((el) => getComputedStyle(el).getPropertyValue("--tint").trim()),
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
