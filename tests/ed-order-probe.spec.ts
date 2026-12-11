import { test, expect, type Page } from "@playwright/test";

// ED-10b probe (T755): is the browser preview's saved section order right after a sidebar delete,
// its undo and its redo? Each step is checked against everything the preview store holds for the
// project (the saved blob, the recovery journal and its entry copies, history), then the page is
// reloaded and the sidebar must show the same sections in the same order.
// Helpers copied from tests/ed-redo.spec.ts (setup and delete exactly as its case (j)).
async function createProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Order probe");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}
async function addSection(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
}
const row = (page: Page, title: string) =>
  page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title });
const titles = (page: Page) => page.locator('.sidebar-groups [data-group="manuscript"] .entry-row .entry-main > span');
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
async function deleteFromSidebar(page: Page, title: string) {
  await row(page, title).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: /^Delete/ });
  if (await confirm.count()) await confirm.first().click();
  await expect(titles(page)).not.toContainText([title]);
}
const undoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+z");
};
const redoKey = async (page: Page) => {
  await editorOf(page).click();
  await page.keyboard.press("ControlOrMeta+Shift+z");
};

type Store = {
  /** Every folio.* key in localStorage. */
  keys: string[];
  /** folio.preview.project.<id>: what the preview has saved. */
  saved: { revision: number; order: string[]; sections: string[]; orderTitles: string[] } | null;
  /** folio.recovery.<id>: the journal header, present only while a save is outstanding. */
  journal: { revision: number; order: string[]; entryIds: string[]; journaled: string[] } | null;
  /** folio.recovery-entry.<id>.*: journaled entry copies. */
  journalEntries: number;
  /** folio.preview.history.<id>: earlier saved revisions. */
  history: number[];
};
const store = (page: Page): Promise<Store> =>
  page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("folio.")).sort();
    const projectKey = keys.find((k) => k.startsWith("folio.preview.project."));
    if (!projectKey) return { keys, saved: null, journal: null, journalEntries: 0, history: [] };
    const p = JSON.parse(localStorage.getItem(projectKey)!);
    const titleOf = new Map<string, string>(p.entries.map((e: { id: string; title: string }) => [e.id, e.title]));
    const journalRaw = localStorage.getItem("folio.recovery." + p.id);
    const j = journalRaw ? JSON.parse(journalRaw) : null;
    const history = JSON.parse(localStorage.getItem("folio.preview.history." + p.id) ?? "[]") as { revision: number }[];
    return {
      keys,
      saved: {
        revision: p.revision,
        order: p.order,
        sections: p.entries.filter((e: { kind: string }) => e.kind === "section").map((e: { title: string }) => e.title),
        orderTitles: p.order.map((id: string) => titleOf.get(id) ?? `<missing ${id}>`),
      },
      journal: j && { revision: j.revision, order: j.order, entryIds: j.entryIds, journaled: j.journaled },
      journalEntries: keys.filter((k) => k.startsWith("folio.recovery-entry." + p.id + ".")).length,
      history: history.map((h) => h.revision),
    };
  });

/** Waits until no save is outstanding (the journal is cleared only once its revision is on disk). */
async function settled(page: Page) {
  await expect.poll(async () => {
    const s = await store(page);
    return s.journal === null && s.journalEntries === 0;
  }, { timeout: 10_000 }).toBe(true);
  return store(page);
}

/** The saved order, read back as titles, equals the sidebar; the order holds every saved section once. */
async function checkSaved(page: Page, label: string, expected: string[]) {
  const sidebar = await titles(page).allTextContents();
  expect(sidebar, `${label}: sidebar`).toEqual(expected);
  const s = await settled(page);
  console.log(`[ED-10b] ${label} settled:`, JSON.stringify(s));
  expect(s.saved, `${label}: saved project`).not.toBeNull();
  expect(s.saved!.orderTitles, `${label}: saved order`).toEqual(expected);
  expect([...s.saved!.sections].sort(), `${label}: saved sections`).toEqual([...expected].sort());
  return s;
}

/** Reloads and reopens the project; the sidebar must show the saved order. */
async function reloadAndCheck(page: Page, expected: string[]) {
  const before = (await store(page)).saved!;
  await page.reload();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const projectRow = page.locator(".project-row").filter({ hasText: "Order probe" });
  await expect(editor.or(projectRow).first()).toBeVisible();
  if (!(await editor.isVisible())) await projectRow.getByRole("button").first().click();
  await expect(editor).toBeVisible();
  await expect(titles(page)).toHaveText(expected);
  const after = await settled(page);
  expect(after.saved!.order, "order after reopening").toEqual(before.order);
}

async function setup(page: Page) {
  await createProject(page);
  await editorOf(page).fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await addSection(page, "Dee", "Dee words.");
  const all = ["Opening", "Bee", "Cee", "Dee"];
  await checkSaved(page, "start", all);
  return all;
}

/** What ED-10's case (j) could have read: the saved blob the moment the sidebar changed, before the 250 ms save. */
async function immediate(page: Page, label: string) {
  console.log(`[ED-10b] ${label} immediate:`, JSON.stringify((await store(page)).saved));
}

// (a) to (c) delete the middle section Cee (not open); (d) deletes Dee, the last section and the one
// open in the editor, as ed-redo's case (j) deletes its last, open section: the active section moves.
const cases = [
  { name: "delete", victim: "Cee", steps: 1 },
  { name: "delete+undo", victim: "Cee", steps: 2 },
  { name: "delete+undo+redo", victim: "Cee", steps: 3 },
  { name: "delete+undo+redo of the open last section", victim: "Dee", steps: 3 },
] as const;
test.describe("ED-10b saved section order through delete, undo and redo", () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  for (const [n, { name, victim, steps }] of cases.entries()) {
    test(`(${"abcd"[n]}) ${name}: saved order matches the sidebar after each step and after a reload`, async ({ page }) => {
      const all = await setup(page);
      const without = all.filter((t) => t !== victim);
      await deleteFromSidebar(page, victim);
      await immediate(page, "delete");
      await checkSaved(page, "after delete", without);
      if (steps >= 2) {
        await undoKey(page);
        await expect(titles(page)).toHaveText(all);
        await immediate(page, "undo");
        await checkSaved(page, "after undo", all);
      }
      if (steps >= 3) {
        await redoKey(page);
        await expect(titles(page)).toHaveText(without);
        await immediate(page, "redo");
        await checkSaved(page, "after redo", without);
      }
      await reloadAndCheck(page, steps === 2 ? all : without);
    });
  }
});
