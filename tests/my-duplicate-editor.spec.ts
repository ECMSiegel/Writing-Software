import { expect, test, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// Two projects that share section ids (the shape a copy made before T483 has, seeded
// directly because Duplicate now mints fresh ids). The editor must still be its own per
// project: switching tabs between the two must never save one project's words over the
// other's (T478, built from the Opus probe P8).

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const rightEditor = (page: Page) => page.getByRole("textbox", { name: "Writing editor, right pane" });
const saved = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();
const tab = (page: Page, name: string) =>
  page.locator(".project-tab").filter({ hasText: new RegExp(`^${name}$`) }).locator("button").first();
const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

const projectRow = (page: Page, title: string) =>
  page.locator(".project-row").filter({ has: page.getByRole("button", { name: title, exact: true }) });

const SHARED_SECTION_IDS = ["5e000001-0000-4000-8000-000000000001", "5e000001-0000-4000-8000-000000000002"];
const SHARED_PROJECT_IDS = {
  Alpha: "5e000002-0000-4000-8000-000000000001",
  "Alpha copy": "5e000002-0000-4000-8000-000000000002",
};

// Seeds "Alpha" and "Alpha copy" with the SAME section ids in the preview store, then reloads.
async function seedSharedIds(page: Page) {
  await page.goto("/");
  await page.evaluate(
    ({ sections, projects }) => {
      const stamp = "2026-01-01T00:00:00.000Z";
      const section = (id: string, title: string, text: string) => ({
        id,
        kind: "section",
        title,
        text,
        updatedAt: stamp,
        origin: null,
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: text ? [{ type: "text", text }] : [] }],
        },
      });
      for (const [title, id] of Object.entries(projects)) {
        localStorage.setItem(
          "folio.preview.project." + id,
          JSON.stringify({
            id,
            title,
            createdAt: stamp,
            updatedAt: stamp,
            revision: 1,
            order: sections,
            entries: [section(sections[0], "Opening", "Alpha base"), section(sections[1], "Two", "")],
          }),
        );
      }
    },
    { sections: SHARED_SECTION_IDS, projects: SHARED_PROJECT_IDS },
  );
  await page.reload();
}

// Opens Alpha, then Alpha copy, so both are tabs and the copy is the one on screen.
async function openSharedPair(page: Page) {
  await projectRow(page, "Alpha").locator("button").first().click();
  await expect(editor(page)).toBeVisible();
  await setPageView(page, false);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha copy").locator("button").first().click();
  await expect(editor(page)).toBeVisible();
  await setPageView(page, false);
}

// The saved text of the project's first section, from the preview store.
const textOf = (page: Page, title: string) =>
  page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title !== t) continue;
      const e = p.entries.find((x: { id: string }) => x.id === p.order[0]);
      return JSON.stringify(e.content ?? e.text);
    }
    return null;
  }, title);

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("a project and its duplicate keep their own text after switching tabs and typing", async ({ page }) => {
  await seedSharedIds(page);
  await openSharedPair(page);
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPYEDIT");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await expect(editor(page)).toContainText("Alpha base");
  await expect(editor(page)).not.toContainText("COPYEDIT");

  for (let round = 0; round < 2; round++) {
    await tab(page, "Alpha copy").click();
    await expect(editor(page)).toContainText("Alpha base COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("C");
    await saved(page);
    await tab(page, "Alpha").click();
    await expect(editor(page)).not.toContainText("COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("A");
    await saved(page);
  }
  await page.waitForTimeout(1500);

  await page.reload();
  const a = await textOf(page, "Alpha");
  const c = await textOf(page, "Alpha copy");
  expect(a).toContain("Alpha baseAA");
  expect(a).not.toContain("COPYEDIT");
  expect(c).toContain("Alpha base COPYEDITCC");
  expect(c).not.toContain("baseA");
});

test("the same holds with split view on in both projects", async ({ page }) => {
  await seedSharedIds(page);
  await openSharedPair(page);
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPYEDIT");
  await rightEditor(page).click();
  await page.keyboard.type("copy right");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(editor(page)).not.toContainText("COPYEDIT");

  for (let round = 0; round < 2; round++) {
    await tab(page, "Alpha copy").click();
    await expect(editor(page)).toContainText("COPYEDIT");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("C");
    await rightEditor(page).click();
    await page.keyboard.type("c");
    await saved(page);
    await tab(page, "Alpha").click();
    await expect(editor(page)).not.toContainText("COPYEDIT");
    await expect(rightEditor(page)).not.toContainText("copy right");
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type("A");
    await rightEditor(page).click();
    await page.keyboard.type("a");
    await saved(page);
  }
  await page.waitForTimeout(1500);

  await page.reload();
  const a = await textOf(page, "Alpha");
  const c = await textOf(page, "Alpha copy");
  expect(a).not.toContain("COPYEDIT");
  expect(a).not.toContain("copy right");
  expect(c).toContain("COPYEDITCC");
  expect(c).not.toContain("baseA");
  const both = await page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      out[p.title] = JSON.stringify(p.entries.map((x: { content?: unknown; text?: unknown }) => x.content ?? x.text));
    }
    return out;
  });
  expect(both["Alpha"]).toContain("aa");
  expect(both["Alpha"]).not.toContain("cc");
  expect(both["Alpha copy"]).toContain("cc");
  expect(both["Alpha copy"]).not.toContain("aa");
});

test("a change dispatched in the outgoing editor after the switch never reaches the copy", async ({ page }) => {
  await seedSharedIds(page);
  await openSharedPair(page);
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" COPY");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await projectRow(page, "Alpha").locator("button").first().click();
  await expect(editor(page)).toContainText("base");
  await editor(page).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ALPHA");
  await saved(page);
  // When the outgoing (Alpha) editor leaves the page, before Tiptap's deferred destroy,
  // dispatch one change in it: what an awaited image insert or paste does if it resolves then.
  await page.evaluate(() => {
    const dom = document.querySelector('[aria-label="Writing editor"]') as HTMLElement & {
      editor: { commands: { insertContentAt(pos: number, text: string): void }; state: { doc: { content: { size: number } } } };
    };
    const ed = dom.editor;
    let fired = false;
    const mo = new MutationObserver(() => {
      if (dom.isConnected || fired) return;
      fired = true;
      ed.commands.insertContentAt(ed.state.doc.content.size - 1, "LATE");
      mo.disconnect();
    });
    mo.observe(document.body, { childList: true, subtree: true });
  });
  await tab(page, "Alpha copy").click();
  await expect(editor(page)).toContainText("COPY");
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(editor(page)).toBeVisible();
  expect(await textOf(page, "Alpha copy")).not.toContain("ALPHA");
  expect(await textOf(page, "Alpha copy")).toContain("base COPY");
  expect(await textOf(page, "Alpha copy")).not.toContain("LATE");
});
