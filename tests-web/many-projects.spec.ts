import { expect, type Page, test } from "@playwright/test";
import { openDoor } from "./door";

// What is asked of every project at once is asked of the database once, however many there are. Counts, not times.
// Set PW_BROWSER=webkit for the same cases in WebKit.

/**
 * Counts, from now on, what the page asks of the database: transactions, and requests per store. The `meta` store is left
 * out: the browser's answer to "keep this writing" (web/persist.ts) is noted there whenever it comes.
 */
const COUNT = `(() => {
  const asked = window.asked = { transactions: 0 };
  const real = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...a) { if (!a[0].includes("meta")) asked.transactions++; return real.apply(this, a); };
  for (const name of ["get", "getAll", "put"]) {
    const one = IDBObjectStore.prototype[name];
    IDBObjectStore.prototype[name] = function (...a) {
      const key = name + " " + this.name;
      if (this.name !== "meta") asked[key] = (asked[key] ?? 0) + 1;
      return one.apply(this, a);
    };
  }
})()`;

/** Opens a tab on the store, with the helpers the cases below use. */
async function tab(page: Page) {
  await openDoor(page);
  await page.evaluate(COUNT);
  await page.evaluate(() => {
    const w = window as any;
    Object.assign(w, w.door);
    const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", ...(text && { content: [{ type: "text", text }] }) }] });
    /** A project with these texts, one a section, edited `day` days into the month. */
    w.make = async (title: string, day: number, texts: string[], more: object = {}) => {
      const p = { ...w.newProject(title), updatedAt: `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z` };
      p.entries = texts.map((text, i) => ({ ...w.entry("section", `Part ${i + 1}`), text, content: doc(text) }));
      p.order = p.entries.map((e: any) => e.id);
      Object.assign(p, more);
      await w.webHome.createProject(p, []);
      return p;
    };
    /** The next save of a stored project, with a new text in its first section. */
    w.type = async (id: string, text: string) => {
      const { entries, ...rest } = await w.webHome.loadRaw(id);
      w.webHome.adoptBase(id, rest.revision);
      const entry = { ...entries[0], text, content: doc(text) };
      await w.webHome.save({ header: { ...rest, revision: rest.revision + 1, entryIds: entries.map((e: any) => e.id) }, entries: [entry], baseRevision: rest.revision });
    };
    /** Damages one row behind the store's back. */
    w.spoil = (store: string, key: any, edit: (row: any) => any) => new Promise<void>((resolve, reject) => {
      const opening = indexedDB.open("folio-web");
      opening.onsuccess = () => {
        const t = opening.result.transaction(store, "readwrite"), rows = t.objectStore(store), read = rows.get(key);
        read.onsuccess = () => rows.put(edit(read.result));
        t.oncomplete = () => (opening.result.close(), resolve());
        t.onabort = () => reject(t.error);
      };
    });
    /** What was asked of the database while `fn` ran. */
    w.counted = async (fn: () => Promise<unknown>) => {
      for (const key of Object.keys(w.asked)) w.asked[key] = 0;
      const value = await fn();
      return { value, asked: Object.fromEntries(Object.entries(w.asked).filter(([, n]) => n)) };
    };
    /** Brings a file in as the Projects page does, and answers what the writer is told and asked. */
    w.bring = async (file: Uint8Array) => {
      let asked: any = null, told = "", opened = false;
      await w.bringBack(new File([file as BlobPart], "Book.pwproject"), async () => void (opened = true),
        { ask: (q: any) => (asked = q), tell: (text: string) => (told = text) });
      return { body: asked?.body, offered: asked?.actions.map((a: any) => a.label), told, opened };
    };
  });
}
const run = <T>(page: Page, body: string): Promise<T> =>
  page.evaluate((code) => new Function(`return (async (w) => { ${code} })(window)`)(), body) as Promise<T>;

test("the list says where each project came from and its revision, as a read of the project does", async ({ page }) => {
  await tab(page);
  const answer = await run<any>(page, `
    await w.make("Mine", 1, ["one"]);
    await w.make("From elsewhere", 2, ["one"], { originId: "where-it-began" });
    await w.make('Says "originId" and originId', 3, ['"originId":"not this"'], { settings: { note: "originId" } });
    const typed = await w.make("Typed in", 4, ["one"], { originId: "where-it-began" });
    await w.type(typed.id, "two");
    const away = await w.make("Away", 5, ["one"], { originId: "where-it-began" });
    await w.webHome.setAside(away.id);
    const { value: { projects }, asked } = await w.counted(() => w.webHome.list());
    const read = await Promise.all(projects.map(({ id }) => w.webHome.loadRaw(id)));
    const hurt = projects[0].id;
    await w.spoil("projects", hurt, (row) => ({ ...row, header: row.header.slice(0, -1) }));
    return { asked, listed: projects.map((p) => [p.title, p.revision, p.originId]),
      read: read.map((p) => [p.title, p.revision, p.originId ?? p.id]),
      hurt: (await w.webHome.list()).projects.find((p) => p.id === hurt) };`);
  expect(answer.asked).toEqual({ transactions: 1, "getAll projects": 1 });
  expect(answer.listed).toHaveLength(4);
  expect(answer.listed).toEqual(answer.read);
  expect(answer.listed[0]).toEqual(["Typed in", 2, "where-it-began"]);
  // One whose header cannot be read names no origin, so whoever needs it reads that project as before.
  expect(answer.hurt).toMatchObject({ title: "Typed in", revision: 2 });
  expect(answer.hurt.originId).toBeUndefined();
});

test("bringing a file in reads whole only what may be related to it, and answers what reading everything answers", async ({ page }) => {
  test.setTimeout(120_000);
  await tab(page);
  const answer = await run<any>(page, `
    const file = async (p) => w.packCarryFile(await w.readStoredBundle(p.id), {});
    for (let i = 0; i < 12; i++) await w.make("Other " + i, 1, ["one", "two"]);
    const strange = await w.make("Strange", 2, ["nothing here is like it"]); const unrelated = await file(strange); await w.webHome.delete(strange.id);
    const book = await w.make("Book", 3, ["a", "b"]); const same = await file(book);
    await w.type(book.id, "typed since"); const older = same;
    // Two from one place, one of them in Recently deleted; one that only this browser's note connects; three that are damaged.
    const twin = await w.make("Twin", 4, ["t"], { originId: "far-away" }); const twins = await file(twin);
    await w.make("Twin copy", 5, ["t and more"], { originId: "far-away" });
    await w.webHome.setAside((await w.make("Twin away", 6, ["t"], { originId: "far-away" })).id);
    const noted = await w.make("Noted", 7, ["n"]); w.writeSync(noted.id, { originId: "noted-there", revision: 1 });
    const there = await w.make("There", 8, ["n too"], { originId: "noted-there" }); const notes = await file(there); await w.webHome.delete(there.id);
    const files = { unrelated, older, twins, notes };
    for (const [name, spoil] of [
      ["text", (p) => w.spoil("entries", [p.id, p.entries[0].id], (row) => ({ ...row, data: "{" }))],
      ["header", (p) => w.spoil("projects", p.id, (row) => ({ ...row, header: "{" + '"originId"' }))],
      ["noted", (p) => (w.writeSync(p.id, { originId: p.id, revision: 1 }), w.spoil("entries", [p.id, p.entries[0].id], (row) => ({ ...row, data: "{" })))],
    ]) {
      const hurt = await w.make("Hurt " + name, 9, ["h"]);
      files["hurt " + name] = await file(hurt);
      await spoil(hurt);
    }
    const list = w.webHome.list, before = new Set((await list()).projects.map((p) => p.id)), out = {};
    for (const [name, bytes] of Object.entries(files)) {
      // A list that names no origin, as the Mac's: every project is read, which is what was done before.
      for (const [way, listed] of [["all", async () => { const l = await list(); return { ...l, projects: l.projects.map(({ originId, ...p }) => p) }; }], ["related", list]]) {
        w.webHome.list = listed;
        const { value, asked } = await w.counted(() => w.bring(bytes));
        w.webHome.list = list;
        (out[name] ??= {})[way] = { ...value, reads: asked["get projects"] };
        for (const { id } of (await list()).projects) if (!before.has(id)) { await w.webHome.delete(id); localStorage.removeItem("folio.carry.sync." + id); }
      }
    }
    return { out, projects: before.size };`);
  const { out, projects } = answer;
  expect(projects).toBe(19);
  for (const [name, { all, related }] of Object.entries<any>(out)) {
    const { reads: every, ...before } = all;
    const { reads, ...now } = related;
    expect(now, name).toEqual(before);
    expect(every, name).toBeGreaterThanOrEqual(projects);
    // The project that comes in, the one with the damaged header, and at most two relatives read three times each.
    expect(reads, name).toBeLessThanOrEqual(8);
  }
  expect(out.unrelated.related).toMatchObject({ opened: true, told: "" });
  expect(out.older.related.body).toContain("This file and what is here differ.");
  expect(out.twins.related.body).toBe("You already have this.");
  expect(out.notes.related.offered).toEqual(["Keep both"]);
  expect(out["hurt noted"].related.offered).toEqual(["Keep both"]);
});

test("the list of copies and the facts for the warnings read no project whole", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeEnabled();
  await tab(page);
  await run(page, `
    for (let i = 0; i < 6; i++) { const p = await w.make("Book " + i, i + 1, ["one"]); if (i % 2) await w.type(p.id, "two"); w.writeSync(p.id, { originId: "o", revision: 1, receivedFp: "f" }); }
    for (const p of (await w.webHome.list()).projects) localStorage.setItem("folio.web.lastCopy." + p.id, JSON.stringify({ at: "2026-12-10T10:00:00.000Z", revision: 1, outcome: "saved" }));`);
  const facts = await run<any>(page, "return w.counted(() => w.readBrowserFacts());");
  expect(facts.asked).toEqual({ transactions: 1, "getAll projects": 1 });
  expect(facts.value.projects.map((p: any) => [p.title, p.asBrought])).toEqual(
    [5, 4, 3, 2, 1, 0].map((i) => [`Book ${i}`, i % 2 === 0]));
  await page.addInitScript(COUNT);
  await page.goto("/");
  await expect(page.locator("[data-key]", { hasText: "Book 0" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("tab", { name: "Storage" }).click();
  await page.evaluate(() => { for (const key of Object.keys((window as any).asked)) (window as any).asked[key] = 0; });
  await page.getByRole("button", { name: "Remove everything from this browser..." }).click();
  const rows = page.locator(".choice-list").last();
  await expect(rows).toContainText("Book 0");
  for (let i = 0; i < 6; i++) await expect(rows).toContainText(`Book ${i}`);
  await expect(rows.getByText("You have changed the project since.")).toHaveCount(3);
  const asked = await page.evaluate(() => (window as any).asked);
  expect(asked["get projects"] ?? 0).toBe(0);
  expect(asked["getAll entries"] ?? 0).toBe(0);
});

const TEXTS = JSON.stringify([
  "The river and the RIVER bank", "", 'She said “quoted” and "plain" \\ back', "Straße nach İstanbul, ὈΔΥΣΣΕΎΣ",
  "a 🙂 b line\ntwo " + "word ".repeat(300) + "river again", "{ type: paragraph }",
]);
const QUERIES = JSON.stringify([
  "river", "RIVER", " the river ", "“quoted”", '"', "\\", "straße", "İ", "i̇stanbul", "ὀδυσσεύς", "🙂 b", "line\ntwo",
  "a", "e", "nowhere", "{", "type", "paragraph",
]);
/** What a search must answer: the plain search over the texts a read of each listed project gives, one after another. */
const PLAINLY = `
  w.plainly = async (query, limit) => {
    const texts = [];
    for (const { id } of (await w.webHome.list()).projects) {
      const p = await w.webHome.loadRaw(id).catch(() => null);
      for (const e of p?.entries ?? []) if (e.kind === "section" || e.kind === "fragment") texts.push({ projectId: p.id, projectTitle: p.title, entryId: e.id, entryTitle: e.title, text: e.text });
    }
    if (!texts.length) return [];
    w.seedPreviewSearch(texts);
    try { return await w.searchProjects(query, limit); } finally { w.seedPreviewSearch([]); }
  };
  w.QUERIES = ${QUERIES};
  w.compare = async (kept) => {
    const wrong = []; let hits = 0;
    for (const query of w.QUERIES) for (const limit of [1, 3, 101]) {
      const now = await w.searchProjects(query, limit, kept), plain = await w.plainly(query, limit);
      hits += plain.length;
      if (JSON.stringify(now) !== JSON.stringify(plain)) wrong.push([query, limit, now, plain]);
    }
    return { wrong, hits };
  };`;

test("a search answers what looking through each project answers, and follows every change made between two letters", async ({ page, context }) => {
  test.setTimeout(120_000);
  await tab(page);
  await run(page, PLAINLY);
  expect(await run(page, "return w.compare(new Map());"), "no projects").toEqual({ wrong: [], hits: 0 });
  const first = await run<any>(page, `
    const T = ${TEXTS};
    for (let i = 0; i < 9; i++) await w.make("Book " + i, 1 + (i * 5) % 9, T.map((_, n) => T[(n + i) % T.length]).slice(0, 1 + i % 6));
    await w.make("One and the same day", 3, ["river"]); await w.make("One and the same day too", 3, ["river"]);
    const mixed = await w.make("With a fragment", 9, ["river", "river in a fragment"]);
    await w.spoil("projects", mixed.id, (row) => { row.entries[1].kind = "fragment"; return row; });
    await w.spoil("entries", [mixed.id, mixed.entries[1].id], (row) => ({ ...row, data: JSON.stringify({ ...JSON.parse(row.data), kind: "fragment" }) }));
    await w.webHome.setAside((await w.make("Away", 8, ["river"])).id);
    for (const what of ["text", "missing", "header"]) {
      const p = await w.make("Hurt " + what, 9, ["river", "river"]);
      if (what === "header") await w.spoil("projects", p.id, (row) => ({ ...row, header: "{" }));
      else await w.spoil("entries", [p.id, p.entries[1].id], (row) => ({ ...row, ...(what === "text" ? { data: "{" } : { id: crypto.randomUUID() }) }));
    }
    w.kept = new Map();
    return { fresh: await w.compare(new Map()), kept: await w.compare(w.kept), again: await w.compare(w.kept),
      ids: Object.fromEntries((await w.webHome.list()).projects.map((p) => [p.title, p.id])) };`);
  // A damaged project is left out and stops nothing; the missing text's row was only given another name.
  for (const way of ["fresh", "kept", "again"]) expect(first[way], way).toEqual({ wrong: [], hits: first.fresh.hits });
  expect(first.fresh.hits).toBeGreaterThan(200);

  const other = await context.newPage();
  await tab(other);
  const ids = first.ids;
  for (const [what, change] of [
    ["typed", `await w.type("${ids["Book 1"]}", "a new river, nowhere before");`],
    ["put away", `await w.webHome.setAside("${ids["Book 2"]}");`],
    ["taken back", `await w.webHome.restoreAside("${ids["Book 2"]}");`],
    ["erased", `await w.webHome.delete("${ids["Book 3"]}");`],
    ["made", `await w.make("New here", 20, ["nowhere near a river"]);`],
    ["mended", `await w.webHome.delete("${ids["Hurt text"]}"); await w.make("Hurt text", 9, ["river", "mended"], { id: "${ids["Hurt text"]}" });`],
  ]) {
    await run(other, change);
    const { wrong } = await run<any>(page, "return w.compare(w.kept);");
    expect(wrong, what).toEqual([]);
  }
});

test("the next letter reads no text again, only what was saved since, and a newer search stops an older one", async ({ page }) => {
  await tab(page);
  const answer = await run<any>(page, `
    let last;
    for (let i = 0; i < 20; i++) last = await w.make("Book " + i, 1 + i, ["common words", "more"]);
    const kept = new Map(), search = (q, limit = 101, stop) => w.counted(() => w.searchProjects(q, limit, kept, stop));
    const out = { early: await search("common", 3) };
    out.first = await search("zebr"); out.next = await search("zebra");
    await w.type(last.id, "a zebra");
    out.typed = await search("zebra"); out.again = await search("zebra");
    let looks = 0;
    kept.clear();
    out.stopped = await search("zebra", 101, () => ++looks > 1);
    out.sizes = [...kept.values()].map((k) => k.sections.length);
    return out;`);
  // Three hits are found among the first ten projects, which are asked for together, and no other is read.
  expect(answer.early.asked).toEqual({ transactions: 1, "getAll projects": 1, "getAll entries": 10 });
  expect(answer.first.asked).toEqual({ transactions: 1, "getAll projects": 1, "getAll entries": 10 });
  expect(answer.next.asked).toEqual({ transactions: 1, "getAll projects": 1 });
  expect(answer.typed.asked).toEqual({ transactions: 1, "getAll projects": 1, "getAll entries": 1 });
  expect(answer.again.asked).toEqual({ transactions: 1, "getAll projects": 1, "get entries": 1 });
  expect(answer.again.value).toEqual(answer.typed.value);
  expect(answer.typed.value.map((h: any) => [h.projectTitle, h.snippet])).toEqual([["Book 19", "a zebra"]]);
  expect(answer.stopped.asked).toEqual({ transactions: 1, "getAll projects": 1, "getAll entries": 10 });
  expect(answer.sizes).toEqual(Array(10).fill(2));
});

test("the search box finds words beside a damaged project, and lets go of the texts when it is emptied", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeEnabled();
  await tab(page);
  await run(page, `
    const p = await w.make("Hurt", 9, ["marigold"]); await w.spoil("entries", [p.id, p.entries[0].id], (row) => ({ ...row, data: "{" }));
    await w.make("Whole", 2, ["one marigold here"]);`);
  await page.addInitScript(COUNT);
  await page.goto("/");
  await expect(page.locator("[data-key]", { hasText: "Whole" }).first()).toBeVisible();
  const box = page.locator("#library-search-input"), found = page.locator(".search-results");
  const reads = () => page.evaluate(() => (window as any).asked["getAll entries"] ?? 0);
  await page.getByRole("button", { name: "Search projects" }).click();
  const before = await reads();
  await box.fill("marig");
  await expect(found.getByRole("button", { name: "Open Part 1 in Whole" })).toBeVisible();
  await expect(found.getByRole("alert")).toHaveCount(0);
  const once = await reads();
  expect(once - before).toBe(2);
  await box.fill("marigold");
  await expect(found.locator(".search-hit")).toHaveText("marigold");
  expect(await reads()).toBe(once);
  await box.fill("");
  await expect(found).toHaveCount(0);
  await page.waitForTimeout(300);
  await box.fill("marigold");
  await expect(found.locator(".search-hit")).toHaveText("marigold");
  expect(await reads()).toBe(once + 2);
});
