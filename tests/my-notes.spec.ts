import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { create, setPageView } from "./pages-helpers";

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/my27-shots" : "";

async function openPageSettings(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
}

async function captureSettings(page: Page) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: `${SHOTS}/notes-settings-${scheme}.png` });
  }
}

test("note placement and numbering are project settings with today's defaults", async ({ page }) => {
  await create(page, "Notes settings");
  await openPageSettings(page);

  const placement = page.locator('[data-setting="page.notes"]');
  const numbering = page.locator('[data-setting="page.noteNumbering"]');
  await expect(placement.getByRole("button", { name: "Note placement" })).toHaveText("Footnotes");
  await expect(numbering.getByRole("button", { name: "Note numbering" })).toHaveText("Continuous");
  await captureSettings(page);

  await placement.getByRole("button", { name: "Note placement" }).click();
  await page.getByRole("option", { name: "Endnotes", exact: true }).click();
  await numbering.getByRole("button", { name: "Note numbering" }).click();
  await page.getByRole("option", { name: "Restart each section", exact: true }).click();

  const projectSettings = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
    return key ? JSON.parse(localStorage.getItem(key) ?? "{}").documentSettings : null;
  });
  await expect.poll(projectSettings).toMatchObject({ notes: "end", noteNumbering: "per-section" });
});

// Two sections: Opening has notes a1 a2, Ending has b1 b2 (text-only notes, so no sources are needed).
async function seedTwoSections(page: Page, settings: Record<string, string>) {
  await page.evaluate((settings) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const section = (title: string, ids: string[]) => ({
      ...p.entries.find((e: { kind: string }) => e.kind === "section"),
      id: crypto.randomUUID(),
      title,
      content: {
        type: "doc",
        content: ids.map((id) => ({
          type: "paragraph",
          content: [{ type: "text", text: `Claim ${id}.` }, { type: "footnoteReference", attrs: { id } }],
        })),
      },
      text: ids.map((id) => `Claim ${id}.`).join("\n"),
    });
    p.entries = [section("Opening", ["a1", "a2"]), section("Ending", ["b1", "b2"])];
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = { ...(p.documentSettings ?? {}), ...settings };
    p.research = {
      sources: [],
      notes: [],
      footnotes: ["a1", "a2", "b1", "b2"].map((id) => ({ id, text: `Note ${id}`, sourceId: null })),
      autoShortNotes: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, settings);
  await page.reload();
  await setPageView(page, false);
}

const markers = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor", exact: true }).locator("[data-footnote-id]");
const markerNumbers = async (page: Page) => (await markers(page).allTextContents()).map(Number);
// The visible note rows as "number text" (the off-screen measuring copy is not inside .footnote-area).
const rows = (page: Page) =>
  page.locator(".footnote-area .footnote-row").evaluateAll((els) =>
    els.map((el) => `${el.querySelector(".footnote-number")?.textContent} ${(el.querySelector(".footnote-body")?.textContent ?? "").trim()}`),
  );
const openSection = (page: Page, title: string) =>
  page.locator(".entry-main").filter({ hasText: title }).click();

async function insertNoteAtEnd(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
}

test("defaults: Footnotes label and numbers run on across sections", async ({ page }) => {
  await create(page, "Notes defaults");
  await seedTwoSections(page, {});
  await openSection(page, "Opening");
  await expect(page.getByRole("region", { name: "Footnotes", exact: true })).toBeVisible();
  expect(await markerNumbers(page)).toEqual([1, 2]);
  await openSection(page, "Ending");
  expect(await markerNumbers(page)).toEqual([3, 4]);
  expect(await rows(page)).toEqual(["3 Note b1", "4 Note b2"]);
});

test("Endnotes: the note area is labelled Notes", async ({ page }) => {
  await create(page, "Notes label");
  await seedTwoSections(page, { notes: "end" });
  await openSection(page, "Opening");
  await expect(page.getByRole("region", { name: "Notes", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Footnotes", exact: true })).toHaveCount(0);
  expect(await markerNumbers(page)).toEqual([1, 2]);
  // Page view: no per-page areas; one "Endnotes" block follows the last paragraph (RP-19).
  await setPageView(page, true);
  await expect(page.getByRole("region", { name: "Endnotes", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Footnotes/ })).toHaveCount(0);
});

test("Restart each section: markers and rows start again at 1 in every section", async ({ page }) => {
  await create(page, "Notes restart");
  await seedTwoSections(page, { noteNumbering: "per-section" });
  await openSection(page, "Opening");
  expect(await markerNumbers(page)).toEqual([1, 2]);
  expect(await rows(page)).toEqual(["1 Note a1", "2 Note a2"]);
  await openSection(page, "Ending");
  await expect.poll(() => markerNumbers(page)).toEqual([1, 2]);
  expect(await rows(page)).toEqual(["1 Note b1", "2 Note b2"]);
});

for (const [name, settings, before, after] of [
  ["continuous", {}, [[1, 2], [3, 4]], [[1, 2, 3], [4, 5]]],
  ["per-section", { noteNumbering: "per-section" }, [[1, 2], [1, 2]], [[1, 2, 3], [1, 2]]],
] as const) {
  test(`adding then deleting a footnote renumbers (${name}, Endnotes)`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
    await create(page, `Notes renumber ${name}`);
    await seedTwoSections(page, { notes: "end", ...settings });
    await openSection(page, "Opening");
    expect(await markerNumbers(page)).toEqual(before[0]);
    // A new note at the end of the first section is number 3 there; in continuous numbering it pushes the next section on.
    await insertNoteAtEnd(page);
    await expect(page.getByLabel("Footnote 3 text")).toBeFocused();
    await expect.poll(() => markerNumbers(page)).toEqual(after[0]);
    await expect.poll(async () => (await rows(page)).map((r) => r.split(" ")[0])).toEqual(after[0].map(String));
    await openSection(page, "Ending");
    await expect.poll(() => markerNumbers(page)).toEqual(after[1]);
    expect((await rows(page)).map((r) => r.split(" ")[0])).toEqual(after[1].map(String));
    await openSection(page, "Opening");
    // Deleting the empty new note (Backspace in its empty row) puts every number back.
    await page.locator(".footnote-area .footnote-row").nth(2).locator(".footnote-body").focus();
    await page.keyboard.press("Enter"); // an empty note row has no size to click
    await expect(page.getByLabel("Footnote 3 text")).toBeFocused();
    await page.keyboard.press("Backspace");
    await expect.poll(() => markerNumbers(page)).toEqual(before[0]);
    await expect.poll(() => rows(page)).toEqual([`${before[0][0]} Note a1`, `${before[0][1]} Note a2`]);
    await openSection(page, "Ending");
    await expect.poll(() => markerNumbers(page)).toEqual(before[1]);
    expect(await rows(page)).toEqual(before[1].map((n, i) => `${n} Note b${i + 1}`));
  });
}

// Screenshots for the notes file; run with MY27_EDITOR_SHOTS=1.
test("editor screenshots: Endnotes with restarting numbers, light and dark", async ({ page }, testInfo) => {
  test.skip(!process.env.MY27_EDITOR_SHOTS, "only when asked for screenshots");
  await create(page, "Notes shots");
  await seedTwoSections(page, { notes: "end", noteNumbering: "per-section" });
  await openSection(page, "Ending");
  await expect.poll(() => markerNumbers(page)).toEqual([1, 2]);
  await expect(page.getByRole("region", { name: "Notes", exact: true })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`my27-notes-${scheme}.png`) });
  }
});
