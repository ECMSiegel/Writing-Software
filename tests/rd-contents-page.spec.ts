// A "Contents" row in the sidebar and a Contents page while the text has headings of level 1 or 2.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { create } from "./pages-helpers";
import { showContentsRow, showTuckedSidebar } from "./helpers/settings";
import { backTabKey, tabKey } from "./helpers/tab";
import { insertAction } from "./helpers/toolbarMenus";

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

/** Changes the stored preview project, reloads and waits for the writing. */
async function edit(page: Page, change: (project: any, arg: any) => void, arg?: unknown) {
  await page.evaluate(([source, value]) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    delete project.sidebarHidden; // a new project starts with the row off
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
  await showContentsRow(page);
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

test("a hidden row is gone but Go to Contents still opens the page", async ({ page }) => {
  await create(page, "Hidden");
  await setText(page, [heading(1, "One"), para("Words.")]);
  await edit(page, (project) => { project.sidebarHidden = ["contents", "zzz"]; });
  await expect(row(page)).toHaveCount(0);
  await palette(page, "Go to Contents");
  await page.keyboard.press("Enter");
  await expect(contents(page)).toBeVisible();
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
  await page.keyboard.press(tabKey(page));
  await expect(row(page)).toBeFocused();
  await page.keyboard.press(tabKey(page));
  await expect(row(page)).not.toBeFocused();
  await page.keyboard.press(backTabKey(page));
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

const lines = (page: Page) => contents(page).locator(".writing-surface > .row").evaluateAll((all) =>
  all.map((el) => [el.firstElementChild!.textContent!.trim(), el.querySelector(".row-value")!.textContent!] as [string, string]));
const labels = async (page: Page) => (await lines(page)).map(([, label]) => label);

/** The baseline of each line's number against that of its text's last line, and whether it is cut. */
const numberFaults = (page: Page) => contents(page).evaluate((region) => {
  const baseline = (el: Element) => {
    // A marker in the text's own line stands on its last baseline.
    const text = el.firstChild!;
    const inline = el.appendChild(document.createElement("span"));
    const mark = document.createElement("b");
    mark.style.cssText = "display:inline-block;width:0;height:0";
    inline.append(text, mark);
    const at = mark.getBoundingClientRect().bottom;
    inline.replaceWith(text);
    return at;
  };
  // The headings' lines only: the list of sources has no number.
  return [...region.querySelectorAll(".writing-surface > .row")].slice(0, 4).flatMap((line, i) => {
    const number = line.querySelector(".row-value")!;
    if (!number.textContent) return [`line ${i}: no number`];
    const off = baseline(number) - baseline(line.querySelector("button")!);
    const faults = Math.abs(off) > 1 ? [`line ${i}: number ${off} px off the last baseline`] : [];
    if (number.scrollWidth > number.clientWidth + 1 || number.getBoundingClientRect().right > line.getBoundingClientRect().right + 1)
      faults.push(`line ${i}: number cut`);
    return faults;
  });
});

for (const [template, size] of [["Blank", 12], ["APA", 12]] as const) {
  test(`${template} at ${size} pt: lines wrap whole, dots on the last baseline, on the heading's edge`, async ({ page }) => {
    await create(page, `${template} ${size}`, template === "APA" ? "APA 7 student paper" : template);
    await setText(page, [heading(1, "Short one"), heading(1, WRAPPED), heading(2, "Short two"), heading(2, WRAPPED_2), para("Words.")], { fontSize: size });
    await openContents(page);
    expect(await lineFaults(page)).toEqual([]);
    await expect.poll(() => labels(page)).toEqual(template === "APA" ? ["1", "1", "1", "1", ""] : ["1", "1", "1", "1"]);
    expect(await numberFaults(page)).toEqual([]);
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

// ---------------------------------------------------------------- numbers

/** The hidden sheets the numbers are counted on. */
const measured = (page: Page) => page.locator("body > div:has(> .paged-sheet)");
/** Replaces the text of the sections, in their order. */
const setSections = (page: Page, sections: unknown[][], settings: Record<string, unknown> = {}) =>
  edit(page, (project, arg) => {
    arg.sections.forEach((blocks: unknown[], i: number) => {
      project.entries.find((e: any) => e.id === project.order[i]).content = { type: "doc", content: blocks };
    });
    project.documentSettings = { ...project.documentSettings, ...arg.settings };
  }, { sections, settings });

const pageBreak = { type: "pageBreak" };
const LONG = 'Lines of ordinary words, long enough to run across most of the width of a sheet, and then a little further.';

/** Every line's number against the hidden sheets: which sheet, counting through them all, holds its heading. */
async function placed(page: Page) {
  const shown = await lines(page);
  return measured(page).evaluate((wrapper, shown) => {
    const sheets = [...wrapper.querySelectorAll(".page-sheet")].map((s) => ({
      box: s.getBoundingClientRect(), surface: s.parentElement!.querySelector(".writing-surface")!,
    }));
    const heads = [...wrapper.querySelectorAll(".writing-surface :is(h1, h2)")];
    const wrong = heads.flatMap((head, i) => {
      const r = head.getBoundingClientRect();
      const at = sheets.findIndex((s) => s.surface === head.closest(".writing-surface") && r.top >= s.box.top - 1 && r.bottom <= s.box.bottom + 1) + 1;
      return String(at) === shown[i]?.[1] && head.textContent === shown[i][0] ? [] : [`${head.textContent}: on sheet ${at}, listed ${shown[i]}`];
    });
    return { wrong, heads: heads.length, pages: sheets.length, sheetWidth: sheets[0].box.width, widest: Math.max(...sheets.map((s) => s.box.width)) };
  }, shown);
}

test("over 40 pages every heading has the number of its own page", async ({ page }) => {
  await seedSections(page, {
    count: 20,
    blocks: (i) => [
      heading(1, `Part ${i}`), ...Array.from({ length: 18 }, () => para(LONG)),
      heading(2, `Middle of part ${i}`), ...Array.from({ length: 14 }, () => para(LONG)),
      // A heading first on its page stands exactly on the boundary.
      ...(i % 7 === 3 ? [pageBreak, heading(1, `Top of a page ${i}`), para(LONG)] : []),
      ...(i === 19 ? [pageBreak, heading(1, "The very end")] : []),
    ],
  });
  await openContents(page);
  await expect.poll(async () => (await labels(page)).at(-1)).toMatch(/^\d+$/);
  const all = await labels(page);
  expect(all.filter((label) => !/^\d+$/.test(label)), "every typed heading has a number").toEqual([]);
  const values = all.map(Number);
  expect(values).toEqual([...values].sort((a, b) => a - b));
  expect(values[0]).toBe(1);
  const seen = await placed(page);
  expect(seen.sheetWidth, "a real-size sheet, not a 1 px box").toBeGreaterThanOrEqual(700);
  await expect(measured(page)).toHaveClass("offscreen");
  expect(seen.wrong).toEqual([]);
  expect(seen.heads).toBe(values.length);
  expect(seen.pages).toBeGreaterThanOrEqual(40);
  expect(values.at(-1), "the last number is the last page").toBe(seen.pages);
  await expect(measured(page)).toHaveCount(1);
  await expect(measured(page)).not.toBeVisible();

  const slots = await contents(page).locator(".row-value").evaluateAll((all) => all.map((el) => ({
    right: el.getBoundingClientRect().right,
    cut: el.scrollWidth > el.clientWidth + 1,
    figures: getComputedStyle(el).fontVariantNumeric,
  })));
  expect(Math.max(...slots.map((s) => s.right)) - Math.min(...slots.map((s) => s.right))).toBeLessThan(1);
  expect(slots.filter((s) => s.cut)).toEqual([]);
  expect(new Set(slots.map((s) => s.figures))).toEqual(new Set(["tabular-nums"]));
});

for (const template of ["Blank", "Chicago", "APA"]) {
  test(`${template}: the hidden sheet sets headings as the editor does, and a title page takes its own page`, async ({ page }) => {
    await create(page, `${template} numbers`, template === "APA" ? "APA 7 student paper" : template);
    const titled = template !== "Blank";
    const written = [heading(1, "On the first page"), heading(2, "Under it"), para("Words.")];
    await setSections(page, titled ? [written, [heading(1, "In the body"), para("Words.")]] : [written]);
    const inEditor = [await type(editor(page).getByRole("heading", { name: "On the first page" })), await type(editor(page).getByRole("heading", { name: "Under it" }))];
    await openContents(page);
    // A Chicago title page has no number; an APA paper numbers its own. Chicago and APA always list their
    // sources after the headings, with no number.
    const want = { Blank: ["1", "1"], Chicago: ["", "", "1", ""], APA: ["1", "1", "2", ""] }[template]!;
    await expect.poll(() => labels(page)).toEqual(want);
    expect([await type(measured(page).locator("h1").first()), await type(measured(page).locator("h2").first())]).toEqual(inEditor);
  });
}

test("a page break and where the body starts begin a new page; the body counts from 1, its number bare whatever prints beside it", async ({ page }) => {
  await seedSections(page, {
    count: 3,
    blocks: (i) => [
      [heading(1, "Front")],
      // Its own break adds no empty page: the body starts on a new one anyway.
      [pageBreak, heading(1, "Body"), pageBreak, heading(2, "After a break"), pageBreak, pageBreak, heading(1, "After two")],
      [heading(1, "Last section runs on")],
    ][i],
  });
  await edit(page, (project) => {
    project.documentSettings = { ...project.documentSettings, frontMatterEnd: project.order[1], pageHeaderText: "Siegel", pageNumbers: false, pageNumberStyle: "n-of-total" };
  });
  await openContents(page);
  await expect.poll(() => labels(page)).toEqual(["", "1", "2", "4", "4"]);
});

test("notes keep their room: every heading has the number of the page the editor draws it on", async ({ page }) => {
  await create(page, "Noted", "Chicago");
  const ids = Array.from({ length: 40 }, (_, i) => `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`);
  const noted = (id: string) => ({
    type: "paragraph",
    content: [{ type: "text", text: LONG.repeat(3) }, { type: "footnoteReference", attrs: { id } }, { type: "text", text: LONG.repeat(4) }],
  });
  await edit(page, (project, arg) => {
    // The body is the one section: the editor counts a section's pages from its own first.
    const body = project.entries.find((e: any) => e.id === project.order[1]);
    body.content = { type: "doc", content: arg.blocks };
    project.entries.find((e: any) => e.id === project.order[0]).content = { type: "doc", content: [arg.title] };
    project.order = project.order.slice(0, 2);
    project.entries = project.entries.filter((e: any) => e.kind !== "section" || project.order.includes(e.id));
    project.research = { ...project.research, footnotes: arg.ids.map((id: string, i: number) => ({ id, text: `Note ${i + 1}. ${arg.long.repeat(i % 3 + 1)}` })) };
  }, { title: para("A title"), ids, long: LONG, blocks: ids.flatMap((id, i) => [...(i % 2 ? [] : [heading(i % 4 ? 2 : 1, `Heading ${i}`)]), noted(id)]) });
  await showTuckedSidebar(page);
  await sidebar(page).locator(".entry-main").filter({ hasText: /^Introduction/ }).click();
  await expect(page.locator(".writer .editor-paper")).toHaveAttribute("data-footnote-reserves", /\d/);
  const onPages = () => page.locator(".writer .editor-paper").evaluate((paper) => {
    const sheets = [...paper.querySelectorAll(".page-sheet")].map((s) => s.getBoundingClientRect());
    return [...paper.querySelectorAll(".ProseMirror :is(h1, h2)")].map((h) => {
      const { top } = h.getBoundingClientRect();
      return String(sheets.findIndex((s) => top >= s.top && top < s.bottom) + 1);
    });
  });
  await expect(async () => {
    const seen = await onPages();
    await page.waitForTimeout(300);
    expect(await onPages()).toEqual(seen);
    expect(seen).toHaveLength(20);
    expect(Number(seen.at(-1))).toBeGreaterThan(12);
  }).toPass();
  const drawn = await onPages();
  await openContents(page);
  await expect.poll(async () => (await labels(page)).slice(0, 20)).toEqual(drawn);
});

test("pictures take their room on the hidden sheet", async ({ page }) => {
  await create(page, "Pictured");
  await editor(page).click();
  await page.keyboard.type("Words.");
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 500;
    canvas.getContext("2d")!.fillRect(0, 0, 600, 500);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await (await chooser).setFiles({ name: "tall.png", mimeType: "image/png", buffer: Buffer.from(bytes, "base64") });
  const alt = page.getByRole("textbox", { name: "Image alternative text" });
  await alt.fill("A tall picture");
  await alt.press("Enter");
  await expect(editor(page).locator("figure.doc-image img")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await edit(page, (project, arg) => {
    const section = project.entries.find((e: any) => e.kind === "section");
    const image = section.content.content.find((n: any) => n.type === "image");
    section.content.content = [arg.before, image, image, arg.after];
  }, { before: heading(1, "Before the pictures"), after: heading(1, "After the pictures") });
  await openContents(page);
  await expect.poll(() => labels(page)).toEqual(["1", "2"]);
});

test("Research waits while the page is open, and nothing is counted while it is closed", async ({ page }) => {
  await create(page, "Waits");
  await setText(page, [heading(1, "One"), para("Words.")]);
  const research = page.locator(".research-aside:not(.fragment-aside)");
  await showTuckedSidebar(page);
  await sidebar(page).locator('.group-title[data-row-id="research"]').click();
  await expect(research).toBeVisible();
  const width = async () => (await research.boundingBox())!.width;
  await expect.poll(width).toBeGreaterThan(200);
  await page.waitForTimeout(600);
  const before = await width();
  await expect(measured(page)).toHaveCount(0);

  await openContents(page);
  await expect(research).toBeHidden();
  await expect.poll(() => labels(page)).toEqual(["1"]);
  await showTuckedSidebar(page);
  await sidebar(page).locator(".entry-main").filter({ hasText: /^Opening/ }).click();
  await expect(research).toBeVisible();
  await expect.poll(width).toBeCloseTo(before, 0);
  await expect(measured(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- the last answer is kept

/** From now on `counts` says how often the hidden sheets were drawn, and `passes` how often the writing on them was measured. */
const watchCounting = (page: Page) => page.evaluate(() => {
  const seen = ((window as any).__counting = { counts: 0, passes: 0 });
  new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => {
    if (n instanceof Element && n.matches(".offscreen:has(> .paged-sheet)")) seen.counts++;
  }))).observe(document.body, { childList: true });
  const real = window.getComputedStyle;
  window.getComputedStyle = (el, pseudo) => {
    if (el.matches(".offscreen .writing-surface > :first-child:not(.footnote-list)")) seen.passes++;
    return real.call(window, el, pseudo);
  };
});
const counting = (page: Page) => page.evaluate(() => ({ ...(window as any).__counting }) as { counts: number; passes: number });
async function leaveContents(page: Page, section: RegExp) {
  await showTuckedSidebar(page);
  await sidebar(page).locator(".entry-main").filter({ hasText: section }).click();
  await expect(contents(page)).toHaveCount(0);
}
/** The headings with their numbers, once those are all there. */
async function numbersOf(page: Page) {
  await expect.poll(async () => (await labels(page)).every((label) => /^\d+$/.test(label))).toBe(true);
  return lines(page);
}

test("back on the page the numbers are there at once and nothing is counted; whatever they hang on has them counted again", async ({ page }) => {
  await seedSections(page, { count: 4, blocks: (i) => [heading(1, `Part ${i}`), ...Array.from({ length: 25 }, () => para(LONG))] });
  await edit(page, (project) => { project.documentSettings = { ...project.documentSettings, font: "Not Here Yet" }; });
  await watchCounting(page);
  await openContents(page);
  let shown = await numbersOf(page);
  let counts = 1;
  const visitAgain = async () => {
    await leaveContents(page, /^Section 2/);
    await openContents(page);
    expect(await lines(page), "there at once").toEqual(shown);
    await page.waitForTimeout(600);
    expect((await counting(page)).counts, "not counted again").toBe(counts);
  };
  await visitAgain();

  const change = async (what: string, make: () => Promise<unknown>, moves = true) => {
    await leaveContents(page, /^Section 1/);
    await make();
    await openContents(page);
    const after = await numbersOf(page);
    expect((await counting(page)).counts, `counted again: ${what}`).toBe(++counts);
    if (moves) expect(after, what).not.toEqual(shown);
    shown = after;
    await visitAgain();
  };
  await change("words", async () => { await editor(page).click(); await page.keyboard.insertText(LONG.repeat(40)); });
  const before = shown;
  await change("the order of the sections", async () => {
    await sidebar(page).getByRole("button", { name: "Section 3", exact: true }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move up", exact: true }).click();
  });
  await change("Undo", () => page.keyboard.press("ControlOrMeta+z"));
  expect(shown).toEqual(before);
  await change("a font that has come", () => page.evaluate(async () => {
    const face = new FontFace("Not Here Yet", 'local("Courier New"), local("CourierNewPSMT")');
    await face.load();
    document.fonts.add(face);
  }));
  await change("the window", () => page.setViewportSize({ width: 1300, height: 900 }), false);
  await change("the interface font", () => page.evaluate(() => document.documentElement.style.setProperty("--ui-font", "Verdana")), false);
});

test("a first count lays the writing out once, notes and all", async ({ page }) => {
  await create(page, "Once");
  const id = "00000000-0000-4000-9000-000000000001";
  await edit(page, (project, arg) => {
    project.entries.find((e: any) => e.kind === "section").content = { type: "doc", content: arg.blocks };
    project.research = { ...project.research, footnotes: [{ id: arg.id, text: "A note" }] };
  }, { id, blocks: [heading(1, "One"), ...filler(60), { type: "paragraph", content: [{ type: "text", text: "Noted." }, { type: "footnoteReference", attrs: { id } }] }, heading(2, "Two")] });
  await page.evaluate(() => document.fonts.ready);
  await watchCounting(page);
  await openContents(page);
  const [[, first], [, last]] = await numbersOf(page);
  expect(first).toBe("1");
  expect(Number(last)).toBeGreaterThan(1);
  await page.waitForTimeout(400);
  const { counts, passes } = await counting(page);
  expect(counts).toBe(1);
  // The development server draws in React's strict mode, which runs a new sheet's first pass twice.
  expect(passes).toBeLessThanOrEqual(2);
});
