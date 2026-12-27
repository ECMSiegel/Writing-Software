import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { addSection, deleteFromSidebar, editorOf, redoKey, titles, undoKey } from "./helpers/sidebarUndo";

// ED-10b probe (T755): is the browser preview's saved section order right after a sidebar delete,
// its undo and its redo? Each step is checked against everything the preview store holds for the
// project (the saved blob, the recovery journal and its entry copies), then the page is
// reloaded and the sidebar must show the same sections in the same order.
type Store = {
  /** folio.preview.project.<id>: what the preview has saved. */
  saved: { revision: number; order: string[]; sections: string[]; orderTitles: string[] } | null;
  /** folio.recovery.<id>: the journal header, present only while a save is outstanding. */
  journal: { revision: number; order: string[]; entryIds: string[]; journaled: string[] } | null;
  /** folio.recovery-entry.<id>.*: journaled entry copies. */
  journalEntries: number;
};
const store = (page: Page): Promise<Store> =>
  page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("folio.")).sort();
    const projectKey = keys.find((k) => k.startsWith("folio.preview.project."));
    if (!projectKey) return { saved: null, journal: null, journalEntries: 0 };
    const p = JSON.parse(localStorage.getItem(projectKey)!);
    const titleOf = new Map<string, string>(p.entries.map((e: { id: string; title: string }) => [e.id, e.title]));
    const journalRaw = localStorage.getItem("folio.recovery." + p.id);
    const j = journalRaw ? JSON.parse(journalRaw) : null;
    return {
      saved: {
        revision: p.revision,
        order: p.order,
        sections: p.entries.filter((e: { kind: string }) => e.kind === "section").map((e: { title: string }) => e.title),
        orderTitles: p.order.map((id: string) => titleOf.get(id) ?? `<missing ${id}>`),
      },
      journal: j && { revision: j.revision, order: j.order, entryIds: j.entryIds, journaled: j.journaled },
      journalEntries: keys.filter((k) => k.startsWith("folio.recovery-entry." + p.id + ".")).length,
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
  await create(page, "Order probe");
  await editorOf(page).fill("Opening words.");
  await addSection(page, "Bee", "Bee words.");
  await addSection(page, "Cee", "Cee words.");
  await addSection(page, "Dee", "Dee words.");
  const all = ["Opening", "Bee", "Cee", "Dee"];
  await checkSaved(page, "start", all);
  return all;
}

// (a) to (c) delete the middle section Cee (not open); (d) deletes Dee, the last section and the one
// open in the editor, as ed-redo's case (j) deletes its last, open section: the active section moves.
const cases = [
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
      await checkSaved(page, "after delete", without);
      if (steps >= 2) {
        await undoKey(page);
        await expect(titles(page)).toHaveText(all);
        await checkSaved(page, "after undo", all);
      }
      if (steps >= 3) {
        await redoKey(page);
        await expect(titles(page)).toHaveText(without);
        await checkSaved(page, "after redo", without);
      }
      await reloadAndCheck(page, steps === 2 ? all : without);
    });
  }
});
