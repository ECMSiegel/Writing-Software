import { expect, type Page, test } from "@playwright/test";
import { closeSettings, openSettings } from "../tests/helpers/settings";
import { openProject } from "./print-page";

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
  await settings.getByRole("button", { name: "Save key set...", exact: true }).tap();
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
const writingWidth = (page: Page) => editor(page).evaluate((el) => el.getBoundingClientRect().width);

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

  test("a file that took too long to make waits behind a Save button", async ({ page }) => {
    await homeScreen(page, "NotAllowedError");
    await openProject(page);
    await saveKeySet(page);
    await expect.poll(() => shared(page)).toHaveLength(1);
    await closeSettings(page);
    const notice = page.getByRole("status").filter({ hasText: "Writing Software Key Set.pwkeys is ready." });
    await notice.getByRole("button", { name: "Save", exact: true }).tap();
    await expect.poll(() => shared(page)).toHaveLength(2);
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

  test("the app does not rubber-band as a whole", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "none");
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
      await homeScreen(page, "NotAllowedError");
      await openProject(page);
      const before = await writingWidth(page);
      await runCommand(page, "Go to History");
      await expect(page.locator(".versions")).toBeVisible();
      expect(Math.abs((await writingWidth(page)) - before)).toBeLessThan(2);
      await saveKeySet(page);
      await expect.poll(() => shared(page)).toHaveLength(1);
      await closeSettings(page);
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

  test("a panel takes its room, and a picker lists its kinds", async ({ page }) => {
    await openProject(page);
    const before = await writingWidth(page);
    await openResearch(page);
    expect(await writingWidth(page)).toBeLessThan(before - 100);
    await expect(page.locator("html")).not.toHaveCSS("overscroll-behavior-y", "none");
    await page.goto("/");
    await expect(page.locator("#import-project-json")).toHaveAttribute("accept", ".json,.pwproject");
  });
});
