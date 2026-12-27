import { expect, type Page } from "@playwright/test";
import { create } from "../tests/pages-helpers";

// What more than one web spec does with the database the page holds: read it without the app's code, type until the
// words are in it, and make it take no write.

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();

/** Every row of the stores named, or of every store, as it is. A file shows as the sha-256 of its bytes. */
export const dump = (page: Page, stores?: string[]): Promise<Record<string, any[]>> =>
  page.evaluate(async (stores) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("folio-web");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const names = stores ?? [...db.objectStoreNames];
    const t = db.transaction(names);
    const rows: any[][] = await Promise.all(names.map((name) => new Promise<any[]>((resolve, reject) => {
      const r = t.objectStore(name).getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    })));
    db.close();
    for (const row of rows.flat())
      if (row.bytes) {
        const hash = await crypto.subtle.digest("SHA-256", row.bytes);
        row.bytes = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
      }
    return Object.fromEntries(names.map((name, i) => [name, rows[i]]));
  }, stores);

/** The words of every section the database holds, read without the app's code. */
export const stored = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("folio-web");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const rows = await new Promise<{ data: string }[]>((resolve, reject) => {
    const request = db.transaction("entries").objectStore("entries").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return rows.map((row) => JSON.parse(row.data).text as string).join("|");
});

/** Types at the end of the section on screen. */
export async function type(page: Page, words: string) {
  await editor(page).evaluate((el) => {
    (el as HTMLElement).focus();
    const selection = getSelection()!;
    selection.selectAllChildren(el.querySelector("p:last-child")!);
    selection.collapseToEnd();
  });
  await page.keyboard.type(words);
}
/** Types and waits until it is stored: also the proof that a stop has let typing go on. */
export async function add(page: Page, words: string) {
  await type(page, words);
  await expect.poll(() => stored(page)).toContain(words);
  await expect(page.locator(".save-status")).toHaveText("Saved");
}
/** A new project, open, with "alpha" saved in it. */
export async function first(page: Page, title = "Tides") {
  await create(page, title);
  await add(page, "alpha");
}

/** From now on the database takes no write, until `mend`; with `journal` the recovery journal takes none either. */
export const breakSaving = (page: Page, what: { store: boolean; journal: boolean }) => page.evaluate((what) => {
  const w = window as unknown as { broken: typeof what };
  w.broken = what;
  const full = () => new DOMException("The quota has been exceeded.", "QuotaExceededError");
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
    if (w.broken.store) throw full();
    return put.apply(this, args);
  };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key: string, value: string) {
    if (w.broken.journal && key.startsWith("folio.recovery")) throw full();
    set.call(this, key, value);
  };
}, what);
export const mend = (page: Page) => page.evaluate(() =>
  void ((window as unknown as { broken: object }).broken = { store: false, journal: false }));
