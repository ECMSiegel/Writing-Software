import type { Page } from "@playwright/test";

/** Keeps the database to this page, which has the door open: no other tab's transaction starts until it lets go. */
export const keepBusy = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const request = indexedDB.open("folio-web");
    request.onsuccess = () => resolve(request.result);
  });
  const store = db.transaction(["projects"], "readwrite").objectStore("projects");
  const w = window as unknown as { done?: boolean };
  const spin = () => {
    if (!w.done) store.count().onsuccess = spin;
  };
  spin();
});
export const letBusyGo = (page: Page) => page.evaluate(() => void ((window as unknown as { done: boolean }).done = true));
