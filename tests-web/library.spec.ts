import { expect, type Page, test } from "@playwright/test";
import { openDoor } from "./door";

// O5: folders, search and Recently deleted in the browser's own database. Every test has a fresh browser profile.
// The first part drives the app as built; the second calls the store itself (tests-web/door.ts).
// Set PW_BROWSER=webkit for the same cases in WebKit; O5_SHOTS=<folder> keeps a picture of each new sight.

const OWN = ["projects", "entries", "blobs", "history", "snapshots", "assets"];
const STORES = [...OWN, "library", "meta", "setAsideJournals"];
const CHANGED = "The project list was changed somewhere else. Reload to see it.";
const INCOMPLETE = "Part of this project's writing is missing from this browser's storage; nothing was changed.";
const UNREADABLE = "Part of this project's writing cannot be read from this browser's storage; nothing was changed.";
const RESTORED = "This project is no longer in Recently deleted, so it was not erased.";
const ASIDE = "This project is in Recently deleted, so nothing was saved to it. Your writing is kept in the recovery journal. Restore the project to save it.";

type Rows = Record<string, any[]>;

/** Every row of every store as it is, read without the app's code. A file shows as the sha-256 of its bytes. */
const dump = (page: Page): Promise<Rows> =>
  page.evaluate(async (stores) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("folio-web");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const t = db.transaction(stores);
    const rows: any[][] = await Promise.all(stores.map((store) => new Promise<any[]>((resolve, reject) => {
      const r = t.objectStore(store).getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    })));
    db.close();
    for (const row of rows.flat())
      if (row.bytes) {
        const hash = await crypto.subtle.digest("SHA-256", row.bytes);
        row.bytes = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    // The browser's answer to "keep this writing" (web/persist.ts) arrives on its own after the first good save, and is
    // no project's: it is left out, so that two readings around it still compare.
    const own = (row: unknown) => row !== "granted" && row !== "denied";
    return Object.fromEntries(stores.map((store, i) => [store, rows[i].filter(own)]));
  }, STORES);

/**
 * Changes rows behind the app's back. `edit` is code over (store, rows). It is sent as a string, which the app
 * page's content policy does not stop, as it would a function made from text inside the page.
 */
const tamper = (page: Page, store: string, edit: string): Promise<void> =>
  page.evaluate(`(async () => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("folio-web");
      r.onsuccess = () => resolve(r.result);
    });
    const t = db.transaction(${JSON.stringify(store)}, "readwrite");
    const store = t.objectStore(${JSON.stringify(store)});
    const read = store.getAll();
    read.onsuccess = () => { const rows = read.result; ${edit} };
    await new Promise((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onabort = () => reject(t.error);
    });
    db.close();
  })()`);

/** Opens a tab on the store, with the helpers the cases below use. */
async function tab(page: Page) {
  await openDoor(page);
  await page.evaluate(() => {
    const w = window as any;
    Object.assign(w, w.door);
    const say = (p: any, text: string, revision: number) => ({
      ...p, revision,
      entries: p.entries.map((e: any, i: number) => ({
        ...e, text: `${text} ${i}`,
        content: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: `${text} ${i}` }] },
            ...e.content.content.filter((n: any) => n.type === "image"),
          ],
        },
      })),
    });
    w.make = (title: string, sections = 3, text = "one") => {
      const p = w.newProject(title);
      p.entries = Array.from({ length: sections }, (_, i) => w.entry("section", `Part ${i + 1}`));
      p.order = p.entries.map((e: any) => e.id);
      return say(p, text, 1);
    };
    w.edit = (p: any, text: string) => say(p, text, p.revision + 1);
    w.change = ({ entries, ...rest }: any, baseRevision: number | null) =>
      ({ header: { ...rest, entryIds: entries.map((e: any) => e.id) }, entries, baseRevision });
    w.said = (promise: Promise<unknown>) => promise.then(() => "ok", (e) => String(e?.message ?? e));
    /** A project with a picture, a PDF, two earlier saves in its history, a named version and a kept recovery copy. */
    w.full = async (title: string) => {
      const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
      const picture = await w.createPendingAsset(png);
      const pdf = await w.createPendingPdf(new TextEncoder().encode("%PDF-1.4 hello"));
      let p = w.make(title);
      p.entries[0].content.content.push({ type: "image", attrs: { assetId: picture.id, alt: "", title: null, width: null, height: null } });
      await w.webHome.createProject(p, [picture]);
      await w.webHome.stageAssets(p.id, [pdf]);
      await w.webHome.save(w.change((p = w.edit(p, "two")), 1));
      await w.webHome.snapshot(p.id, "Version");
      await w.webHome.save(w.change((p = w.edit(p, "three")), 2));
      await w.webHome.keepRecoveryCopy({
        format: "personal-word-recovery-copy", version: 1, of: "journal", projectId: p.id,
        keptAt: "2026-12-01T10:00:00.000Z", key: "k", header: "{}", entries: {},
      });
      return p;
    };
  });
}

const run = <T>(page: Page, body: string): Promise<T> =>
  page.evaluate((code) => new Function(`return (async (w) => { ${code} })(window)`)(), body) as Promise<T>;

// ---------------------------------------------------------------------------------------------------------------------

test.describe("the app", () => {
  const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();
  const row = (page: Page, title: string) => page.locator("[data-key]", { hasText: title }).first();
  const item = (page: Page, name: string) => page.getByRole("menuitem", { name, exact: true });
  const nameField = (page: Page) => page.getByRole("textbox", { name: "Folder name" });
  const newFolder = (page: Page) => page.getByRole("button", { name: "New folder", exact: true });
  const trashLine = (page: Page) => page.getByRole("button", { name: /Recently deleted \(\d+\)/ });

  async function shot(page: Page, name: string) {
    const folder = process.env.O5_SHOTS;
    if (!folder) return;
    const was = page.viewportSize()!;
    for (const [width, height] of [[1440, 900], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: `${folder}/${name}-${width}-${test.info().project.name || process.env.PW_BROWSER || "chromium"}.png` });
    }
    await page.setViewportSize(was);
  }

  /** Projects made through the store, then the app opened on them. */
  async function projects(page: Page, ...titles: string[]) {
    // Opened once while there is nothing: "What's new" is then not shown over the projects.
    await page.goto("/");
    await expect(newFolder(page)).toBeEnabled();
    await tab(page);
    for (const title of titles) await run(page, `await w.full(${JSON.stringify(title)});`);
    await page.goto("/");
    for (const title of titles) await expect(row(page, title)).toBeVisible();
  }
  async function moveToDeleted(page: Page, title: string) {
    await row(page, title).click({ button: "right" });
    await item(page, "Move to Recently deleted").click();
  }

  test("a folder with a project made in it survives a reload", async ({ page }) => {
    await page.goto("/");
    await expect(newFolder(page)).toBeEnabled();
    await newFolder(page).click();
    await nameField(page).fill("Drafts");
    await nameField(page).press("Enter");
    await row(page, "Drafts").click({ button: "right" });
    await item(page, "New project here").click();
    await page.getByLabel("Project title").fill("In a folder");
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(editor(page)).toBeVisible();
    await expect.poll(async () => (await dump(page)).library[0]?.data ?? "").toContain('"placement":{"');
    await page.reload();
    await expect(row(page, "Drafts")).toBeVisible();
    await expect(row(page, "In a folder")).toBeVisible();
    await expect(row(page, "In a folder")).toHaveAttribute("data-depth", "1");
    await expect(page.getByText("Folders could not be")).toHaveCount(0);
    await shot(page, "folder");
  });

  test("a deleted project shows in Recently deleted and comes back with its sections and picture", async ({ page }) => {
    await projects(page, "Keeper", "Goner");
    await moveToDeleted(page, "Goner");
    await expect(row(page, "Goner")).toHaveCount(0);
    await expect(trashLine(page)).toHaveText("Recently deleted (1)");
    await page.reload();
    await expect(row(page, "Keeper")).toBeVisible();
    await expect(row(page, "Goner")).toHaveCount(0);
    await trashLine(page).click();
    const dialog = page.getByRole("dialog", { name: "Recently deleted" });
    await expect(dialog.getByRole("listitem")).toContainText("Goner");
    await shot(page, "recently-deleted");
    await dialog.getByRole("button", { name: "Restore" }).click();
    await expect(dialog.getByText("Nothing is in Recently deleted.")).toBeVisible();
    await page.keyboard.press("Escape");
    await row(page, "Goner").click();
    await expect(editor(page)).toContainText("three 0");
    for (const part of ["Part 1", "Part 2", "Part 3"])
      await expect(page.getByRole("button", { name: part, exact: true }).first()).toBeVisible();
    await expect(editor(page).locator("img")).toHaveJSProperty("naturalWidth", 1);
  });

  test("Delete now leaves no row of the project in any store, and the other project as it was", async ({ page }) => {
    await projects(page, "Keeper", "Goner");
    const before = await dump(page);
    const gone = before.projects.find((p) => p.title === "Goner").id;
    const keeper = before.projects.find((p) => p.title === "Keeper").id;
    const of = (rows: Rows, id: string) =>
      Object.fromEntries(OWN.map((s) => [s, rows[s].filter((r) => (s === "projects" ? r.id : r.projectId) === id)]));
    for (const store of OWN) expect(of(before, gone)[store].length, store).toBeGreaterThan(0);
    await moveToDeleted(page, "Goner");
    await expect(trashLine(page)).toHaveText("Recently deleted (1)");
    await trashLine(page).click();
    const dialog = page.getByRole("dialog", { name: "Recently deleted" });
    await dialog.getByRole("button", { name: "Delete now" }).click();
    await shot(page, "delete-now");
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(dialog.getByText("Nothing is in Recently deleted.")).toBeVisible();
    const after = await dump(page);
    for (const store of OWN) expect(of(after, gone)[store], store).toEqual([]);
    expect(of(after, keeper)).toEqual(of(before, keeper));
    expect(after.setAsideJournals).toEqual(before.setAsideJournals);
    await page.reload();
    await expect(row(page, "Keeper")).toBeVisible();
    await expect(row(page, "Goner")).toHaveCount(0);
    await expect(trashLine(page)).toHaveCount(0);
  });

  test("a project moved away in another tab says so when typed into, and saves once restored", async ({ page, context }) => {
    await projects(page, "Open");
    await row(page, "Open").click();
    await expect(editor(page)).toContainText("three 0");
    const other = await context.newPage();
    await tab(other);
    await run(other, `await w.webHome.setAside((await w.webHome.list()).projects[0].id);`);
    await editor(page).click();
    await page.keyboard.type("stillmine");
    await expect(page.getByRole("alert").locator("span")).toHaveText(ASIDE);
    await shot(page, "typed-into-set-aside");
    await run(other, `await w.webHome.restoreAside((await w.webHome.listAside())[0].id);`);
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.locator(".save-status")).toHaveText("Saved");
    await expect.poll(async () => JSON.stringify((await dump(page)).entries)).toContain("stillmine");
  });

  test("Delete on a project restored somewhere else is refused and erases nothing", async ({ page, context }) => {
    await projects(page, "Keeper", "Goner");
    await moveToDeleted(page, "Goner");
    await expect(trashLine(page)).toHaveText("Recently deleted (1)");
    await trashLine(page).click();
    const dialog = page.getByRole("dialog", { name: "Recently deleted" });
    await dialog.getByRole("button", { name: "Delete now" }).click();
    const other = await context.newPage();
    await tab(other);
    await run(other, `await w.webHome.restoreAside((await w.webHome.listAside())[0].id);`);
    const before = await dump(page);
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(dialog.getByRole("alert")).toHaveText(RESTORED);
    await expect(dialog.getByRole("listitem")).toContainText("Goner");
    await shot(page, "delete-refused");
    expect(await dump(page)).toEqual(before);
  });

  test("a folder change after one made elsewhere is refused in plain words and writes nothing", async ({ page, context }) => {
    await page.goto("/");
    await expect(newFolder(page)).toBeEnabled();
    const makeFolder = async (name: string) => {
      await newFolder(page).click();
      await nameField(page).fill(name);
      await nameField(page).press("Enter");
    };
    await makeFolder("Mine");
    await expect.poll(async () => (await dump(page)).library[0]?.data ?? "").toContain("Mine");
    const other = await context.newPage();
    await tab(other);
    await run(other, `const s = await w.webHome.readLibrary();
      s.folders.push({ id: "other", name: "Elsewhere", parent: null }); await w.webHome.writeLibrary(s);`);
    const theirs = (await dump(page)).library;
    for (const name of ["Later", "Latest"]) {
      await makeFolder(name);
      await expect(page.getByText(CHANGED)).toBeVisible();
      await page.getByRole("button", { name: "Dismiss error" }).click();
    }
    await makeFolder("Shown");
    await shot(page, "changed-elsewhere");
    expect((await dump(page)).library).toEqual(theirs);
    await page.reload();
    await expect(row(page, "Elsewhere")).toBeVisible();
  });

  for (const [what, edit, words] of [
    ["is missing", "store.delete([rows[0].projectId, rows[0].id])", INCOMPLETE],
    ["cannot be read", "store.put({ ...rows[0], data: '{' })", UNREADABLE],
  ] as const)
    test(`a project whose section ${what} is neither opened, moved nor copied, and says so`, async ({ page }) => {
      await projects(page, "Hurt");
      await tamper(page, "entries", edit);
      const before = await dump(page);
      await row(page, "Hurt").click();
      await expect(page.getByText(words, { exact: true })).toBeVisible();
      await page.reload();
      await moveToDeleted(page, "Hurt");
      await expect(page.getByText(words, { exact: true })).toBeVisible();
      await shot(page, what === "is missing" ? "damaged-missing" : "damaged-unreadable");
      await page.getByRole("button", { name: "Dismiss error" }).click();
      await row(page, "Hurt").click({ button: "right" });
      await item(page, "Duplicate").click();
      await expect(page.getByText(words, { exact: true })).toBeVisible();
      await expect(row(page, "Hurt")).toHaveCount(1);
      expect(await dump(page)).toEqual(before);
    });
});

// ---------------------------------------------------------------------------------------------------------------------

test.describe("the store", () => {
  test("set aside and restore move no data", async ({ page }) => {
    await tab(page);
    await run(page, `w.p = await w.full("Whole"); w.q = await w.full("Other");`);
    const before = await dump(page);
    for (const store of OWN) expect(before[store].length, store).toBeGreaterThan(1);
    const answer = await run<any>(page, `
      const whole = await w.webHome.readWhole(w.p.id);
      const set = await w.webHome.setAside(w.p.id);
      const { projects } = await w.webHome.list();
      const aside = await w.webHome.listAside();
      return { set, id: w.p.id, listed: projects.map((p) => p.title), aside,
        read: JSON.stringify(await w.webHome.readWhole(w.p.id)) === JSON.stringify(whole),
        raw: (await w.webHome.loadRaw(w.p.id)).revision,
        swept: [await w.webHome.sweepAside(7), await w.webHome.sweepAside(0)] };`);
    expect(answer).toMatchObject({ set: true, listed: ["Other"], read: true, raw: 3, swept: [0, 0] });
    expect(answer.aside).toEqual([
      { id: answer.id, title: "Whole", deletedAt: expect.stringMatching(/^\d{4}-/), wordCount: 6, revision: 3 },
    ]);
    const marked = await dump(page);
    const only = (rows: Rows) => ({ ...rows, projects: rows.projects.map(({ asideAt: _, ...p }) => p) });
    expect(only(marked)).toEqual(before);
    expect(marked.projects.filter((p) => p.asideAt)).toHaveLength(1);
    // The date of the first time is the one kept, and years later nothing has left on its own.
    await tamper(page, "projects", "for (const p of rows) if (p.asideAt) store.put({ ...p, asideAt: '2020-01-01T00:00:00.000Z' })");
    const old = await dump(page);
    await run(page, `await w.webHome.setAside(w.p.id); await w.webHome.sweepAside(7);`);
    expect(await dump(page)).toEqual(old);
    await run(page, `await w.webHome.restoreAside(w.p.id); await w.webHome.restoreAside(w.p.id);`);
    expect(await dump(page)).toEqual(before);
  });

  test("a tab that set a project aside must open it again before it saves", async ({ page }) => {
    await tab(page);
    expect(await run(page, `
      const p = w.make("Base"); await w.webHome.createProject(p, []);
      await w.webHome.setAside(p.id); await w.webHome.restoreAside(p.id);
      return w.said(w.webHome.save(w.change(w.edit(p, "late"), 1)));`)).toBe("This tab did not open this project. Reload to open it.");
  });

  test("Recently deleted lists the latest deletion first", async ({ page }) => {
    await tab(page);
    expect(await run(page, `
      const ids = [];
      for (const title of ["A", "B", "C"]) { const p = w.make(title); await w.webHome.createProject(p, []); ids.push(p.id); }
      for (const id of [ids[1], ids[0], ids[2]]) { await w.webHome.setAside(id); await new Promise((r) => setTimeout(r, 5)); }
      return (await w.webHome.listAside()).map((p) => p.title);`)).toEqual(["C", "A", "B"]);
  });

  test("a save to a set-aside project is refused and the writing stays in the journal", async ({ page, context }) => {
    await tab(page);
    await run(page, `w.p = w.make("Open"); await w.webHome.createProject(w.p, []);
      w.queue = new w.SaveQueue((c) => w.webHome.save(c), localStorage, () => {});
      w.queue.open(w.p.id, w.p);`);
    const id = await run<string>(page, "return w.p.id;");
    const other = await context.newPage();
    await tab(other);
    await run(other, `await w.webHome.setAside(${JSON.stringify(id)});`);
    const before = await dump(page);
    const said = await run<string[]>(page, `
      w.p = w.edit(w.p, "kept words");
      w.queue.enqueue(w.p);
      return [await w.said(w.queue.flush()), await w.said(w.webHome.save(w.change(w.p, null)))];`);
    expect(said).toEqual([ASIDE, ASIDE]);
    expect(await dump(page)).toEqual(before);
    expect(await page.evaluate(() => JSON.stringify(Object.entries(localStorage)))).toContain("kept words 0");
    // The tab that set it aside forgot its base, and is told the same thing.
    expect(await run(other, `
      const p = await w.webHome.loadRaw(${JSON.stringify(id)});
      return w.said(w.webHome.save(w.change(w.edit(p, "late"), null)));`)).toBe(ASIDE);
    await run(other, `await w.webHome.restoreAside(${JSON.stringify(id)});`);
    expect(await run(page, `
      return [await w.said(w.queue.flush()), (await w.webHome.loadRaw(w.p.id)).entries[0].text,
        Object.keys(localStorage).length];`)).toEqual(["ok", "kept words 0", 0]);
  });

  test("Delete now erases only that project, and only while it is in Recently deleted", async ({ page }) => {
    await tab(page);
    await run(page, `w.p = await w.full("Twin"); w.q = await w.full("Twin");`);
    const before = await dump(page);
    expect(await run(page, "return w.said(w.webHome.purgeAside(w.p.id));"))
      .toBe(RESTORED);
    expect(await dump(page)).toEqual(before);
    await run(page, `await w.webHome.setAside(w.p.id); await w.webHome.purgeAside(w.p.id);`);
    const after = await dump(page);
    const [p, q] = await run<string[]>(page, "return [w.p.id, w.q.id];");
    for (const store of OWN) {
      const mine = (rows: Rows, id: string) => rows[store].filter((r) => (store === "projects" ? r.id : r.projectId) === id);
      expect(mine(after, p), store).toEqual([]);
      expect(mine(after, q), store).toEqual(mine(before, q));
      expect(mine(before, q).length, store).toBeGreaterThan(0);
    }
    expect(after.setAsideJournals).toEqual(before.setAsideJournals);
    expect(await run(page, `return [await w.said(w.webHome.purgeAside(w.p.id)),
      await w.said(w.webHome.restoreAside(w.p.id)), await w.said(w.webHome.setAside(w.p.id)),
      (await w.webHome.listAside()).length];`))
      .toEqual(["ok", "This project is not stored in this browser.", "This project is not stored in this browser.", 0]);
  });

  test("the folder list: the last good text is kept, and nothing newer, unreadable or too big is written over", async ({ page, context }) => {
    await tab(page);
    const other = await context.newPage();
    await tab(other);
    const list = (name: string) => `{ version: 1, folders: [{ id: "f", name: ${JSON.stringify(name)}, parent: null }], placement: {}, order: {} }`;
    const write = (name: string) => `return w.said(w.webHome.writeLibrary(${list(name)}));`;
    const stored = async () => (await dump(page)).library[0];
    const name = (text: string) => JSON.parse(text).folders[0].name;

    // Not before it was read.
    expect(await run(page, write("unread"))).toBe(CHANGED);
    expect((await dump(page)).library).toEqual([]);
    expect(await run(page, "return w.webHome.readLibrary();")).toBeNull();
    await run(other, "await w.webHome.readLibrary();");
    expect(await run(page, write("first"))).toBe("ok");
    expect(await run(page, write("second"))).toBe("ok");
    expect(await stored()).toMatchObject({ rev: 2, previous: expect.stringContaining("first") });

    // The other tab read before these: refused, also the second time, until it reads again.
    const theirs = await stored();
    expect([await run(other, write("stale")), await run(other, write("stale"))]).toEqual([CHANGED, CHANGED]);
    expect(await stored()).toEqual(theirs);
    expect(await run<any>(other, "return (await w.webHome.readLibrary()).folders[0].name;")).toBe("second");
    expect(await run(other, write("third"))).toBe("ok");
    expect([name((await stored()).data), name((await stored()).previous)]).toEqual(["third", "second"]);

    // More than 1 MB, counted in bytes.
    await run(page, "await w.webHome.readLibrary();");
    const good = await stored();
    expect(await run(page, `const big = ${list("big")}; big.folders[0].name = "é".repeat(600_000);
      return w.said(w.webHome.writeLibrary(big));`)).toBe("The project list is larger than 1 MB; nothing was saved.");
    expect(await stored()).toEqual(good);

    // A text that cannot be read, and one of a version this app does not know.
    for (const data of ["{", '{"version":2,"folders":[]}']) {
      await tamper(page, "library", `store.put({ rev: ${good.rev}, data: ${JSON.stringify(data)}, previous: null }, "library")`);
      const bad = await stored();
      const read = await run<string>(page, "return w.said(w.webHome.readLibrary());");
      expect(read === "ok").toBe(data !== "{");
      expect(await run(page, write("over"))).toBe("The saved project list cannot be read, so it was left as it is.");
      expect(await stored()).toEqual(bad);
    }
  });

  test("the first save of a new day thins 50 of about 400 rows, the oldest first", async ({ page }) => {
    test.setTimeout(120_000);
    await tab(page);
    await run(page, `w.p = w.make("Long"); await w.webHome.createProject(w.p, []);
      w.p = w.edit(w.p, "two"); await w.webHome.save(w.change(w.p, 1));
      await w.webHome.snapshot(w.p.id, "Version");`);
    const id = await run<string>(page, "return w.p.id;");
    // 400 saves of one hour of the day before: only the newest of them outlives thinning.
    await tamper(page, "blobs", `for (let n = 101; n <= 500; n++)
      store.put({ projectId: ${JSON.stringify(id)}, key: "old-" + n, data: "{}" })`);
    await tamper(page, "history", `const at = Math.floor(Date.now() / 1000 / 3600) * 3600 - 48 * 3600;
      for (const r of rows) store.delete([r.projectId, r.revision, r.savedAt]);
      for (let n = 101; n <= 500; n++)
        store.put({ ...rows[0], revision: n, savedAt: at + n, blobs: ["old-" + n] })`);
    await tamper(page, "projects", "store.put({ ...rows[0], revision: 501 })");
    await run(page, `w.p = { ...w.p, revision: 501 }; w.webHome.adoptBase(w.p.id, 501);`);
    const revisions = async () => (await dump(page)).history.map((r) => r.revision).sort((a, b) => a - b);
    expect(await revisions()).toHaveLength(400);
    expect(await run(page, `w.p = w.edit(w.p, "today"); return w.said(w.webHome.save(w.change(w.p, 501)));`)).toBe("ok");
    const kept = await revisions();
    expect(kept).toHaveLength(351);
    expect(kept.slice(0, 2)).toEqual([151, 152]);
    expect(kept.slice(-2)).toEqual([500, 501]);
    const blobs = new Set((await dump(page)).blobs.map((b) => b.key));
    expect([blobs.has("old-150"), blobs.has("old-151")]).toEqual([false, true]);
    expect(await run(page, `return (await w.webHome.loadRaw(w.p.id)).entries.map((e) => e.text);`))
      .toEqual(["today 0", "today 1", "today 2"]);
  });
});
