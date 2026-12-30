import { test, expect, type Page } from "@playwright/test";
import { openSettings } from "./helpers/settings";

// Quitting the Mac app while a slow backup runs, and leaving a project while the Mac is slow to answer: the page's own
// part, with the Mac's side stood in for. It proves nothing about the Mac's store, its real quit or its window.

type Stood = {
  /** The commands the page sent, by name. */
  sent: string[];
  /** What the store holds, by project id. */
  disk: Record<string, { entries: { id: string; text: string }[] } & Record<string, unknown>>;
  full: boolean;
  /** Recovery copies fit, so a save waits its usual moment. */
  journals: boolean;
  /** Ends the backup that is running. */
  backedUp: () => void;
  /** What finish_quit answers with; the app never really goes. */
  refuses: string;
  /** The command that waits until `go`. */
  slow: string;
  go: () => void;
  /** The project whose readable copies cannot be written. */
  locked: string;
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
      sent: [], disk: {}, full: false, journals: false, backedUp: () => {}, refuses: "", slow: "", go: () => {}, locked: "",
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
      list_projects: () => ({
        projects: Object.values(m.disk).map(({ id, title, updatedAt, entries }) => ({
          id, title, updatedAt, wordCount: entries.flatMap((e) => e.text.split(/\s+/).filter(Boolean)).length, sectionCount: entries.length,
        })),
        damaged: [],
      }),
      load_project: ({ id }) => structuredClone(m.disk[id]),
      read_project: ({ id }) => structuredClone(m.disk[id] ?? null),
      create_project_with_assets: ({ change }) => save(change),
      save_changes: ({ change }) => save(change),
      storage_path: () => "/Projects",
      default_backup_folder: () => "/Backups",
      list_backups: () => [], list_trash: () => ({ items: [], unreadable: 0 }), list_versions: () => [], font_list: () => [], system_font_families: () => [], take_open_links: () => [],
      // Only the copy made at quit is slow.
      backup_now: () => (m.sent.includes("quitting") ? new Promise<string>((done) => (m.backedUp = () => done("/Backups/1"))) : "/Backups/0"),
      finish_quit: () => {
        if (m.refuses) throw m.refuses;
      },
      // Without an id: every project.
      flush_mirrors: ({ id }) => {
        if (m.locked && (id ?? m.locked) === m.locked) throw "Database saved, but portable copy failed for “Quit”: locked.";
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
        invoke: async (name: string, args: unknown) => {
          m.sent.push(name);
          if (m.slow === name) {
            // The Mac read its list before the wait: what is saved meanwhile is not in it.
            const early = name === "list_projects" ? commands[name](args) : undefined;
            await new Promise<void>((go) => (m.go = go));
            if (early) return early;
          }
          return commands[name]?.(args) ?? null;
        },
      },
    });
    // No room for a recovery copy, as with a section too long for it: the disk is the only place left.
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("folio.recovery") && !m.journals) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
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

test("Cmd+Q names a half-written edit of a comment that Undo took away, and its card is still there", async ({ page }) => {
  await startComment(page, "First words.");
  await page.keyboard.press("Enter");
  const card = page.locator(".comment-layer article:not(.comment-measure *)");
  await expect(card).toContainText("First words.");
  await card.click(); // chosen: its buttons show
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await commentBox(page).fill("First words, and more.");
  await editor(page).click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await expect.poll(() => mac(page, (m) => Object.values(m.disk).flatMap((p: any) => p.annotations ?? []).length)).toBe(0);

  const before = await sent(page, "backup_now");
  await page.evaluate(() => (window as unknown as Mac).__mac.tell("folio:quit-requested"));
  await expect(page.locator(".error-banner")).toContainText(
    "A comment typed in “Quit” is not saved yet. Turn on Comments in that project, save or cancel the comment, then quit again.",
  );
  expect([await sent(page, "backup_now"), await sent(page, "finish_quit")]).toEqual([before, 0]);
  await expect(commentBox(page)).toHaveValue("First words, and more.");

  await page.locator(".comment-layer").getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(commentBox(page)).toHaveCount(0);
  await quit(page, "folio:quit-requested");
  await mac(page, (m) => m.backedUp());
  await expect.poll(() => sent(page, "finish_quit")).toBe(1);
});

test("a slow \"Back up now\" keeps the keyboard: a second Enter does not turn the backups off", async ({ page }) => {
  const dialog = await openSettings(page, "Storage");
  await expect(dialog.getByRole("button", { name: "Turn off", exact: true })).toBeVisible();
  await mac(page, (m) => m.sent.push("quitting")); // from here a copy is slow
  const before = await sent(page, "backup_now");
  await dialog.getByRole("button", { name: "Back up now", exact: true }).focus();
  await page.keyboard.press("Enter");
  const working = dialog.getByRole("button", { name: "Backing up...", exact: true });
  await expect(working).toBeVisible();
  await page.waitForTimeout(100);
  await expect(working).toBeFocused();
  await page.keyboard.press("Enter");
  await mac(page, (m) => m.backedUp());
  await expect(dialog).toContainText("Backup created.");
  await expect(dialog.getByRole("button", { name: "Back up now", exact: true })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Turn off", exact: true })).toBeVisible();
  expect(await sent(page, "backup_now")).toBe(before + 1);
});

test("\"Back up now\" with writing that cannot be saved makes no backup and says so", async ({ page }) => {
  await mac(page, (m) => void (m.full = true));
  await page.keyboard.type("Unsaved.");
  await expect(banner(page)).toContainText("database or disk is full");
  const dialog = await openSettings(page, "Storage");
  const before = await sent(page, "backup_now");
  await dialog.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(dialog).toContainText("No backup was made. Your writing in “Quit” could not be saved: database or disk is full.");
  await expect(dialog).not.toContainText("Backup created.");
  expect(await sent(page, "backup_now")).toBe(before);
  // Room again: the button saves first, so the copy has the words.
  await mac(page, (m) => void (m.full = false));
  await dialog.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(dialog).toContainText("Backup created.");
  expect(await stored(page)).toContain("Unsaved.");
});

// F6: a project stays open while the next page is fetched, so words can still be typed in it. They are saved before it
// is left; when that fails the writer stays with them. There is no recovery copy here either (see the top).
const tab = (page: Page, name: string) => page.locator(".project-tabs").getByRole("button", { name, exact: true });
const banner = (page: Page) => page.locator(".error-banner");

/** Two projects in tabs, "Quit" on screen with the caret in it. */
async function two(page: Page) {
  await page.locator(".tabs-library").click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type("Elsewhere.");
  await expect.poll(() => stored(page)).toContain("Elsewhere.");
  await tab(page, "Quit").click();
  await expect(editor(page)).toContainText("Kept.");
  await editor(page).evaluate((el: any) => el.editor.commands.focus("end"));
  await expect(editor(page)).toBeFocused();
}

/** Presses `leave`, types while the Mac has not answered `command`, and lets it answer. */
async function typeWhileLeaving(page: Page, command: string, leave: () => Promise<void>, full: boolean) {
  const before = await sent(page, command);
  await page.evaluate((c) => void ((window as unknown as Mac).__mac.slow = c), command);
  await leave();
  await expect.poll(() => sent(page, command)).toBeGreaterThan(before);
  if (full) await mac(page, (m) => void (m.full = true));
  await editor(page).evaluate((el: any) => el.editor.commands.insertContent("Late."));
  await mac(page, (m) => void ((m.slow = ""), m.go()));
}

const ways: [string, string, (page: Page) => Promise<void>][] = [
  ["another project's tab", "load_project", (page) => tab(page, "Other").click()],
  ["the Projects page", "list_projects", (page) => page.locator(".tabs-library").click()],
  ["closing the tab", "list_projects", (page) => page.getByRole("button", { name: "Close Quit", exact: true }).click()],
];
for (const [name, command, leave] of ways) {
  test(`${name}: words typed while the Mac is slow, on a full disk, keep the writer in their project`, async ({ page }) => {
    await two(page);
    await typeWhileLeaving(page, command, () => leave(page), true);
    await expect(banner(page)).toContainText("database or disk is full");
    await page.waitForTimeout(300);
    await expect(editor(page)).toHaveText("Kept. Late.");
    await expect(tab(page, "Quit")).toBeVisible();
    expect(await stored(page)).not.toContain("Late.");
    // Room again: the words are saved, and leaving works.
    await mac(page, (m) => void (m.full = false));
    await banner(page).getByRole("button", { name: "Retry", exact: true }).click();
    await expect.poll(() => stored(page)).toContain("Kept. Late.");
    await leave(page);
    await expect(page.getByText("Kept. Late.")).toHaveCount(0);
  });

  test(`${name}: words typed while the Mac is slow are saved, and the project is left`, async ({ page }) => {
    await two(page);
    await typeWhileLeaving(page, command, () => leave(page), false);
    await expect(page.getByText("Kept. Late.")).toHaveCount(0);
    expect(await stored(page)).toContain("Kept. Late.");
    await expect(banner(page)).toHaveCount(0);
    // The page that comes counts them too.
    if (command === "list_projects")
      await expect(page.locator(".outline-row").filter({ hasText: "Quit" }).locator(".col-words")).toHaveText("2");
  });
}

test("a word typed while the readable copies are written is counted on the Projects page", async ({ page }) => {
  await two(page);
  await mac(page, (m) => void (m.journals = true));
  await typeWhileLeaving(page, "flush_mirrors", () => page.locator(".tabs-library").click(), false);
  await expect(page.locator(".outline-row").filter({ hasText: "Quit" }).locator(".col-words")).toHaveText("2");
});

test("the list of projects is asked for once at a launch and on a return to Projects, and not when a project opens", async ({ page }) => {
  await two(page);
  const asked = async (act: () => Promise<void>) => {
    const before = await sent(page, "list_projects");
    await act();
    await page.waitForTimeout(500);
    return (await sent(page, "list_projects")) - before;
  };
  expect(await asked(() => page.locator(".tabs-library").click())).toBe(1);
  expect(await asked(async () => {
    await tab(page, "Other").click();
    await expect(editor(page)).toContainText("Elsewhere.");
  })).toBe(0);
  await page.reload();
  await page.getByRole("button", { name: "Start new project" }).waitFor();
  await page.waitForTimeout(500);
  // The development build runs a launch twice, so it is counted against the folder's path, which a launch asks for once.
  expect(await sent(page, "list_projects")).toBe(await sent(page, "storage_path"));
});

test("a project made while the first list is still on its way stays in Open Recent and the Dock menu", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as any;
    const inner = w.__TAURI_INTERNALS__.invoke;
    const late = new Promise<void>((go) => (w.__arrive = go));
    let first = true;
    w.__TAURI_INTERNALS__.invoke = async (name: string, args: unknown) => {
      if (name === "set_dock_recent") w.__dock = JSON.stringify(args);
      const answer = await inner(name, args); // what the disk held when the list was asked for
      if (name === "list_projects" && first) {
        first = false;
        await late;
        w.__arrived = true;
      }
      return answer;
    };
  });
  await page.reload();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Made meanwhile");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(tab(page, "Made meanwhile")).toBeVisible();
  const recent = () => page.evaluate(() => `${localStorage.getItem("personal-word.recentProjects")} ${(window as any).__dock}`);
  await expect.poll(recent).toMatch(/Made meanwhile.*Made meanwhile/);
  await page.evaluate(() => (window as any).__arrive());
  await page.waitForFunction(() => (window as any).__arrived);
  await page.waitForTimeout(500);
  expect(await recent()).toMatch(/Made meanwhile.*Made meanwhile/);
  expect(await recent()).not.toContain("Quit"); // the stand-in's disk began empty again
});

// F8: the readable copies of a project that is not on screen.
test("Retry keeps the message about another project's readable copies until those are written", async ({ page }) => {
  await two(page);
  const quitId = await mac(page, (m) => Object.values(m.disk).find((p) => p.title === "Quit")!.id as string);
  await tab(page, "Other").click();
  await expect(editor(page)).toContainText("Elsewhere.");
  await page.evaluate((id) => {
    const m = (window as unknown as Mac).__mac;
    m.locked = id;
    m.refuses = "Database saved, but portable copy failed for “Quit”: locked.";
  }, quitId);
  await quit(page, "folio:quit-requested");
  await mac(page, (m) => m.backedUp());
  const retry = banner(page).getByRole("button", { name: "Retry", exact: true });
  await expect(banner(page)).toContainText("for “Quit”");
  const tries = await sent(page, "flush_mirrors");
  await retry.click();
  await expect.poll(() => sent(page, "flush_mirrors")).toBe(tries + 1);
  await page.waitForTimeout(200);
  await expect(banner(page)).toContainText("for “Quit”");
  await mac(page, (m) => void (m.locked = ""));
  await retry.click();
  await expect(banner(page)).toHaveCount(0);
});

test("the message about one project's readable copies does not go when another's are written", async ({ page }) => {
  await two(page);
  const ids = await mac(page, (m) => Object.fromEntries(Object.values(m.disk).map((p) => [p.title as string, p.id as string])));
  const pass = (id: string, error: string | null) =>
    page.evaluate((payload) => (window as unknown as Mac).__mac.tell("folio:mirror-status", payload), { id, error });
  await pass(ids.Quit, "Database saved, but portable copy failed for “Quit”: locked.");
  await expect(banner(page)).toContainText("for “Quit”");
  await tab(page, "Other").click();
  await expect(editor(page)).toContainText("Elsewhere.");
  await pass(ids.Other, null);
  await page.waitForTimeout(200);
  await expect(banner(page)).toContainText("for “Quit”");
  await pass(ids.Quit, null);
  await expect(banner(page)).toHaveCount(0);
});

test("the message about another project's readable copies can be closed, and comes back over its own project", async ({ page }) => {
  await two(page);
  const id = await mac(page, (m) => Object.values(m.disk).find((p) => p.title === "Quit")!.id as string);
  const fails = () =>
    page.evaluate((id) => (window as unknown as Mac).__mac.tell("folio:mirror-status", { id, error: "Database saved, but portable copy failed for “Quit”: locked." }), id);
  await fails();
  await tab(page, "Other").click();
  await expect(editor(page)).toContainText("Elsewhere.");
  await expect(banner(page)).toContainText("for “Quit”");
  await banner(page).getByRole("button", { name: "Dismiss error" }).click();
  await expect(banner(page)).toHaveCount(0);
  await tab(page, "Quit").click();
  await expect(editor(page)).toContainText("Kept.");
  await fails();
  await expect(banner(page)).toContainText("for “Quit”");
});

test("a project that is not on screen has its readable copies written before it goes to Recently deleted", async ({ page }) => {
  await two(page);
  await page.locator(".tabs-library").click();
  await expect(page.getByRole("button", { name: "Delete project Other" })).toBeAttached();
  const before = await mac(page, (m) => m.sent.length);
  await page.getByRole("button", { name: "Delete project Other" }).click();
  await expect.poll(() => sent(page, "delete_project")).toBe(1);
  const calls = (await mac(page, (m) => m.sent)).slice(before);
  expect(calls).toContain("flush_mirrors");
  expect(calls.indexOf("flush_mirrors"), calls.join(", ")).toBeLessThan(calls.indexOf("delete_project"));
});
