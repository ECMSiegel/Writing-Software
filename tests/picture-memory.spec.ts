import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// Pictures out of sight are let go beyond a fixed room (src/assets/pictures.ts) and read again when they are shown.
// Ten sections with one 12 MB picture each: each file is read once on the way down, no more than the room is held, and
// on the way back up, from a slow disk, every picture is drawn in the box it had before.

const SECTIONS = 10;
const FILE = 12 * 1024 * 1024;
const ROOM = 64 * 1024 * 1024;
const wide = (i: number) => 300 + 10 * i;

type Counts = { reads: number; live: Record<string, number>; slow: number; damaged: boolean; errors: number; frames: { id: string; height: number; label: boolean }[] };
type Counted = Window & { __pictures: Counts };

/** Counts reads of picture files and the blob addresses that still work; `slow` holds each answer back, as a slow disk does. */
async function watchPictures(page: Page) {
  await page.addInitScript(() => {
    const now: Counts = ((window as unknown as Counted).__pictures = { reads: 0, live: {}, slow: 0, damaged: false, errors: 0, frames: [] });
    const make = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => {
      const url = make(now.damaged ? new Blob(["not a picture"], { type: blob.type }) : blob);
      if (blob.type.startsWith("image/")) now.live[url] = blob.size;
      return url;
    };
    URL.revokeObjectURL = (url: string) => (delete now.live[url], revoke(url));
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function (key: IDBValidKey | IDBKeyRange) {
      if (this.name === "assets") now.reads += 1;
      return get.call(this, key);
    };
    // Every picture read is checked against its name before it is used.
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (how: AlgorithmIdentifier, data: BufferSource) => {
      if (now.slow) await new Promise((done) => setTimeout(done, now.slow));
      return digest(how, data);
    };
  });
}

const counts = (page: Page) =>
  page.evaluate(() => {
    const { reads, live } = (window as unknown as Counted).__pictures;
    return { reads, addresses: Object.keys(live).length, bytes: Object.values(live).reduce((sum, size) => sum + size, 0) };
  });

/** Ten sections, each with its own picture of its own width; every other one was made narrower, which stores no height. */
async function openPictures(page: Page, scroll: boolean) {
  await watchPictures(page);
  await page.goto("/");
  const pictures = await page.evaluate(async ({ count, file }) => {
    const made: { id: string; png: string }[] = [];
    for (let i = 0; i < count; i++) {
      const canvas = document.createElement("canvas");
      canvas.width = 300 + 10 * i;
      canvas.height = 200;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = `hsl(${i * 36} 70% 45%)`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const png = canvas.toDataURL("image/png").split(",")[1];
      const small = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bytes = new Uint8Array(file); // what follows the end of a PNG is not looked at
      bytes.set(small);
      const id = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
      made.push({ id, png });
    }
    return made;
  }, { count: SECTIONS, file: FILE });
  await seedSections(page, {
    count: SECTIONS,
    scroll,
    blocks: (i) => [
      { type: "paragraph", content: [{ type: "text", text: `Words above picture ${i + 1}.` }] },
      { type: "image", attrs: { assetId: pictures[i].id, alt: `Picture ${i + 1}`, title: null, width: i % 2 ? 240 : wide(i), height: i % 2 ? null : 200, caption: null } },
      ...Array.from({ length: 12 }, () => ({ type: "paragraph", content: [{ type: "text", text: "Words below it. ".repeat(20) }] })),
    ],
  });
  await page.evaluate(async ({ pictures, file }) => {
    const db: IDBDatabase = await new Promise((done, fail) => {
      const open = indexedDB.open("personal-word-browser-assets", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("assets");
      open.onsuccess = () => done(open.result);
      open.onerror = () => fail(open.error);
    });
    const project = localStorage.getItem("folio.lastProject");
    for (const [i, { id, png }] of pictures.entries()) {
      const bytes = new Uint8Array(file);
      bytes.set(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)));
      const tx = db.transaction("assets", "readwrite");
      tx.objectStore("assets").put({ meta: { mime: "image/png", byteLength: file, width: 300 + 10 * i, height: 200 }, bytes }, `${project}\u0000${id}`);
      await new Promise((done) => (tx.oncomplete = done));
    }
    db.close();
  }, { pictures, file: FILE });
  await page.reload();
  await drawn(page, pictures[0].id, 0);
  return pictures.map((picture) => picture.id);
}

/** The picture stands on the page with its own pixels, and its stand-in label does not show. */
async function drawn(page: Page, id: string, i: number) {
  const figure = page.locator(`figure.doc-image[data-asset-id="${id}"]`);
  await expect(figure.locator("img")).toBeVisible();
  await expect(figure.locator("img")).toHaveJSProperty("naturalWidth", wide(i));
  await expect(figure.locator(".doc-image-alt")).toBeHidden();
}

/** From now on notes, frame by frame, how high each picture's box is and whether its label shows. */
const watchFrames = (page: Page) =>
  page.evaluate(() => {
    const { frames } = (window as unknown as Counted).__pictures;
    const look = () => {
      for (const figure of document.querySelectorAll<HTMLElement>("figure.doc-image"))
        frames.push({ id: figure.dataset.assetId!, height: figure.offsetHeight, label: !!figure.querySelector<HTMLElement>(".doc-image-alt")!.offsetHeight });
      requestAnimationFrame(look);
    };
    look();
  });
const setSlow = (page: Page, ms: number) =>
  page.evaluate((ms) => { (window as unknown as Counted).__pictures.slow = ms; }, ms);

/** Every frame since `watchFrames`: no label, and one height for each picture. */
async function neverMoved(page: Page) {
  const frames = await page.evaluate(() => (window as unknown as Counted).__pictures.frames);
  expect(frames.length).toBeGreaterThan(SECTIONS);
  expect(frames.filter((frame) => frame.label)).toEqual([]);
  const heights = new Map<string, Set<number>>();
  for (const { id, height } of frames) heights.set(id, (heights.get(id) ?? new Set()).add(height));
  expect([...heights.values()].map((seen) => seen.size)).toEqual([...heights.values()].map(() => 1));
}

const row = (page: Page, i: number) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^Section ${i + 1}$`) });

test("section by section: each picture is read once, few are kept, and all are drawn in place on the way back", async ({ page }) => {
  const ids = await openPictures(page, false);
  const before = await counts(page);
  expect(before).toEqual({ reads: 1, addresses: 1, bytes: FILE });
  for (let i = 1; i < SECTIONS; i++) {
    await row(page, i).click();
    await drawn(page, ids[i], i);
  }
  expect((await counts(page)).reads).toBe(SECTIONS);
  await expect.poll(async () => (await counts(page)).bytes).toBeLessThanOrEqual(ROOM);

  await setSlow(page, 200);
  await watchFrames(page);
  for (let i = SECTIONS - 2; i >= 0; i--) {
    await row(page, i).click();
    await drawn(page, ids[i], i);
  }
  await neverMoved(page);
  await expect.poll(async () => (await counts(page)).bytes).toBeLessThanOrEqual(ROOM);
});

test("a picture taken out, let go and brought back by Undo is drawn again", async ({ page }) => {
  const ids = await openPictures(page, false);
  const first = page.locator(".writing-surface").filter({ hasText: "Words above picture 1." });
  const before = await first.locator("figure.doc-image img").getAttribute("src");
  await first.locator("figure.doc-image img").click();
  await page.keyboard.press("Backspace");
  await expect(first.locator("figure.doc-image")).toHaveCount(0);
  await row(page, 1).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  for (let i = 1; i < SECTIONS; i++) {
    await row(page, i).click();
    await drawn(page, ids[i], i);
  }
  await expect.poll(async () => (await counts(page)).bytes).toBeLessThanOrEqual(ROOM);
  await first.getByText("Words above picture 1.").click();
  await page.keyboard.press("ControlOrMeta+z");
  await drawn(page, ids[0], 0);
  // A new address: it had been let go. (Its reads cannot be counted here: each save looks the pictures up as well.)
  expect(await first.locator("figure.doc-image img").getAttribute("src")).not.toBe(before);
});

test("Scroll through sections: every picture is drawn in place going down and back up", async ({ page }) => {
  const ids = await openPictures(page, true);
  const go = async (i: number) => {
    await page.locator(`.section-slot[data-entry="00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}"]`).evaluate((slot) => slot.scrollIntoView());
    await drawn(page, ids[i], i);
  };
  for (let i = 1; i < SECTIONS; i++) await go(i);
  expect((await counts(page)).reads).toBe(SECTIONS);
  await setSlow(page, 200);
  await watchFrames(page);
  for (let i = SECTIONS - 2; i >= 0; i--) await go(i);
  await neverMoved(page);
});

test("a picture whose address died before it was drawn is asked for again, and a damaged one just once", async ({ page }) => {
  const ids = await openPictures(page, false);
  const img = page.locator("figure.doc-image img");
  const live = await img.getAttribute("src");
  await img.evaluate((el: HTMLImageElement) => {
    const dead = URL.createObjectURL(new Blob(["x"]));
    URL.revokeObjectURL(dead);
    el.src = dead;
  });
  await drawn(page, ids[0], 0);
  expect(await img.getAttribute("src")).toBe(live);

  // The next picture's file cannot be drawn: asked for once more, the address is the same, and that is the end of it.
  await page.evaluate(() => {
    const now = (window as unknown as Counted).__pictures;
    now.damaged = true;
    window.addEventListener("error", (event) => { if (event.target instanceof HTMLImageElement) now.errors += 1; }, true);
  });
  await row(page, 1).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Counted).__pictures.errors)).toBe(1);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as Counted).__pictures.errors)).toBe(1);
  expect((await counts(page)).reads).toBe(2);
});
