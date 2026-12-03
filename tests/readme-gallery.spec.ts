import { test, expect, type Locator, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { setPageView } from "./pages-helpers";

// README gallery (board task T495). Only runs with README_SHOTS=1:
//   README_SHOTS=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/readme-gallery.spec.ts --workers 1 [--grep "G07"]
// Test "G00" builds the demo project ("The Erie Canal and the Making of New York") through the app's own UI in the
// browser preview (isolated test storage, never a real project) and saves the preview storage to a file in the
// cache folder. Every other test (one per shot group, G01 .. G18) starts from that saved storage, so one failing
// group never costs the others. Output: docs/evidence/readme/gallery/<nn>-<topic>-<light|dark>.png, 1440 x 900 at
// device scale factor 2 unless a group says otherwise. The six images one folder up are never touched.

const OUT = "docs/evidence/readme/gallery";
const CACHE = "node_modules/.cache/personal-word-beta";
const STATE = `${CACHE}/T495-state.json`;
const PROBLEMS = `${CACHE}/T495-problems.log`;
const TITLE = "The Erie Canal and the Making of New York";
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const sidebar = (page: Page) => page.locator(".sidebar");
const groupTitle = (page: Page, name: string) =>
  page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
const customHeader = (page: Page) =>
  page.locator('.sidebar-groups [data-group-kind="manuscript"]:not([data-group="manuscript"])');

const PROSE: Record<string, string[]> = {
  Introduction: [
    "In the autumn of 1825 a cannon was fired at Buffalo, and the sound was passed from gun to gun down the length of the Hudson until it reached New York harbor, some eighty minutes later. The signal announced that the Erie Canal was open. A ditch four feet deep and forty feet wide now joined Lake Erie to the Atlantic, and with it the farms of the interior to the wharves of Manhattan.",
    "This paper argues that the canal did more than lower the price of moving wheat. It changed which city the country looked to for credit, for news and for newcomers. Before 1825 New York was one port among several on the coast. Within a generation it was the first city of the continent, and the canal was the road it had been waiting for.",
    "The argument proceeds in four parts. The first describes how a state with no engineering school and little money built the longest canal in the world. The second follows the towns that grew up along the towpath. The third turns to the labor and the debts behind the project, and the last asks what the canal left New York when the railroads arrived.",
  ],
  "Building the Ditch": [
    "Digging began at Rome on the Fourth of July, 1817. The state had no trained canal engineers, so the first surveyors were judges and lawyers who learned the work by doing it, and the first miles taught them more than any book could. They invented a stump puller that let a few men clear trees from the right of way in a day, and they mixed a cement that hardened under water from local limestone.",
    "Most of the labor was done by hand, by farmers working through the slack months and, increasingly, by Irish immigrants who lived in camps beside the line. The hardest stretches were the swamps near Montezuma, where fever emptied the camps each summer, and the rock ridge at Lockport, where a flight of five double locks lifted boats sixty feet up the escarpment.",
    "Governor DeWitt Clinton, who had staked his career on the project, was mocked by opponents who called it Clinton's Ditch. The state borrowed the money itself after Congress and the banks of Philadelphia declined to help. When the last section opened, the whole canal ran three hundred and sixty-three miles from Albany to Buffalo and had cost about seven million dollars.",
  ],
  "Towns on the Towpath": [
    "Where the canal went, towns appeared. Rochester, a mill village of a few hundred in 1815, had more than nine thousand people by 1830 because its flour could now reach the seaboard. Syracuse grew around the salt works that shipped by water, and Buffalo, a burned village at the end of a lake, became a grain port overnight.",
    "Freight that had cost a hundred dollars a ton by wagon cost under ten by canal boat, and the trip from Buffalo to Albany shrank from weeks to about a week. Farmers sold into a larger market, and manufactured goods flowed back west. The canal also carried people: by one traveler's count the packet boats were crowded every day of the season.",
    "Life on the towpath had a rhythm of its own. Boys walked beside the mules for a few dollars a month, boat captains competed for the right of way at each lock, and a low bridge was a danger that every passenger learned to respect. The canal's own culture of songs, slang and rivalries spread far beyond the water.",
  ],
  Conclusion: [
    "The canal paid for itself within a decade. Tolls retired the state's debt ahead of schedule, and the surplus financed a widening of the channel that had to be started almost as soon as the first one was finished. For New York City the result was decisive: by 1840 more than half the nation's foreign trade passed through its harbor.",
    "The railroads soon took the passengers and then much of the freight, yet the canal route remained the best grade across the Appalachian barrier, and the rail lines followed it. The towns it made are still where it put them. The canal's lasting lesson may be that a public work, built carefully and paid for honestly, can change where a country's center of gravity lies.",
  ],
  "Immigration and Labor": [
    "Between 1817 and 1825 thousands of laborers, many of them newly arrived from Ireland, worked on the canal for about eighty cents a day and a ration of whiskey. When the work was done, many stayed in the new towns along the line and became their first large working class.",
    "Their story is harder to document than the engineers', because few of them wrote anything down. Payrolls, church registers and the occasional newspaper complaint are what remains, and they are used here with care.",
  ],
  "Taxes and Tolls": [
    "The state's decision to borrow rather than wait for federal help tied the canal to the credit of New York. Bonds sold in London and in the new money market on Wall Street funded the work, and the tolls that followed repaid them.",
    "That arrangement made the canal an unusual thing in its day: a public project that was expected to earn its keep, and did.",
  ],
};

const SOURCES = [
  {
    id: "ellison-1927",
    type: "book",
    title: "The Long Ditch: Building the Erie Canal",
    author: [{ given: "Margaret", family: "Ellison" }],
    publisher: "Hudson River Press",
    "publisher-place": "Albany",
    issued: { "date-parts": [[1927]] },
  },
  {
    id: "lindqvist-1961",
    type: "article-journal",
    title: "Tolls and Debt: Financing the Erie Canal",
    author: [{ given: "Anders", family: "Lindqvist" }],
    "container-title": "Journal of Early Republic Economics",
    volume: "14",
    issue: "2",
    page: "112-139",
    issued: { "date-parts": [[1961]] },
  },
  {
    id: "state-1826",
    type: "book",
    title: "Report of the Canal Commissioners of the State of New York",
    author: [{ literal: "New York State Canal Commission" }],
    publisher: "E. and E. Hosford",
    "publisher-place": "Albany",
    issued: { "date-parts": [[1826]] },
  },
];

const OTHER_PROJECTS = [
  "Harbor Stories",
  "Lecture Notes: American History",
  "Letters Home, 1862",
  "Field Notes: Hudson Highlands",
  "Grant Application Draft",
  "Old Harbor Draft",
];

// ---------------------------------------------------------------- helpers

async function settle(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" && a.playState !== "pending"),
  );
  await page.waitForTimeout(250);
}

/** Pointer parked on the empty right edge of the window: no hover, tooltip or focus ring leftovers. */
async function park(page: Page) {
  await page.mouse.move(1436, 540);
}

type Clip = { x: number; y: number; width: number; height: number };
type Snap = { clip?: Clip; park?: boolean; caret?: boolean };

/** One picture in the current state, light then dark, without closing anything that is open. */
async function snap(page: Page, name: string, opts: Snap = {}) {
  await mkdir(OUT, { recursive: true });
  if (opts.park !== false) await park(page);
  // The browser preview's own "writing is stored in this browser only" line is a test-build artefact: hide it.
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("p, small, div, span")))
      if (el.children.length === 0 && /^Browser preview/.test(el.textContent ?? "")) el.style.visibility = "hidden";
  });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await settle(page);
    await page.screenshot({
      path: `${OUT}/${name}-${scheme}.png`,
      clip: opts.clip,
      caret: opts.caret ? "initial" : "hide",
    });
  }
  await page.emulateMedia({ colorScheme: "light" });
  await settle(page);
}

/** Closes menus, popovers and focus, then snaps. */
async function snapClean(page: Page, name: string, opts: Snap = {}) {
  await page.keyboard.press("Escape");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await dismissNotices(page);
  await snap(page, name, opts);
}

async function dismissNotices(page: Page) {
  for (let i = 0; i < 4; i++) {
    const n = page.locator(".notice");
    if (!(await n.count())) return;
    const x = n.first().getByRole("button", { name: /Dismiss|Close/ });
    if (await x.count()) await x.first().click().catch(() => undefined);
    else break;
  }
  await page.waitForTimeout(150);
}

const problems: string[] = [];
async function attempt(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error) {
    problems.push(`${label}: ${String(error).split("\n").slice(0, 3).join(" | ")}`);
  }
}
async function finish(group: string) {
  if (!problems.length) return;
  await mkdir(CACHE, { recursive: true });
  await appendFile(PROBLEMS, `## ${group}\n${problems.map((p) => `- ${p}`).join("\n")}\n`);
  const copy = [...problems];
  problems.length = 0;
  throw new Error(`${group}: ${copy.length} sub-shot(s) failed\n${copy.join("\n")}`);
}

async function addNamed(page: Page, button: string, title: string) {
  await page.getByRole("button", { name: button, exact: true }).first().click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function write(page: Page, paragraphs: string[]) {
  await editor(page).click();
  for (const [i, text] of paragraphs.entries()) {
    if (i) await page.keyboard.press("Enter");
    await page.keyboard.insertText(text);
  }
}

async function endOfText(page: Page) {
  const last = editor(page).locator("p").last();
  const box = (await last.boundingBox())!;
  await page.mouse.click(box.x + box.width - 2, box.y + box.height - 4);
  await page.keyboard.press("End");
}

const row = (page: Page, title: string) =>
  sidebar(page).locator(".entry-row .entry-main").filter({ hasText: new RegExp(`^${title}`) });

async function openRow(page: Page, title: string) {
  await row(page, title).first().click();
  await expect(editor(page)).toBeVisible();
}

async function openBeside(page: Page, title: string) {
  await row(page, title).first().hover();
  await page.getByRole("button", { name: `Open ${title} beside` }).click();
}

async function setHeaderColour(page: Page, header: Locator, colours: string[]) {
  await header.locator(".group-title").click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const radios = menu.getByRole("group", { name: "Colour", exact: true }).getByRole("menuitemradio");
  const names = await radios.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent ?? ""));
  const pick = colours.map((c) => names.indexOf(c)).find((i) => i >= 0);
  if (pick === undefined) throw new Error(`no swatch among ${colours.join("/")}; menu has ${names.join(", ")}`);
  await radios.nth(pick).click();
  await expect(menu).toHaveCount(0);
}

async function makeSection(page: Page, name: string) {
  await addNamed(page, "New section", name);
  await write(page, PROSE[name]);
}

async function newProject(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor(page)).toBeVisible();
  await write(page, [text]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
}

/** Loads the saved demo storage (once per page, so a reload inside a test keeps that test's changes), then opens the demo. */
async function openDemo(page: Page, firstRow: string | null = "Towns on the Towpath") {
  const dump = JSON.parse(await readFile(STATE, "utf8")) as Record<string, string>;
  await page.addInitScript((data: Record<string, string>) => {
    if (sessionStorage.getItem("gallery.seeded")) return;
    sessionStorage.setItem("gallery.seeded", "1");
    localStorage.clear();
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, dump);
  await page.goto("/");
  await page.waitForSelector(".library, .sidebar");
  if (await page.locator(".library").count()) {
    await page.getByText(/^The Erie Canal and the Ma/).first().click();
  }
  await expect(sidebar(page)).toBeVisible();
  if (firstRow) await openRow(page, firstRow);
  await dismissNotices(page);
}

async function openSettings(page: Page, tab?: string) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  if (tab) await page.getByRole("tab", { name: tab, exact: true }).click();
  await settle(page);
}

async function closeSettings(page: Page, section = "Towns on the Towpath") {
  await openRow(page, section);
}

/** A choice setting rendered either as a drop-down (button + options) or as a row of buttons. */
async function choose(page: Page, id: string, label: string, option: string) {
  const rowEl = page.locator(`[data-setting="${id}"]`);
  await rowEl.scrollIntoViewIfNeeded();
  const dd = rowEl.getByRole("button", { name: label });
  if (await dd.count()) {
    await dd.first().click();
    await page.getByRole("option", { name: option, exact: true }).click();
    await expect(page.locator('.popover[data-state="closing"]')).toHaveCount(0);
  } else {
    await rowEl.getByRole("radio", { name: option, exact: true }).or(rowEl.getByRole("button", { name: option, exact: true })).first().click();
  }
}

async function setColour(page: Page, id: string, value: string, dropdown?: string) {
  const rowEl = page.locator(`[data-setting="${id}"]`);
  await rowEl.scrollIntoViewIfNeeded();
  if (dropdown) {
    await rowEl.getByRole("button", { name: dropdown, exact: true }).click();
    await page.getByRole("option", { name: "Custom", exact: true }).click();
  }
  await rowEl.locator('input[type="color"]').fill(value);
}

async function dragRow(page: Page, from: Locator, to: Locator) {
  const f = await from.boundingBox();
  const t = await to.boundingBox();
  if (!f || !t) throw new Error("drag rows not laid out");
  const x = f.x + f.width / 2;
  const y = f.y + f.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 12, { steps: 4 });
  await page.mouse.move(t.x + t.width / 2, t.y + 4, { steps: 12 });
}

const PROJECTS_CLIP: Clip = { x: 0, y: 0, width: 1440, height: 760 };

// ---------------------------------------------------------------- tests

test.describe("README gallery", () => {
  test.skip(!process.env.README_SHOTS, "README gallery: run with README_SHOTS=1");
  test.use({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
    colorScheme: "light",
    actionTimeout: 10_000,
  });
  test.beforeEach(({}, info) => {
    test.setTimeout(info.title.startsWith("G00") ? 360_000 : 150_000);
  });

  test("G00 demo project and saved storage", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem(
        "folio.workspace.appearance",
        JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
      );
    });
    await page.goto("/");

    for (const [i, other] of OTHER_PROJECTS.entries()) {
      await newProject(page, other, i % 2 ? "Notes for the next meeting." : "Notes for the first meeting.");
      await page.getByRole("button", { name: "Projects", exact: true }).click();
    }

    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill(TITLE);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(editor(page)).toBeVisible();

    await page.getByRole("button", { name: "Rename section" }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Introduction");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Introduction");
    await write(page, PROSE.Introduction);

    await makeSection(page, "Building the Ditch");
    await makeSection(page, "Towns on the Towpath");
    await makeSection(page, "Conclusion");

    for (const text of [
      "An early draft opened with the cannons along the Hudson, but the paragraph read like a postcard.",
      "A possible aside on the packet-boat songs; it needs a real citation before it can stay.",
    ]) {
      await endOfText(page);
      await page.keyboard.press("Enter");
      await page.keyboard.insertText(text);
      await editor(page).locator("p").last().click({ clickCount: 3 });
      await page.getByRole("button", { name: "Keep as fragment" }).click();
    }
    await expect(groupTitle(page, "Fragments")).toBeVisible();

    await addNamed(page, "Add header", "Part two");
    await addNamed(page, "New section in Part two", "Immigration and Labor");
    await write(page, PROSE["Immigration and Labor"]);
    await addNamed(page, "New section in Part two", "Taxes and Tolls");
    await write(page, PROSE["Taxes and Tolls"]);
    await setHeaderColour(page, customHeader(page), ["Purple"]);

    await openRow(page, "Building the Ditch");
    await groupTitle(page, "Research").click();
    await expect(page.locator(".research-panel")).toBeVisible();
    await page.getByLabel("Zotero CSL JSON file").setInputFiles({
      name: "sources.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(SOURCES)),
    });
    await expect(page.getByRole("dialog", { name: "Import Zotero sources" })).toBeVisible();
    await page.getByRole("button", { name: "Add sources", exact: true }).click();
    await expect(page.locator(".source-item")).toHaveCount(3);
    await dismissNotices(page);

    await endOfText(page);
    await page.locator(".source-item", { hasText: "The Long Ditch" }).locator(".source-toggle").click();
    await page.getByRole("button", { name: "Cite here", exact: true }).click();
    await expect(editor(page).locator("[data-footnote-id]")).toHaveCount(1);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

    // A few more saves so the history slider has something to slide through: a short edit and its undo, three times.
    await openRow(page, "Conclusion");
    for (const word of [" Revised.", " Checked.", " Final."]) {
      await editor(page).click();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.insertText(word);
      await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
      await page.waitForTimeout(1200);
      for (let i = 0; i < word.length; i++) await page.keyboard.press("Backspace");
      await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
      await page.waitForTimeout(1200);
    }
    await groupTitle(page, "Research").click().catch(() => undefined);
    await openRow(page, "Towns on the Towpath");
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

    await mkdir(CACHE, { recursive: true });
    const dump = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
    await writeFile(STATE, JSON.stringify(dump));
    expect(Object.keys(dump).some((k) => k.startsWith("folio.preview.project."))).toBe(true);
  });

  // 01 -- every Settings tab and the search
  test("G01 settings tabs", async ({ page }) => {
    await openDemo(page);
    await openSettings(page);
    const tabs: [string, string][] = [
      ["General", "general"], ["Appearance", "appearance"], ["Writing", "writing"], ["Page", "page"],
      ["Sidebar", "sidebar"], ["Shortcuts", "shortcuts"], ["Goals", "goals"], ["Storage", "storage"],
    ];
    for (const [name, slug] of tabs) {
      await attempt(`tab ${name}`, async () => {
        await page.getByRole("tab", { name, exact: true }).click();
        if (slug === "goals") {
          await page.getByLabel("Total word goal").fill("5000");
          await page.getByLabel("Daily word goal").fill("400");
        }
        await settle(page);
        await snapClean(page, `01-settings-${slug}`);
      });
    }
    await attempt("search", async () => {
      await page.getByRole("tab", { name: "Appearance", exact: true }).click();
      await page.getByRole("searchbox", { name: "Search settings" }).fill("floating");
      await expect(page.getByRole("region", { name: "Search results" })).toBeVisible();
      await snap(page, "01-settings-search");
    });
    await finish("G01");
  });

  // 02 -- Appearance
  test("G02 appearance", async ({ page }) => {
    await openDemo(page);
    await openSettings(page, "Appearance");
    await attempt("palette plain", async () => {
      await page.getByRole("button", { name: "Plain", exact: true }).click();
      await snapClean(page, "02-appearance-palette-plain");
    });
    await attempt("palette color", async () => {
      await page.getByRole("button", { name: "Color", exact: true }).click();
      await snapClean(page, "02-appearance-palette-color");
    });
    await attempt("interface font", async () => {
      const dd = page.getByRole("button", { name: "Interface font", exact: true });
      await dd.scrollIntoViewIfNeeded();
      await dd.click();
      await expect(page.getByRole("listbox")).toBeVisible();
      await settle(page);
      await snap(page, "02-appearance-font-menu");
      const options = page.getByRole("option");
      const n = await options.count();
      await options.nth(Math.min(2, n - 1)).click();
      await settle(page);
      await snapClean(page, "02-appearance-font-changed");
      // Back to the default (first) font so the later Appearance pictures compare like with like.
      await dd.scrollIntoViewIfNeeded();
      await dd.click();
      await page.getByRole("option").first().click();
      await expect(page.locator('.popover[data-state="closing"]')).toHaveCount(0);
    });
    await attempt("density", async () => {
      await choose(page, "appearance.density", "Interface density", "Compact");
      await snapClean(page, "02-appearance-density-compact");
      await choose(page, "appearance.density", "Interface density", "Roomy");
      await snapClean(page, "02-appearance-density-roomy");
      await choose(page, "appearance.density", "Interface density", "Regular");
    });
    await attempt("text size", async () => {
      await choose(page, "text.scale", "Interface text size", "Largest");
      await snapClean(page, "02-appearance-text-largest");
      await choose(page, "text.scale", "Interface text size", "Default");
    });
    await attempt("colours", async () => {
      // The Accent colour setting colours the Plain palette only (docs/limitations.md, MY17).
      const plain = page.getByRole("button", { name: "Plain", exact: true });
      await plain.scrollIntoViewIfNeeded();
      await plain.click();
      await setColour(page, "accent", "#b5532f", "Accent colour");
      await setColour(page, "desk.colour", "#d8d0c0", "Desk colour");
      await setColour(page, "page.colour", "#fbf4e4", "Page colour");
      await settle(page);
      await snapClean(page, "02-appearance-colours-settings");
      await closeSettings(page);
      await setPageView(page, true);
      await snapClean(page, "02-appearance-colours-page");
    });
    await finish("G02");
  });

  // 03 -- header colours
  test("G03 header colours", async ({ page }) => {
    await openDemo(page);
    await attempt("swatch row menu", async () => {
      await groupTitle(page, "Fragments").click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
      await page.getByRole("menu").getByRole("group", { name: "Colour", exact: true }).scrollIntoViewIfNeeded().catch(() => undefined);
      await settle(page);
      await snap(page, "03-header-colour-menu");
      await page.keyboard.press("Escape");
    });
    await attempt("several coloured headers", async () => {
      const frag = page.locator('.sidebar-group[data-group="fragments"]');
      // Away from the defaults (blue, green, orange, purple) so the change reads at a glance.
      await setHeaderColour(page, frag, ["Purple"]);
      const ms = page.locator('.sidebar-group[data-group="manuscript"]');
      await setHeaderColour(page, ms, ["Red"]);
      await setHeaderColour(page, customHeader(page), ["Teal"]);
      await snapClean(page, "03-header-colours-sidebar");
    });
    await finish("G03");
  });

  // 04 -- sidebar
  test("G04 sidebar", async ({ page }) => {
    await openDemo(page);
    await attempt("list vs cards", async () => {
      await snapClean(page, "04-sidebar-list");
      for (const group of ["manuscript", "fragments"]) {
        const heading = page.locator(`.sidebar-group[data-group="${group}"] .group-heading`);
        await heading.hover();
        await page.locator(`.sidebar-group[data-group="${group}"] .group-title`).focus();
        const label = group[0].toUpperCase() + group.slice(1);
        await page.getByRole("button", { name: `Show ${label} cards` }).click();
        await expect(page.locator(`.sidebar-group[data-group="${group}"]`)).toHaveClass(/cards-view/);
      }
      await snapClean(page, "04-sidebar-cards");
      for (const group of ["manuscript", "fragments"]) {
        const heading = page.locator(`.sidebar-group[data-group="${group}"] .group-heading`);
        await heading.hover();
        await page.locator(`.sidebar-group[data-group="${group}"] .group-title`).focus();
        const label = group[0].toUpperCase() + group.slice(1);
        await page.getByRole("button", { name: new RegExp(`Show ${label} list`) }).click();
      }
    });
    await attempt("multi select", async () => {
      await row(page, "Introduction").first().click();
      await row(page, "Towns on the Towpath").first().click({ modifiers: ["Shift"] });
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect(page.locator('.sidebar [aria-selected="true"], .sidebar .is-selected')).not.toHaveCount(0);
      await settle(page);
      await snap(page, "04-sidebar-multiselect");
      await page.keyboard.press("Escape");
      await row(page, "Towns on the Towpath").first().click();
    });
    await attempt("bottom rows mid-drag", async () => {
      const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
      const read = page.locator('.sidebar-bottom-groups > [data-group="read"]');
      const from = (await history.boundingBox())!;
      const target = (await read.boundingBox())!;
      const x = from.x + from.width / 2;
      await page.mouse.move(x, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, from.y + from.height / 2 - 8, { steps: 3 });
      await page.mouse.move(x, target.y + 2, { steps: 8 });
      await expect(page.locator('.sidebar-bottom-groups [data-group="history"][data-drag-state="lifted"]')).toHaveCount(1);
      await snap(page, "04-sidebar-bottom-rows-drag", { park: false });
      await page.mouse.up();
      await snapClean(page, "04-sidebar-bottom-rows-reordered");
    });
    await attempt("pinned and unpinned", async () => {
      await snapClean(page, "04-sidebar-pinned");
      await page.getByRole("button", { name: "Unpin sidebar" }).click();
      // The top-bar button reveals an unpinned sidebar, so hide it the way a person does: focus and pointer leave it.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.mouse.move(800, 450);
      await park(page);
      await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-revealed/);
      await settle(page);
      await snap(page, "04-sidebar-unpinned-hidden");
      await page.mouse.move(800, 450);
      await page.mouse.move(2, 450);
      await page.mouse.move(3, 450);
      await settle(page);
      await snap(page, "04-sidebar-unpinned-revealed", { park: false });
      await park(page);
    });
    await finish("G04");
  });

  test("G04b floating sidebar", async ({ page }) => {
    await page.setViewportSize({ width: 1800, height: 1000 });
    await openDemo(page);
    await attempt("floating", async () => {
      await setPageView(page, true);
      await openSettings(page, "Sidebar");
      await page.getByLabel("Floating sidebar and research").check();
      await closeSettings(page);
      await settle(page);
      await snapClean(page, "04-sidebar-floating");
    });
    await finish("G04b");
  });

  // 05 -- toolbar
  test("G05 toolbar", async ({ page }) => {
    await openDemo(page);
    await attempt("customise mid-drag", async () => {
      await openSettings(page, "Writing");
      const customise = page.getByRole("region", { name: "Customise toolbar" });
      await customise.scrollIntoViewIfNeeded();
      const rows = customise.locator("[data-toolbar-setting-group]");
      await rows.first().scrollIntoViewIfNeeded();
      // Put the "Toolbar" heading at the top of the scroller, clear of the top fade, so no heading is cut in half.
      await page.getByRole("heading", { name: "Toolbar", exact: true }).evaluate((h) => {
        let s = h.parentElement;
        while (s && !(s.scrollHeight > s.clientHeight && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
        if (s) s.scrollTop += h.getBoundingClientRect().top - s.getBoundingClientRect().top - 32;
      });
      await settle(page);
      const n = await rows.count();
      await dragRow(page, rows.nth(Math.min(3, n - 1)), rows.nth(1));
      await snap(page, "05-toolbar-customise-drag", { park: false });
      await page.mouse.up();
      await park(page);
      await snapClean(page, "05-toolbar-customise");
    });
    await attempt("narrow more menu", async () => {
      await closeSettings(page);
      await page.setViewportSize({ width: 900, height: 800 });
      await settle(page);
      const more = page.getByRole("button", { name: "More formatting", exact: true });
      await more.click();
      await expect(page.getByRole("dialog", { name: "More formatting" })).toBeVisible();
      await settle(page);
      await snap(page, "05-toolbar-more-narrow");
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 1440, height: 900 });
    });
    await finish("G05");
  });


  // 05b -- the magnifying dock needs motion on (the other groups run with Reduce Motion)
  test.describe("dock", () => {
    test.use({ reducedMotion: "no-preference" });
    test("G05b toolbar dock", async ({ page }) => {
      await openDemo(page);
      await attempt("dock", async () => {
        const toolbar = page.getByRole("toolbar", { name: "Formatting" });
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        const target = toolbar.getByRole("button", { name: /^Bold/ }).first();
        const b = (await target.boundingBox())!;
        await page.mouse.move(b.x + b.width / 2 - 60, b.y + b.height / 2);
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
        await page.waitForTimeout(700);
        await snap(page, "05-toolbar-dock", { park: false, clip: { x: 0, y: 0, width: 1440, height: 260 } });
      });
      await finish("G05b");
    });
  });

  // 06 -- writing surface
  test("G06 writing surface", async ({ page }) => {
    await openDemo(page);
    await attempt("page view", async () => {
      await setPageView(page, true);
      await snapClean(page, "06-surface-page-view");
      await setPageView(page, false);
      await snapClean(page, "06-surface-continuous");
    });
    await attempt("line length", async () => {
      await openSettings(page, "Page");
      await choose(page, "pageLayout.lineLength", "Line length", "50 characters");
      await closeSettings(page);
      await setPageView(page, false);
      await snapClean(page, "06-surface-line-50");
      await openSettings(page, "Page");
      await choose(page, "pageLayout.lineLength", "Line length", "110 characters");
      await closeSettings(page);
      await snapClean(page, "06-surface-line-110");
      await openSettings(page, "Page");
      await choose(page, "pageLayout.lineLength", "Line length", "70 characters");
      await closeSettings(page);
    });
    await attempt("current line, caret, selection", async () => {
      await openSettings(page, "Writing");
      const box = page.getByLabel("Tint the current line");
      await box.scrollIntoViewIfNeeded();
      await box.check();
      const blink = page.getByLabel("Blinking caret");
      if (await blink.isChecked()) await blink.uncheck();
      await setColour(page, "caret.colour", "#c0392b");
      await setColour(page, "selection.colour", "#f4d03f");
      await closeSettings(page);
      const p = editor(page).locator("p").nth(1);
      const b = (await p.boundingBox())!;
      await page.mouse.click(b.x + 220, b.y + 6);
      await page.waitForTimeout(300);
      await snap(page, "06-surface-current-line-caret", { caret: true });
      await p.locator("xpath=.").click({ clickCount: 3 });
      await page.waitForTimeout(300);
      await snap(page, "06-surface-selection-colour", { caret: true });
    });
    await attempt("paragraph look", async () => {
      // The current-line tint belongs to the caret picture only.
      await openSettings(page, "Writing");
      const tint = page.getByLabel("Tint the current line");
      await tint.scrollIntoViewIfNeeded();
      await tint.uncheck();
      await page.getByRole("tab", { name: "Page", exact: true }).click();
      await settle(page);
      await choose(page, "page.paragraphLook", "Paragraph look", "First-line indent");
      await closeSettings(page);
      await snapClean(page, "06-surface-paragraphs-indent");
      await openSettings(page, "Page");
      await choose(page, "page.paragraphLook", "Paragraph look", "Space between paragraphs");
      await closeSettings(page);
      await snapClean(page, "06-surface-paragraphs-space");
    });
    await attempt("typeface", async () => {
      await openSettings(page, "Page");
      for (const [option, slug] of [["Serif (Times New Roman)", "serif"], ["Mono (Courier New)", "mono"]] as const) {
        const dd = page.getByRole("button", { name: "On-screen typeface", exact: true });
        await dd.scrollIntoViewIfNeeded();
        await dd.click();
        await page.getByRole("option", { name: option, exact: true }).click();
        await closeSettings(page);
        await snapClean(page, `06-surface-typeface-${slug}`);
        await openSettings(page, "Page");
      }
    });
    await finish("G06");
  });

  // 07 -- footer
  test("G07 footer", async ({ page }) => {
    await openDemo(page);
    await openSettings(page, "Writing");
    await attempt("footer items", async () => {
      const list = page.locator('[data-setting="footer.items"]');
      await list.scrollIntoViewIfNeeded();
      const boxes = list.locator('input[type="checkbox"]');
      const n = await boxes.count();
      for (let i = 0; i < n; i++) await boxes.nth(i).check();
      await settle(page);
      await snap(page, "07-footer-settings-list");
      const reading = page.locator('[data-footer-item="readingTime"]');
      const words = page.locator('[data-footer-item="words"]');
      await dragRow(page, reading, words);
      await snap(page, "07-footer-settings-drag", { park: false });
      await page.mouse.up();
    });
    await attempt("footer shown", async () => {
      await closeSettings(page);
      await snapClean(page, "07-footer-several-items");
    });
    await finish("G07");
  });

  // 08 -- health popover
  test("G08 health popover", async ({ page }) => {
    await openDemo(page);
    await attempt("popover", async () => {
      await page.locator(".save-status").click();
      await expect(page.getByRole("dialog", { name: "Storage health" })).toBeVisible();
      await settle(page);
      await snap(page, "08-health-popover");
    });
    await finish("G08");
  });

  // 09 -- Focus mode
  test("G09 focus mode", async ({ page }) => {
    await openDemo(page);
    await attempt("focus", async () => {
      const p = editor(page).locator("p").nth(1);
      const b = (await p.boundingBox())!;
      await page.mouse.click(b.x + 200, b.y + 8);
      const button = page.getByRole("button", { name: "Focus mode", exact: true });
      if (!(await button.isVisible().catch(() => false))) await page.getByRole("button", { name: "More formatting", exact: true }).click();
      await button.click();
      await page.keyboard.press("Escape");
      await page.mouse.click(b.x + 200, b.y + 8);
      await page.waitForTimeout(500);
      await snap(page, "09-focus-mode");
    });
    await finish("G09");
  });

  // 10 -- shortcut keys editor
  test("G10 shortcuts", async ({ page }) => {
    await openDemo(page);
    await attempt("changed key", async () => {
      await openSettings(page, "Shortcuts");
      const section = page.getByRole("region", { name: "Shortcuts" });
      await section.getByLabel("Filter shortcuts").fill("Bold");
      const r = section.locator('[data-shortcut="bold"]');
      await r.getByRole("button", { name: "Change" }).click();
      await page.keyboard.press("Meta+Shift+g");
      await expect(r.locator(".shortcut-chord")).toHaveText("⇧⌘G");
      await settle(page);
      await snapClean(page, "10-shortcuts-changed-key");
    });
    await finish("G10");
  });

  // 11 -- command palette
  test("G11 command palette", async ({ page }) => {
    await openDemo(page);
    await attempt("palette", async () => {
      await editor(page).click();
      await page.keyboard.press("Meta+Shift+p");
      const palette = page.getByRole("dialog", { name: "Command palette" });
      await expect(palette).toBeVisible();
      await settle(page);
      await snap(page, "11-palette-open");
      await palette.getByRole("combobox", { name: "Search commands" }).fill("page");
      await settle(page);
      await snap(page, "11-palette-search");
    });
    await finish("G11");
  });

  // 12 -- find and replace across the project
  test("G12 find and replace", async ({ page }) => {
    await openDemo(page);
    await attempt("project search", async () => {
      await page.getByRole("textbox", { name: "Search project" }).fill("canal");
      await expect(page.locator(".find-hits")).toBeVisible();
      await settle(page);
      await snap(page, "12-find-results");
    });
    await attempt("replace dialog", async () => {
      await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Replace in project" })).toBeVisible();
      await dialog.getByLabel("Replace with").fill("waterway");
      await settle(page);
      await snap(page, "12-find-replace-dialog");
      await page.keyboard.press("Escape");
    });
    await finish("G12");
  });

  // 13 -- Projects page
  test("G13 projects page", async ({ page }) => {
    await openDemo(page, null);
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.locator(".library")).toBeVisible();
    const prow = (title: string) => page.locator(".project-row").filter({ hasText: title });
    const menuItem = (name: string) => page.getByRole("menu").getByRole("menuitem", { name, exact: true });
    await attempt("folders", async () => {
      await page.getByRole("button", { name: "New folder", exact: true }).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Course papers");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "New folder", exact: true }).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Letters and field notes");
      await page.keyboard.press("Enter");
      for (const [title, folder] of [
        [TITLE, "Course papers"], ["Lecture Notes: American History", "Course papers"],
        ["Letters Home, 1862", "Letters and field notes"], ["Field Notes: Hudson Highlands", "Letters and field notes"],
      ] as const) {
        await prow(title).first().click({ button: "right" });
        await menuItem("Move to folder…").click();
        await menuItem(folder).click();
        await dismissNotices(page);
      }
    });
    await attempt("subfolder", async () => {
      await page.locator("[data-folder-heading]").filter({ hasText: "Course papers" }).first().click({ button: "right" });
      await menuItem("New subfolder").click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type("Fall term");
      await page.keyboard.press("Enter");
      await prow("Lecture Notes: American History").first().click({ button: "right" });
      await menuItem("Move to folder…").click();
      await page.getByRole("menu").getByRole("menuitem", { name: /Fall term/ }).click();
      await dismissNotices(page);
    });
    await attempt("outline", async () => {
      await snapClean(page, "13-projects-outline", { clip: PROJECTS_CLIP });
    });
    await attempt("pins", async () => {
      for (const title of [TITLE, "Harbor Stories"]) {
        await prow(title).first().click({ button: "right" });
        await menuItem("Pin to top").click();
      }
      await dismissNotices(page);
      await snapClean(page, "13-projects-pins", { clip: PROJECTS_CLIP });
    });
    await attempt("sort menu", async () => {
      await page.getByRole("button", { name: "Sort projects" }).click();
      await expect(page.getByRole("menu", { name: "Sort projects" })).toBeVisible();
      await settle(page);
      await snap(page, "13-projects-sort-menu", { clip: PROJECTS_CLIP });
      await page.keyboard.press("Escape");
    });
    await attempt("multi-select menu", async () => {
      await prow("Grant Application Draft").first().locator(".outline-open").click({ modifiers: ["Meta"] });
      await prow("Old Harbor Draft").first().locator(".outline-open").click({ modifiers: ["Meta"] });
      await prow("Old Harbor Draft").first().click({ button: "right" });
      await expect(page.getByRole("menu")).toBeVisible();
      await settle(page);
      await snap(page, "13-projects-selection-menu", { clip: PROJECTS_CLIP, park: false });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    });
    await attempt("trash", async () => {
      await prow("Old Harbor Draft").first().click({ button: "right" });
      await menuItem("Move to Trash").click();
      await dismissNotices(page);
      await page.getByRole("button", { name: /Trash \(/ }).click();
      await expect(page.getByRole("dialog", { name: "Trash" })).toBeVisible();
      await settle(page);
      await snap(page, "13-projects-trash");
    });
    await finish("G13");
  });

  // 14 -- split view, two and three panes
  test("G14 split view", async ({ page }) => {
    await openDemo(page, "Building the Ditch");
    await attempt("two panes", async () => {
      await openBeside(page, "Towns on the Towpath");
      await expect(page.locator(".split-pane")).toHaveCount(2);
      await snapClean(page, "14-split-two-panes");
    });
    await attempt("three panes", async () => {
      // A third pane needs 420 px for each pane: a wide window.
      await page.setViewportSize({ width: 1800, height: 1000 });
      await row(page, "Conclusion").first().click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(3);
      await snapClean(page, "14-split-three-panes");
    });
    await finish("G14");
  });

  // 15 -- Versions panel with the history slider
  test("G15 history", async ({ page }) => {
    await openDemo(page, "Conclusion");
    await attempt("history slider", async () => {
      await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
      await page.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
      const slider = page.getByRole("slider", { name: "Slide through your automatic saves" });
      await expect(slider).toBeVisible();
      await snap(page, "15-history-latest");
      await slider.focus();
      await slider.press("ArrowLeft");
      await slider.press("ArrowLeft");
      await settle(page);
      await snap(page, "15-history-earlier", { park: false });
    });
    await finish("G15");
  });

  // 16 -- research panel
  test("G16 research", async ({ page }) => {
    await openDemo(page, "Building the Ditch");
    await attempt("research", async () => {
      await groupTitle(page, "Research").click();
      await expect(page.locator(".research-panel")).toBeVisible();
      await page.locator(".source-item", { hasText: "The Long Ditch" }).locator(".source-toggle").click();
      await snapClean(page, "16-research-source");
    });
    await finish("G16");
  });

  // 17 -- Read view and its display settings
  test("G17 read view", async ({ page }) => {
    await openDemo(page);
    await attempt("read paged", async () => {
      await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
      const read = page.locator(".manuscript-read");
      await expect(read).toBeVisible();
      const toggle = read.getByRole("button", { name: "Page view", exact: true });
      if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
      await snapClean(page, "17-read-page-view");
    });
    await attempt("read continuous", async () => {
      const read = page.locator(".manuscript-read");
      const toggle = read.getByRole("button", { name: "Page view", exact: true });
      if ((await toggle.getAttribute("aria-pressed")) !== "false") await toggle.click();
      await snapClean(page, "17-read-continuous");
    });
    await attempt("read display settings", async () => {
      const bar = page.getByRole("toolbar", { name: "Reading display" });
      await expect(bar).toBeVisible();
      await snapClean(page, "17-read-display-settings", { clip: { x: 0, y: 0, width: 1440, height: 260 } });
    });
    await finish("G17");
  });

  // 18 -- export menu
  test("G18 export menu", async ({ page }) => {
    await openDemo(page);
    await attempt("export menu", async () => {
      await page.locator(".export-menu-button").click();
      const menu = page.getByRole("menu", { name: "Export" });
      await expect(menu).toBeVisible();
      await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
      await snap(page, "18-export-menu");
    });
    await finish("G18");
  });
});

void existsSync;
