import { expect, type Page, test } from "@playwright/test";
import { create } from "../tests/pages-helpers";
import { dump as readStores } from "./db-pages";
import { openDoor } from "./door";
import type { Project } from "../src/model";

// O4: projects in the browser's own database. Every test has a fresh browser profile.
// The first part drives the app as built; the second calls the store itself (tests-web/door.ts).
// Set PW_BROWSER=webkit for the same cases in WebKit.

const STORES = ["projects", "entries", "blobs", "history", "snapshots", "assets", "library", "meta", "setAsideJournals"];
const TOO_OLD = "The saved project is older than this editor expected. Retry to save every section.";
const CHANGED = "This project was changed in another tab or window.";
const NO_ROOM =
  "This browser has no room left to save. Free some space on this computer, then try again. " +
  "Until then, export an open project's manuscript as Word or PDF, and copy its unsaved fragments, research notes and comments somewhere safe.";

/** Every row of every store, a file as the sha-256 of its bytes. */
const dump = async (page: Page): Promise<Record<string, unknown[]>> => {
  const all = await readStores(page, STORES);
  // The browser's answer to "keep this writing" (web/persist.ts) arrives on its own after the first good save, and is
  // no project's: it is left out, so that two readings around it still compare.
  return { ...all, meta: all.meta.filter((row) => row !== "granted" && row !== "denied") };
};

const lorem = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "river", "stone", "window"];
/** A project file with `sections` sections of `each` words. */
function manuscript(title: string, sections: number, each: number): Project {
  const at = "2026-12-01T10:00:00.000Z";
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const entries = Array.from({ length: sections }, (_, s) => {
    const paragraphs = Array.from({ length: Math.ceil(each / 100) }, (_, p) =>
      Array.from({ length: 100 }, (_, w) => lorem[(s + p * 3 + w) % lorem.length]).join(" "));
    return {
      id: id(s + 2), kind: "section" as const, title: `Part ${s + 1}`, updatedAt: at, origin: null, text: paragraphs.join("\n"),
      content: { type: "doc", content: paragraphs.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) },
    };
  });
  return { id: id(1), title, createdAt: at, updatedAt: at, revision: 1, order: entries.map((e) => e.id), entries };
}

test.describe("the app", () => {
  const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();

  /** Counts what the save button says, from the first moment on: a passing "Save failed" is seen too. */
  async function watchSaves(page: Page) {
    await page.addInitScript(() => {
      const seen = { saved: 0, failed: 0, last: "" };
      (window as unknown as { seen: typeof seen }).seen = seen;
      const look = () => {
        const text = document.querySelector(".save-status")?.textContent?.trim() ?? "";
        if (text === seen.last) return;
        seen.last = text;
        if (text === "Saved") seen.saved++;
        if (text === "Save failed") seen.failed++;
      };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true });
    });
  }
  const seen = (page: Page) =>
    page.evaluate(() => (window as unknown as { seen: { saved: number; failed: number; last: string } }).seen);

  async function bringIn(page: Page, project: Project) {
    await page.goto("/");
    await page.locator('input[type="file"][accept*=".json"]').first().setInputFiles({
      name: "book.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)),
    });
    await expect(editor(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".save-status")).toHaveText("Saved");
  }
  async function reopen(page: Page, title: string) {
    await page.reload();
    await page.getByText(title, { exact: false }).first().click();
    await expect(editor(page)).toBeVisible({ timeout: 30_000 });
  }
  /** One letter, one save: the next letter waits until this one is stored. */
  async function letters(page: Page, text: string) {
    await editor(page).click();
    await page.keyboard.press("Home");
    for (const [i, letter] of [...text].entries()) {
      const before = await seen(page);
      await page.keyboard.type(letter);
      await page.keyboard.press("ControlOrMeta+s");
      await page.waitForFunction(
        ([saved, failed]) => {
          const s = (window as unknown as { seen: { saved: number; failed: number; last: string } }).seen;
          return s.failed > failed || (s.saved > saved && s.last === "Saved");
        },
        [before.saved, before.failed], { polling: 10, timeout: 20_000 },
      );
      expect((await seen(page)).failed, `"Save failed" at save ${i + 1}`).toBe(0);
    }
  }
  const typed = (n: number) => Array.from({ length: n }, (_, i) => "abcdefghijklmnopqrstuvwxyz"[(i * 7 + (i >> 4)) % 26]).join("");

  test("New, a word, a reload: the project and the word are there", async ({ page }) => {
    await watchSaves(page);
    await create(page, "First light");
    await editor(page).click();
    await page.keyboard.type("marigold");
    await expect.poll(async () => JSON.stringify((await dump(page)).entries)).toContain("marigold");
    await expect(page.locator(".save-status")).toHaveText("Saved");
    expect((await seen(page)).failed).toBe(0);
    await reopen(page, "First light");
    await expect(editor(page)).toContainText("marigold");
    await page.keyboard.press("ControlOrMeta+End");
    await editor(page).click();
    await page.keyboard.type("again");
    await expect.poll(async () => JSON.stringify((await dump(page)).entries)).toContain("again");
    expect((await seen(page)).failed).toBe(0);
  });

  test("60 one-letter saves in a section of 5,000 words", async ({ page }) => {
    test.setTimeout(300_000);
    await watchSaves(page);
    await bringIn(page, manuscript("Long section", 1, 5_000));
    const text = typed(60);
    await letters(page, text);
    await reopen(page, "Long section");
    await expect(editor(page)).toContainText(text);
    const stored = await dump(page);
    expect((stored.projects[0] as { revision: number }).revision).toBeGreaterThanOrEqual(61);
  });

  test("20 saves in a manuscript of 80,000 words", async ({ page }) => {
    test.setTimeout(180_000);
    await watchSaves(page);
    await bringIn(page, manuscript("Whole book", 16, 5_000));
    const text = typed(20);
    await letters(page, text);
    await reopen(page, "Whole book");
    await expect(editor(page)).toContainText(text);
  });

  test("a project erased from outside while it is open: the next save is refused and nothing is stored", async ({ page, context }) => {
    await create(page, "Gone");
    const id = ((await dump(page)).projects[0] as { id: string }).id;
    const other = await context.newPage();
    await openDoor(other);
    await other.evaluate((project) => window.door.webHome.delete(project), id);
    await editor(page).click();
    await page.keyboard.type("x");
    await expect(page.locator(".save-status")).toHaveText("Save failed");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.locator(".save-status")).toHaveText("Save failed");
    const after = await dump(page);
    for (const store of STORES) expect(after[store], store).toEqual([]);
  });

  test("a slow save while letters keep arriving: every letter ends stored, in order", async ({ page, context }) => {
    await create(page, "Slow");
    await editor(page).click();
    const other = await context.newPage();
    await openDoor(other);
    // Another write holds the database for 3 seconds, so the app's put waits that long.
    const held = other.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open("folio-web");
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise<void>((resolve) => {
        const t = db.transaction("projects", "readwrite");
        const until = performance.now() + 3_000;
        const again = () => {
          if (performance.now() < until) t.objectStore("projects").count().onsuccess = again;
        };
        again();
        t.oncomplete = () => resolve();
      });
      db.close();
    });
    const text = typed(60);
    await page.keyboard.type(text[0]);
    await page.keyboard.press("ControlOrMeta+s"); // the save that waits
    await page.keyboard.type(text.slice(1), { delay: 60 });
    await held;
    await expect.poll(async () => JSON.stringify((await dump(page)).entries), { timeout: 15_000 }).toContain(text);
    await expect(page.locator(".save-status")).toHaveText("Saved");
    await reopen(page, "Slow");
    await expect(editor(page)).toContainText(text);
  });

  test("a project that lacks one of its saved web pages is copied, and the missing page is named", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
    await openDoor(page);
    await page.evaluate(async () => {
      const { webHome, newProject, createPendingPageCopy } = window.door;
      const copy = await createPendingPageCopy("<main>Saved page</main>");
      const project = newProject("Tides");
      project.research!.sources.push({ id: "s", kind: "website", title: "A lost page", authors: [],
        url: "https://example.org/", snapshot: { assetId: copy.id, fetchedAt: "2026-01-02T03:04:05.000Z" } });
      await webHome.createProject(project, [copy]);
      const db = await new Promise<IDBDatabase>((done) => {
        const request = indexedDB.open("folio-web");
        request.onsuccess = () => done(request.result);
      });
      await new Promise((done) => (db.transaction("assets", "readwrite").objectStore("assets").clear().onsuccess = done));
      db.close();
    });
    await page.goto("/");
    // What is said of this browser at the start would cover what the copy says.
    await page.getByRole("button", { name: "Dismiss notification" }).click();
    await page.locator("[data-key]", { hasText: "Tides" }).first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
    await expect(page.locator(".notice")).toContainText("missing from the copy: A lost page.");
    await expect(page.locator("[data-key]")).toHaveCount(2);
  });

  test("with no room for the recovery journal, 50 saves still end in the database", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith("folio.recovery")) throw new DOMException("full", "QuotaExceededError");
        set.call(this, key, value);
      };
    });
    await create(page, "No journal");
    await editor(page).click();
    const text = typed(50);
    let ends = "";
    for (const letter of text) {
      await page.keyboard.type(letter);
      ends += letter;
      await expect.poll(async () => JSON.stringify((await dump(page)).entries)).toContain(ends);
      await expect(page.locator(".save-status")).toHaveText("Saved");
    }
    expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.recovery")))).toEqual([]);
    await reopen(page, "No journal");
    await expect(editor(page)).toContainText(text);
  });
});

test.describe("the store", () => {
  /** Opens a tab on the store, with the helpers the cases below use put on its window beside the door's own. */
  async function tab(page: Page) {
    await openDoor(page);
    await page.evaluate(() => {
      const w = window as any;
      Object.assign(w, w.door);
      const say = (p: any, text: string, revision: number) => ({
        ...p, revision,
        entries: p.entries.map((e: any) => ({
          ...e, text, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        })),
      });
      /** A project whose sections all say `text`. */
      w.make = (title: string, sections = 3, text = "one") => {
        const p = w.newProject(title);
        p.entries = Array.from({ length: sections }, (_, i) => w.entry("section", `S${i}`));
        p.order = p.entries.map((e: any) => e.id);
        return say(p, text, 1);
      };
      /** Its next revision, every section saying `text`. */
      w.edit = (p: any, text: string) => say(p, text, p.revision + 1);
      w.change = ({ entries, ...rest }: any, baseRevision: number | null) =>
        ({ header: { ...rest, entryIds: entries.map((e: any) => e.id) }, entries, baseRevision });
      w.said = (promise: Promise<unknown>) => promise.then(() => "ok", (e) => String(e?.message ?? e));
      w.texts = async (id: string) => (await w.webHome.loadRaw(id))?.entries.map((e: any) => e.text).join(" ");
      /** Makes the writer see an error for each of the next `n` saves that did commit. */
      w.unclear = (n: number) => {
        const open = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (this: IDBDatabase, stores: any, mode?: any, options?: any) {
          const t = open.call(this, stores, mode, options);
          if (mode === "readwrite" && n > 0) {
            n--;
            t.addEventListener("complete", (e) => {
              e.stopImmediatePropagation();
              t.dispatchEvent(new Event("abort"));
            });
          }
          return t;
        } as typeof open;
      };
    });
  }
  const id = (page: Page) => page.evaluate(() => (window as any).p.id as string);

  test("a new project is stored in a tab that never opened it; the same id again is refused", async ({ page }) => {
    await tab(page);
    expect(await page.evaluate(async () => {
      const w = window as any;
      w.p = w.make("New");
      return [await w.said(w.webHome.createProject(w.p, [])), await w.said(w.webHome.save(w.change(w.edit(w.p, "two"), 1)))];
    })).toEqual(["ok", "ok"]);
    const before = await dump(page);
    expect(await page.evaluate(() => {
      const w = window as any;
      return w.said(w.webHome.createProject({ ...w.edit(w.p, "other"), revision: 1 }, []));
    })).toBe("A project with this identity already exists; nothing was replaced.");
    expect(await dump(page)).toEqual(before);
    expect(await page.evaluate(() => (window as any).texts((window as any).p.id))).toBe("two two two");
  });

  test("an error in the 3rd write of a save leaves the old project whole, and the next save goes through", async ({ page }) => {
    await tab(page);
    await page.evaluate(async () => {
      const w = window as any;
      w.p = w.make("Whole");
      await w.webHome.createProject(w.p, []);
      await w.webHome.save(w.change((w.p = w.edit(w.p, "two")), 1));
    });
    const before = await dump(page);
    for (const at of [3, 1, 2, 4, 7, 8]) {
      const said = await page.evaluate(async (fail) => {
        const w = window as any;
        const put = IDBObjectStore.prototype.put;
        let n = 0;
        IDBObjectStore.prototype.put = function (...args: any) {
          if (++n === fail) throw new DOMException("forced", "DataError");
          return put.apply(this, args);
        };
        const answer = await w.said(w.webHome.save(w.change(w.edit(w.p, "three"), 2)));
        IDBObjectStore.prototype.put = put;
        return answer;
      }, at);
      expect(await dump(page), `write ${at}`).toEqual(before);
      expect(said, `write ${at}`).toBe("forced");
    }
    expect(await page.evaluate(() => {
      const w = window as any;
      return w.said(w.webHome.save(w.change(w.edit(w.p, "three"), null)));
    })).toBe("ok");
    const after = await dump(page);
    expect(after.history).toHaveLength(2);
    expect(await page.evaluate(() => (window as any).texts((window as any).p.id))).toBe("three three three");
  });

  test("after a change from another tab a save is refused and writes nothing, whatever is read in between", async ({ page, context }) => {
    await tab(page);
    await page.evaluate(async () => {
      const w = window as any;
      w.p = w.make("Shared");
      await w.webHome.createProject(w.p, []);
    });
    const other = await context.newPage();
    await tab(other);
    const shared = await page.evaluate(() => (window as any).p);
    expect(await other.evaluate(async (project) => {
      const w = window as any;
      const unopened = await w.said(w.webHome.save(w.change(w.edit(project, "theirs"), 1)));
      const { project: p } = await w.storage.open(project.id);
      return [unopened, await w.said(w.webHome.save(w.change(w.edit(p, "theirs"), 1)))];
    }, shared)).toEqual(["This tab did not open this project. Reload to open it.", "ok"]);
    const before = await dump(page);

    const answers = await page.evaluate(async () => {
      const w = window as any;
      const later = w.edit(w.edit(w.p, "mine"), "mine");
      const out = [await w.said(w.webHome.save(w.change(later, 1)))];
      // A health check, a search and a list: they read the newer copy and change nothing.
      const reads = [
        (await w.webHome.loadRaw(w.p.id)).revision, (await w.webHome.rawProject(w.p.id)).revision, (await w.storage.load(w.p.id)).revision,
        (await w.webHome.list()).projects.length, (await w.webHome.versions(w.p.id, true)).length,
        (await w.webHome.versions(w.p.id, false)).length, (await w.webHome.version(w.p.id, "1", true)).revision,
        (await w.webHome.readWhole(w.p.id)).project.revision,
      ];
      out.push(await w.said(w.webHome.save(w.change(later, 1))), await w.said(w.webHome.save(w.change(later, null))));
      return { out, reads };
    });
    expect(answers.reads).toEqual([2, 2, 2, 1, 1, 0, 1, 2]);
    for (const said of answers.out) expect(said).toContain(CHANGED);
    expect(await dump(page)).toEqual(before);

    // Opening it again is what makes this tab current.
    expect(await page.evaluate(async () => {
      const w = window as any;
      const { project } = await w.storage.open(w.p.id);
      return w.said(w.webHome.save(w.change(w.edit(project, "after opening"), project.revision)));
    })).toBe("ok");
  });

  test("a project erased from outside is not brought back by a retry", async ({ page, context }) => {
    await tab(page);
    await page.evaluate(async () => {
      const w = window as any;
      await w.webHome.createProject((w.p = w.make("Erased")), []);
    });
    const other = await context.newPage();
    await tab(other);
    await other.evaluate((project) => (window as any).webHome.delete(project), await id(page));
    expect(await page.evaluate(async () => {
      const w = window as any;
      const next = w.edit(w.p, "two");
      return [await w.said(w.webHome.save(w.change(next, 1))), await w.said(w.webHome.save(w.change(next, null)))];
    })).toEqual([TOO_OLD, TOO_OLD]);
    const after = await dump(page);
    for (const store of STORES) expect(after[store], store).toEqual([]);
  });

  test("a failed save and its retry store the edit once; the same change sent again is accepted and writes nothing", async ({ page }) => {
    await tab(page);
    const said = await page.evaluate(async () => {
      const w = window as any;
      await w.webHome.createProject((w.p = w.make("Retry")), []);
      const next = w.edit(w.p, "two");
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("forced", "DataError");
      };
      const failed = await w.said(w.webHome.save(w.change(next, 1)));
      IDBObjectStore.prototype.put = put;
      return [failed, await w.said(w.webHome.save(w.change(next, null)))];
    });
    expect(said).toEqual(["forced", "ok"]);
    const once = await dump(page);
    expect(once.history).toHaveLength(1);
    expect(await page.evaluate(async () => {
      const w = window as any;
      const next = w.edit(w.p, "two");
      const answers = [await w.said(w.webHome.save(w.change(next, 1))), await w.said(w.webHome.save(w.change(next, null)))];
      return [...answers, await w.said(w.webHome.save(w.change(w.edit(next, "three"), 2)))];
    })).toEqual(["ok", "ok", "ok"]);
    const after = await dump(page);
    expect(after.history).toHaveLength(2);
  });

  for (const times of [1, 2])
    test(`${times === 1 ? "an unclear save" : "two unclear saves in a row"}, then a newer edit: the queue's next save goes through`, async ({ page }) => {
      await tab(page);
      const answer = await page.evaluate(async (n) => {
        const w = window as any;
        await w.webHome.createProject((w.p = w.make("Unclear")), []);
        const said: string[] = [];
        const queue = new w.SaveQueue((c: unknown) => w.webHome.save(c), localStorage, () => {});
        queue.open(w.p.id, w.p);
        w.unclear(n);
        let p = w.p;
        const word = (e: any, text: string) => ({ ...e, text, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });
        // Each edit changes another section, so a lost one would show.
        for (let i = 0; i <= n; i++) {
          p = { ...p, revision: p.revision + 1, entries: p.entries.map((e: any, at: number) => (at === i ? word(e, `edit ${i}`) : e)) };
          queue.enqueue(p);
          said.push(await w.said(queue.flush()));
        }
        return { said, texts: await w.texts(w.p.id), revision: (await w.webHome.loadRaw(w.p.id)).revision, left: Object.keys(localStorage) };
      }, times);
      expect(answer.said).toEqual([...Array(times).fill("This browser stopped before it had finished saving."), "ok"]);
      expect(answer.texts).toBe(times === 1 ? "edit 0 edit 1 one" : "edit 0 edit 1 edit 2");
      expect(answer.revision).toBe(times + 2);
      expect(answer.left).toEqual([]);
    });

  for (const landed of [false, true])
    test(`the browser shuts the database during a save that ${landed ? "landed" : "did not land"}: the save answers, and the next one stores everything`, async ({ page }) => {
      await tab(page);
      const answer = await page.evaluate(async (lands) => {
        const w = window as any;
        await w.webHome.createProject((w.p = w.make("Shut")), []);
        // One save's transaction ends without a word, then its connection gets the close event.
        let armed = true;
        const open = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: any) {
          const t: IDBTransaction = open.apply(this, args as any);
          if (args[1] === "readwrite" && armed) {
            armed = false;
            const shut = (e: Event) => {
              e.stopImmediatePropagation();
              this.close();
              this.dispatchEvent(new Event("close"));
            };
            for (const end of ["complete", "abort"]) t.addEventListener(end, shut);
            if (!lands) setTimeout(() => t.abort(), 0);
          }
          return t;
        } as typeof open;
        const queue = new w.SaveQueue((c: unknown) => w.webHome.save(c), localStorage, () => {});
        queue.open(w.p.id, w.p);
        const saying = (p: any, at: number, text: string) => ({
          ...p, revision: p.revision + 1, entries: p.entries.map((e: any, i: number) => (i === at ? { ...e, text } : e)),
        });
        const within3s = (save: Promise<unknown>) =>
          Promise.race([w.said(save), new Promise((resolve) => setTimeout(() => resolve("no answer"), 3_000))]);
        const first = saying(w.p, 0, "first");
        queue.enqueue(first);
        const said = [await within3s(queue.flush())];
        queue.enqueue(saying(first, 1, "second"));
        said.push(await within3s(queue.flush()));
        return { said, texts: await w.texts(w.p.id), left: Object.keys(localStorage) };
      }, landed);
      expect(answer).toEqual({
        said: ["This browser stopped before it had finished saving.", "ok"], texts: "first second one", left: [],
      });
    });

  test("no save, read, refusal or error leaves a listener on the connection", async ({ page }) => {
    await tab(page);
    const left = await page.evaluate(async () => {
      const w = window as any;
      let open = 0;
      let added = 0;
      const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
      IDBDatabase.prototype.addEventListener = function (this: IDBDatabase, ...args: any) {
        open++;
        added++;
        return add.apply(this, args);
      };
      IDBDatabase.prototype.removeEventListener = function (this: IDBDatabase, ...args: any) {
        open--;
        return remove.apply(this, args as any);
      };
      const out: Record<string, unknown> = {};
      await w.webHome.createProject((w.p = w.make("Listeners")), []);
      out.saved = open;
      await w.webHome.readWhole(w.p.id);
      out.read = open;
      out.refusal = [await w.said(w.webHome.createProject(w.p, [])), open];
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = () => {
        throw new DOMException("forced", "DataError");
      };
      out.error = [await w.said(w.webHome.save(w.change(w.edit(w.p, "two"), 1))), open];
      IDBObjectStore.prototype.put = put;
      const before = added;
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = () => {
        throw new DOMException("closed", "InvalidStateError");
      };
      out.noTransaction = [await w.said(w.webHome.save(w.change(w.edit(w.p, "two"), 1))), open, added - before];
      IDBDatabase.prototype.transaction = transaction;
      const last = await w.said(w.webHome.save(w.change(w.edit(w.p, "two"), null)));
      // The first good save also asks the browser to keep the writing, unwaited: let that finish with the connection.
      await new Promise((done) => setTimeout(done, 300));
      out.after = [last, open, added > 0];
      return out;
    });
    expect(left).toEqual({
      saved: 0, read: 0, refusal: ["A project with this identity already exists; nothing was replaced.", 0],
      error: ["forced", 0], noTransaction: ["closed", 0, 0], after: ["ok", 0, true],
    });
  });

  test("one save thins at most 50 old saves, the oldest first; the next saves take the rest", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      let clock = Date.parse("2026-12-01T10:05:00Z");
      Date.now = () => clock;
      let p = w.make("Thin", 2, "r1");
      await w.webHome.createProject(p, []);
      const save = async () => {
        const next = w.edit(p, `r${p.revision + 1}`);
        await w.webHome.save(w.change(next, p.revision));
        p = next;
        return (await w.webHome.versions(p.id, true)).map((v: any) => Number(v.id));
      };
      let listed: number[] = [];
      for (let i = 0; i < 120; i++) {
        clock += 1_000;
        listed = await save();
      }
      const days = [listed.length];
      clock += 2 * 86_400_000; // all of them now fall into one hour, of which one save is kept
      const first = await save();
      days.push(first.length, (await save()).length);
      const last = await save();
      const opens = await w.webHome.version(p.id, String(last.at(-1)), true);
      return { days, first: [first.at(-1), first[0]], last, opens: opens.entries[0].text };
    });
    expect(answer).toEqual({ days: [120, 71, 22], first: [51, 121], last: [123, 122, 121], opens: "r121" });
  });

  test("readWhole is one readonly transaction and answers one moment, also while saves run", async ({ page }) => {
    await tab(page);
    const seen = await page.evaluate(async () => {
      const w = window as any;
      const pdf = await w.createPendingPdf(new TextEncoder().encode("%PDF-1.4 hello"));
      await w.webHome.createProject((w.p = w.make("Moment", 40, "r1")), [pdf]);
      await w.webHome.snapshot(w.p.id, "First");
      const modes: string[] = [];
      const open = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: any) {
        modes.push(args[1] ?? "readonly");
        return open.apply(this, args as any);
      } as typeof open;
      const alone = await w.webHome.readWhole(w.p.id);
      const counted = [...modes];
      IDBDatabase.prototype.transaction = open;

      const mixed: string[] = [];
      const revisions = new Set<number>();
      let p = w.p;
      for (let i = 0; i < 20; i++) {
        const next = w.edit(p, `r${p.revision + 1}`);
        const save = () => w.webHome.save(w.change(next, p.revision));
        const read = () => w.webHome.readWhole(w.p.id);
        const [whole] = i % 2 ? await Promise.all([read(), save()]) : (await Promise.all([save(), read()])).reverse();
        p = next;
        revisions.add(whole.project.revision);
        const texts = new Set(whole.project.entries.map((e: any) => e.text));
        if (texts.size !== 1 || !texts.has(`r${whole.project.revision}`)) mixed.push([...texts].join());
      }
      return {
        counted, mixed, revisions: revisions.size,
        version: [alone.versions[0].name, alone.versions[0].project.entries[39].text],
        file: [alone.files[0].id === pdf.id, new TextDecoder().decode(alone.files[0].bytes), alone.files[0].meta.mime],
        none: await w.webHome.readWhole("00000000-0000-4000-8000-000000000000"),
      };
    });
    expect(seen.counted).toEqual(["readonly"]);
    expect(seen.mixed).toEqual([]);
    expect(seen.revisions).toBeGreaterThan(5);
    expect(seen.version).toEqual(["First", "r1"]);
    expect(seen.file).toEqual([true, "%PDF-1.4 hello", "application/pdf"]);
    expect(seen.none).toBeNull();
  });

  test("a kept recovery copy comes back with the same texts, stays when the project goes, and needs no localStorage", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
      await w.webHome.createProject((w.p = w.make("Kept")), []);
      const copy = (header: string, keptAt: string) => ({
        format: "personal-word-recovery-copy", version: 1, of: "journal", projectId: w.p.id, keptAt,
        key: "folio.recovery." + w.p.id, header, entries: { ["folio.recovery-entry." + w.p.id + ".a"]: '{"text":"“broken' + "\ud800" },
      });
      const copies = [copy("", "2026-12-22T10:00:00.000Z"), copy('{"half', "2026-12-22T10:00:01.000Z")];
      const keys = [await w.storage.keepRecoveryCopy(copies[0]), await w.storage.keepRecoveryCopy(copies[1]), await w.storage.keepRecoveryCopy(copies[1])];
      await w.webHome.delete(w.p.id);
      const listed = await w.webHome.listKeptCopies();
      return { distinct: new Set(keys).size, same: JSON.stringify(listed) === JSON.stringify([copies[1], copies[1], copies[0]]) };
    });
    expect(answer).toEqual({ distinct: 3, same: true });
  });

  test("a copy that reads back differently is an error, and nothing is removed", async ({ page }) => {
    await tab(page);
    const said = await page.evaluate(() => {
      const w = window as any;
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (row: any, ...rest: any) {
        return add.call(this, { ...row, text: row.text.slice(1) }, ...rest);
      };
      return w.said(w.webHome.keepRecoveryCopy({ projectId: "p", keptAt: "2026-12-22T10:00:00.000Z", header: "h", entries: {} }));
    });
    expect(said).toBe("The recovery copy did not read back the same as what was written.");
    expect((await dump(page)).setAsideJournals).toHaveLength(1);
  });

  test("history is thinned with age; every save and version still listed opens, and no other text is left or lost", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      const bystander = w.make("Bystander");
      await w.webHome.createProject(bystander, []);
      let clock = Date.parse("2026-12-01T10:00:00Z");
      Date.now = () => clock;
      await w.webHome.createProject((w.p = w.make("Old", 4, "r1")), []);
      const make = (p: any, revision: number) => ({
        ...p, revision,
        // One section changes at each save, one goes back and forth between the same two texts, two never change.
        entries: p.entries.map((e: any, i: number) => (i === 0 ? { ...e, text: `r${revision}` } : i === 1 ? { ...e, text: revision % 2 ? "odd" : "even" } : e)),
      });
      let p = w.p;
      let version = "";
      for (let i = 0; i < 260; i++) {
        clock += i < 200 ? 65_000 : i < 230 ? 900_000 : 4_000;
        const next = make(p, p.revision + 1);
        await w.webHome.save(w.change(next, p.revision));
        p = next;
        if (i === 20) version = await w.webHome.snapshot(p.id, "Kept version");
      }
      const listed = await w.webHome.versions(p.id, true);
      const wrong: string[] = [];
      for (const v of listed) {
        const old = await w.webHome.version(p.id, v.id, true);
        if (old.revision !== Number(v.id) || (v.id !== "1" && old.entries[0].text !== `r${v.id}`) || old.entries.length !== 4) wrong.push(v.id);
      }
      return {
        listed: listed.length, newest: listed[0].id, wrong,
        version: (await w.webHome.version(p.id, version, false)).entries[0].text,
        now: await w.texts(p.id), bystander: await w.texts(bystander.id), id: p.id,
      };
    });
    expect(answer.wrong).toEqual([]);
    expect(answer.newest).toBe("260");
    expect(answer.listed).toBeGreaterThan(40);
    expect(answer.listed).toBeLessThan(200);
    expect(answer.version).toBe("r22");
    expect(answer.now).toBe("r261 odd r1 r1");
    expect(answer.bystander).toBe("one one one");
    const rows = (await dump(page)) as Record<string, any[]>;
    const named = new Set([...rows.history, ...rows.snapshots].filter((r) => r.projectId === answer.id).flatMap((r) => r.blobs as string[]));
    for (const e of rows.projects.find((r) => r.id === answer.id).entries) if (e.archived) named.add(e.blob);
    expect(rows.blobs.filter((b) => b.projectId === answer.id).map((b) => b.key).sort()).toEqual([...named].sort());
  });

  test("versions keep what was stored, and a refused table is kept, repaired and opened", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      const cell = { type: "tableCell", content: [{ type: "paragraph" }] };
      await w.webHome.createProject((w.p = w.make("Table")), []);
      const key = await w.storage.snapshot(w.p.id, "Before");
      // A table no save would take, put there by hand.
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open("folio-web");
        r.onsuccess = () => resolve(r.result);
      });
      await new Promise<void>((resolve) => {
        const t = db.transaction("entries", "readwrite");
        const store = t.objectStore("entries");
        store.get([w.p.id, w.p.entries[0].id]).onsuccess = (e: any) => {
          const row = e.target.result;
          const text = JSON.parse(row.data);
          text.content = { type: "doc", content: [{ type: "table", content: [{ type: "tableRow", content: [cell, cell] }, { type: "tableRow", content: [cell] }] }] };
          store.put({ ...row, data: JSON.stringify(text) });
        };
        t.oncomplete = () => resolve();
      });
      const { project, refusal } = await w.storage.open(w.p.id);
      const settled = await w.storage.settle(project, project, refusal, localStorage);
      const names = (await w.storage.versions(w.p.id, false)).map((v: any) => v.name).sort();
      return {
        refused: !!refusal, names, opens: await w.said(w.storage.load(w.p.id)),
        same: JSON.stringify((await w.storage.load(w.p.id)).entries) === JSON.stringify(settled.project.entries),
        before: (await w.storage.version(w.p.id, key, false)).entries.map((e: any) => e.text).join(" "),
        none: await w.said(w.storage.version(w.p.id, "nothing", false)),
        blank: await w.said(w.storage.snapshot(w.p.id, " ")),
      };
    });
    expect(answer).toEqual({
      refused: true, names: ["Before", "Before repairing a table"], opens: "ok", same: true, before: "one one one",
      none: "Version not found", blank: "Give this snapshot a name.",
    });
  });

  test("pictures, saved pages and PDFs: whole with the project, checked in every save, gone with it", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
      const picture = await w.createPendingAsset(png);
      const copy = await w.createPendingPageCopy("<main>Saved page</main>");
      const pdf = await w.createPendingPdf(new TextEncoder().encode("%PDF-1.4 hello"));
      const p = w.make("Files");
      p.entries[0].content.content.push({ type: "image", attrs: { assetId: picture.id, alt: "", title: null, width: null, height: null } });
      p.research.sources = [{
        id: "s", kind: "website", title: "Page", authors: [], url: "https://example.org",
        snapshot: { assetId: copy.id, fetchedAt: "2026-12-01T10:00:00.000Z" },
        pdf: { assetId: pdf.id, name: "a.pdf", byteLength: pdf.meta.byteLength },
      }];
      w.p = p;
      const said = [
        await w.said(w.storage.createProjectWithAssets(p, [copy, pdf])),
        await w.said(w.storage.createProjectWithAssets(p, [picture, copy, { ...pdf, bytes: png }])),
      ];
      const left = (await w.webHome.list()).projects.length + ((await w.webHome.assetMeta(p.id, pdf.id)) ? 1 : 0);
      said.push(await w.said(w.storage.createProjectWithAssets(p, [picture, copy, pdf])));
      const read = [
        (await w.storage.readAsset(p.id, picture.id)).bytes.length === png.length,
        new TextDecoder().decode((await w.storage.readPageCopy(p.id, "s", copy.id)).bytes),
        new TextDecoder().decode((await w.storage.readPdf(p.id, pdf.id)).bytes),
        JSON.stringify(await w.webHome.assetMeta(p.id, picture.id)) === JSON.stringify(picture.meta),
        await w.webHome.assetMeta(p.id, "0".repeat(64)), await w.webHome.readAsset(p.id, "0".repeat(64)),
      ];
      // A picture this project lacks is refused; one staged first is taken.
      const other = await w.createPendingPageCopy("<p>other</p>");
      const lacking = w.edit(p, "two");
      lacking.entries[1].content.content.push({ type: "image", attrs: { assetId: "1".repeat(64) } });
      said.push(await w.said(w.storage.save(w.change(lacking, 1))));
      await w.storage.stageAssets(p.id, [other]);
      const wrong = w.edit(p, "two");
      wrong.entries[1].content.content.push({ type: "image", attrs: { assetId: other.id } });
      said.push(await w.said(w.storage.save(w.change(wrong, 1))));
      // A project that comes without one of its saved pages is taken, as the Mac's store takes it; a complete file
      // that says it has the page and does not hold it is not.
      const bare = w.make("Bare");
      bare.research = structuredClone(p.research);
      said.push(await w.said(w.storage.createProjectWithAssets(bare, [pdf])));
      await w.webHome.delete(bare.id);
      said.push(await w.said(w.storage.importComplete(
        { mode: { kind: "create" }, project: bare, versions: [], files: [pdf], allowedMissing: [] })));
      // A project that already lacks a saved page can still be saved.
      const gap = w.edit(p, "two");
      gap.research = structuredClone(gap.research);
      gap.research.sources[0].snapshot.assetId = "2".repeat(64);
      said.push(await w.said(w.storage.save(w.change(gap, 1))));
      return { said, left, read };
    });
    // The first is a refused import: nothing of it is stored, and no recovery journal was ever made for it.
    expect(answer.said).toEqual([
      "Nothing was added: a picture this project uses did not come with it. Keep the file. If it came from a backup, use Restore from a backup in Settings > Storage and choose the dated folder it was in.",
      "PDF bytes do not match their identifier",
      "ok",
      "An image in this edit is missing from the project's storage; nothing was saved. Your recovery journal has been kept.",
      "A saved web page cannot be used as an image.",
      "ok",
      expect.stringMatching(/^This file is missing 1 file it needs, so nothing was imported: /),
      "ok",
    ]);
    expect(answer.left).toBe(0);
    expect(answer.read).toEqual([true, "<main>Saved page</main>", "%PDF-1.4 hello", true, null, null]);
    await page.evaluate(async () => {
      const w = window as any;
      await w.webHome.snapshot(w.p.id, "Version");
      await w.webHome.createProject((w.q = w.make("Stays")), []);
      await w.webHome.delete(w.p.id);
    });
    const after = (await dump(page)) as Record<string, any[]>;
    expect(after.projects.map((r) => r.title)).toEqual(["Stays"]);
    expect(after.entries).toHaveLength(3);
    for (const store of ["blobs", "history", "snapshots", "assets"]) expect(after[store], store).toEqual([]);
  });

  test("the list counts words and sections as the preview does, and keeps up with each save", async ({ page }) => {
    await tab(page);
    const answer = await page.evaluate(async () => {
      const w = window as any;
      const p = w.make("Counts", 3, "one two");
      p.entries[2] = { ...p.entries[2], kind: "fragment" };
      p.order = p.order.slice(0, 2);
      p.extra = { kept: true };
      await w.webHome.createProject(p, []);
      const first = (await w.webHome.list()).projects[0];
      const next = { ...p, title: "Counted", revision: 2, entries: [{ ...p.entries[0], text: "one two three" }, p.entries[2]], order: [p.entries[0].id] };
      const { entries, ...rest } = next;
      // Only the changed entry is sent; the other stays, and the missing one goes.
      await w.webHome.save({ header: { ...rest, entryIds: entries.map((e: any) => e.id) }, entries: [entries[0]], baseRevision: 1 });
      const second = (await w.webHome.list()).projects[0];
      const orderless = await w.said(w.webHome.save(w.change({ ...next, revision: 3, order: [] }, 2)));
      const absent = await w.said(w.webHome.save({ header: { ...rest, revision: 3, entryIds: [...entries.map((e: any) => e.id), p.entries[1].id] }, entries: [], baseRevision: 2 }));
      return { first, second, orderless, absent, extra: (await w.webHome.loadRaw(p.id)).extra };
    });
    expect(answer.first).toMatchObject({ title: "Counts", wordCount: 4, sectionCount: 2 });
    expect(answer.second).toMatchObject({ title: "Counted", wordCount: 3, sectionCount: 1 });
    expect(answer.orderless).toBe("Section order is inconsistent; nothing was saved");
    expect(answer.absent).toBe("Project is missing sections or fragments; nothing was saved");
    expect(answer.extra).toEqual({ kept: true });
    expect((await dump(page)).entries).toHaveLength(2);
  });

  test("a full disk is said in plain words, the old project stays, and a later save goes through", async ({ page, browserName }) => {
    await tab(page);
    if (browserName === "chromium") {
      // The browser's own limit, set before the first write because Chromium remembers the room it found.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Storage.overrideQuotaForOrigin", { origin: new URL(page.url()).origin, quotaSize: 1_000_000 });
    } else {
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args: any) {
          if (args[0].header?.length > 1_000_000) throw new DOMException("full", "QuotaExceededError");
          return put.apply(this, args);
        };
      });
    }
    const save = (filler: number) => page.evaluate((ids) => {
      const w = window as any;
      const next = w.edit(w.p, "x");
      next.settings = { filler: Array.from({ length: ids }, () => crypto.randomUUID()).join("") };
      return w.said(w.webHome.save(w.change(next, 1)));
    }, filler);
    await page.evaluate(async () => {
      const w = window as any;
      await w.webHome.createProject((w.p = w.make("Full")), []);
    });
    const before = await dump(page);
    expect(await save(60_000)).toBe(NO_ROOM);
    expect(await dump(page)).toEqual(before);
    expect(await save(1)).toBe("ok");
  });

  test("the database can be removed from another tab without this one standing in the way", async ({ page, context }) => {
    await tab(page);
    await page.evaluate(async () => {
      const w = window as any;
      await w.webHome.createProject((w.p = w.make("Wiped")), []);
    });
    const other = await context.newPage();
    await other.goto("/robots.txt");
    expect(await other.evaluate(() => new Promise((resolve) => {
      const r = indexedDB.deleteDatabase("folio-web");
      r.onsuccess = () => resolve("removed");
      r.onblocked = () => resolve("blocked");
    }))).toBe("removed");
    expect(await page.evaluate(() => {
      const w = window as any;
      return w.said(w.webHome.save(w.change(w.edit(w.p, "two"), 1)));
    })).toBe(TOO_OLD);
  });
});
