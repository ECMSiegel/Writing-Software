import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { checkSurface, inside } from "./look-surfaces/types";

// Card N8 (experiment): check whether labels or focus rings are cut at 1240x840 and 800x700,
// in light and dark mode, in both colour palettes (Plain = Black & White, and Color),
// across the Saved popover, Projects search, and intentionally shortened sidebar names with a tip.

const SIZES = [
  { width: 1240, height: 840 },
  { width: 800, height: 700 },
] as const;

const SCHEMES = ["light", "dark"] as const;
const PALETTES = [
  { label: "plain", value: "plain" },
  { label: "color", value: "color" },
] as const;

const LONG_FOLDER = "Archival manuscripts and editorial revisions across multiple drafts and volumes";
const LONG_PROJECT = "The Complete Archival Collection of Nineteenth Century Manuscripts and Editorial Revisions";

async function setAppearance(page: Page, scheme: "light" | "dark", palette: "plain" | "color") {
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(
    ([theme, pal]) => {
      localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme, palette: pal }));
    },
    [scheme, palette] as const,
  );
}

async function assertPaletteApplied(page: Page, palette: "plain" | "color") {
  if (palette === "color") {
    await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  } else {
    await expect(page.locator("html")).not.toHaveAttribute("data-palette", "color");
  }
}

async function uiFont(page: Page): Promise<string> {
  return page.evaluate(() => {
    const body = getComputedStyle(document.body);
    return `${body.fontSize} ${body.fontFamily}`;
  });
}

async function createBlankProject(page: Page, title: string, folderName?: string) {
  await page.goto("/");
  if (folderName) {
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    const input = page.locator(".folder-name-input");
    await expect(input).toBeVisible();
    await input.fill(folderName);
    await input.press("Enter");
    await expect(page.locator(".folder-row").filter({ hasText: folderName })).toBeVisible();
    const folderRow = page.locator(".folder-row").filter({ hasText: folderName });
    await folderRow.click({ button: "right" });
    await page.getByRole("menuitem", { name: "New project here", exact: true }).click();
  } else {
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
  }
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  return editor;
}

async function recordFinding(page: Page, testInfo: TestInfo, label: string, problems: string[]) {
  if (problems.length === 0) return;
  const font = await uiFont(page);
  const size = page.viewportSize()!;
  const shot = testInfo.outputPath(`${label}.png`);
  await page.screenshot({ path: shot });
  console.log(`N8 FINDING [${label}] (${size.width}x${size.height}, font: ${font}) screenshot: ${shot}`);
  for (const p of problems) console.log(`  - ${p}`);
}

for (const size of SIZES) {
  for (const scheme of SCHEMES) {
    for (const palette of PALETTES) {
      const tag = `${size.width}x${size.height}-${scheme}-${palette.label}`;

      test(`Saved popover (${tag})`, async ({ page }, testInfo) => {
        await page.setViewportSize(size);
        await setAppearance(page, scheme, palette.value);
        const editor = await createBlankProject(page, LONG_PROJECT, LONG_FOLDER);
        await assertPaletteApplied(page, palette.value);
        await editor.fill("Opening paragraph.");
        const mark = page.locator(".save-status");
        await expect(mark).toHaveText("Saved", { timeout: 10_000 });
        await mark.click();
        const popover = page.getByRole("dialog", { name: "Storage health" });
        await expect(popover).toBeVisible();
        await expect(popover.locator(".row-value").first()).not.toHaveText("Checking");

        const problems = await inside(page, [
          ".health-popover",
          ".health-popover .row",
          ".health-popover .row-label",
          ".health-popover .row-value",
          ".health-popover button",
        ]);
        await recordFinding(page, testInfo, `saved-popover-${tag}`, problems);
        expect(problems).toEqual([]);
      });

      test(`Projects search (${tag})`, async ({ page }, testInfo) => {
        await page.setViewportSize(size);
        await setAppearance(page, scheme, palette.value);
        const editor = await createBlankProject(page, LONG_PROJECT, LONG_FOLDER);
        await assertPaletteApplied(page, palette.value);
        await editor.fill(`Reference text mentioning ${LONG_PROJECT} in full.`);
        await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

        await page.getByRole("button", { name: "Projects", exact: true }).click();
        await expect(page.locator(".library")).toBeVisible();

        await page.getByRole("button", { name: "Search projects", exact: true }).click();
        const searchBox = page.getByRole("searchbox", { name: "Filter projects by title" });
        await expect(searchBox).toBeFocused();
        await searchBox.fill(LONG_PROJECT);

        await expect(page.locator(".outline-row").filter({ hasText: LONG_PROJECT })).toBeVisible();
        await expect(page.locator(".search-result").first()).toBeVisible({ timeout: 10_000 });

        const problems = await inside(page, [
          "#library-search-input",
          ".library-toolbar button",
          ".eyebrow",
          ".outline-header .outline-sort",
          ".outline-row .outline-open",
          ".outline-row .outline-title",
          ".outline-row .project-path",
          ".outline-row .outline-cell",
          ".search-result-project-title",
          ".search-result",
          ".search-result-title",
          ".search-result-snippet",
        ], { shortened: ".outline-title, .project-path" });
        // A name and its path are shortened, never squeezed away and never drawn over a column (`inside` sees neither).
        problems.push(...(await checkSurface(page, { name: "projects-search", open: async () => {}, checks: [
          { kind: "apart", items: [".outline-row .outline-title", ".outline-row .project-path", ".outline-row .outline-cell"] },
        ] })));
        await recordFinding(page, testInfo, `projects-search-${tag}`, problems);
        expect(problems).toEqual([]);
        expect((await page.locator(".outline-row .outline-title").boundingBox())!.width).toBeGreaterThan(120);
        // Shortened, so the whole name and path are in the shared tip by key.
        await searchBox.focus();
        await expect(async () => {
          await page.keyboard.press("Tab");
          await expect(page.locator(".outline-row .outline-open")).toBeFocused({ timeout: 100 });
        }).toPass();
        await expect(page.getByRole("tooltip")).toHaveText(`${LONG_PROJECT} -- ${LONG_FOLDER}`);
      });
    }
  }
}

test("long names in the sidebar are cut on purpose with a shared tip", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  const editor = await createBlankProject(page, "Sidebar long names");
  await editor.fill("Body text.");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });

  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .group-heading').hover();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(LONG_PROJECT);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const row = page.locator('.sidebar-group[data-group="manuscript"] .entry-main').filter({ hasText: LONG_PROJECT });
  await expect(row).toBeVisible();
  const isCut = await row.locator("span").first().evaluate((el) => el.scrollWidth > el.clientWidth);
  expect(isCut).toBe(true);

  // Make "Opening" active so Tab lands on it and ArrowDown moves to the long section without opening it.
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-main').filter({ hasText: "Opening" }).click();
  await page.getByPlaceholder("Find in project").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await expect(row).toBeFocused();
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveText(LONG_PROJECT);

  // First confirm the check catches the cut text without `shortened`, then passes when excused by the tip.
  expect(await inside(page, [".sidebar .entry-main span"])).not.toEqual([]);
  expect(await inside(page, [".sidebar .entry-main span"], { shortened: ".entry-main span" })).toEqual([]);
  expect(await inside(page, ['[role="tooltip"]'])).toEqual([]);
});

test("a name that just fits beside a short path is not cut", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const id = "eeee0001-0000-4000-8000-000000000001";
  const at = "2026-01-01T00:00:00.000Z";
  await page.goto("/");
  // A pinned project from a folder shows its path at rest.
  await page.evaluate(({ id, at }) => {
    localStorage.setItem("folio.preview.project." + id,
      JSON.stringify({ id, title: "Short", createdAt: at, updatedAt: at, revision: 1, order: [], entries: [] }));
    localStorage.setItem("folio.preview.library", JSON.stringify({
      version: 1, folders: [{ id: "f-essays", name: "Essays", parent: null }],
      placement: { [id]: "f-essays" }, order: {}, pins: [`p:${id}`],
    }));
  }, { id, at });
  await page.reload();
  const row = page.locator(".outline-band .project-row");
  await expect(row.locator(".project-path")).toHaveText("-- Essays");

  // Grow the title until it is a few px short of the room the path leaves it.
  const title = await row.evaluate((r) => {
    const cell = r.querySelector<HTMLElement>(".project-name")!;
    const words = document.createRange();
    words.selectNodeContents(r.querySelector(".project-path")!);
    const room = cell.getBoundingClientRect().width - words.getBoundingClientRect().width
      - parseFloat(getComputedStyle(cell).columnGap) - 4;
    const style = getComputedStyle(r.querySelector(".outline-title")!);
    const pen = document.createElement("canvas").getContext("2d")!;
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    let text = "n";
    while (pen.measureText(text + "n").width <= room) text += "n";
    return text;
  });
  await page.evaluate(({ id, title }) => {
    const key = "folio.preview.project." + id;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), title }));
  }, { id, title });
  await page.reload();
  await expect(row.locator(".outline-title")).toHaveText(title);
  expect(await inside(page, [".outline-band .project-row .outline-title", ".outline-band .project-row .project-path"])).toEqual([]);
});

test("no tip comes up while a cut row is dragged", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createBlankProject(page, LONG_PROJECT);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const name = page.locator(".project-row .outline-title");
  const tip = page.getByRole("tooltip");
  await name.hover();
  await expect(tip).toHaveText(LONG_PROJECT);
  const box = (await name.boundingBox())!;
  const y = box.y + box.height / 2;
  // The tip that was up goes when the drag starts, and resting mid-drag brings none.
  await page.mouse.move(box.x + 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 60, y + 4, { steps: 4 });
  await expect(tip).toHaveCount(0);
  await page.waitForTimeout(800);
  await expect(tip).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
});
