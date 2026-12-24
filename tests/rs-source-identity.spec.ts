import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { backTabKey } from "./helpers/tab";

// RS-12 (RS-D20): while the open source's own row has scrolled out above the Research body, the panel's title becomes a
// button naming that source ("Go to source: <summary>") that scrolls back to the row; otherwise it reads "Research".
// Close and the tabs never move; the name is cut with an ellipsis and shown whole by the shared tip; nothing is saved.
test.use({ viewport: { width: 1440, height: 900 } });

const FUTURA = 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif';
const LONG_TITLE = "Tidal Signals and Sediment Records Along the North Atlantic Coastlines"; // 70 characters
const panelOf = (page: Page) => page.locator(".research-panel");
const header = (page: Page) => page.locator(".research-aside > header");
const identity = (page: Page) => header(page).getByRole("button", { name: /^Go to source: / });
const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });
const row = (page: Page, n: number) => panelOf(page).locator(".source-item").nth(n - 1);

/** A project with a typed paragraph, 30 sources (the 12th a journal with a long title) and the 12th open, cited twice. */
async function setUp(page: Page, title: string) {
  await page.goto("/");
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here. More evidence.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  const items = Array.from({ length: 30 }, (_, i) => i === 11
    ? { id: "s12", type: "article-journal", title: LONG_TITLE, author: [{ family: "Okafor", given: "Ada" }], "container-title": "Coastal Review", issued: { "date-parts": [[2012]] } }
    : { id: `s${i + 1}`, type: "book", title: `Source number ${i + 1}`, author: [{ family: `Author${i + 1}`, given: "A." }], publisher: "Press", issued: { "date-parts": [[2000 + i]] } });
  await panelOf(page).getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "thirty.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(panelOf(page).locator(".source-item")).toHaveCount(30);
  await row(page, 12).locator("> .source-toggle").click();
  await expect(row(page, 12).locator("> .source-toggle")).toHaveAttribute("aria-expanded", "true");
  for (let i = 0; i < 2; i++) {
    await editor.click();
    await page.keyboard.press("End");
    await panelOf(page).getByRole("button", { name: "Cite here", exact: true }).click();
  }
  await expect(row(page, 12)).toContainText("2 footnotes");
}

/** Scroll the body so the n-th row's toggle sits `past` px above the body's top. */
const scrollPast = (page: Page, n: number, past = 40) =>
  page.evaluate(({ n, past }) => {
    const body = document.querySelector<HTMLElement>(".research-body")!;
    const toggle = document.querySelectorAll(".research-panel .source-item")[n - 1].querySelector(":scope > .source-toggle")!;
    body.scrollTop += toggle.getBoundingClientRect().bottom - body.getBoundingClientRect().top + past;
  }, { n, past });

/** The header's and the fixed controls' boxes. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const top = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().top * 100) / 100 : null);
    const head = document.querySelector(".research-aside > header")!.getBoundingClientRect();
    return {
      headHeight: head.height,
      close: top(document.querySelector('[aria-label="Close research"]')),
      tabs: [...document.querySelectorAll(".research-tabs button")].map(top),
    };
  });

const saved = (page: Page) =>
  page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith("folio.") || k.startsWith("personal-word.")).sort().map((k) => [k, localStorage.getItem(k)])));
/** The saved entries once the setup's own saves have finished (two reads 500 ms apart agree). */
async function settled(page: Page) {
  let last = "";
  await expect.poll(async () => { const now = await saved(page); const same = now === last; last = now; return same; }, { intervals: [500] }).toBe(true);
  return last;
}
const editorSelection = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor", exact: true }).evaluate((el: any) => `${el.editor.view.state.selection.anchor}-${el.editor.view.state.selection.head}`);

const sameLayout = (a: Awaited<ReturnType<typeof layout>>, b: Awaited<ReturnType<typeof layout>>, what: string) => {
  expect.soft(Math.abs(a.headHeight - b.headHeight), `${what}: header height`).toBeLessThanOrEqual(1);
  expect.soft(Math.abs(a.close! - b.close!), `${what}: Close research top`).toBeLessThanOrEqual(1);
  a.tabs.forEach((t, i) => expect.soft(Math.abs(t! - b.tabs[i]!), `${what}: tab ${i} top`).toBeLessThanOrEqual(1));
};

test("the open source's name replaces the title while its row is scrolled away, and leads back to it", async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page, "RS-12 identity");
  const summary = (await row(page, 12).getAttribute("data-research-title"))!;
  const before = await settled(page);
  const selection = await editorSelection(page);

  // (a) Row in view: "Research", no identifier.
  await row(page, 12).locator("> .source-toggle").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(header(page).locator(".panel-title")).toHaveText("Research");
  await expect(identity(page)).toHaveCount(0);
  const base = await layout(page);
  // Row scrolled out above: the identifier names the source.
  await scrollPast(page, 12);
  await expect(identity(page)).toHaveAccessibleName(`Go to source: ${summary}`);
  await expect(identity(page)).toHaveText(summary);
  sameLayout(base, await layout(page), "identifier shown");
  // Hover and keyboard focus give the shared emphasis.
  const shadow = () => identity(page).evaluate((el) => getComputedStyle(el).textShadow);
  await identity(page).hover();
  await expect.poll(shadow, { message: "hover emphasis" }).not.toBe("none");
  await page.mouse.move(5, 5);
  await expect.poll(shadow).toBe("none");
  await page.getByRole("button", { name: "Close research" }).focus();
  await page.keyboard.press(backTabKey(page));
  await expect(identity(page)).toBeFocused();
  await expect.poll(shadow, { message: "focus emphasis" }).not.toBe("none");
  await page.keyboard.press("Escape");

  // (c) Return journey.
  await row(page, 12).locator("> .source-toggle").evaluate((el) => el.scrollIntoView({ block: "center" }));
  await expect(header(page).locator(".panel-title")).toHaveText("Research");
  await expect(identity(page)).toHaveCount(0);
  sameLayout(base, await layout(page), "scrolled back");
  await scrollPast(page, 12);
  await expect(identity(page)).toBeVisible();
  await tab(page, "Notes").click();
  await expect(header(page).locator(".panel-title")).toHaveText("Research");
  await expect(identity(page)).toHaveCount(0);
  await tab(page, "Sources").click();
  await expect(row(page, 12).locator("> .source-toggle")).toHaveAttribute("aria-expanded", "true");
  await scrollPast(page, 12);
  await expect(identity(page)).toHaveText(summary);
  // Another source opened: the identifier follows it.
  await row(page, 13).locator("> .source-toggle").click();
  await expect(row(page, 13).locator("> .source-toggle")).toHaveAttribute("aria-expanded", "true");
  const other = (await row(page, 13).getAttribute("data-research-title"))!;
  await scrollPast(page, 13);
  await expect(identity(page)).toHaveText(other);
  // A click on it brings the row back and gives its toggle focus; closing that source reads "Research".
  await identity(page).click();
  await expect(row(page, 13).locator("> .source-toggle")).toBeFocused();
  await expect(identity(page)).toHaveCount(0);
  const toggleTop = await row(page, 13).locator("> .source-toggle").evaluate((el) => el.getBoundingClientRect().top - document.querySelector(".research-body")!.getBoundingClientRect().top);
  expect(toggleTop, "the row is in the body's view").toBeGreaterThanOrEqual(-0.5);
  await page.keyboard.press("Enter");
  await expect(row(page, 13).locator("> .source-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(header(page).locator(".panel-title")).toHaveText("Research");
  await expect(identity(page)).toHaveCount(0);
  sameLayout(base, await layout(page), "source closed");

  // (d) Nothing saved; the editor's selection unchanged.
  expect(await saved(page)).toBe(before);
  expect(await editorSelection(page)).toBe(selection);
});

for (const [fontName, stack] of [["System", null], ["Futura", FUTURA]] as const) {
  test(`at a 260 px panel the name is cut with an ellipsis and the tip shows it whole (${fontName})`, async ({ page }) => {
    await page.addInitScript(({ s }) => {
      localStorage.setItem("personal-word.asidePanelWidth", "260");
      if (s) { localStorage.setItem("personal-word.migrated.systemFont", "1"); localStorage.setItem("folio.workspace.interfaceFont", s); }
    }, { s: stack });
    await setUp(page, `RS-12 narrow ${fontName}`);
    await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");
    const summary = (await row(page, 12).getAttribute("data-research-title"))!;
    await scrollPast(page, 12);
    await expect(identity(page)).toBeVisible();
    // Cut at its end with an ellipsis: the text starts at the button's left edge (a centred flex button would cut both ends).
    const cut = await identity(page).evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return { cut: el.scrollWidth > el.clientWidth, overflow: getComputedStyle(el).textOverflow, startsAtLeft: range.getBoundingClientRect().left >= el.getBoundingClientRect().left - 0.5 };
    });
    expect(cut).toEqual({ cut: true, overflow: "ellipsis", startsAtLeft: true });
    const tip = page.getByRole("tooltip").filter({ hasText: summary });
    const insideWindow = async () => {
      const box = (await tip.boundingBox())!;
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= 1440 && box.y + box.height <= 900;
    };
    // Pointer rest: the tip after the pause, whole, inside the window.
    await identity(page).hover();
    await page.waitForTimeout(600);
    await expect(tip).toBeVisible();
    expect(await insideWindow(), "tip inside the window").toBe(true);
    await page.mouse.move(5, 5);
    await expect(tip).toHaveCount(0);
    // Keyboard focus: at once.
    await page.getByRole("button", { name: "Close research" }).focus();
    await page.keyboard.press(backTabKey(page));
    await expect(identity(page)).toBeFocused();
    await expect(tip).toBeVisible({ timeout: 300 });
    expect(await insideWindow(), "tip inside the window (focus)").toBe(true);
  });
}

// SHOTS: 2560 x 1415 first (panel 390), then 1440 x 900 at panel 390 and 260; System and Futura, light and dark,
// Plain and Color; Paper, Sepia, Night and High contrast at 260. The open source scrolled so its row is out of view.
// Questions: "Which source is open?" and "Are Close and the tabs still in view?"
const shots: { font: "System" | "Futura"; scheme: "light" | "dark"; look: string }[] = [];
for (const font of ["System", "Futura"] as const) for (const scheme of ["light", "dark"] as const) for (const look of ["Plain", "Color"]) shots.push({ font, scheme, look });
for (const look of ["paper", "sepia", "night", "high-contrast"]) shots.push({ font: "System", scheme: "light", look });
for (const { font, scheme, look } of shots) {
  test(`pictures: ${font}, ${scheme}, ${look}`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(({ s, look }) => {
      localStorage.setItem("personal-word.asidePanelWidth", "390");
      if (s) { localStorage.setItem("personal-word.migrated.systemFont", "1"); localStorage.setItem("folio.workspace.interfaceFont", s); }
      if (look === "Color") localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" }));
      else if (look !== "Plain") localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": look }) }));
    }, { s: font === "Futura" ? FUTURA : null, look });
    const named = look === "Plain" || look === "Color";
    const sizes = named ? [[2560, 1415, 390], [1440, 900, 390], [1440, 900, 260]] as const : [[1440, 900, 260]] as const;
    await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
    await setUp(page, `RS-12 shots ${font} ${scheme} ${look}`);
    for (const [w, h, panel] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      if (panel === 260) await page.locator(".research-aside").evaluate((el) => { (el as HTMLElement).style.width = "260px"; });
      await expect(page.locator(".research-aside")).toHaveCSS("width", `${panel}px`);
      await scrollPast(page, 12);
      await expect(identity(page)).toBeVisible();
      await page.mouse.move(5, 5);
      await page.screenshot({ path: testInfo.outputPath(`identity-${w}x${h}-${panel}-${font}-${scheme}-${look}.png`) });
    }
  });
}
