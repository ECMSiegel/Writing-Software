import { test, expect, type Page } from "@playwright/test";
import { importSources } from "./helpers/addSource";

// SB-7: the rail on Bibliography, measured in every look. Written look ("Line
// rail", master D14): the rail marks where you are; no row or heading text is lit.

const LOOKS = ["default", "high-contrast"] as const;
type Look = (typeof LOOKS)[number];
type Line = { id: string; state: string };

async function start(page: Page, look: Look) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  if (look !== "default") {
    await page.addInitScript(
      (id) => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": id }) })),
      look,
    );
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  // A title page and three sections: the Chicago template's Title page, Introduction, Main text and Conclusion.
  await page.getByRole("button", { name: "Chicago", exact: true }).click();
  await page.getByLabel("Project title").fill(`Rail ${look}`);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  const manuscriptRows = page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main');
  await expect(manuscriptRows).toHaveText([/^Title page/, /^Introduction/, /^Main text/, /^Conclusion/]);
  // One source, the way a person adds one: the CSL JSON import.
  await importSources(page, [
    {
      id: "s0",
      type: "book",
      title: "Source number 1",
      author: [{ family: "Author", given: "A." }],
      publisher: "Press",
      "publisher-place": "Place",
      issued: { "date-parts": [[2001]] },
    },
  ]);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-row .entry-main').first().click();
}

/** Pointer away and focus off, so the shared hover/focus emphasis is not read as a lit state. */
async function quiet(page: Page) {
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function readLines(page: Page, group: string): Promise<Line[]> {
  return page.evaluate((groupId) => {
    const lines = [
      ...document.querySelectorAll(`.sidebar-groups .sidebar-group[data-group="${groupId}"] .spy-rail .spy-line`),
    ] as HTMLElement[];
    return lines.map((el) => ({ id: el.dataset.rowId ?? "", state: el.dataset.state ?? "" }));
  }, group);
}

async function litText(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--text)";
    document.querySelector(".sidebar")!.appendChild(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    const bold = [...document.querySelectorAll(".sidebar-groups .group-title")].filter(
      (el) => getComputedStyle(el).fontWeight === "700",
    ).length;
    const open = document.querySelectorAll(".sidebar-groups .sidebar-group[data-open]").length;
    const lit = [...document.querySelectorAll(".sidebar-groups .entry-main")].filter(
      (el) => getComputedStyle(el).color === text,
    ).length;
    return { bold, open, lit };
  });
}

for (const look of LOOKS) {
  test(`the rail marks the place on Bibliography (${look})`, async ({ page }) => {
    await start(page, look);
    const sidebarQuiet = async (pageName: string) => {
      await quiet(page);
      const lit = await litText(page);
      expect(lit.bold, `${look} ${pageName}: bold group titles`).toBe(0);
      expect(lit.open, `${look} ${pageName}: data-open groups`).toBe(0);
      expect(lit.lit, `${look} ${pageName}: entry names in the text colour`).toBe(0);
    };

    // Bibliography: the Research rail's first line.
    await page.locator('.sidebar-group[data-group="research"] .spy-line').first().click();
    await expect(page.locator(".bibliography-page")).toBeVisible();
    await quiet(page);
    const research = await readLines(page, "research");
    expect(research.filter((l) => l.state === "active").length, "Bibliography: one active research line").toBe(1);
    expect(research[0].state, "Bibliography: it is the first line").toBe("active");
    expect(research[0].id).toContain("bibliography");
    await sidebarQuiet("bibliography");
  });
}
