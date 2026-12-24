import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { closeSettings, openSettings } from "../tests/helpers/settings";
import { openDoor } from "./door";
import { dialog as printPreview, openProject, pdfViewer } from "./print-page";

// O15: the web version offers nothing it cannot do and names nothing that only the Mac has; its own Print takes
// Cmd+P; and a project is not erased for good before its last copy has been said. Set PW_BROWSER=webkit for WebKit.

const WORDS = /Show in Finder|Finder|macOS|Show path|Check for updates|Connect local Zotero|Zotero refresh|Dock icon|Typst|Mac's Trash|\bMac\b|Browser preview|Back up now|Keep backups|Automatic backups|PDF engine|Last backup/;

/** Everything a person can read or hear in there: the text, the tips and the names. */
const words = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => [
  (el as HTMLElement).innerText,
  ...[...el.querySelectorAll("[title], [aria-label]")].map((e) => `${e.getAttribute("title") ?? ""} ${e.getAttribute("aria-label") ?? ""}`),
].join("\n"));

test("Settings holds no button or word of the Mac, on any tab or in its search", async ({ page }) => {
  await openProject(page);
  const settings = await openSettings(page);
  const tabs = await settings.getByRole("tab").allInnerTexts();
  expect(tabs).toContain("Storage");
  for (const tab of tabs) {
    await settings.getByRole("tab", { name: tab, exact: true }).click();
    const shut = settings.locator(".tabs-panel :is(h2, h3) button[aria-expanded=false]");
    while (await shut.count()) await shut.first().click();
    expect(await words(page, "[role=dialog] .tabs-panel"), tab).not.toMatch(WORDS);
  }
  // An explanation is in the page only while the pointer rests on its row.
  await settings.getByRole("tab", { name: "Appearance", exact: true }).click();
  await settings.locator('[data-setting="accent"] .settings-label').hover();
  await expect(page.getByText("The colour of selected and active controls;")).toHaveText(/"System" follows your computer\./);
  await settings.getByRole("tab", { name: "Storage", exact: true }).click();
  await expect(settings.getByText(/^Kept by .+, on this computer only\.$/)).toBeVisible();
  // A group whose rows are all gone is gone with them.
  for (const [tab, heading] of [["Appearance", "Dock"], ["Storage", "Recently deleted"], ["Writing", "PDF"]]) {
    await settings.getByRole("tab", { name: tab, exact: true }).click();
    await expect(settings.getByRole("heading", { name: heading, exact: true })).toHaveCount(0);
  }
  const search = settings.getByRole("searchbox", { name: "Search settings" });
  for (const needle of ["dock", "typst", "finder"]) {
    await search.fill(needle);
    await expect(settings.locator("[data-setting]"), needle).toHaveCount(0);
  }
  await search.fill("backup");
  await expect(settings.locator('[data-setting="backup.folder"], [data-setting="backup.keep"], [data-setting="trash.days"]')).toHaveCount(0);
  await expect(settings.locator('[data-setting="backup.restore"]')).toHaveCount(1);
  await search.fill("");
  await settings.getByRole("tab", { name: "General", exact: true }).click();
  await expect(settings.getByText(/^Writing Software \d/)).toBeVisible();
});

test("Restore from a backup is a row of its own in Storage, and its dialog draws over Settings", async ({ page }) => {
  await openProject(page);
  const settings = await openSettings(page, "Storage");
  await settings.getByRole("button", { name: "Restore from a backup...", exact: true }).click();
  const restore = page.getByRole("dialog", { name: "Restore from a backup folder" });
  // A click is refused where something else lies over the button.
  await restore.getByRole("button", { name: "Choose...", exact: true }).click({ trial: true });
  await page.keyboard.press("Escape");
  await expect(restore).toHaveCount(0);
  await expect(settings).toBeVisible();
  await closeSettings(page);
});

test("the Saved popover, the Export menu, Research and the Projects page offer nothing of the Mac", async ({ page }) => {
  await openProject(page);
  await page.locator(".save-status").click();
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await expect(popover).toContainText("No copy has been saved.");
  await expect(popover.getByRole("button")).toHaveCount(0);
  expect(await words(page, ".health-popover")).not.toMatch(WORDS);
  await page.keyboard.press("Escape");

  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Export" });
  await expect(menu.getByRole("menuitem", { name: "Complete project (.pwproject)" })).toBeVisible();
  expect(await words(page, ".export-menu")).not.toMatch(WORDS);
  await page.keyboard.press("Escape");

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const research = page.locator(".research-panel");
  await expect(research.getByRole("button", { name: "Import file", exact: true })).toBeVisible();
  await expect(research.getByRole("button", { name: "Connect local Zotero" })).toHaveCount(0);
  expect(await words(page, ".research-panel")).not.toMatch(WORDS);

  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await expect(page.locator("main.library .storage-note")).toBeVisible();
  expect(await words(page, "main.library")).not.toMatch(WORDS);
});

/** Notes, for every press of P, whether the page kept it from the browser (read once the press is over). */
const watch = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { kept: boolean[] };
  w.kept = [];
  window.addEventListener("keydown", (e) => {
    if (e.key.toLowerCase() === "p") setTimeout(() => w.kept.push(e.defaultPrevented));
  }, true);
});
const kept = (page: Page) => page.evaluate(() => (window as unknown as { kept: boolean[] }).kept);
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();

test("Cmd+P runs the app's Print and never the browser's, also over a preview and on the Projects page", async ({ page }) => {
  await pdfViewer(page, true);
  await openProject(page);
  await editor(page).click();
  await watch(page);
  await page.keyboard.press("Meta+p");
  await expect(printPreview(page).locator("iframe[src^='blob:']")).toBeVisible();
  await expect.poll(() => kept(page)).toEqual([true]);
  await printPreview(page).getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Meta+p");
  await expect.poll(() => kept(page)).toEqual([true, true]);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await printPreview(page).getByRole("button", { name: "Close" }).click();

  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "Preview PDF" }).click();
  await expect(page.locator(".dialog-preview")).toBeVisible();
  await page.keyboard.press("Meta+p");
  await expect.poll(() => kept(page)).toEqual([true, true, true]);
  await page.waitForTimeout(500);
  await expect(printPreview(page)).toHaveCount(0);
  await page.locator(".dialog-preview").getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await expect(page.locator("main.library")).toBeVisible();
  await page.keyboard.press("Meta+p");
  await expect.poll(() => kept(page)).toEqual([true, true, true, true]);
});

test("on Windows it is Ctrl+P", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "platform", { configurable: true, get: () => "Win32" });
    Object.defineProperty(Navigator.prototype, "userAgentData", { configurable: true, get: () => undefined });
  });
  await pdfViewer(page, true);
  await openProject(page);
  await editor(page).click();
  await watch(page);
  await page.keyboard.press("Control+p");
  await expect(printPreview(page)).toBeVisible();
  await expect.poll(() => kept(page)).toEqual([true]);
});

/** How often a finished PDF was handed to the print preview. */
const countPrints = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { prints: number };
  w.prints = 0;
  window.addEventListener("personal-word:web-print", () => { w.prints += 1; });
});
const prints = (page: Page) => page.evaluate(() => (window as unknown as { prints: number }).prints);

test("a held Cmd+P, or a second press while the PDF is made, prints once", async ({ page }) => {
  await countPrints(page);
  await pdfViewer(page, true);
  await openProject(page);
  await editor(page).click();
  await watch(page);
  await page.keyboard.down("Meta");
  for (let n = 0; n < 8; n++) await page.keyboard.down("p");
  await page.keyboard.up("p");
  await page.keyboard.up("Meta");
  await expect(printPreview(page)).toBeVisible();
  await page.waitForTimeout(3000);
  expect([await prints(page), new Set(await kept(page))]).toEqual([1, new Set([true])]);
  // And it can be asked for again.
  await printPreview(page).getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Meta+p");
  await expect(printPreview(page)).toBeVisible();
  expect(await prints(page)).toBe(2);
});

test("on a keyboard whose P key types a Hebrew letter it is the app's Print too", async ({ page }) => {
  await countPrints(page);
  await pdfViewer(page, true);
  await openProject(page);
  await editor(page).click();
  // Playwright's keyboard has English keys only.
  expect(await editor(page).evaluate((el) => el.dispatchEvent(
    new KeyboardEvent("keydown", { key: "פ", code: "KeyP", metaKey: true, bubbles: true, cancelable: true })))).toBe(false);
  await expect(printPreview(page)).toBeVisible();
  expect(await prints(page)).toBe(1);
});

test("Settings lists Cmd+P for Print, and takes it back after another key", async ({ page }) => {
  await openProject(page);
  const settings = await openSettings(page, "Shortcuts");
  await settings.getByRole("button", { name: "File", exact: true }).click();
  const row = settings.locator('[data-shortcut="file.print"]');
  await expect(row.locator(".shortcut-chord")).toHaveText("⌘P");
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌘J");
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+p");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌘P");
});

/** "Keeper", and "Goner" in Recently deleted, which holds a PDF and is at its third revision. */
async function deleted(page: Page, record?: { revision: number }): Promise<void> {
  await openDoor(page);
  // A browser that already holds a project would open with "What's new" over the page.
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  const pdf = Array.from(Buffer.from(await textPdf([["A page."]])));
  await page.evaluate(async ([bytes, copy]) => {
    const { webHome, newProject, createPendingPdf } = window.door;
    await webHome.createProject(newProject("Keeper"), []);
    const paper = await createPendingPdf(Uint8Array.from(bytes as number[]));
    const goner = newProject("Goner");
    goner.revision = 3;
    goner.research!.pdfs = [{ id: "p1", name: "paper.pdf", assetId: paper.id, byteLength: paper.meta.byteLength }];
    await webHome.createProject(goner, [paper]);
    await webHome.setAside(goner.id);
    if (copy) localStorage.setItem("folio.web.lastCopy." + goner.id,
      JSON.stringify({ at: "2026-12-03T12:00:00.000Z", outcome: "handed", ...(copy as object) }));
  }, [pdf, record ?? null]);
  await page.goto("/");
  await page.getByRole("button", { name: "Recently deleted (1)" }).click();
}
const trash = (page: Page) => page.getByRole("dialog", { name: "Recently deleted" });
const item = (page: Page) => trash(page).getByRole("listitem").filter({ hasText: "Goner" });
const HANDED = /A copy was handed to your browser on .+\./;
const ask = async (page: Page) => {
  await item(page).getByRole("button", { name: "Delete now" }).click();
  await expect(item(page).locator(".trash-question")).toHaveText("Delete for good?");
};

test("Delete now says what became of the last copy and offers one before anything is erased", async ({ page }) => {
  await deleted(page, { revision: 1 });
  await expect(item(page).getByRole("button", { name: "Save a copy" })).toHaveCount(0);
  await ask(page);
  await expect(item(page)).toContainText("You have changed the project since.");
  expect(await words(page, "[role=dialog]")).not.toMatch(WORDS);
  // The long line beside it must not squeeze the button onto two lines.
  expect((await item(page).getByRole("button", { name: "Save a copy" }).boundingBox())!.height).toBeLessThan(28);
  const file = page.waitForEvent("download");
  await item(page).getByRole("button", { name: "Save a copy", exact: true }).click();
  expect((await file).suggestedFilename()).toBe("Goner.pwproject");
  await expect(item(page)).toContainText(HANDED);
  await expect(item(page)).not.toContainText("changed the project since");
  // Nothing was erased: the row still asks, and Cancel gives it back as it was.
  await item(page).getByRole("button", { name: "Cancel" }).click();
  await expect(item(page).getByRole("button", { name: "Delete now" })).toBeVisible();
  await expect(item(page).getByRole("button", { name: "Save a copy" })).toHaveCount(0);
});

test("a project with no copy says so, and after one says it was handed over", async ({ page }) => {
  await deleted(page);
  await ask(page);
  await expect(item(page)).toContainText("No copy has been saved.");
  await item(page).getByRole("button", { name: "Save a copy", exact: true }).click();
  await expect(item(page)).toContainText(HANDED);
  await expect(item(page)).not.toContainText("No copy has been saved.");
});

test("a copy that fails is said inside the dialog, and the line stays as it was", async ({ page }) => {
  await deleted(page);
  await ask(page);
  await page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error("The browser refused the file."); };
  });
  await item(page).getByRole("button", { name: "Save a copy", exact: true }).click();
  await expect(trash(page).getByRole("alert")).toHaveText("The browser refused the file.");
  await expect(item(page)).toContainText("No copy has been saved.");
  await expect(page.locator(".notice")).toHaveCount(0);
});

test("pressing again where Save a copy stood, after a copy that failed, erases nothing", async ({ page }) => {
  // The longest line, so that the button stands under Delete, and a long reason above or below it.
  for (const reason of ["The browser refused the file.", "The browser refused the file. ".repeat(4)]) {
    await deleted(page, { revision: 1 });
    await ask(page);
    await page.evaluate((words) => {
      URL.createObjectURL = () => { throw new Error(words); };
    }, reason);
    const at = (await item(page).getByRole("button", { name: "Save a copy" }).boundingBox())!;
    const press = () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await press();
    await expect(trash(page).getByRole("alert")).toBeVisible();
    // Too late to count as the second click of a double-click.
    await page.waitForTimeout(1200);
    await press();
    await page.waitForTimeout(500);
    await expect(item(page), reason).toHaveCount(1);
    await page.evaluate(() => window.localStorage.clear());
    await page.evaluate(async () => { for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name!); });
  }
});

test("what went wrong with one project is not said over the question about another", async ({ page }) => {
  await deleted(page);
  await page.evaluate(() => { URL.createObjectURL = () => { throw new Error("The browser refused the file."); }; });
  await ask(page);
  await item(page).getByRole("button", { name: "Save a copy", exact: true }).click();
  await expect(item(page).getByRole("alert")).toHaveText("The browser refused the file.");
  await item(page).getByRole("button", { name: "Cancel" }).click();
  await ask(page);
  await expect(trash(page).getByRole("alert")).toHaveCount(0);
});

test("a file the project itself lacks is named inside the dialog", async ({ page }) => {
  await deleted(page);
  await ask(page);
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const request = indexedDB.open("folio-web");
    request.onerror = () => fail(request.error);
    request.onsuccess = () => {
      const t = request.result.transaction("assets", "readwrite");
      t.objectStore("assets").clear();
      t.oncomplete = () => { request.result.close(); done(); };
    };
  }));
  await item(page).getByRole("button", { name: "Save a copy", exact: true }).click();
  await expect(trash(page).getByRole("alert")).toHaveText("The project itself lacked: paper.pdf.");
  await expect(item(page)).toContainText(HANDED);
});
