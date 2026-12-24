// H2: a "Contents" row in the sidebar and a Contents page while the text has headings of level 1 or 2.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { openSettings, closeSettings, showTuckedSidebar } from "./helpers/settings";

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

const sidebar = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });
const row = (page: Page) => sidebar(page).getByRole("button", { name: "Contents", exact: true });
const contents = (page: Page) => page.getByRole("region", { name: "Contents", exact: true });
const line = (page: Page, text: string) => contents(page).getByRole("button", { name: text, exact: true });
const lineTexts = (page: Page) => contents(page).getByRole("button").allTextContents();
const editor = (page: Page, name: string | RegExp = "Writing editor") => page.getByRole("textbox", { name, exact: true });
const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? "");

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (level: number, text: string) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const table = (text: string) => ({
  type: "table",
  content: [{ type: "tableRow", content: [{ type: "tableCell", content: [heading(1, text)] }] }],
});
const filler = (n: number) => Array.from({ length: n }, (_, i) => para(`Filler line ${i + 1} of ordinary words.`));

async function create(page: Page, title: string, template = "Blank") {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: new RegExp(`^${template}`) }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** Changes the stored preview project, reloads and waits for the writing. */
async function edit(page: Page, change: (project: any, arg: any) => void, arg?: unknown) {
  await page.evaluate(([source, value]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    new Function("project", "arg", `(${source})(project, arg)`)(project, value);
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.prose-check", "false");
  }, [change.toString(), arg] as const);
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible();
}

const setText = (page: Page, blocks: unknown[], settings: Record<string, unknown> = {}) =>
  edit(page, (project, arg) => {
    const section = project.entries.find((e: any) => e.kind === "section");
    section.content = { type: "doc", content: arg.blocks };
    project.documentSettings = { ...project.documentSettings, ...arg.settings };
  }, { blocks, settings });

async function openContents(page: Page) {
  await showTuckedSidebar(page);
  await expect(row(page)).toBeVisible();
  await row(page).click();
  await expect(contents(page).getByRole("heading", { level: 1, name: "Contents" })).toBeVisible();
}

async function palette(page: Page, command: string) {
  await page.keyboard.press("Meta+Shift+p");
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(dialog).toBeVisible();
  await page.keyboard.type(command);
  return dialog;
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(10_000);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("no row and no command without a heading; a typed heading adds the row", async ({ page }) => {
  await create(page, "Typed");
  await editor(page).click();
  await page.keyboard.type("Body words.");
  await expect(row(page)).toHaveCount(0);
  const none = await palette(page, "Go to Contents");
  await expect(none.getByRole("option", { name: /Go to Contents/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Meta+Alt+1");
  await page.keyboard.type("My heading");
  await expect(row(page)).toBeVisible();
  await expect(row(page)).not.toHaveAttribute("aria-current", "page");
  await openContents(page);
  await expect(row(page)).toHaveAttribute("aria-current", "page");
  expect(await lineTexts(page)).toEqual(["My heading"]);
});

test("the page lists levels 1 and 2 only and no section title; a click selects the heading and shows it", async ({ page }) => {
  await seedSections(page, {
    count: 3,
    blocks: (i) => [
      [heading(1, "First part"), heading(3, "Too deep"), para("Words."), table("In a table"), { type: "heading", attrs: { level: 1 } }, heading(2, "Second part")],
      [para("No headings here.")],
      [...filler(60), heading(2, "Far down"), ...filler(30)],
    ][i],
  });
  await openContents(page);
  expect(await lineTexts(page)).toEqual(["First part", "Second part", "Far down"]);
  // Nothing in the three sections of the sidebar is lit, and the title bar names the page.
  await expect(sidebar(page).locator("[data-open]")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Contents");

  await line(page, "Far down").click();
  await expect(contents(page)).toHaveCount(0);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 3");
  await expect(editor(page)).toBeFocused();
  await expect.poll(() => selected(page)).toBe("Far down");
  await expect(editor(page).getByRole("heading", { name: "Far down" })).toBeInViewport();

  // Back again: a heading in the section that is already the open one.
  await openContents(page);
  await line(page, "Far down").click();
  await expect.poll(() => selected(page)).toBe("Far down");
  await expect(editor(page).getByRole("heading", { name: "Far down" })).toBeInViewport();

  // A later heading of its section, past the ones the page leaves out.
  await openContents(page);
  await line(page, "Second part").click();
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 1");
  await expect.poll(() => selected(page)).toBe("Second part");
});

test("in Scroll through sections a click reaches a section that was not drawn yet", async ({ page }) => {
  await seedSections(page, {
    count: 30,
    scroll: true,
    blocks: (i) => i === 0 ? [heading(1, "Start"), ...filler(12)]
      : i === 27 ? [...filler(10), heading(2, "Near the end"), ...filler(10)]
      : filler(12),
  });
  await expect(editor(page, "Writing editor, Section 28")).toHaveCount(0);
  await openContents(page);
  expect(await lineTexts(page)).toEqual(["Start", "Near the end"]);
  await line(page, "Near the end").click();
  await expect(editor(page, "Writing editor, Section 28")).toBeFocused();
  await expect.poll(() => selected(page)).toBe("Near the end");
  await expect(editor(page, "Writing editor, Section 28").getByRole("heading", { name: "Near the end" })).toBeInViewport();
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 28");
});

test("a hidden row is gone but Go to Contents still opens the page; other hidden rows stay as they are", async ({ page }) => {
  await create(page, "Hidden");
  await setText(page, [heading(1, "One"), para("Words.")]);
  await edit(page, (project) => { project.sidebarHidden = ["contents", "zzz"]; });
  await expect(row(page)).toHaveCount(0);
  await palette(page, "Go to Contents");
  await page.keyboard.press("Enter");
  await expect(contents(page)).toBeVisible();
  await expect(row(page)).toHaveCount(0);

  // Hiding another row in Settings keeps the hidden Contents row and the unknown name.
  const dialog = await openSettings(page, "Appearance");
  const tick = dialog.getByRole("checkbox", { name: "Show Comments" });
  if (!(await tick.isVisible())) await dialog.getByRole("button", { name: "Bottom rows" }).click();
  await tick.uncheck();
  await closeSettings(page);
  await expect.poll(() => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).sidebarHidden;
  })).toEqual(["contents", "zzz", "comments"]);
  await expect(row(page)).toHaveCount(0);
});

test("deleting the last heading while the page is open returns to the manuscript", async ({ page }) => {
  await seedSections(page, { count: 2, blocks: (i) => (i === 0 ? [para("Plain.")] : [heading(1, "Only heading")]) });
  await openContents(page);
  await sidebar(page).getByRole("button", { name: "Section 2", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await expect(contents(page)).toHaveCount(0);
  await expect(row(page)).toHaveCount(0);
  await expect(editor(page)).toBeVisible();
});

test("with a source the page lists Bibliography, after Notes when they print, whatever the Export box says", async ({ page }) => {
  await create(page, "Tail");
  const id = "00000000-0000-4000-9000-000000000001";
  const blocks = [heading(1, "One"), { type: "paragraph", content: [{ type: "text", text: "Cited." }, { type: "footnoteReference", attrs: { id } }] }];
  const tail = async (settings: Record<string, unknown>) => {
    await edit(page, (project, arg) => {
      const section = project.entries.find((e: any) => e.kind === "section");
      section.content = { type: "doc", content: arg.blocks };
      project.documentSettings = { ...project.documentSettings, ...arg.settings };
      project.research = { sources: [{ id: "s1", kind: "book", title: "A book", authors: ["Ann Author"], year: "2001" }], notes: [], footnotes: [{ id: arg.id, text: "A note" }] };
    }, { blocks, settings, id });
    await openContents(page);
    return contents(page).locator(".writing-surface > :not(h1)").allInnerTexts();
  };
  const words = (list: string[]) => list.map((t) => t.trim()).filter(Boolean);
  expect(words(await tail({ bibliography: true, notes: "foot" }))).toEqual(["One", "Bibliography"]);
  expect(words(await tail({ bibliography: false, notes: "end" }))).toEqual(["One", "Notes", "Bibliography"]);
  await expect(contents(page).getByRole("button", { name: "Notes" })).toHaveCount(0);
  await line(page, "Bibliography").click();
  await expect(page.getByRole("region", { name: "Bibliography", exact: true })).toBeVisible();
});

/** What a text control of the sidebar looks like. */
const look = (item: Locator) => item.evaluate((el) => {
  const style = getComputedStyle(el);
  return { color: style.color, weight: style.fontWeight, size: style.fontSize, fill: style.backgroundColor };
});
const atEveryState = async (page: Page, item: Locator) => {
  await page.mouse.move(1000, 600);
  const rest = await look(item);
  await item.hover();
  await page.waitForTimeout(300);
  const hover = await look(item);
  await page.mouse.down();
  await page.waitForTimeout(300);
  const press = await look(item);
  // Let go elsewhere, so nothing opens.
  await page.mouse.move(1000, 600);
  await page.mouse.up();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Shift");
  await item.evaluate((el: HTMLElement) => el.focus({ focusVisible: true } as FocusOptions));
  await page.waitForTimeout(300);
  const focus = await look(item);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  return { rest, hover, press, focus };
};

test("the row looks like the Bibliography row, open or not, and stands on the edges of the rows below", async ({ page }) => {
  await create(page, "Looks");
  await setText(page, [heading(1, "One"), para("Words.")]);
  await edit(page, (project) => {
    project.research = { sources: [{ id: "s1", kind: "book", title: "A book", authors: ["Ann Author"] }], notes: [], footnotes: [] };
  });
  const bibliography = sidebar(page).getByRole("button", { name: "Bibliography", exact: true });
  await expect(row(page)).toBeVisible();
  await editor(page).click();
  const other = await atEveryState(page, bibliography);
  expect(await atEveryState(page, row(page))).toEqual(other);
  expect(other.rest.color).not.toBe(other.hover.color);

  await openContents(page);
  await page.mouse.move(1000, 600);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(300);
  await expect(row(page)).toHaveAttribute("aria-current", "page");
  await expect(row(page)).not.toHaveClass(/\bselected\b/);
  await expect(row(page).locator("xpath=..")).not.toHaveClass(/\bselected\b/);
  expect(await look(row(page))).toEqual(other.rest);

  // Icon and label on the edges of the header below.
  const edges = (item: Locator) => item.evaluate((el) => {
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    range.selectNodeContents(walker.nextNode()!);
    return [el.querySelector("svg")!.getBoundingClientRect().left, range.getBoundingClientRect().left];
  });
  const below = await edges(sidebar(page).getByRole("button", { name: "Manuscript", exact: true }).first());
  const mine = await edges(row(page));
  expect(Math.abs(mine[0] - below[0]), "icon edge").toBeLessThan(1);
  expect(Math.abs(mine[1] - below[1]), "label edge").toBeLessThan(1);

  // One Tab stop of its own, right after the search field.
  await sidebar(page).getByRole("textbox", { name: "Search project" }).focus();
  await page.keyboard.press(TAB);
  await expect(row(page)).toBeFocused();
  await page.keyboard.press(TAB);
  await expect(row(page)).not.toBeFocused();
  await page.keyboard.press(`Shift+${TAB}`);
  await expect(row(page)).toBeFocused();
});

const desk = (page: Page, name: string) => page.getByRole("region", { name, exact: true }).evaluate((el) => getComputedStyle(el).backgroundColor);
const type = (item: Locator) => item.evaluate((el) => {
  const style = getComputedStyle(el);
  return { family: style.fontFamily, size: style.fontSize, weight: style.fontWeight };
});

for (const template of ["Blank", "Chicago"]) {
  test(`${template}: the page's heading is the editor's level 1 heading, on the Bibliography page's desk`, async ({ page }) => {
    await create(page, `${template} type`, template);
    await setText(page, [heading(1, "One"), para("Words.")]);
    await edit(page, (project) => {
      project.research = { ...project.research, sources: [{ id: "s1", kind: "book", title: "A book", authors: ["Ann Author"] }], notes: [], footnotes: [] };
    });
    const written = await type(editor(page).getByRole("heading", { name: "One" }));
    await openContents(page);
    expect(await type(contents(page).getByRole("heading", { level: 1 }))).toEqual(written);
    const here = await desk(page, "Contents");
    await line(page, "Bibliography").click();
    expect(await desk(page, "Bibliography")).toBe(here);
  });
}

const WRAPPED = "A heading long enough that it has to go on to a second line of the sheet, and then perhaps a little further still";
const WRAPPED_2 = "A long level two heading that also has to go on to a second line, one indent further in than the first";

/** Every line of the open page: baselines, edges, and whether anything is cut. */
async function lineFaults(page: Page) {
  return contents(page).evaluate((region) => {
    const faults: string[] = [];
    const title = region.querySelector("h1")!.getBoundingClientRect();
    const slot = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--slot"));
    let wrapped = 0;
    for (const [index, button] of [...region.querySelectorAll("button")].entries()) {
      // A marker in the text's own line stands on its last baseline, however the button itself is laid out.
      const text = button.firstChild!;
      const inline = button.appendChild(document.createElement("span"));
      const mark = document.createElement("b");
      mark.style.cssText = "display:inline-block;width:0;height:0";
      inline.append(text, mark);
      const range = document.createRange();
      range.selectNodeContents(text);
      const rects = [...range.getClientRects()];
      const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
      if (tops.length > 1) wrapped += 1;
      const lefts = tops.map((top) => Math.min(...rects.filter((r) => Math.round(r.top) === top).map((r) => r.left)));
      if (Math.max(...lefts) - Math.min(...lefts) > 1) faults.push(`line ${index}: wrapped lines start at ${lefts}`);
      const level2 = button.textContent!.includes("level two") || button.textContent === "Short two";
      if (Math.abs(lefts[0] - title.left - (level2 ? slot : 0)) > 1) faults.push(`line ${index}: starts ${lefts[0] - title.left} px in`);
      const leader = button.closest(".writing-surface > *")!.querySelector("[class~=leader]")!.getBoundingClientRect();
      if (Math.abs(leader.bottom - mark.getBoundingClientRect().bottom) > 2)
        faults.push(`line ${index}: dots ${leader.bottom - mark.getBoundingClientRect().bottom} px off the last baseline`);
      if (button.scrollWidth > button.clientWidth + 1) faults.push(`line ${index}: cut sideways`);
      const box = button.getBoundingClientRect();
      const last = rects[rects.length - 1];
      if (last.bottom > box.bottom + 2 || last.right > title.right + 1) faults.push(`line ${index}: text past its box`);
      inline.replaceWith(text);
    }
    if (wrapped < 2) faults.push(`only ${wrapped} lines wrapped`);
    return faults;
  });
}

for (const [template, size] of [["Blank", 10], ["Blank", 12], ["Blank", 18], ["APA", 12]] as const) {
  test(`${template} at ${size} pt: lines wrap whole, dots on the last baseline, on the heading's edge`, async ({ page }) => {
    await create(page, `${template} ${size}`, template);
    await setText(page, [heading(1, "Short one"), heading(1, WRAPPED), heading(2, "Short two"), heading(2, WRAPPED_2), para("Words.")], { fontSize: size });
    await openContents(page);
    expect(await lineFaults(page)).toEqual([]);
  });
}

test("a long list runs over pages, and no line lies in the gap between them", async ({ page }) => {
  await seedSections(page, { count: 4, blocks: (i) => Array.from({ length: 20 }, (_, j) => heading(1 + (j % 2), `Heading ${i}.${j}`)) });
  await openContents(page);
  expect(await lineTexts(page)).toHaveLength(80);
  await expect.poll(() => contents(page).locator(".page-sheet").count()).toBeGreaterThan(1);
  const outside = await contents(page).evaluate((region) => {
    const sheets = [...region.querySelectorAll(".page-sheet")].map((s) => s.getBoundingClientRect());
    return [...region.querySelectorAll("button")].filter((b) => {
      const r = b.getBoundingClientRect();
      return !sheets.some((s) => r.top >= s.top && r.bottom <= s.bottom);
    }).map((b) => b.textContent);
  });
  expect(outside).toEqual([]);
});
