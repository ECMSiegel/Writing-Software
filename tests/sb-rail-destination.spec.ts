import { test, expect, type Page } from "@playwright/test";

// SB-7: the rail on Read, Bibliography and Comments, measured in every look. Written look ("Line
// rail", master D14): the rail marks where you are; no row or heading text is lit.

const LOOKS = ["default", "paper", "sepia", "night", "high-contrast"] as const;
type Look = (typeof LOOKS)[number];
type Line = { id: string; state: string; progress: boolean; bg: string; remainderCovers: boolean };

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
  // Title-page content, typed into the Title page.
  await manuscriptRows.first().click();
  await editor.click();
  await page.keyboard.type("Rail paper");
  await page.keyboard.press("Enter");
  await page.keyboard.type("A. Student");
  await expect(editor).toContainText("A. Student");
  // One source, the way a person adds one: the CSL JSON import.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "one.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        {
          id: "s0",
          type: "book",
          title: "Source number 1",
          author: [{ family: "Author", given: "A." }],
          publisher: "Press",
          "publisher-place": "Place",
          issued: { "date-parts": [[2001]] },
        },
      ]),
    ),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(1);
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
    return lines.map((el) => {
      const after = getComputedStyle(el, "::after");
      const m = /matrix\(([^,]+),/.exec(after.transform);
      const scale = m ? parseFloat(m[1]) : 1;
      return {
        id: el.dataset.rowId ?? "",
        state: el.dataset.state ?? "",
        progress: el.hasAttribute("data-progress"),
        bg: getComputedStyle(el).backgroundColor,
        remainderCovers: after.content !== "none" && el.hasAttribute("data-progress") && scale >= 0.99,
      };
    });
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

const stateSets: Record<string, string[]> = {};

for (const look of LOOKS) {
  test(`the rail marks the place on Read, Bibliography and Comments (${look})`, async ({ page }) => {
    await start(page, look);
    const table: string[] = [];
    const record = async (pageName: string, lines: Line[]) => {
      table.push(`${look} ${pageName}: ${JSON.stringify(lines)}`);
      stateSets[`${pageName}`] = [...(stateSets[`${pageName}`] ?? []), `${look}:${lines.map((l) => l.state).join(",")}`];
    };
    const sidebarQuiet = async (pageName: string) => {
      await quiet(page);
      const lit = await litText(page);
      expect(lit.bold, `${look} ${pageName}: bold group titles`).toBe(0);
      expect(lit.open, `${look} ${pageName}: data-open groups`).toBe(0);
      expect(lit.lit, `${look} ${pageName}: entry names in the text colour`).toBe(0);
    };

    // Read, at the top of the first section.
    await page.locator('.sidebar-bottom-groups .sidebar-group[data-group="read"] .group-title').click();
    await expect(page.locator(".manuscript-read")).toBeVisible();
    await page.locator(".manuscript-read").evaluate((el) => (el.scrollTop = 0));
    await quiet(page);
    const read = await readLines(page, "manuscript");
    await record("read", read);
    expect(read.length, "Read: the title page and three sections").toBe(4);
    expect(read.filter((l) => l.state === "active").length, "Read: one active manuscript line").toBe(1);
    expect(read[0].state, "Read at the top: the title page's line").toBe("active");
    await sidebarQuiet("read");

    // Bibliography: the Research rail's first line.
    await page.locator('.sidebar-group[data-group="research"] .spy-line').first().click();
    await expect(page.locator(".bibliography-page")).toBeVisible();
    await quiet(page);
    const research = await readLines(page, "research");
    await record("bibliography", research);
    expect(research.filter((l) => l.state === "active").length, "Bibliography: one active research line").toBe(1);
    expect(research[0].state, "Bibliography: it is the first line").toBe("active");
    expect(research[0].id).toContain("bibliography");
    await sidebarQuiet("bibliography");

    // Comments.
    await page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"] .group-title').click();
    await quiet(page);
    const comments = [...(await readLines(page, "manuscript")), ...(await readLines(page, "research"))];
    await record("comments", comments);
    expect(comments.filter((l) => l.state === "active").length, "Comments: no active line").toBe(0);
    await sidebarQuiet("comments");

    console.log(table.join("\n"));
  });
}

test("the five looks give the same line states on each page", () => {
  // Filled by the five tests above (one worker runs this file in order); empty or partial means they did not all run.
  expect(Object.keys(stateSets).sort(), "pages recorded").toEqual(["bibliography", "comments", "read"]);
  for (const [pageName, sets] of Object.entries(stateSets)) {
    expect(sets.map((s) => s.split(":")[0]).sort(), `${pageName}: looks recorded`).toEqual([...LOOKS].sort());
  }
  for (const [pageName, sets] of Object.entries(stateSets)) {
    const states = new Set(sets.map((s) => s.split(":")[1]));
    expect(states.size, `${pageName}: ${sets.join(" | ")}`).toBeLessThanOrEqual(1);
  }
});
