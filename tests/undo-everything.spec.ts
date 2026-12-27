import { test, expect, type Page } from "@playwright/test";
import type { Editor } from "@tiptap/core";
import { editorCaughtUp } from "./editor-sync";
import { create } from "./pages-helpers";
import { seedSections } from "./helpers/sectionScroll";
import { runFromPalette } from "./helpers/documentSetup";
import { mainRow } from "./helpers/sidebar";

// Card B5: renames, reorders, headers and moves are steps of the project's undo history.
// Every case but the drag one ends with a reload and reads what is saved, and what the reopened page shows.

const PRE = "folio.preview.project.";
const UNDO = "ControlOrMeta+z";
const REDO = "ControlOrMeta+Shift+z";

const row = (page: Page, title: string) => page.locator(".sidebar .entry-row").filter({ hasText: title });
const entryMain = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: title });
const heading = (page: Page, group: string) => page.locator(`.sidebar [data-group="${group}"] .group-title`);
/** The names the sidebar shows in a list, in order. */
const shown = (page: Page, group: string) => page.locator(`.sidebar-groups [data-group="${group}"] .entry-row .entry-main > span`);
const anyEditor = (page: Page) => page.getByRole("textbox", { name: /Writing editor/ }).first();
const notice = (page: Page) => page.locator(".notice");

/** What is saved of the one project a case makes. */
const stored = (page: Page) =>
  page.evaluate((prefix) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix));
    if (!key) return null;
    const p = JSON.parse(localStorage.getItem(key)!);
    type E = { id: string; kind: string; title: string; group?: string; text: string };
    const entry = (id: string): E => p.entries.find((e: E) => e.id === id);
    const headerName = (id?: string) => p.groups?.find((g: { id: string }) => g.id === id)?.title ?? "Manuscript";
    return {
      title: p.title as string,
      sections: p.order.map((id: string) => entry(id).title).join("|"),
      under: p.order.map((id: string) => headerName(entry(id).group)).join("|"),
      words: p.order.map((id: string) => entry(id).text.trim()).join("|"),
      fragments: p.entries.filter((e: E) => e.kind === "fragment").map((e: E) => e.title).join("|"),
      sources: (p.research?.sources ?? []).map((x: { title: string }) => x.title).join("|"),
      notes: (p.research?.notes ?? []).map((x: { text: string }) => x.text).join("|"),
      headers: (p.groups ?? []).map((g: { title: string }) => g.title).join("|"),
      headerColours: (p.groups ?? []).map((g: { colour?: string }) => g.colour ?? "-").join("|"),
      builtInNames: JSON.stringify(p.groupTitles ?? {}),
      manuscriptColour: (p.headerColours?.manuscript ?? "-") as string,
      sidebar: (p.sidebarOrder ?? []).join("|"),
    };
  }, PRE);
const saved = (page: Page, now: Record<string, string>) => expect.poll(() => stored(page), { timeout: 10_000 }).toMatchObject(now);

/** Reload, then open the project again from the Projects page. */
async function reopen(page: Page, title = "First") {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await page.getByRole("button", { name: title, exact: true }).first().click();
  await expect(anyEditor(page)).toBeVisible();
}

async function named(page: Page, title: string) {
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await named(page, title);
  await expect(row(page, title)).toBeVisible();
}

async function addFragment(page: Page, title: string) {
  await heading(page, "fragments").hover();
  await page.getByRole("button", { name: "New fragment", exact: true }).click();
  await named(page, title);
  await expect(mainRow(page, "fragments", title)).toBeVisible();
}

async function addHeader(page: Page, title: string) {
  await page.locator(".add-top-section").click();
  await named(page, title);
  await expect(page.locator(".sidebar .group-title").filter({ hasText: title })).toBeVisible();
}

async function menu(page: Page, target: ReturnType<typeof row>, item: string) {
  await target.click({ button: "right" });
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

async function renameFrom(page: Page, from: string, to: string) {
  await menu(page, row(page, from), "Rename");
  await named(page, to);
  await expect(row(page, to)).toBeVisible();
}

/** A rename by the row's menu that takes a few frames, and leaves the keyboard where it was. */
const quickRename = (page: Page, from: string, to: string) =>
  page.evaluate(async ([from, to]) => {
    const held = document.activeElement as HTMLElement;
    const target = [...document.querySelectorAll<HTMLElement>('.sidebar [data-group="manuscript"] .entry-main')].find((b) => b.textContent === from)!;
    const until = async (done: () => unknown) => { while (!done()) await new Promise(requestAnimationFrame); };
    const { left, top } = target.getBoundingClientRect();
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: left + 5, clientY: top + 5 }));
    const item = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((i) => i.textContent === "Rename");
    await until(item);
    item()!.click();
    const field = () => document.querySelector<HTMLInputElement>('[role="dialog"] input');
    await until(field);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), to);
    field()!.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(requestAnimationFrame);
    [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find((b) => b.textContent === "Save")!.click();
    await until(() => !field());
    // The editor's own focus puts its caret back at once; a bare DOM focus leaves it at the start in WebKit.
    const editor = (held as HTMLElement & { editor?: Editor }).editor;
    if (editor) editor.view.focus();
    else held.focus();
  }, [from, to] as const);

test("rename a section: Cmd+Z takes the old title back, Shift+Cmd+Z the new one, and a reload keeps it", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await renameFrom(page, "Extra", "Renamed");
  await saved(page, { sections: "Opening|Renamed" });

  await page.keyboard.press(UNDO);
  await saved(page, { sections: "Opening|Extra" });
  await page.keyboard.press(REDO);
  await saved(page, { sections: "Opening|Renamed" });

  await reopen(page);
  await saved(page, { sections: "Opening|Renamed" });
  await expect(shown(page, "manuscript")).toHaveText(["Opening", "Renamed"]);
});

test("two renames within a second are two steps: names fold nothing", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  const from = Date.now();
  await quickRename(page, "Opening", "One");
  await quickRename(page, "Extra", "Two");
  expect(Date.now() - from, "the two renames must fall inside the second in which steps can fold").toBeLessThan(1000);
  await saved(page, { sections: "One|Two" });

  await page.keyboard.press(UNDO);
  await saved(page, { sections: "One|Extra" });
  await page.keyboard.press(UNDO);
  await saved(page, { sections: "Opening|Extra" });
  await reopen(page);
  await saved(page, { sections: "Opening|Extra" });
  await expect(shown(page, "manuscript")).toHaveText(["Opening", "Extra"]);
});

test("a pure reorder of sections is one step: a section added after it stays, Cmd+Z takes the add and then the reorder", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await addSection(page, "Third");
  await saved(page, { sections: "Opening|Extra|Third" });

  await entryMain(page, "Third").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await saved(page, { sections: "Opening|Third|Extra" });
  await addSection(page, "Later");
  const after = "Opening|Third|Extra|Later";
  await saved(page, { sections: after });

  await entryMain(page, "Third").focus();
  await page.keyboard.press(UNDO);
  await saved(page, { sections: "Opening|Third|Extra" });
  await page.keyboard.press(UNDO);
  await saved(page, { sections: "Opening|Extra|Third" });
  await page.keyboard.press(REDO);
  await saved(page, { sections: "Opening|Third|Extra" });
  await page.keyboard.press(REDO);
  await saved(page, { sections: after });

  await reopen(page);
  await saved(page, { sections: after });
  await expect(shown(page, "manuscript")).toHaveText(after.split("|"));
});

test("a pure reorder of fragments is one step: a fragment added after it stays, Cmd+Z takes the add and then the reorder", async ({ page }) => {
  await create(page, "First");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  await mainRow(page, "fragments", "Frag one").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await saved(page, { fragments: "Frag two|Frag one" });

  await addFragment(page, "Frag three");
  await saved(page, { fragments: "Frag two|Frag one|Frag three" });

  await page.keyboard.press(UNDO);
  await saved(page, { fragments: "Frag two|Frag one" });
  await page.keyboard.press(UNDO);
  await saved(page, { fragments: "Frag one|Frag two" });
  await page.keyboard.press(REDO);
  await saved(page, { fragments: "Frag two|Frag one" });
  await reopen(page);
  await saved(page, { fragments: "Frag two|Frag one" });
  await expect(shown(page, "fragments")).toHaveText(["Frag two", "Frag one"]);
});

test("two different rows moved within a second are two steps", async ({ page }) => {
  await create(page, "First");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  await addFragment(page, "Frag three");
  const from = Date.now();
  await mainRow(page, "fragments", "Frag one").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await mainRow(page, "fragments", "Frag three").focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(Date.now() - from, "both moves must fall inside the second in which steps can fold").toBeLessThan(1000);
  await saved(page, { fragments: "Frag two|Frag three|Frag one" });

  await page.keyboard.press(UNDO);
  await saved(page, { fragments: "Frag two|Frag one|Frag three" });
  await page.keyboard.press(UNDO);
  await saved(page, { fragments: "Frag one|Frag two|Frag three" });
  await reopen(page);
  await saved(page, { fragments: "Frag one|Frag two|Frag three" });
  await expect(shown(page, "fragments")).toHaveText(["Frag one", "Frag two", "Frag three"]);
});

/** Adds books through the Research panel. */
async function importSources(page: Page, titles: string[]) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByLabel("Zotero CSL JSON file").setInputFiles({
    name: "sources.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(titles.map((title) => ({ type: "book", title, author: [{ given: "A", family: "B" }], issued: { "date-parts": [[2020]] } })))),
  });
  await page.getByRole("button", { name: "Add sources", exact: true }).click();
}

// An import and an added note are steps of their own (card B6): Cmd+Z takes them first, then the reorder.
test("a pure reorder of sources is one step, taken back after the import that followed it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // at 1280 x 720 the fit tucks the sidebar (WS-1)
  await create(page, "First");
  await importSources(page, ["Alpha source", "Beta source"]);
  await expect(mainRow(page, "research", "Beta source")).toBeVisible();
  await saved(page, { sources: "Alpha source|Beta source" });

  await mainRow(page, "research", "Alpha source").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await saved(page, { sources: "Beta source|Alpha source" });

  await importSources(page, ["Gamma source"]);
  await saved(page, { sources: "Beta source|Alpha source|Gamma source" });
  await mainRow(page, "research", "Alpha source").focus();
  await page.keyboard.press(UNDO);
  await saved(page, { sources: "Beta source|Alpha source" });
  await page.keyboard.press(UNDO);
  await saved(page, { sources: "Alpha source|Beta source" });
  await page.keyboard.press(REDO);
  await saved(page, { sources: "Beta source|Alpha source" });
  await page.keyboard.press(REDO);
  await saved(page, { sources: "Beta source|Alpha source|Gamma source" });
  await page.keyboard.press(UNDO);
  await page.keyboard.press(UNDO);
  await reopen(page);
  await saved(page, { sources: "Alpha source|Beta source" });
});

test("words typed into a note are a step of their own, apart from adding it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "First");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  const addNote = async (text: string) => {
    await page.getByRole("button", { name: "Add note", exact: true }).click();
    await page.locator(".note-item textarea").last().fill(text);
  };
  const noteRow = (text: string) => mainRow(page, "research", text);
  await addNote("Note one");
  await addNote("Note two");
  await saved(page, { notes: "Note one|Note two" });

  await noteRow("Note one").focus();
  await page.keyboard.press(UNDO);
  await saved(page, { notes: "Note one|" });
  await reopen(page);
  await saved(page, { notes: "Note one|" });
});

test("add a header and rename it: Cmd+Z gives the old name, then no header; Shift+Cmd+Z both again", async ({ page }) => {
  await create(page, "First");
  await addHeader(page, "Part");
  await menu(page, page.locator(".sidebar .group-title").filter({ hasText: "Part" }), "Rename header");
  await named(page, "Act");
  await saved(page, { headers: "Act" });

  await page.keyboard.press(UNDO);
  await saved(page, { headers: "Part" });
  await page.keyboard.press(UNDO);
  await saved(page, { headers: "" });
  await expect(page.locator(".sidebar .group-title").filter({ hasText: "Part" })).toHaveCount(0);
  await page.keyboard.press(REDO);
  await saved(page, { headers: "Part" });
  await page.keyboard.press(REDO);
  await saved(page, { headers: "Act" });
  await reopen(page);
  await saved(page, { headers: "Act" });
  await expect(page.locator(".sidebar .group-title").filter({ hasText: "Act" })).toBeVisible();
});

test("rename a built-in header and reset its name: each is one step", async ({ page }) => {
  await create(page, "First");
  await menu(page, heading(page, "fragments"), "Rename header");
  await named(page, "Scraps");
  await saved(page, { builtInNames: '{"fragments":"Scraps"}' });
  await menu(page, heading(page, "fragments"), "Reset name");
  await saved(page, { builtInNames: "{}" });

  await page.keyboard.press(UNDO);
  await saved(page, { builtInNames: '{"fragments":"Scraps"}' });
  await page.keyboard.press(UNDO);
  await saved(page, { builtInNames: "{}" });
  await page.keyboard.press(REDO);
  await saved(page, { builtInNames: '{"fragments":"Scraps"}' });
  await reopen(page);
  await saved(page, { builtInNames: '{"fragments":"Scraps"}' });
  await expect(heading(page, "fragments")).toHaveText("Scraps");
});

test("colour a built-in header and a custom one: each is one step", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } })),
  );
  await create(page, "First");
  await addHeader(page, "Part");
  const pick = async (target: ReturnType<typeof row>, colour: string) => {
    await target.click({ button: "right" });
    await page.getByRole("menuitemradio", { name: colour, exact: true }).click();
  };
  const part = page.locator(".sidebar .group-title").filter({ hasText: "Part" });
  await pick(heading(page, "manuscript"), "Purple");
  await saved(page, { manuscriptColour: "purple", headerColours: "-" });
  await pick(part, "Red");
  await saved(page, { manuscriptColour: "purple", headerColours: "red" });

  await page.keyboard.press(UNDO);
  await saved(page, { manuscriptColour: "purple", headerColours: "-" });
  await page.keyboard.press(UNDO);
  await saved(page, { manuscriptColour: "-", headerColours: "-" });
  await page.keyboard.press(REDO);
  await page.keyboard.press(REDO);
  await saved(page, { manuscriptColour: "purple", headerColours: "red" });
  await reopen(page);
  await saved(page, { manuscriptColour: "purple", headerColours: "red" });
  await heading(page, "manuscript").click({ button: "right" });
  await expect(page.getByRole("menuitemradio", { name: "Purple", exact: true })).toHaveAttribute("aria-checked", "true");
});

test("move to a header: one Cmd+Z puts one section back, and one puts two sections moved together back", async ({ page }) => {
  await create(page, "First");
  await addSection(page, "Extra");
  await addHeader(page, "Part");
  const start = { sections: "Opening|Extra", under: "Manuscript|Manuscript" };
  const one = { sections: "Extra|Opening", under: "Manuscript|Part" };

  await menu(page, row(page, "Opening"), "Move to Part");
  await saved(page, one);
  await page.keyboard.press(UNDO);
  await saved(page, start);
  await page.keyboard.press(REDO);
  await saved(page, one);
  await page.keyboard.press(UNDO);
  await saved(page, start);

  await entryMain(page, "Opening").click();
  await entryMain(page, "Extra").click({ modifiers: ["Shift"] });
  await menu(page, row(page, "Extra"), "Move to Part");
  await saved(page, { sections: "Opening|Extra", under: "Part|Part" });
  await page.keyboard.press(UNDO);
  await saved(page, start);
  await page.keyboard.press(REDO);
  await saved(page, { under: "Part|Part" });
  await reopen(page);
  await saved(page, { sections: "Opening|Extra", under: "Part|Part" });
  await expect(page.locator(".sidebar [data-group-kind]").filter({ hasText: "Part" }).locator(".entry-main > span")).toHaveText(["Opening", "Extra"]);
});

/** Drags the row `from` onto the row `to` with the mouse. */
async function dragRow(page: Page, from: string, to: string) {
  const a = (await entryMain(page, from).boundingBox())!;
  const b = (await entryMain(page, to).boundingBox())!;
  await page.mouse.move(a.x + 24, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 24, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

test("a drag of several picked sections is one step, down and up, with picks under another header too", async ({ page }) => {
  await create(page, "First");
  for (const title of ["Second", "Third", "Fourth"]) await addSection(page, title);
  const start = { sections: "Opening|Second|Third|Fourth", under: "Manuscript|Manuscript|Manuscript|Manuscript" };
  await saved(page, start);
  const both = async (before: Record<string, string>, after: Record<string, string>) => {
    await saved(page, after);
    await page.keyboard.press(UNDO);
    await saved(page, before);
    await page.keyboard.press(REDO);
    await saved(page, after);
    await page.keyboard.press(UNDO);
    await saved(page, before);
  };

  await entryMain(page, "Opening").click();
  await entryMain(page, "Second").click({ modifiers: ["Shift"] });
  await dragRow(page, "Opening", "Fourth");
  await both(start, { sections: "Third|Fourth|Opening|Second" });

  await entryMain(page, "Third").click();
  await entryMain(page, "Fourth").click({ modifiers: ["Shift"] });
  await dragRow(page, "Fourth", "Opening");
  await both(start, { sections: "Third|Fourth|Opening|Second" });

  // One of the picked rows sits under another header: the drag brings it here, in the same step.
  await addHeader(page, "Part");
  await entryMain(page, "Opening").click(); // a plain press lets the picks go
  await menu(page, row(page, "Fourth"), "Move to Part");
  const split = { sections: "Opening|Second|Third|Fourth", under: "Manuscript|Manuscript|Manuscript|Part" };
  await saved(page, split);
  await entryMain(page, "Opening").click({ modifiers: ["Shift", "ControlOrMeta"] });
  await entryMain(page, "Fourth").click({ modifiers: ["Shift", "ControlOrMeta"] });
  await dragRow(page, "Opening", "Third");
  await both(split, { sections: "Second|Third|Opening|Fourth", under: "Manuscript|Manuscript|Manuscript|Manuscript" });
});

test("the order of the sidebar's groups is one step", async ({ page }) => {
  await create(page, "First");
  const groups = () => page.locator(".sidebar-groups > .sidebar-group").evaluateAll((all) => all.map((g) => (g as HTMLElement).dataset.group).join("|"));
  const start = await groups();
  await heading(page, "fragments").focus();
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(groups).not.toBe(start);
  const moved = await groups();

  await page.keyboard.press(UNDO);
  await expect.poll(groups).toBe(start);
  await page.keyboard.press(REDO);
  await expect.poll(groups).toBe(moved);
  await reopen(page);
  await expect.poll(groups).toBe(moved);
  expect((await stored(page))!.sidebar.startsWith(moved)).toBe(true);
});

test("rename project is one step", async ({ page }) => {
  await create(page, "First");
  await page.getByRole("button", { name: "First", exact: true }).and(page.locator(".project-switch")).click();
  await page.getByRole("textbox", { name: "Project title" }).fill("Other name");
  await page.keyboard.press("Enter");
  await saved(page, { title: "Other name" });

  await page.keyboard.press(UNDO);
  await saved(page, { title: "First" });
  await expect(page.locator(".project-switch")).toHaveText("First");
  await page.keyboard.press(REDO);
  await saved(page, { title: "Other name" });
  await reopen(page, "Other name");
  await saved(page, { title: "Other name" });
  await expect(page.locator(".project-switch")).toHaveText("Other name");
});

test("editors are new: Cmd+Z says why, then takes the rename back and keeps the added section", async ({ page }) => {
  await create(page, "First");
  await renameFrom(page, "Opening", "Renamed");
  await addSection(page, "Added");
  await anyEditor(page).click();
  await page.keyboard.type("words");
  const written = { sections: "Renamed|Added", words: "|words" };
  await saved(page, written);
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "First", exact: true }).first().click();
  await expect(anyEditor(page)).toHaveText("words");

  await page.keyboard.press(UNDO);
  await expect(notice(page)).toContainText("Could not undo “Add section”. That item changed after this step.");
  await page.waitForTimeout(300);
  await saved(page, written);
  await page.keyboard.press(UNDO);
  await saved(page, { sections: "Opening|Added", words: "|words" });

  await reopen(page);
  await saved(page, { sections: "Opening|Added", words: "|words" });
  await expect(shown(page, "manuscript")).toHaveText(["Opening", "Added"]);
  await entryMain(page, "Added").click();
  await expect(anyEditor(page)).toHaveText("words");
});

// K6.11: a letter, a rename and a letter, all inside half a second, then back and forth through three controls.
const toolbar = (page: Page, name: "Undo" | "Redo") => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });
for (const scroll of [false, true])
  test(`a letter, a rename, a letter, ${scroll ? "in Scroll through sections" : "one section at a time"}: the key, the toolbar and the palette take them back and put them back in order`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 950 });
    await seedSections(page, { count: 2, scroll });
    await anyEditor(page).locator("p").first().click();
    await page.keyboard.press("Meta+ArrowRight"); // End moves nothing in WebKit
    await editorCaughtUp(anyEditor(page));

    const at = (title: string, words: string) => ({ sections: `${title}|Section 2`, words: `${words}|Section 2 body text.` });
    const body = "Section 1 body text.";
    const states = [at("Section 1", body), at("Section 1", body + "a"), at("Renamed", body + "a"), at("Renamed", body + "ab")];
    const is = async (n: number) => saved(page, states[n]);
    const clock = () => page.evaluate(() => performance.now());
    const from = await clock();
    await page.keyboard.type("a");
    await quickRename(page, "Section 1", "Renamed");
    await page.keyboard.type("b");
    expect((await clock()) - from, "all three inside half a second").toBeLessThan(500);
    await is(3);

    await page.keyboard.press(UNDO);
    await is(2);
    await toolbar(page, "Undo").click();
    await is(1);
    await runFromPalette(page, "Undo");
    await is(0);
    await expect(toolbar(page, "Undo")).toBeDisabled();
    await page.keyboard.press(REDO);
    await is(1);
    await toolbar(page, "Redo").click();
    await is(2);
    await runFromPalette(page, "Redo");
    await is(3);
    await expect(toolbar(page, "Redo")).toBeDisabled();

    // Every section editor on the page holds what is saved.
    await expect.poll(() => page.evaluate((prefix) => {
      const p = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith(prefix))!)!);
      const surfaces = [...document.querySelectorAll<HTMLElement & { editor: Editor }>(".writing-surface")];
      return surfaces.length > 0 && surfaces.every((s) => p.entries.some((e: { content: object }) => s.editor.schema.nodeFromJSON(e.content).eq(s.editor.state.doc)));
    }, PRE)).toBe(true);
    await page.reload();
    await expect(anyEditor(page)).toBeVisible();
    await saved(page, states[3]);
    await expect(shown(page, "manuscript")).toHaveText(["Renamed", "Section 2"]);
    for (const [title, words] of [["Renamed", body + "ab"], ["Section 2", "Section 2 body text."]]) {
      await entryMain(page, title).click();
      await expect(page.locator(".writing-surface").filter({ hasText: words }).first()).toBeVisible();
    }
  });
