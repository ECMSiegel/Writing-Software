import { test, expect, type Page } from "@playwright/test";

// Quitting the Mac app while a slow backup runs: the page's own part, with the Mac's side stood in for. It proves
// nothing about the Mac's store, its real quit or its window.

type Stood = {
  /** The commands the page sent, by name. */
  sent: string[];
  /** What the store holds, by project id. */
  disk: Record<string, { entries: { id: string; text: string }[] } & Record<string, unknown>>;
  full: boolean;
  /** Ends the backup that is running. */
  backedUp: () => void;
  /** What finish_quit answers with; the app never really goes. */
  refuses: string;
  tell: (event: string, payload?: unknown) => void;
};
type Mac = Window & { __mac: Stood };
const mac = <T>(page: Page, run: (m: Stood) => T) =>
  page.evaluate((body) => (0, eval)(`(${body})`)((window as unknown as Mac).__mac) as T, run.toString());

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const commentBox = (page: Page) => page.locator(".comment-layer").getByRole("textbox", { name: "Comment", exact: true });
const sent = (page: Page, name: string) => page.evaluate((n) => (window as unknown as Mac).__mac.sent.filter((c) => c === n).length, name);
const stored = (page: Page) => mac(page, (m) => Object.values(m.disk).flatMap((p) => p.entries.map((e) => e.text)).join("|"));
const inert = (page: Page) => page.locator("#root").evaluate((el) => el.hasAttribute("inert"));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const calls = new Map<number, (e: unknown) => void>();
    const heard: { event: string; handler: number }[] = [];
    let next = 1;
    const m: Stood = {
      sent: [], disk: {}, full: false, backedUp: () => {}, refuses: "",
      tell: (event, payload = null) => heard.filter((h) => h.event === event).forEach((h) => calls.get(h.handler)?.({ event, id: h.handler, payload })),
    };
    const save = ({ header, entries }: { header: { id: string; entryIds: string[] }; entries: { id: string; text: string }[] }) => {
      if (m.full) throw "database or disk is full";
      const { entryIds, ...rest } = header;
      const had = new Map([...(m.disk[header.id]?.entries ?? []), ...entries].map((e) => [e.id, e]));
      m.disk[header.id] = { ...rest, entries: entryIds.map((id) => had.get(id)!) };
    };
    const commands: Record<string, (a: any) => unknown> = {
      "plugin:event|listen": ({ event, handler }) => (heard.push({ event, handler }), handler),
      list_projects: () => ({ projects: Object.values(m.disk).map(({ id, title, updatedAt }) => ({ id, title, updatedAt })), damaged: [] }),
      load_project: ({ id }) => structuredClone(m.disk[id]),
      read_project: ({ id }) => structuredClone(m.disk[id] ?? null),
      create_project_with_assets: ({ change }) => save(change),
      save_changes: ({ change }) => save(change),
      storage_path: () => "/Projects",
      default_backup_folder: () => "/Backups",
      list_backups: () => [], list_trash: () => [], list_versions: () => [], font_list: () => [], system_font_families: () => [], take_open_links: () => [],
      // Only the copy made at quit is slow.
      backup_now: () => (m.sent.includes("quitting") ? new Promise<string>((done) => (m.backedUp = () => done("/Backups/1"))) : "/Backups/0"),
      finish_quit: () => {
        if (m.refuses) throw m.refuses;
      },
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
        invoke: async (name: string, args: unknown) => (m.sent.push(name), commands[name]?.(args) ?? null),
      },
    });
    // No room for a recovery copy, as with a section too long for it: the disk is the only place left.
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("folio.recovery")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Quit");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type("Kept. ");
  await expect.poll(() => stored(page)).toContain("Kept.");
});

/** Cmd+Q, or the window's close button, as the Mac tells the page; waits until the copy at quit is being made. */
async function quit(page: Page, event: "folio:quit-requested" | "tauri://close-requested") {
  const before = await sent(page, "backup_now");
  await page.evaluate((e) => {
    const m = (window as unknown as Mac).__mac;
    m.sent.push("quitting");
    m.tell(e);
  }, event);
  await expect.poll(() => sent(page, "backup_now")).toBe(before + 1);
}

test("a Mac menu edit during a refused quit cannot replace selected words before the next save", async ({ page }) => {
  const oldNotice = page.locator(".notice");
  if (await oldNotice.count()) await oldNotice.getByRole("button", { name: "Dismiss notification" }).click();
  await editor(page).evaluate((el: any) => el.editor.commands.setTextSelection({ from: 1, to: 6 }));
  await quit(page, "folio:quit-requested");
  await mac(page, (m) => {
    m.full = true;
    m.refuses = "The copies could not be written.";
    m.tell("folio:menu", "insertTable");
  });
  const duringBackup = await editor(page).innerText();
  const tablesDuringBackup = await editor(page).locator("table").count();

  await mac(page, (m) => m.backedUp());
  await expect(page.locator(".error-banner")).toContainText("The copies could not be written.");
  await expect(page.getByText("A change made while your writing was being saved was not applied.", { exact: true })).toHaveCount(1);
  await mac(page, (m) => { m.full = false; });
  await editor(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await expect(editor(page)).toBeFocused(); // the focus comes a frame later
  await page.keyboard.type("Next.");
  await expect.poll(() => stored(page)).toBe("Kept. Next.");
  expect(duringBackup).toBe("Kept. ");
  expect(tablesDuringBackup).toBe(0);
});

async function startComment(page: Page, text: string) {
  await editor(page).evaluate((el: any) => {
    let from = -1;
    el.editor.state.doc.descendants((node: any, at: number) => {
      if (from < 0 && node.isText) {
        const found = node.text.indexOf("Kept.");
        if (found >= 0) from = at + found;
      }
    });
    if (from < 0) throw new Error("The saved passage was not found.");
    el.editor.commands.setTextSelection({ from, to: from + "Kept.".length });
  });
  await page.getByRole("button", { name: "Comment on selection", exact: true }).click();
  await expect(commentBox(page)).toBeFocused();
  await page.keyboard.type(text);
}

for (const event of ["folio:quit-requested", "tauri://close-requested"] as const)
  test(`${event}: what is typed while the backup runs is refused, not lost, and a refused quit gives the page back`, async ({ page }) => {
    await page.keyboard.type("Last words.");
    await quit(page, event);
    await mac(page, (m) => void ((m.full = true), (m.refuses = "The copies could not be written.")));
    await page.keyboard.type("LATE");
    // The other way to quit, while this one runs, starts no second one.
    await mac(page, (m) => (m.tell("folio:quit-requested"), m.tell("tauri://close-requested")));
    await page.waitForTimeout(300);
    expect([await inert(page), await stored(page)]).toEqual([true, "Kept. Last words."]);
    await expect(editor(page)).toHaveText("Kept. Last words.");
    await expect(page.locator(".workspace")).toHaveAttribute("aria-busy", "true");

    await mac(page, (m) => m.backedUp());
    await expect(page.locator(".error-banner")).toContainText("The copies could not be written.");
    expect([await inert(page), await sent(page, "finish_quit"), await sent(page, "plugin:window|destroy")]).toEqual([false, 1, 0]);
    await expect(page.locator(".workspace")).toHaveAttribute("aria-busy", "false");
    // The caret is where it was, and the writer goes on.
    await expect(editor(page)).toBeFocused();
    await mac(page, (m) => void ((m.full = false), (m.refuses = "")));
    await page.keyboard.type(" On.");
    await expect.poll(() => stored(page)).toBe("Kept. Last words. On.");
  });

test("the Mac said yes: the page stays closed to typing until it is gone", async ({ page }) => {
  await quit(page, "folio:quit-requested");
  await mac(page, (m) => m.backedUp());
  await expect.poll(() => sent(page, "finish_quit")).toBe(1);
  await page.waitForTimeout(100);
  await page.keyboard.type("LATE");
  await expect(editor(page)).toHaveText(/^Kept\. ?$/);
  expect(await inert(page)).toBe(true);
});

test("Cmd+Q with half a comment says what is unsaved; Cancel then lets the quit go through", async ({ page }) => {
  await startComment(page, "half a comment");
  const before = await sent(page, "backup_now");
  await page.evaluate(() => (window as unknown as Mac).__mac.tell("folio:quit-requested"));
  await expect(page.locator(".error-banner")).toContainText(
    "A comment typed in “Quit” is not saved yet. Turn on Comments in that project, save or cancel the comment, then quit again.",
  );
  expect([await inert(page), await sent(page, "backup_now"), await sent(page, "finish_quit")]).toEqual([false, before, 0]);
  await expect(page.locator(".workspace")).toHaveAttribute("aria-busy", "false");
  await expect(commentBox(page)).toHaveValue("half a comment");

  await page.locator(".comment-layer").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(commentBox(page)).toHaveCount(0);
  await quit(page, "folio:quit-requested");
  await mac(page, (m) => m.backedUp());
  await expect.poll(() => sent(page, "finish_quit")).toBe(1);
  expect(await inert(page)).toBe(true);
});
