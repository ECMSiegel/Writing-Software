import { chromium, expect, test } from "@playwright/test";
import { dialog, openPrint, openProject, pressPrint } from "./print-page";

// O12: printing in the web version shows the PDF in the app's own preview. Keys and links with no menu bar.
// Set PW_BROWSER=webkit for the same cases in WebKit.

const REFUSED = "Your browser would not print this page. Download the PDF and print that file.";
const NO_VIEWER = "Your browser does not show PDFs. Download this one and print that file.";

/** Every blob address the page made or freed, with what it held. */
type Blobs = { made: { url: string; type: string; size: number }[]; freed: string[] };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { blobs: Blobs };
    w.blobs = { made: [], freed: [] };
    const make = URL.createObjectURL.bind(URL), free = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob: Blob) => { const url = make(blob); w.blobs.made.push({ url, type: blob.type, size: blob.size }); return url; };
    URL.revokeObjectURL = (url: string) => { w.blobs.freed.push(url); free(url); };
  });
});

test("Print shows the PDF in a preview with one Print button; the X closes it and frees the address", async ({ page }) => {
  await openPrint(page);
  await expect(dialog(page).getByRole("button", { name: "Print", exact: true })).toHaveCount(1);
  // The X in the corner is the only other button: there is no "Close".
  await expect(dialog(page).locator("button:not(.dialog-close)")).toHaveCount(1);
  await expect(dialog(page).locator("button")).toHaveCount(2);
  const url = (await dialog(page).locator("iframe").getAttribute("src"))!;
  const blobs = await page.evaluate(() => (window as unknown as { blobs: Blobs }).blobs);
  const shown = blobs.made.find((b) => b.url === url)!;
  expect(shown.type).toBe("application/pdf");
  expect(shown.size).toBeGreaterThan(1000);
  expect(blobs.freed).not.toContain(url);
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { blobs: Blobs }).blobs.freed)).toContain(url);
});

test("the frame really holds the PDF, and the browser lets the page reach its print()", async ({ page: own, browserName, baseURL }) => {
  // Playwright's usual headless Chromium has no PDF viewer and downloads the file; the whole build (still with no
  // window) has one. WebKit has its own.
  const whole = browserName === "chromium" ? await chromium.launch({ channel: "chromium" }) : null;
  const page = whole ? await whole.newPage({ baseURL }) : own;
  await openPrint(page);
  // Read only: print() itself is never called here, so no sheet of the system can open.
  await expect.poll(() => dialog(page).locator("iframe").evaluate((frame) => {
    try {
      const inside = (frame as HTMLIFrameElement).contentWindow!;
      return `${inside.document.contentType} ${typeof inside.print}`;
    } catch (error) {
      return (error as Error).name;
    }
  })).toBe("application/pdf function");
  await whole?.close();
});

test("another origin still cannot frame the app", async ({ page, baseURL }) => {
  // localhost is another origin than 127.0.0.1, and on this machine too, so only the app's own policy stands between.
  const other = `http://localhost:${new URL(baseURL!).port}/other-site`;
  await page.route(other, (route) => route.fulfill({ contentType: "text/html", body: `<iframe src="${baseURL}/"></iframe>` }));
  await page.goto(other);
  expect(await page.frameLocator("iframe").locator("#root").count()).toBe(0);
});

test("Print calls the frame's print() and says nothing when it works", async ({ page }) => {
  await openPrint(page);
  expect(await pressPrint(page, false)).toBe(1);
  await expect(dialog(page).locator(".dialog-result")).toHaveText("");
});

test("a browser that will not print is answered inside the preview, with no notice", async ({ page }) => {
  await openPrint(page);
  expect(await pressPrint(page, true)).toBe(1);
  await expect(dialog(page).getByRole("status")).toHaveText(REFUSED);
  await expect(dialog(page).getByRole("status")).toBeVisible();
  await expect(page.locator(".notice")).toHaveCount(0);
  // The next preview starts without the sentence.
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).first().click();
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("Print");
  await page.keyboard.press("Enter");
  await expect(dialog(page).locator(".dialog-result")).toHaveText("");
});

test("after a refusal the same button gives the PDF as a file, under the project's name", async ({ page }) => {
  await openPrint(page);
  await pressPrint(page, true);
  const file = page.waitForEvent("download");
  await dialog(page).getByRole("button", { name: "Download", exact: true }).click({ timeout: 5000 });
  expect((await file).suggestedFilename()).toBe("Tides.pdf");
  await expect(dialog(page)).toBeVisible();
});

test("a browser that shows no PDFs says so at once, and gives the file only when asked", async ({ page }) => {
  const files: string[] = [];
  page.on("download", (file) => files.push(file.suggestedFilename()));
  await openPrint(page, false);
  await expect(dialog(page).getByRole("status")).toHaveText(NO_VIEWER);
  await expect(dialog(page).locator("iframe")).toHaveCount(0);
  await expect(dialog(page).getByRole("button", { name: "Print", exact: true })).toHaveCount(0);
  expect(files).toEqual([]);
  await dialog(page).getByRole("button", { name: "Download", exact: true }).click();
  await expect.poll(() => files).toEqual(["Tides.pdf"]);
});

test("no palette, and so no second Print, opens over the preview, and the browser's Back button gets no step", async ({ page }) => {
  await openPrint(page);
  const frame = dialog(page).locator("iframe");
  const first = await frame.getAttribute("src");
  const steps = await page.evaluate(() => history.length);
  await dialog(page).getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Meta+Shift+p");
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  expect(await frame.getAttribute("src")).toBe(first);
  expect(await page.evaluate(() => history.length)).toBe(steps);
});

for (const [width, height] of [[850, 600], [2560, 1415]]) {
  test(`the frame takes the height that is left and ends inside the dialog at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openPrint(page);
    await pressPrint(page, true);
    const box = await dialog(page).evaluate((el) => {
      const frame = el.querySelector("iframe")!.getBoundingClientRect(), own = el.getBoundingClientRect();
      const result = el.querySelector(".dialog-result")!.getBoundingClientRect();
      const style = getComputedStyle(el);
      return { frame: { top: frame.top, bottom: frame.bottom }, dialog: { bottom: own.bottom, inner: own.bottom - parseFloat(style.borderBottomWidth) - parseFloat(style.paddingBottom) },
        result: { top: result.top, bottom: result.bottom }, overflow: el.scrollHeight - el.clientHeight, window: innerHeight };
    });
    expect(box.overflow).toBeLessThanOrEqual(0);
    expect(box.frame.bottom).toBeLessThanOrEqual(box.result.top);
    expect(box.result.bottom).toBeLessThanOrEqual(box.dialog.bottom);
    expect(box.dialog.bottom).toBeLessThanOrEqual(box.window);
    // Nothing is left over under the last line, so the frame has all the height the rest did not need.
    expect(Math.abs(box.dialog.inner - box.result.bottom)).toBeLessThanOrEqual(1);
  });
}

test("Cmd+comma opens Settings, which the Mac app does from its menu bar", async ({ page }) => {
  await openProject(page);
  await expect(page.locator(".settings-field").first()).toHaveCount(0);
  await page.keyboard.press("Meta+,");
  await expect(page.locator(".settings-field").first()).toBeVisible();
});
