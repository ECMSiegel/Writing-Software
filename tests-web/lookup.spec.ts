import { expect, type Page, test } from "@playwright/test";
import { create } from "../tests/pages-helpers";

// Look up in the browser version: it asks only where the page's rules allow (web/public/_headers), and everything else
// leads to Enter manually. Set PW_BROWSER=webkit for the same cases in WebKit.

// Past a worker WebKit asks the real place, and not the answer made up here.
test.use({ serviceWorkers: "block" });

const OTHER = "In a browser, Look up finds a DOI, an ISBN or a PubMed address. For any other address, choose Enter manually.";
const PRIVACY = "Look up sends only this identifier, and a DOI found with it, to Crossref, Open Library or PubMed.";

/** Every request for another place, and an answer of Crossref's own shape. */
async function start(page: Page): Promise<string[]> {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { host, protocol } = new URL(request.url());
    if (protocol.startsWith("http") && !host.startsWith("127.0.0.1")) asked.push(host);
  });
  await page.route("https://api.crossref.org/**", (route) => route.fulfill({
    contentType: "application/json",
    headers: { "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify({ message: { type: "journal-article", title: ["Found there"], author: [{ given: "Ada", family: "Example" }] } }),
  }));
  await page.goto("/");
  await create(page, "Tides");
  return asked;
}

test("Research takes the three kinds it can look up, and leads any other address to manual entry", async ({ page }) => {
  const asked = await start(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const box = page.getByRole("textbox", { name: "DOI, ISBN, or PubMed address" });
  await expect(box).toHaveAttribute("placeholder", "Paste a DOI, ISBN, or PubMed address");
  await expect(page.locator(".research-add p.quiet-note")).toContainText(PRIVACY);
  await box.fill("https://example.org/article");
  await box.press("Enter");
  await expect(page.locator(".research-status")).toContainText(OTHER);
  await expect(box).toHaveValue("https://example.org/article");
  expect(asked).toEqual([]);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  await box.fill("10.1234/example");
  await box.press("Enter");
  await expect(page.locator(".source-item").filter({ hasText: "Found there" })).toBeVisible();
  expect(asked).toEqual(["api.crossref.org"]);
});

test("the citation card says the same", async ({ page }) => {
  // The card is the floating form of Research, drawn beside a page.
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await start(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toContainText(PRIVACY);
});

test("a service that takes the call and never answers is given up after 12 seconds, and nothing typed is lost", async ({ page }) => {
  await start(page);
  await page.route("https://api.crossref.org/**", () => {});
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const box = page.getByRole("textbox", { name: "DOI, ISBN, or PubMed address" });
  await box.fill("10.1234/example");
  const asked = Date.now();
  await box.press("Enter");
  await expect(page.locator(".research-status")).toContainText("Looking up...");
  await expect(page.locator(".research-status")).toContainText("Couldn't reach Crossref -- check the connection and try again", { timeout: 20_000 });
  expect(Date.now() - asked).toBeGreaterThan(11_000);
  await expect(box).toBeEnabled();
  await expect(box).toHaveValue("10.1234/example");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
});
