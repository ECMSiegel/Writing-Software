import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { closeSettings, openSettings, showTuckedSidebar } from "../tests/helpers/settings";
import { textPdf } from "../src/research/pdf/testPdfs";
import { openDoor } from "./door";
import { finger } from "./finger";
import { openProject, pdfViewer, pressPrint } from "./print-page";
import { item, middle } from "./touchPage";

// iPad, card T4: the shell and files. Set PW_BROWSER=webkit for WebKit. Neither engine here is iPad Safari: the
// touch flag is what tells the app a finger is in use, and what iPadOS itself does has to be seen on an iPad.

const size = (width: number, height: number) => ({ viewport: { width, height }, screen: { width, height } });
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" }).first();

/** The page as iPadOS leaves it when another app comes to the front: hidden, and told nothing else. */
const putAway = (page: Page) => page.evaluate(() => {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
  document.dispatchEvent(new Event("visibilitychange"));
});

/** An app on the Home Screen: `navigator.standalone`, and a share sheet that answers as told, once for each name. */
const homeScreen = (page: Page, ...answers: (string | null)[]) => page.addInitScript((answers) => {
  const shared: string[] = [];
  Object.assign(window, { shared });
  // The session's notice of what puts the writing at risk would stand before the lines looked for.
  sessionStorage.setItem("folio.web.warned", "1");
  Object.defineProperties(Navigator.prototype, {
    standalone: { configurable: true, get: () => true },
    canShare: { configurable: true, value: () => true },
    share: {
      configurable: true,
      value: async ({ files }: { files: File[] }) => {
        shared.push(files[0]!.name);
        const refusal = answers[shared.length - 1];
        if (refusal) throw new DOMException("no", refusal);
      },
    },
  });
}, answers);
const shared = (page: Page) => page.evaluate(() => (window as unknown as { shared: string[] }).shared);

async function saveKeySet(page: Page) {
  const settings = await openSettings(page, "Shortcuts");
  await settings.getByRole("button", { name: "Save key set...", exact: true }).click();
  return settings;
}

async function runCommand(page: Page, label: string) {
  // Focus and no press: a panel may lie over the middle of the writing.
  await editor(page).focus();
  await page.keyboard.press("Meta+Shift+p");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.type(label);
  await page.keyboard.press("Enter");
}
async function openResearch(page: Page) {
  await runCommand(page, "Go to Research");
  await expect(page.locator(".research-aside").first()).toBeVisible();
}
/** File > Export, and the row asked for. */
async function exportAs(page: Page, row: string) {
  await page.getByRole("button", { name: "Export", exact: true }).tap();
  await page.getByRole("menuitem", { name: row, exact: true }).tap();
}
const PLAIN = "Plain text";
const COMPLETE = "Complete project (.pwproject)";
const asked = (page: Page) => page.getByRole("dialog", { name: "Your file is ready" });
const secondPress = (page: Page) => asked(page).getByRole("button", { name: "Save", exact: true }).tap();
const closeAsked = (page: Page) => asked(page).getByRole("button", { name: "Close", exact: true }).tap();
const copyNoted = (page: Page) => page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("folio.web.lastCopy.")));
const NO_SHEET = "The share sheet did not open, so the file was not saved.";
const writingWidth = (page: Page) => editor(page).evaluate((el) => el.getBoundingClientRect().width);

// The least width the writing is left with on a touch screen (READABLE_WIDTH), or the whole window where it is narrower.
const READABLE = 480;
const writingPane = (page: Page) => page.locator(".split-pane[data-focused]");
const pdfPane = (page: Page) => page.locator(".split-pane:has(.pdf-viewer)");
const paneWidth = async (page: Page) => (await writingPane(page).boundingBox())!.width;

/** A project with a PDF among its sources, and a few lines of writing; in Page view at `zoom` when one is given. */
async function openWithPdf(page: Page, zoom?: number) {
  const bytes = Array.from(await textPdf([["Tides and harbours", "A page of the source to read."]]));
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await openDoor(page);
  await page.evaluate(async ({ version, bytes, zoom }) => {
    localStorage.setItem("personal-word.lastSeenVersion", version);
    const { webHome, newProject, createPendingPdf } = window.door;
    const pdf = await createPendingPdf(new Uint8Array(bytes));
    const project = newProject("Tides");
    project.entries[0]!.title = "Introduction";
    project.entries[0]!.text = "A few words.";
    project.entries[0]!.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A few words." }] }] };
    project.research = { sources: [{ id: crypto.randomUUID(), kind: "book", title: "Northern Tides", authors: ["Jane Doe"], year: "1998",
      pdf: { assetId: pdf.id, name: "northern-tides.pdf", byteLength: pdf.bytes.length } }], notes: [], footnotes: [] } as never;
    if (zoom) project.pageLayout = { mode: "pages", paper: "letter", margin: 96, zoom };
    await webHome.createProject(project, [pdf]);
  }, { version, bytes, zoom });
  await page.goto("/");
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(editor(page)).toBeVisible();
}
async function openPdfBeside(page: Page) {
  await showTuckedSidebar(page);
  // By touch a row's own buttons are on the open row only: the row's hold menu has the same.
  // The finger goes where the row is, so the sidebar has finished sliding in first.
  await page.waitForTimeout(400);
  const f = await finger(page);
  await f.hold(...await middle(page.locator(".sidebar .entry-row", { hasText: "northern-tides.pdf" }).locator(".entry-main")));
  await f.up();
  await f.tap(...await middle(item(page, /^Open beside/)));
  await expect(page.locator(".split-pane:has(.pdf-viewer)")).toHaveCount(1);
  // A sidebar over the page stays after a menu: a tap outside it puts it away, and does nothing else.
  if (await page.locator(".sidebar-shell.is-revealed").count()) await page.touchscreen.tap(page.viewportSize()!.width - 20, 400);
  await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(0);
}

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, serviceWorkers: "block", ...size(1180, 820) });

  test("a name still in its box is kept when the page is put away", async ({ page }) => {
    await openProject(page);
    await page.getByTitle("Rename project").tap();
    await page.getByRole("textbox", { name: "Project title" }).fill("Renamed on the iPad");
    await putAway(page);
    await expect(page.getByRole("textbox", { name: "Project title" })).toHaveCount(0);
    await page.reload();
    // Opened again, as after a real eviction: what the store had not finished comes back with the project.
    await page.locator("[data-key]").first().click();
    await expect(page.getByTitle("Rename project")).toHaveText("Renamed on the iPad");
  });

  test("words typed just before the page is thrown out of memory are there again", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be told to crash a page");
    await openProject(page);
    await editor(page).click();
    await page.keyboard.press("End");
    await page.keyboard.type(" Typed at the last moment.");
    const session = await context.newCDPSession(page);
    void session.send("Page.crash").catch(() => {});
    await page.waitForEvent("crash");
    const again = await context.newPage();
    await again.goto("/");
    await again.locator("[data-key]", { hasText: "Tides" }).first().click();
    await expect(editor(again)).toContainText("Typed at the last moment.");
  });

  test("a file picker greys out no file of this app's own kinds", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
    for (const id of ["#import-writing-text", "#import-project-json"]) {
      await expect(page.locator(id)).toHaveCount(1);
      expect(await page.locator(id).getAttribute("accept"), id).toBeNull();
    }
  });

  test("from the Home Screen a file leaves through the share sheet, not as a download", async ({ page }) => {
    await homeScreen(page);
    let downloads = 0;
    page.on("download", () => downloads++);
    await openProject(page);
    const settings = await saveKeySet(page);
    await expect(settings.getByText("Key set saved.")).toBeVisible();
    expect(await shared(page)).toEqual(["Writing Software Key Set.pwkeys"]);
    expect(downloads).toBe(0);
  });

  test("a sheet the writer closes saves nothing and says nothing", async ({ page }) => {
    await homeScreen(page, "AbortError");
    await openProject(page);
    const settings = await saveKeySet(page);
    await expect.poll(() => shared(page)).toHaveLength(1);
    await closeSettings(page);
    await expect(settings).toHaveCount(0);
    await expect(page.getByText(/is ready|Key set saved|Could not/)).toHaveCount(0);
  });

  test("a file ready too late waits for a second press, and only then says what became of it", async ({ page }) => {
    await homeScreen(page, "NotAllowedError", null, "NotAllowedError", "AbortError", "NotAllowedError", "NotAllowedError");
    await openProject(page);
    // Saved late.
    await exportAs(page, PLAIN);
    await expect(asked(page)).toContainText("Tides.txt");
    await expect(page.getByText(/exported|canceled/i)).toHaveCount(0);
    await secondPress(page);
    await expect(page.getByText("Plain text exported.")).toBeVisible();
    expect(await shared(page)).toHaveLength(2);
    // The sheet closed.
    await exportAs(page, PLAIN);
    await secondPress(page);
    await expect(page.getByText("Export canceled.")).toBeVisible();
    // Refused twice.
    await exportAs(page, PLAIN);
    await secondPress(page);
    await expect(page.getByText(NO_SHEET)).toBeVisible();
    await expect(asked(page)).toHaveCount(0);
  });

  test("a complete project is noted as the last copy only when a copy left", async ({ page }) => {
    await homeScreen(page, "NotAllowedError", "NotAllowedError", "AbortError", "NotAllowedError", "NotAllowedError", "NotAllowedError");
    await openProject(page);
    // The question closed, then the sheet closed, then refused twice: no copy.
    await exportAs(page, COMPLETE);
    await closeAsked(page);
    await expect(asked(page)).toHaveCount(0);
    expect(await copyNoted(page)).toBe(false);
    await exportAs(page, COMPLETE);
    await secondPress(page);
    await expect.poll(() => shared(page)).toHaveLength(3);
    expect(await copyNoted(page)).toBe(false);
    await exportAs(page, COMPLETE);
    await secondPress(page);
    // Longer: the notice waits behind the one that says there is no network.
    await expect(page.getByText(NO_SHEET)).toBeVisible({ timeout: 15_000 });
    expect(await copyNoted(page)).toBe(false);
    // Saved late: the seventh answer is none, so the sheet takes it.
    await exportAs(page, COMPLETE);
    await secondPress(page);
    await expect(page.getByText("A copy was handed to your browser.")).toBeVisible({ timeout: 15_000 });
    expect(await copyNoted(page)).toBe(true);
  });

  test("the second press is asked over the PDF preview too", async ({ page }) => {
    await homeScreen(page, "NotAllowedError");
    await pdfViewer(page, true);
    await openProject(page);
    await page.getByRole("button", { name: "Export", exact: true }).tap();
    await page.getByRole("menuitem", { name: "Preview PDF", exact: true }).tap();
    await page.getByRole("button", { name: "Save PDF", exact: true }).tap();
    await secondPress(page);
    await expect(page.getByText("The PDF was handed to your browser.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("before everything is removed, nothing says there is a copy when there is none", async ({ page }) => {
    await homeScreen(page, "NotAllowedError", "AbortError", "NotAllowedError", null, "NotAllowedError", "AbortError");
    await openProject(page);
    // Writing left from before that was never saved: the row of recovery copies.
    await page.evaluate(() => localStorage.setItem("folio.recovery-entry.gone.one", JSON.stringify({ id: "one", title: "Lost" })));
    const settings = await openSettings(page, "Storage");
    await settings.getByRole("button", { name: "Remove everything from this browser..." }).tap();
    const remove = page.getByRole("dialog", { name: "Remove everything from this browser" });
    const save = (row: string) => remove.getByRole("listitem").filter({ hasText: row }).getByRole("button", { name: "Save a copy" }).first().tap();
    await save("Tides");
    await secondPress(page);
    await expect.poll(() => shared(page)).toHaveLength(2);
    await expect(remove.getByRole("status")).toHaveText("");
    await save("Tides");
    await secondPress(page);
    await expect(remove.getByText("A copy was handed to your browser.")).toBeVisible();
    await save("Recovery copies");
    await secondPress(page);
    await expect.poll(() => shared(page)).toHaveLength(6);
    await expect(remove.getByRole("status")).toHaveText("");
  });

  test("in a browser tab a file is still a download", async ({ page }) => {
    await openProject(page);
    const download = page.waitForEvent("download");
    await saveKeySet(page);
    expect((await download).suggestedFilename()).toBe("Writing Software Key Set.pwkeys");
  });

  test("the Home Screen icon has no see-through corner to be painted black", async ({ page }) => {
    await page.goto("/");
    const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    const [width, alpha] = await page.evaluate(async (src) => {
      const picture = new Image();
      picture.src = src!;
      await picture.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: picture.width, height: picture.height });
      const ink = canvas.getContext("2d")!;
      ink.drawImage(picture, 0, 0);
      return [picture.width, ink.getImageData(0, 0, 1, 1).data[3]];
    }, icon);
    expect(width).toBe(180);
    expect(alpha).toBe(255);
  });

  test("looking at another app keeps the keyboard where it was", async ({ page }) => {
    await openProject(page);
    await page.getByTitle("Rename project").tap();
    const name = page.getByRole("textbox", { name: "Project title" });
    // Nothing typed: nothing to keep.
    await putAway(page);
    await expect(name).toBeFocused();
    await name.press("Escape");
    await editor(page).focus();
    await page.keyboard.press("Meta+f");
    const find = page.getByRole("textbox", { name: "Find" }).first();
    await expect(find).toBeFocused();
    await page.keyboard.type("wor");
    await putAway(page);
    await expect(find).toBeFocused();
    await find.press("Escape");
    await editor(page).focus();
    await page.keyboard.press("Meta+Shift+p");
    await page.keyboard.type("Exp");
    await putAway(page);
    await expect(page.getByRole("dialog", { name: "Command palette" }).locator("input")).toBeFocused();
  });

  const folder = (page: Page, name: string) => page.locator("[data-key]", { hasText: name }).first();
  /** What the store itself holds of the folder list. */
  const storedFolders = (page: Page) => page.evaluate(async () => {
    // By name: the app keeps its fonts in a database of their own, and the browser lists them in no promised order.
    const db = await new Promise<IDBDatabase>((done) => { const open = indexedDB.open("folio-web"); open.onsuccess = () => done(open.result); });
    const rows = await new Promise<unknown[]>((done) => { const all = db.transaction("library").objectStore("library").getAll(); all.onsuccess = () => done(all.result); });
    db.close();
    return JSON.stringify(rows);
  });
  /** The store refuses the folder list while `t4.refuse` says how often and with what: a closed database, a full disk. */
  const refusingStore = (page: Page) => page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
      const [name, times] = (sessionStorage.getItem("t4.refuse") ?? "").split(" ");
      if (this.name !== "library" || !(Number(times) > 0)) return put.apply(this, args);
      sessionStorage.setItem("t4.refuse", `${name} ${Number(times) - 1}`);
      this.transaction.abort();
      throw new DOMException("gone", name);
    };
  });
  const refuse = (page: Page, how: string) => page.evaluate((value) => sessionStorage.setItem("t4.refuse", value), how);
  async function namingFolder(page: Page, name: string) {
    await openProject(page);
    await page.getByRole("button", { name: "Projects", exact: true }).tap();
    await page.getByRole("button", { name: "New folder", exact: true }).tap();
    await page.getByRole("textbox", { name: "Folder name" }).fill(name);
  }
  async function savedFolder(page: Page, name: string) {
    await namingFolder(page, name);
    await page.getByRole("textbox", { name: "Folder name" }).press("Enter");
    await expect.poll(() => storedFolders(page)).toContain(name);
  }
  async function renameFolder(page: Page, from: string, to: string) {
    // A mouse throughout: in the test browser's WebKit a tap after a right press does nothing to the menu's rows.
    await folder(page, from).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
    await page.getByRole("textbox", { name: "Folder name" }).fill(to);
    await page.getByRole("textbox", { name: "Folder name" }).press("Enter");
    await expect(page.getByText("Folders could not be saved.")).toBeVisible();
  }

  test("a folder's name the store has not had is written again when the page is put away", async ({ page }) => {
    await refusingStore(page);
    await namingFolder(page, "Essays");
    await refuse(page, "AbortError 1");
    await putAway(page);
    await expect.poll(() => storedFolders(page)).toContain("Essays");
    await page.reload();
    await expect(folder(page, "Essays")).toBeVisible();
  });

  test("a folder name the store refused never goes over a newer folder list", async ({ page }) => {
    await refusingStore(page);
    await savedFolder(page, "Alpha");
    await refuse(page, "AbortError 1");
    await renameFolder(page, "Alpha", "Beta");
    await folder(page, "Beta").click({ button: "right" });
    await page.getByRole("menuitem", { name: "New project here", exact: true }).click();
    await page.getByLabel("Project title").fill("Novel");
    await page.getByRole("button", { name: /^(Save|Create)$/ }).tap();
    await expect(editor(page)).toBeVisible();
    await expect.poll(() => storedFolders(page)).toContain("placement");
    await putAway(page);
    await page.reload();
    await expect(folder(page, "Alpha")).toBeVisible();
    await expect(folder(page, "Novel")).toHaveAttribute("data-depth", "1");
  });

  test("a full store costs the folder list nothing", async ({ page }) => {
    await refusingStore(page);
    await savedFolder(page, "Alpha");
    await refuse(page, "QuotaExceededError 99");
    await renameFolder(page, "Alpha", "Beta");
    await page.reload();
    await expect(folder(page, "Alpha")).toBeVisible();
    await expect(page.getByRole("button", { name: "New folder", exact: true })).toBeEnabled();
    await expect(page.getByText("Folders could not be loaded.")).toHaveCount(0);
  });

  test("an on-screen keyboard's height comes off the app's and a dialog's", async ({ page }) => {
    await openProject(page);
    await openSettings(page, "Storage").then((settings) => settings.getByRole("button", { name: "Remove everything from this browser..." }).tap());
    await page.evaluate(() => document.documentElement.style.setProperty("--keyboard", "300px"));
    await expect.poll(() => page.locator(".app-shell").evaluate((el) => el.getBoundingClientRect().height)).toBe(520);
    await expect(page.getByRole("dialog", { name: "Remove everything from this browser" })).toHaveCSS("max-height", "480px");
  });

  test("Print hands the PDF to the share sheet, where iPadOS keeps its own", async ({ page }) => {
    await homeScreen(page);
    await pdfViewer(page, true);
    await openProject(page);
    await runCommand(page, "Print");
    await page.getByRole("dialog", { name: "Print preview" }).getByRole("button", { name: "Print", exact: true }).tap();
    await expect.poll(() => shared(page)).toEqual(["Tides.pdf"]);
  });

  test("a touch screen that is not an iPad's keeps the browser's own Print", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { standalone?: boolean }).standalone;
      Object.defineProperties(Navigator.prototype, {
        canShare: { configurable: true, value: () => true },
        share: { configurable: true, value: async () => {} },
      });
    });
    await pdfViewer(page, true);
    await openProject(page);
    await runCommand(page, "Print");
    await expect(page.getByRole("dialog", { name: "Print preview" }).locator("iframe[src^='blob:']")).toBeVisible();
    expect(await pressPrint(page, false)).toBe(1);
  });

  test("the app does not rubber-band as a whole", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
  });

  test("every iPad width, with a PDF and a panel open: the writing is wide enough to read", async ({ page }) => {
    await openWithPdf(page);
    await page.setViewportSize({ width: 1366, height: 1024 });
    await openPdfBeside(page);
    await editor(page).tap();
    await openResearch(page);
    // The owner's 11-inch iPad Pro first: upright, on its side, and its Split View widths (not from Apple). Then the
    // other iPads'.
    for (const width of [834, 1194, 320, 375, 504, 592, 809, 1366, 1180, 1024, 981, 744, 678, 507]) {
      await page.setViewportSize({ width, height: 1194 });
      await expect.poll(() => paneWidth(page), { message: `${width}` }).toBeGreaterThanOrEqual(Math.min(width, READABLE) - 2);
      await expect(writingPane(page), `${width}`).toBeVisible();
      const panel = (await page.locator(".research-aside").first().boundingBox())!;
      expect(panel.x + panel.width, `${width}`).toBeLessThanOrEqual(width + 0.5);
    }
  });

  test.describe("a PDF where two halves could not be read", () => {
    test.use(size(834, 1194));

    test("takes the whole pane, and one tap gives the writing back", async ({ page }) => {
      await openWithPdf(page);
      await openPdfBeside(page);
      await expect.poll(async () => (await pdfPane(page).boundingBox())!.width).toBeGreaterThan(830);
      await expect(editor(page)).toBeHidden();
      // And it stays there: nothing the app does by itself takes it away.
      await page.waitForTimeout(1500);
      await expect(editor(page)).toBeHidden();
      // Upright to on its side: there is room for both, and the one touched last stays in front when turned back.
      await page.setViewportSize({ width: 1194, height: 834 });
      await expect(editor(page)).toBeVisible();
      await expect(pdfPane(page)).toBeVisible();
      await page.setViewportSize({ width: 834, height: 1194 });
      await expect(editor(page)).toBeHidden();
      await page.getByRole("button", { name: "Close right pane" }).tap();
      await expect(editor(page)).toBeVisible();
      await expect(page.locator(".split-pane")).toHaveCount(1);
      expect(await writingWidth(page)).toBeGreaterThan(400);
    });

    /** The command palette, opened with nothing focused: the writing is behind the PDF. */
    async function commandBehind(page: Page, label: string) {
      await page.keyboard.press("Meta+Shift+p");
      await page.getByRole("dialog", { name: "Command palette" }).locator("input").fill(label);
      await page.keyboard.press("Enter");
    }

    test("a footnote put in from Research brings the writing to the front", async ({ page }) => {
      await openWithPdf(page);
      await openResearch(page);
      await openPdfBeside(page);
      await expect(editor(page)).toBeHidden();
      await page.getByRole("button", { name: "Insert footnote at cursor" }).first().tap();
      await expect(editor(page)).toBeVisible();
      await expect(writingPane(page).locator(".footnote-reference")).toHaveCount(1);
    });

    test("Find and replace is asked of writing that is seen", async ({ page }) => {
      await openWithPdf(page);
      await openPdfBeside(page);
      await expect(editor(page)).toBeHidden();
      await commandBehind(page, "Find and replace");
      await expect(page.getByRole("search", { name: "Find in this section" })).toBeVisible();
      await expect(editor(page)).toBeVisible();
    });

    test("Undo takes nothing back unseen", async ({ page }) => {
      await openWithPdf(page);
      await editor(page).tap();
      await page.keyboard.type("More. ");
      await openPdfBeside(page);
      await expect(editor(page)).toBeHidden();
      await page.keyboard.press("Meta+z");
      await expect(editor(page)).toBeVisible();
    });

    test("a section chosen in the sidebar is shown in front of it, and it is not kept as a setting", async ({ page }) => {
      await openWithPdf(page);
      await openPdfBeside(page);
      await expect(editor(page)).toBeHidden();
      await showTuckedSidebar(page);
      await page.locator(".sidebar").getByText("Introduction", { exact: true }).tap();
      await expect(editor(page)).toBeVisible();
      await expect(pdfPane(page)).toBeHidden();
      await expect.poll(() => paneWidth(page)).toBeGreaterThan(830);
      // The same PDF again brings it forward.
      await openPdfBeside(page);
      await expect(editor(page)).toBeHidden();
      await page.reload();
      await page.locator("[data-key]", { hasText: "Tides" }).first().click();
      await expect(editor(page)).toBeVisible();
    });
  });

  test('the words say "device", not "computer"', async ({ page }) => {
    await openProject(page);
    const settings = await openSettings(page, "Storage");
    await expect(settings.getByText(/^Kept by .+, on this device only\.$/)).toBeVisible();
    await settings.getByRole("tab", { name: "Appearance", exact: true }).tap();
    await settings.locator('[data-setting="accent"] .settings-label').hover();
    await expect(page.getByText("The colour of selected and active controls;")).toHaveText(/"System" follows your device\./);
  });

  const paper = async (page: Page) => (await page.locator(".editor-paper").first().boundingBox())!;
  /** The panel starts where the page ends, or further right. */
  const besidePage = async (page: Page) => (await page.locator(".research-aside").first().boundingBox())!.x >= (await paper(page)).x + (await paper(page)).width - 1;

  test.describe("Page view, the iPad upright", () => {
    test.use(size(834, 1194));

    test("what would shrink the page below three quarters of its size lies over it", async ({ page }) => {
      await openWithPdf(page, 100);
      const { width } = await paper(page);
      expect(width).toBeGreaterThan(0.9 * 816);
      for (const command of ["Go to Research", "Go to Fragments", "Document setup", "Go to History"]) {
        await runCommand(page, command);
        await expect(page.locator(command === "Go to History" ? ".versions" : ".research-aside").first(), command).toBeVisible();
        await expect.poll(async () => Math.abs((await paper(page)).width - width), { message: command }).toBeLessThan(2);
      }
    });

    test("a zoom the writer chose does not count: a panel that does not shrink the page stands beside it", async ({ page }) => {
      // 850 wide: the panel leaves less than 480 px, and a page at 50% (408 px) still fits whole.
      await page.setViewportSize({ width: 850, height: 1194 });
      await openWithPdf(page, 50);
      const { width } = await paper(page);
      await openResearch(page);
      await expect.poll(() => besidePage(page)).toBe(true);
      expect(Math.abs((await paper(page)).width - width)).toBeLessThan(2);
    });

    /** Nothing lies over the middle of it. */
    const reachable = (locator: Locator) => locator.evaluate((element) => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });

    test("dragged wider, a panel stops where the page would stop being read, and keeps its divider", async ({ page }) => {
      await page.setViewportSize({ width: 1194, height: 834 });
      await openWithPdf(page, 100);
      await openResearch(page);
      const divider = page.getByRole("separator", { name: "Resize side panel" });
      const panelBox = async () => (await page.locator(".research-aside").first().boundingBox())!;
      // A mouse on a touch screen: the limit is what is tried here, not the finger (the divider is another card's).
      const dragTo = async (x: number) => {
        const box = (await divider.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, 400);
        await page.mouse.down();
        await page.mouse.move(x, 400, { steps: 20 });
        await page.mouse.up();
      };
      const before = (await panelBox()).width;
      await dragTo(100);
      await expect(divider).toBeVisible();
      await expect.poll(() => besidePage(page)).toBe(true);
      expect((await panelBox()).width).toBeGreaterThan(before);
      expect((await paper(page)).width).toBeGreaterThanOrEqual(0.75 * 816 - 1);
      await dragTo(1190);
      await expect.poll(async () => (await panelBox()).width).toBeLessThan(before);
    });

    test("of two panels that lie over the page, the one opened last is on top", async ({ page }) => {
      await page.setViewportSize({ width: 1194, height: 834 });
      await openWithPdf(page, 100);
      const research = page.getByRole("button", { name: "Close research" });
      const history = page.getByRole("button", { name: "Close snapshots & history" });
      await runCommand(page, "Go to History");
      await expect(history).toBeVisible();
      await openResearch(page);
      await expect.poll(() => reachable(research)).toBe(true);
      await research.tap();
      await history.tap();
      await expect(history).toHaveCount(0);
      // The other way round: History, opened last, is on top.
      await openResearch(page);
      await runCommand(page, "Go to History");
      await expect.poll(() => reachable(history)).toBe(true);
    });

    test("on its side the panel stands beside the page", async ({ page }) => {
      await page.setViewportSize({ width: 1194, height: 834 });
      await openWithPdf(page, 100);
      await openResearch(page);
      await expect.poll(() => besidePage(page)).toBe(true);
      expect((await paper(page)).width).toBeGreaterThanOrEqual(0.75 * 816);
    });
  });

  test.describe("a third of the screen in Split View", () => {
    test.use(size(507, 1024));

    test("a side panel lies over the writing and takes none of its width", async ({ page }) => {
      await openProject(page);
      const before = await writingWidth(page);
      await openResearch(page);
      expect(Math.abs((await writingWidth(page)) - before)).toBeLessThan(2);
      const panel = (await page.locator(".research-aside").first().boundingBox())!;
      expect(panel.x).toBeGreaterThanOrEqual(0);
      expect(panel.x + panel.width).toBeLessThanOrEqual(507.5);
      expect(panel.width).toBeGreaterThanOrEqual(260);
      await page.getByRole("button", { name: "Close research" }).tap();
      await expect(page.locator(".research-aside")).toHaveCount(0);
    });

    test("History lies over the writing too, and a notice stays on the screen", async ({ page }) => {
      await homeScreen(page, "AbortError");
      await openProject(page);
      const before = await writingWidth(page);
      // Asked first: History, once open, lies over the top bar's buttons too.
      await exportAs(page, PLAIN);
      await runCommand(page, "Go to History");
      await expect(page.locator(".versions")).toBeVisible();
      expect(Math.abs((await writingWidth(page)) - before)).toBeLessThan(2);
      const notice = page.locator(".notice");
      await expect(notice).toBeVisible();
      await expect.poll(async () => (await notice.boundingBox())!.x).toBeGreaterThanOrEqual(0);
      await page.getByRole("button", { name: "Close snapshots & history" }).tap();
      await expect(page.locator(".versions")).toHaveCount(0);
    });

    test("a sidebar brought back lies over the writing and a press outside puts it away", async ({ page }) => {
      await openProject(page);
      const before = await writingWidth(page);
      await page.getByRole("button", { name: "Toggle sidebar", exact: true }).tap();
      await expect(page.locator(".sidebar-shell.is-revealed .sidebar")).toBeVisible();
      expect(Math.abs((await writingWidth(page)) - before)).toBeLessThan(2);
      await page.touchscreen.tap(490, 600);
      await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(0);
    });

    test("a notice beside the returned sidebar keeps a width it can be read at", async ({ page }) => {
      await homeScreen(page, "AbortError");
      await openProject(page);
      await exportAs(page, PLAIN);
      await page.getByRole("button", { name: "Toggle sidebar", exact: true }).tap();
      await expect(page.locator(".sidebar-shell.is-revealed .sidebar")).toBeVisible();
      await expect.poll(async () => (await page.locator(".notice").boundingBox())!.width).toBeGreaterThanOrEqual(280);
    });

    test("a dialog stops short of the window's edges", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 1024 });
      await openProject(page);
      const settings = await openSettings(page, "Storage");
      await settings.getByRole("button", { name: "Remove everything from this browser..." }).tap();
      const box = (await page.getByRole("dialog", { name: "Remove everything from this browser" }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(15);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    });

    test("no control of Settings is cut off", async ({ page }) => {
      await openProject(page);
      const settings = await openSettings(page);
      for (const tab of await settings.getByRole("tab").allInnerTexts()) {
        await settings.getByRole("tab", { name: tab, exact: true }).tap();
        const cut = await settings.locator(".tabs-panel").evaluate((panel) => [...panel.querySelectorAll("button, select, input:not([type=file]):not([type=range]), [role=combobox]")]
          .filter((el) => {
            const box = el.getBoundingClientRect(), around = panel.getBoundingClientRect();
            return box.width > 2 && (el.scrollWidth > el.clientWidth + 1 || box.right > around.right + 1 || box.left < around.left - 1);
          })
          .map((el) => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim()));
        expect(cut, tab).toEqual([]);
      }
    });
  });
});

test.describe("with a mouse nothing is different", () => {
  test.use({ serviceWorkers: "block", ...size(507, 1024) });

  test("a site kept in a Mac's Dock, which says `standalone` too, still downloads", async ({ page }) => {
    await homeScreen(page);
    await openProject(page);
    const download = page.waitForEvent("download");
    await saveKeySet(page);
    expect((await download).suggestedFilename()).toBe("Writing Software Key Set.pwkeys");
    expect(await shared(page)).toEqual([]);
  });

  test("a panel takes its room, and a picker lists its kinds", async ({ page }) => {
    await openProject(page);
    const before = await writingWidth(page);
    await openResearch(page);
    expect(await writingWidth(page)).toBeLessThan(before - 100);
    await expect(page.locator("html")).not.toHaveCSS("overscroll-behavior-y", "none");
    await page.goto("/");
    await expect(page.locator("#import-project-json")).toHaveAttribute("accept", ".json,.pwproject");
  });

  test.describe("a narrow window", () => {
    test.use(size(834, 1194));

    test("a PDF stays beside the writing, in two halves, and the words stay", async ({ page }) => {
      await openWithPdf(page);
      await showTuckedSidebar(page);
      await page.getByRole("button", { name: "Open northern-tides.pdf beside" }).click();
      await expect(pdfPane(page)).toBeVisible();
      await expect(editor(page)).toBeVisible();
      expect(await paneWidth(page)).toBeLessThan(500);
      const settings = await openSettings(page, "Storage");
      await expect(settings.getByText(/^Kept by .+, on this computer only\.$/)).toBeVisible();
    });
  });
});
