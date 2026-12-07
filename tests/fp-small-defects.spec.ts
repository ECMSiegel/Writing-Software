import { test, expect, type Page } from "@playwright/test";

// FP15 (docs/agent-work/2026-12-05-final-polish/PLAN.md): two small defects.
// 45c: the "Loaded 1 shortcut." line must be on screen after loading a key set in a short window.
// 60: Escape clears the picked rows on the Projects page wherever focus is on the page.

const A = "dddd0011-0000-4000-8000-000000000001";
const B = "dddd0012-0000-4000-8000-000000000002";
const C = "dddd0013-0000-4000-8000-000000000003";
const projects = [
  { id: A, title: "Alpha", createdAt: "2026-03-01T00:00:00.000Z", updatedAt: "2026-03-01T00:00:00.000Z" },
  { id: B, title: "Bravo", createdAt: "2026-02-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  { id: C, title: "Charlie", createdAt: "2026-04-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z" },
];

async function seed(page: Page) {
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.evaluate((list) => {
    for (const s of list)
      localStorage.setItem(
        "folio.preview.project." + s.id,
        JSON.stringify({ ...s, revision: 1, order: [], entries: [] }),
      );
    localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name", reverse: false }));
    localStorage.setItem(
      "folio.preview.library",
      JSON.stringify({ version: 1, folders: [], placement: {}, order: {} }),
    );
  }, projects);
  await page.reload();
  await expect(page.locator(".project-row").first()).toBeVisible();
}

const row = (page: Page, title: string) => page.locator(".project-row").filter({ hasText: title });
const selected = (page: Page) =>
  page.locator(".outline-row[data-selected]").evaluateAll((rows) =>
    rows.map((r) => r.querySelector(".project-name, .folder-name")!.textContent!.trim()),
  );
async function pickTwo(page: Page) {
  await row(page, "Alpha").locator(".outline-open").click({ modifiers: ["Meta"] });
  await row(page, "Bravo").locator(".outline-open").click({ modifiers: ["Meta"] });
  expect(await selected(page)).toEqual(["Alpha", "Bravo"]);
}

test("45c: the key set load line is on screen in a 700 px window", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const chooseFile = page.waitForEvent("filechooser");
  await section.getByRole("button", { name: "Load key set..." }).click();
  const fileChooser = await chooseFile;
  await fileChooser.setFiles({
    name: "one.pwkeys",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "personal-word-keys",
        version: 1,
        shortcuts: { bold: { key: "g", meta: true, shift: true } },
      }),
    ),
  });
  const status = section.getByRole("status");
  await expect(status).toContainText("Loaded 1 shortcut.");
  await expect(status).toBeInViewport();
});

test("60: Escape clears the picked rows from a row, from the page header, and from the empty search box", async ({ page }) => {
  await seed(page);

  // (a) focus on a row
  await pickTwo(page);
  await row(page, "Charlie").locator(".outline-open").focus();
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);

  // (b) focus on the page header (the Import writing button, outside the list)
  await pickTwo(page);
  await page.locator(".library-import").focus();
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);

  // (c) the search box open and empty
  await pickTwo(page);
  await page.getByRole("button", { name: "Search projects" }).click();
  await expect(page.getByRole("searchbox", { name: "Filter projects by title" })).toBeFocused();
  await page.keyboard.press("Escape");
  expect(await selected(page)).toEqual([]);

  // (d) the search box with text: the first Escape closes the search. Typing text already drops the
  // picks from the list (the rows leave the shown set, src/components/ProjectLibrary.tsx), so the
  // picks are empty by then; the search must still close.
  await pickTwo(page);
  await page.getByRole("button", { name: "Search projects" }).click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("a");
  await page.keyboard.press("Escape");
  await expect(page.locator(".library-search")).not.toHaveAttribute("data-open");
  expect(await selected(page)).toEqual([]);
});
