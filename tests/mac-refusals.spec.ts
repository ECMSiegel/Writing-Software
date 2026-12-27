import { expect, test, type Page } from "@playwright/test";

// What a writer is told when the Mac refuses a backup, a restore or a safety copy, and where a restore leaves them.
// The Mac's side is stood in for: this proves nothing about its store, its folder chooser or its real sentences.

type Stood = {
  disk: Record<string, { entries: { id: string }[] } & Record<string, unknown>>;
  /** Commands that are refused, with the plain text the Mac rejects with. */
  refuses: Record<string, string>;
  /** Commands that wait, and how to let them go on. */
  waits: Record<string, ((go: () => void) => void) | undefined>;
  chosen: string;
  trash: { items: unknown[]; unreadable: number };
  sent: string[];
};
type Mac = Window & { __mac: Stood; __go?: () => void };

const NOT_A_BACKUP = "This folder is not a finished backup: choose one of the dated folders inside a project's backup folder.";
const OUTSIDE = "Choose a backup folder outside your writing folder.";
const FULL = "database or disk is full";

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const notice = (page: Page) => page.locator(".notice");
const settings = (page: Page) => page.getByRole("dialog", { name: "Settings" });
const refuse = (page: Page, command: string, why: string | null) =>
  page.evaluate(({ command, why }) => {
    const { refuses } = (window as unknown as Mac).__mac;
    if (why === null) delete refuses[command];
    else refuses[command] = why;
  }, { command, why });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const calls = new Map<number, (e: unknown) => void>();
    let next = 1;
    const m: Stood = { disk: {}, refuses: {}, waits: {}, chosen: "/Backups/Tides/2026-01-02 0304", trash: { items: [], unreadable: 0 }, sent: [] };
    const save = ({ header, entries }: any) => {
      const { entryIds, ...rest } = header;
      const had = new Map<string, any>([...(m.disk[header.id]?.entries ?? []), ...entries].map((e: any) => [e.id, e]));
      m.disk[header.id] = { ...rest, entries: entryIds.map((id: string) => had.get(id)) };
    };
    const commands: Record<string, (a: any) => unknown> = {
      "plugin:event|listen": ({ handler }) => handler,
      "plugin:dialog|open": () => m.chosen,
      list_projects: () => ({ projects: Object.values(m.disk).map(({ id, title, updatedAt }) => ({ id, title, updatedAt })), damaged: [] }),
      load_project: ({ id }) => structuredClone(m.disk[id]),
      read_project: ({ id }) => structuredClone(m.disk[id] ?? null),
      create_project_with_assets: ({ change }) => save(change),
      save_changes: ({ change }) => save(change),
      create_snapshot: () => "key",
      read_backup: () => ({ projectJson: JSON.stringify(Object.values(m.disk)[0]), files: [] }),
      storage_path: () => "/Projects",
      default_backup_folder: () => "/Backups",
      backup_now: () => "/Backups/0",
      list_backups: () => [], list_trash: () => structuredClone(m.trash), list_versions: () => [], font_list: () => [], system_font_families: () => [], take_open_links: () => [],
    };
    Object.assign(window, {
      __mac: m,
      isTauri: true,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: (fn: (e: unknown) => void) => (calls.set(next, fn), next++),
        unregisterCallback: (id: number) => void calls.delete(id),
        convertFileSrc: (path: string) => path,
        invoke: async (name: string, args: unknown) => {
          m.sent.push(name);
          if (m.waits[name]) await new Promise<void>(m.waits[name]!);
          if (m.refuses[name]) throw m.refuses[name];
          return commands[name]?.(args) ?? null;
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type("Keep these words.");
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as unknown as Mac).__mac.disk))).toContain("Keep these words.");
});

async function openStorage(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Settings$/ }).click();
  await settings(page).getByRole("tab", { name: "Storage", exact: true }).click();
}
const restore = (page: Page) => settings(page).getByRole("button", { name: "Restore from a backup...", exact: true }).click();

test("Restore from a backup in Settings opens the restored project, with no dialog over it", async ({ page }) => {
  await openStorage(page);
  await restore(page);
  await expect(page.locator(".project-switch")).toContainText("Tides (recovered)");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editor(page)).toContainText("Keep these words.");
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)".', { timeout: 15_000 });
  await expect(page.getByText("Finish what is open first")).toHaveCount(0);
});

test("with the versions of a project on screen the restored project opens too", async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 1000 }); // room for the sidebar beside the panel
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator("aside.versions")).toBeVisible();
  await openStorage(page);
  await restore(page);
  await expect(page.locator(".project-switch")).toContainText("Tides (recovered)");
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)".', { timeout: 15_000 });
});

test("when another dialog is open by then, it stays, and the words say where the restored project is", async ({ page }) => {
  await page.evaluate(() => { (window as unknown as Mac).__mac.waits.read_backup = (go) => { (window as unknown as Mac).__go = go; }; });
  await openStorage(page);
  await restore(page);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as Mac).__go)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Half a name");
  await page.evaluate(() => (window as unknown as Mac).__go!());
  await expect.poll(() => page.evaluate(() => Object.keys((window as unknown as Mac).__mac.disk).length)).toBe(2);
  await expect(page.getByLabel("Snapshot name")).toHaveValue("Half a name");
  await page.keyboard.press("Escape");
  await expect(notice(page)).toContainText('Restored as "Tides (recovered)". It is on the Projects page.', { timeout: 15_000 });
  await expect(page.locator(".project-switch")).not.toContainText("(recovered)");
});

test("a refused backup and a refused restore are said in the Mac's own words", async ({ page }) => {
  await openStorage(page);
  await refuse(page, "backup_now", OUTSIDE);
  await settings(page).getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(settings(page).getByText(OUTSIDE)).toBeVisible();
  await refuse(page, "read_backup", NOT_A_BACKUP);
  await restore(page);
  await expect(settings(page).getByText(NOT_A_BACKUP)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveCount(0);
  await page.waitForTimeout(400);
  await expect(page.getByText(NOT_A_BACKUP)).toHaveCount(0); // said once
  // With Settings closed a notice says it.
  await page.evaluate(() => window.dispatchEvent(new Event("personal-word:restore-backup")));
  await expect(notice(page)).toContainText(NOT_A_BACKUP, { timeout: 15_000 });
});

test("a restore whose project is there, but not the list of projects, does not say that it failed", async ({ page }) => {
  await openStorage(page);
  await refuse(page, "list_projects", "No such file or directory (os error 2)");
  await restore(page);
  await expect(settings(page).getByText("The backup was restored, but the list of projects could not be read: No such file or directory (os error 2).", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => Object.keys((window as unknown as Mac).__mac.disk).length)).toBe(2);
});

test("the system's bare words follow a plain sentence, and no path of the writer's disk is shown", async ({ page }) => {
  await openStorage(page);
  await refuse(page, "backup_now", "Permission denied (os error 13)");
  await settings(page).getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(settings(page).getByText("That did not work: Permission denied (os error 13).", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings(page)).toHaveCount(0);
  await refuse(page, "list_trash", "unable to open database file: /Users/me/Library/projects/x.deleted/project.sqlite3");
  await page.evaluate(() => window.dispatchEvent(new Event("personal-word:open-trash")));
  await expect(page.getByText("Could not load Recently deleted: unable to open database file.", { exact: true })).toBeVisible();
  await expect(page.getByText("/Users/me")).toHaveCount(0);
});

test("deleted projects that cannot be read are counted and said in one line, beside the ones that can", async ({ page }) => {
  const aside = async (trash: Stood["trash"]) => {
    await page.evaluate((trash) => {
      (window as unknown as Mac).__mac.trash = trash;
      window.dispatchEvent(new Event("personal-word:trash-changed"));
    }, trash);
  };
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await aside({ items: [{ id: "a", title: "Harbour notes", deletedAt: "2026-12-01T00:00:00Z", wordCount: 1200 }], unreadable: 1 });
  await page.getByRole("button", { name: "Recently deleted (2)", exact: true }).click();
  await expect(dialog.getByText("1 deleted project cannot be read. Its folder stays in your writing folder.", { exact: true })).toBeVisible();
  await expect(dialog.locator(".trash-item:not(.trash-head)")).toHaveCount(1);
  await expect(dialog.getByRole("button", { name: "Restore", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  // With nothing else in it, the row is still there and leads to the line.
  await aside({ items: [], unreadable: 2 });
  await page.getByRole("button", { name: "Recently deleted (2)", exact: true }).click();
  await expect(dialog.getByText("2 deleted projects cannot be read. Their folders stay in your writing folder.", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Nothing is in Recently deleted.")).toHaveCount(0);
});

test("a clean-up that the Mac refused in part is said once, and the Projects page counts again", async ({ page }) => {
  await page.addInitScript(() => {
    const { __mac } = window as unknown as Mac;
    __mac.trash = { items: [], unreadable: 2 };
    // The clean-up moved one of the two before it answers with the refusal of the other.
    __mac.waits.sweep_trash = (go) => void setTimeout(() => { __mac.trash.unreadable = 1; go(); }, 1500);
    __mac.refuses.sweep_trash = "The folder is locked.";
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Recently deleted (2)", exact: true })).toBeVisible();
  await expect(notice(page)).toContainText("Recently deleted could not be cleaned up: The folder is locked.");
  await expect(page.getByRole("button", { name: "Recently deleted (1)", exact: true })).toBeVisible();
});

test.describe("Replace in project", () => {
  const dialog = (page: Page) => page.getByRole("dialog", { name: "Replace in project" });
  const snapshots = (page: Page) => page.evaluate(() => (window as unknown as Mac).__mac.sent.filter((c) => c === "create_snapshot").length);
  test.beforeEach(async ({ page }) => {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:replace-in-project", { detail: { query: "words" } })));
    await dialog(page).getByLabel("Replace with").fill("letters");
  });

  test("a safety copy that fails is said in the dialog, nothing is replaced, and it can be tried again", async ({ page }) => {
    await refuse(page, "create_snapshot", FULL);
    await dialog(page).getByRole("button", { name: "Replace all" }).click();
    await expect(dialog(page).getByRole("status")).toHaveText(`${FULL}. Nothing was replaced.`);
    await expect(editor(page)).toContainText("Keep these words.");
    await refuse(page, "create_snapshot", null);
    await dialog(page).getByRole("button", { name: "Replace all" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(editor(page)).toContainText("Keep these letters.");
  });

  test("a second press while the safety copy is made does nothing", async ({ page }) => {
    await page.evaluate(() => { (window as unknown as Mac).__mac.waits.create_snapshot = (go) => { const w = window as unknown as Mac, was = w.__go; w.__go = () => { was?.(); go(); }; }; });
    await dialog(page).getByLabel("Replace with").fill("words and words");
    await dialog(page).getByRole("button", { name: "Replace all" }).evaluate((b: HTMLElement) => { b.click(); b.click(); });
    await expect.poll(() => snapshots(page)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    expect(await snapshots(page)).toBe(1);
    await page.evaluate(() => (window as unknown as Mac).__go!());
    await expect(dialog(page)).toHaveCount(0);
    await expect(editor(page)).toHaveText("Keep these words and words.");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor(page)).toHaveText("Keep these words.");
  });
});
