import { test, expect, type Page } from "@playwright/test";

// CB-1 (T649): the owner saw a picture inserted late draw as an empty frame, in the editor and in
// Read view (HANDOFF.md "Bugs for 0.6.0", first line). These tests walk the moves a person makes
// and, after each move, check that every picture on screen has really painted.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function toolbarButton(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect(button).toBeVisible();
  return button;
}

/** A small PNG of one colour, drawn in the page, so each picture has its own bytes and asset id. */
async function png(page: Page, colour: string, width: number, height: number, type = "image/png") {
  const b64 = await page.evaluate(
    ({ colour, width, height, type }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, width, height);
      return canvas.toDataURL(type).split(",")[1];
    },
    { colour, width, height, type },
  );
  return Buffer.from(b64, "base64");
}

async function insertImage(page: Page, name: string, bytes: Buffer, alt: string) {
  const chooser = page.waitForEvent("filechooser");
  await (await toolbarButton(page, "Insert image")).click();
  const mimeType = name.endsWith(".jpg") ? "image/jpeg" : "image/png";
  await (await chooser).setFiles({ name, mimeType, buffer: bytes });
  const altBox = page.getByRole("textbox", { name: "Image alternative text" });
  await altBox.fill(alt);
  await altBox.press("Enter");
}

/** One line per picture on screen: "ok" only when its img is shown, finished loading and has pixels. */
async function pictureStates(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("figure.doc-image")).map((figure) => {
      const img = figure.querySelector("img");
      const where = figure.closest(".read-prose") ? "read" : "editor";
      const label = `${where} ${figure.getAttribute("data-asset-id")?.slice(0, 8)}`;
      if (!img || img.hidden) return `${label}: stand-in, no picture`;
      if (!img.getAttribute("src")) return `${label}: no src`;
      if (!img.complete) return `${label}: still loading`;
      if (img.naturalWidth === 0) return `${label}: empty frame (src did not load)`;
      return `${label}: ok`;
    }),
  );
}

/** After `move`, `count` pictures are on screen and every one of them has painted. */
async function allPainted(page: Page, move: string, count: number | null) {
  if (count !== null)
    await expect
      .soft(page.locator("figure.doc-image"), `after "${move}": pictures on screen`)
      .toHaveCount(count);
  await expect
    .soft
    .poll(async () => (await pictureStates(page)).filter((s) => !s.endsWith(": ok")), {
      message: `after "${move}": every picture painted`,
      timeout: 15000,
    })
    .toEqual([]);
  // A failure names its move; the run keeps going so the notes can list every move that failed.
  return pictureStates(page);
}

test("a picture inserted late paints after section switches, a split pane and Read view", async ({ page }, testInfo) => {
  const log: string[] = [];
  const record = async (move: string, count: number | null) => {
    const states = await allPainted(page, move, count);
    log.push(`${move}: ${states.join(" | ") || "(none)"}`);
  };
  await createProject(page, "Late picture");
  await addSection(page, "One");
  await addSection(page, "Two");

  await row(page, "One").click();
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Words in section one.");
  await insertImage(page, "red.png", await png(page, "#c00", 40, 30), "Red picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await record("1. insert a picture in section One", 1);

  await row(page, "Two").click();
  await editor.click();
  await page.keyboard.type("Words in section two.");
  await insertImage(page, "blue.jpg", await png(page, "#00c", 50, 20, "image/jpeg"), "Blue picture");
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await record("2. insert a different picture in section Two", 1);
  await expect(page.locator(".save-status")).toHaveText("Saved");

  await row(page, "One").click();
  await record("3. switch to section One", 1);
  await row(page, "Two").click();
  await record("4. switch back to section Two", 1);

  await row(page, "One").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await record("5. open section One in a split pane beside Two", 2);

  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await record("6. close the split pane", 1);

  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  await expect(page.locator(".read-prose figure.doc-image")).toHaveCount(2);
  await record("7. open Read view", 2);

  // The owner had two projects open in tabs: leave for another project and come back.
  const tabs = page.getByRole("navigation", { name: "Open projects" });
  await tabs.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Other project");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await tabs.getByRole("button", { name: "Late picture", exact: true }).click();
  await expect(page.locator("figure.doc-image").first()).toBeVisible();
  await record("8. open a second project in a tab, then come back", null);

  await row(page, "One").click();
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await record("9. back in the editor, section One", 1);
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  await expect(page.locator(".read-prose figure.doc-image")).toHaveCount(2);
  await record("10. open Read view again", 2);

  await testInfo.attach("moves.txt", { body: log.join("\n"), contentType: "text/plain" });
  console.log(log.join("\n"));
});

// Card step 2 (a) and (b). src/editor/media.test.ts has no DOM (vitest runs without a DOM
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
  await createProject(page, "Revoked picture");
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
  await createProject(page, "Missing then found");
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
    (window as unknown as { cb1Value: unknown }).cb1Value = value;
    store.delete(key);
    await new Promise((res) => (store.transaction.oncomplete = res));
    // Keep the bytes across the reload in a second store-free place: a data URL of the bytes.
    const bytes = (value as { bytes: Uint8Array }).bytes;
    sessionStorage.setItem("cb1-bytes", btoa(String.fromCharCode(...bytes)));
    sessionStorage.setItem("cb1-meta", JSON.stringify((value as { meta: unknown }).meta));
  }, assetId);
  await page.reload();
  await row(page, "One").click();
  await expect(page.locator("figure.doc-image")).toHaveCount(1);
  await expect(page.locator("figure.doc-image .doc-image-alt")).toBeVisible();

  // Put the bytes back, then leave for the Projects page and come back: the project's resolver is
  // cleared and installed again (after CB-1 only a project change replaces it), and the picture is asked again.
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
