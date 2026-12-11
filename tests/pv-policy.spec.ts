import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";

// PV-16: the reader's three modes (worker, main-thread, none) and the app's content security policy, in Chromium.
// PDFs are made here with pdf-lib. Nothing is written under docs/.

const TEXT = ["The government of the colony", "was well known to all."];
const WORKER_FILE = /\/pdfWorker[^/]*$/; // our worker wrapper (built name pdfWorker-<hash>.js)
const READER_FILES = /\/(pdfWorker[^/]*|pdf\.worker\.min[^/]*|pdf\.min[^/]*)$/; // worker, main-thread worker code, and the library chunk

/** The policy string of src-tauri/tauri.conf.json, read at run time (the card names line 24). */
const POLICY: string = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).app?.security?.csp
  ?? JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8")).tauri?.security?.csp;

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

/** A project with one source that has the PDF attached; returns the source's "Open beside" button. */
async function projectWithPdf(page: Page, title: string, fileName: string, bytes: Uint8Array): Promise<Locator> {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: fileName,
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText(fileName, { exact: true })).toBeVisible();
  return source.getByRole("button", { name: "Open beside" });
}

const drawnCanvases = (page: Page) =>
  page.locator(".pdf-viewer canvas").evaluateAll((all) => all.filter((c) => (c as HTMLCanvasElement).width > 0).length);
const mode = (page: Page) => page.locator(".pdf-viewer[data-pdf-worker-mode]");

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("(a) a refused worker: the page itself runs the reader (main-thread)", async ({ page }) => {
  await page.route(WORKER_FILE, (route) => route.abort());
  const open = await projectWithPdf(page, "Refused worker", "text.pdf", await textPdf([TEXT]));
  await open.click();
  await expect.poll(() => drawnCanvases(page), { timeout: 15000 }).toBeGreaterThan(0);
  await expect(page.locator(".textLayer span").first()).toBeAttached();
  await expect(mode(page)).toHaveAttribute("data-pdf-worker-mode", "main-thread");
  await expect(page.locator("iframe")).toHaveCount(0);
});

test("(b) a silent worker (never answers): main-thread within 8 seconds", async ({ page }) => {
  await page.route(WORKER_FILE, () => {
    // never answered: the request just hangs
  });
  const open = await projectWithPdf(page, "Silent worker", "text.pdf", await textPdf([TEXT]));
  await open.click();
  await expect.poll(() => drawnCanvases(page), { timeout: 8000 }).toBeGreaterThan(0);
  await expect(mode(page)).toHaveAttribute("data-pdf-worker-mode", "main-thread", { timeout: 8000 });
});

test("(c) no reader at all: the old frame, the muted line, and no text tools", async ({ page }) => {
  await page.route(READER_FILES, (route) => route.abort());
  const open = await projectWithPdf(page, "No reader", "text.pdf", await textPdf([TEXT]));
  await open.click();
  const frame = page.locator("iframe.pdf-pane-frame");
  await expect(frame).toBeVisible({ timeout: 15000 });
  await expect(frame).toHaveAttribute("src", /.+/);
  await expect(page.getByText("Text tools need the PDF reader, which did not start here.")).toBeVisible();
  await expect(page.locator(".pdf-viewer")).toHaveAttribute("data-pdf-worker-mode", "none");
  await expect(page.getByRole("button", { name: /highlight/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /capture quote/i })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: /find/i })).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect(page.locator(".pdf-viewer canvas")).toHaveCount(0);
});

test("(d) under the policy of tauri.conf.json: no violation, no .wasm, no foreign origin, the PDF draws and selects", async ({ page }) => {
  expect(POLICY).toContain("default-src 'self'");
  // Serve the page itself with the policy as a header.
  await page.route(
    (url) => url.pathname === "/",
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": POLICY } });
    },
  );
  await page.addInitScript(() => {
    (window as unknown as { __violations: string[] }).__violations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { __violations: string[] }).__violations.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  const consoleViolations: string[] = [];
  page.on("console", (message) => {
    if (/content security policy|refused to/i.test(message.text())) consoleViolations.push(message.text());
  });
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const open = await projectWithPdf(page, "Policy", "text.pdf", await textPdf([TEXT]));
  await open.click();
  await expect.poll(() => drawnCanvases(page), { timeout: 15000 }).toBeGreaterThan(0);
  await expect(page.locator(".textLayer span").first()).toBeAttached();
  await expect(mode(page)).toHaveAttribute("data-pdf-worker-mode", /^(worker|main-thread)$/);

  // The text layer selects.
  const selected = await page.evaluate(() => {
    const layer = document.querySelector(".pdf-viewer .textLayer");
    if (!layer) return "";
    const range = document.createRange();
    range.selectNodeContents(layer);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString() ?? "";
  });
  expect(selected).toContain("government");

  const violations = await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
  const origin = new URL(page.url()).origin;
  const foreign = requests.filter((url) => !url.startsWith(origin) && !url.startsWith("data:") && !url.startsWith("blob:"));
  const wasm = requests.filter((url) => /\.wasm(\?|$)/.test(url));
  const consoleBefore = [...consoleViolations];
  // Proof the policy is enforced on this page: an image from another origin is refused and reported.
  const probe = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) => resolve(event.violatedDirective), { once: true });
        new Image().src = "http://127.0.0.1:9/probe.png";
        setTimeout(() => resolve("no violation reported"), 3000);
      }),
  );
  expect(probe).toMatch(/^img-src/);
  expect({ violations, consoleViolations: consoleBefore, foreign, wasm, pageErrors }).toEqual({
    violations: [],
    consoleViolations: [],
    foreign: [],
    wasm: [],
    pageErrors: [],
  });
});
