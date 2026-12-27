import { test, expect } from "@playwright/test";
import { allPainted, insertImage, png } from "./helpers/docImages";
import { create } from "./pages-helpers";
import { addSection, row } from "./helpers/sidebar";

// CB-1 (T649): the owner saw a picture inserted late draw as an empty frame, in the editor and in
// Read view. These tests walk the moves a person makes
// and, after each move, check that every picture on screen has really painted.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("a picture inserted late paints after section switches and a split pane", async ({ page }) => {
  await create(page, "Late picture");
  await addSection(page, "One");
  await addSection(page, "Two");

  await row(page, "One").click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Words in section one.");
  await insertImage(page, "red.png", await png(page, "#c00", 40, 30), "Red picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await allPainted(page, "1. insert a picture in section One", 1);

  await row(page, "Two").click();
  await editor.click();
  await page.keyboard.type("Words in section two.");
  await insertImage(page, "blue.jpg", await png(page, "#00c", 50, 20, "image/jpeg"), "Blue picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await allPainted(page, "2. insert a different picture in section Two", 1);
  await expect(page.locator(".save-status")).toHaveText("Saved");

  await row(page, "One").click();
  await allPainted(page, "3. switch to section One", 1);
  await row(page, "Two").click();
  await allPainted(page, "4. switch back to section Two", 1);

  await row(page, "One").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await allPainted(page, "5. open section One in a split pane beside Two", 2);

  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await allPainted(page, "6. close the split pane", 1);

  // The owner had two projects open in tabs: leave for another project and come back.
  const tabs = page.getByRole("navigation", { name: "Open projects" });
  await tabs.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other project");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await tabs.getByRole("button", { name: "Late picture", exact: true }).click();
  await expect(page.locator("figure.doc-image").first()).toBeVisible();
  await allPainted(page, "7. open a second project in a tab, then come back", null);

  await row(page, "One").click();
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await allPainted(page, "8. back in the editor, section One", 1);
});

// src/editor/media.test.ts has no DOM (vitest runs without a DOM
// library), so it cannot build a node view: both checks live here and drive the real node view.

test("(a) a picture shown in the pane that stays never keeps an address another pane revoked", async ({ page }) => {
  // Every revoked picture address is noted, so the check can tell a dead address from a live one.
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL.bind(URL);
    const dead = ((window as unknown as { cb1Revoked: string[] }).cb1Revoked = []);
    URL.revokeObjectURL = (url: string) => {
      dead.push(url);
      revoke(url);
    };
  });
  await create(page, "Revoked picture");
  await addSection(page, "One");
  await addSection(page, "Two");
  await row(page, "One").click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Words.");
  await insertImage(page, "green.png", await png(page, "#0a0", 30, 30), "Green picture");
  await allPainted(page, "insert", 1);
  // Section Two opens beside One, then its pane closes: its clean-up must not leave One's picture dead or blank.
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await allPainted(page, "close the pane beside", 1);
  const shown = await page.locator("figure.doc-image img").getAttribute("src");
  const revoked = await page.evaluate(() => (window as unknown as { cb1Revoked: string[] }).cb1Revoked);
  expect(revoked, "the picture's address is still live").not.toContain(shown);
});

test("(b) a picture whose resolver found nothing is asked again when the resolver is installed again", async ({ page }) => {
  await create(page, "Missing then found");
  await addSection(page, "One");
  await addSection(page, "Two");
  await row(page, "One").click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Words.");
  await insertImage(page, "grey.png", await png(page, "#888", 30, 30), "Grey picture");
  await allPainted(page, "insert", 1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  const assetId = await page.locator("figure.doc-image").getAttribute("data-asset-id");

  // Take the stored bytes away (kept in the page), then reload: the resolver returns null.
  await page.evaluate(async (id) => {
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open("personal-word-browser-assets", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const store = db.transaction("assets", "readwrite").objectStore("assets");
    const keys: IDBValidKey[] = await new Promise((res) => {
      const r = store.getAllKeys();
      r.onsuccess = () => res(r.result);
    });
    const key = keys.find((k) => String(k).endsWith(id!))!;
    const value = await new Promise((res) => {
      const r = store.get(key);
      r.onsuccess = () => res(r.result);
    });
    sessionStorage.setItem("cb1-key", String(key));
    store.delete(key);
    await new Promise((res) => (store.transaction.oncomplete = res));
    const bytes = (value as { bytes: Uint8Array }).bytes;
    sessionStorage.setItem("cb1-bytes", btoa(String.fromCharCode(...bytes)));
    sessionStorage.setItem("cb1-meta", JSON.stringify((value as { meta: unknown }).meta));
  }, assetId);
  await page.reload();
  await row(page, "One").click();
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await expect(page.locator("figure.doc-image .doc-image-alt")).toBeVisible();

  // Put the bytes back, then leave for the Projects page and come back: the project's resolver is
  // cleared and installed again (only a project change replaces it), and the picture is asked again.
  await page.evaluate(async () => {
    const key = sessionStorage.getItem("cb1-key")!;
    const bytes = Uint8Array.from(atob(sessionStorage.getItem("cb1-bytes")!), (c) => c.charCodeAt(0));
    const meta = JSON.parse(sessionStorage.getItem("cb1-meta")!);
    const db: IDBDatabase = await new Promise((res, rej) => {
      const r = indexedDB.open("personal-word-browser-assets", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const tx = db.transaction("assets", "readwrite");
    tx.objectStore("assets").put({ meta, bytes }, key);
    await new Promise((res) => (tx.oncomplete = res));
  });
  const tabs = page.getByRole("navigation", { name: "Open projects" });
  await tabs.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await tabs.getByRole("button", { name: "Missing then found", exact: true }).click();
  await row(page, "One").click();
  await allPainted(page, "the bytes are back and the resolver is installed again", 1);
});
