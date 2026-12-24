import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { create } from "./pages-helpers";

// The app's own version, read once, so this spec follows each release.
const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const [MAJOR, MINOR] = VERSION.split(".").map(Number);
// A release one minor version above the app, so the mocked GitHub release is always newer.
const NEWER = `${MAJOR}.${MINOR + 1}.0`;
// The bundled changelog's own lines for this version: the first Highlight, and the last line of the whole section.
const LINES = readFileSync("docs/changelog.md", "utf8").split(`\n## ${VERSION}\n`)[1].split("\n## ")[0].split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
const FIRST_LINE = LINES[0];
const LAST_LINE = LINES[LINES.length - 1];

const RELEASE_API =
  "https://api.github.com/repos/ECMSiegel/Writing-Software/releases/latest";

test("shows this version's bundled changelog once for an existing install, but not a first install", async ({
  page,
}, testInfo) => {
  // The shipped section has Highlights, which are short; show the whole long section so the notes can scroll.
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace("### Highlights", "### Summary");
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem("personal-word.lastSeenVersion"),
      ),
    )
    .toBe(VERSION);
  await expect(page.getByRole("dialog", { name: /what's new/i })).toHaveCount(
    0,
  );
  await create(page, "What's new upgrade check");
  await page.evaluate(() =>
    localStorage.removeItem("personal-word.lastSeenVersion"),
  );
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.reload();
  const dialog = page.getByRole("dialog", {
    name: `What's new in Writing Software ${VERSION}`,
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(FIRST_LINE);
  // The notes scroll inside the dialog: the title and Close stay on screen.
  const box = await dialog.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(800);
  await expect(dialog.getByRole("heading", { name: /what's new/i })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  const notes = dialog.locator(".update-notes");
  expect(await notes.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await notes.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
  if (process.env.MY_SHOTS) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({
        path: testInfo.outputPath(`my37-whatsnew-${scheme}.png`),
      });
    }
  }
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("dialog", { name: /what's new/i })).toHaveCount(
    0,
  );
});

test("checks GitHub only on request and shows a plain-text release disclosure", async ({
  page,
}, testInfo) => {
  let calls = 0;
  await page.route(RELEASE_API, async (route) => {
    calls++;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        tag_name: `v${NEWER}`,
        html_url:
          `https://github.com/ECMSiegel/Writing-Software/releases/tag/v${NEWER}`,
        body: "New writing tools.\n<script>alert('safe')</script>",
      }),
    });
  });
  await create(page, "Update check");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "General" }).click();
  const update = page.getByRole("region", { name: "Updates" });
  await expect(
    update.getByRole("button", { name: "Check for updates", exact: true }),
  ).toBeVisible();
  await expect(update).toContainText("Not checked yet");
  expect(calls).toBe(0);
  await update
    .getByRole("button", { name: "Check for updates", exact: true })
    .click();
  await expect(update).toContainText(`${NEWER} is available`);
  expect(calls).toBe(1);
  await update.getByText("What changed", { exact: true }).click();
  await expect(update).toContainText("<script>alert('safe')</script>");
  await expect(update.locator("script")).toHaveCount(0);
  await expect(
    update.getByRole("button", { name: "Open the download page", exact: true }),
  ).toBeVisible();
  if (process.env.MY_SHOTS) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({
        path: testInfo.outputPath(`my37-updates-${scheme}.png`),
        fullPage: true,
      });
    }
  }
});

// FP1A: a version section with "### Highlights" shows those points and a change-log link instead of the long text.
test("What's new shows the highlights, flush left with dashes, and a change-log link when the section has them", async ({ page }) => {
  let swapped = 0;
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    let body = await response.text();
    if (body.includes(`## ${VERSION}\n`)) {
      // Stand-in change log: put a Highlights block at the top of this version's section.
      body = body.replace("### Highlights", "### Summary"); // the shipped block would otherwise come second
      body = body.replace(`## ${VERSION}\n`, `## ${VERSION}\n\n### Highlights\n\n- Stand-in highlight one\n- Stand-in highlight two\n\n### Details\n`);
      swapped++;
    }
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await create(page, "What's new highlights");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  expect(swapped).toBeGreaterThan(0);
  const dialog = page.getByRole("dialog", { name: `What's new in Writing Software ${VERSION}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("listitem")).toHaveText(["Stand-in highlight one", "Stand-in highlight two"]);
  await expect(dialog).not.toContainText(LAST_LINE);
  // Owner, 2026-12-07: the points start at the title's left edge, each after a dash, and "here" links the change log.
  const title = (await dialog.getByRole("heading").boundingBox())!;
  for (const item of await dialog.getByRole("listitem").all()) {
    expect(Math.abs((await item.boundingBox())!.x - title.x), "flush with the title").toBeLessThan(1);
    expect(await item.evaluate((el) => getComputedStyle(el, "::before").content)).toBe('"– "');
  }
  await expect(dialog).toContainText("Find all the changes here");
  await expect(dialog.getByRole("button", { name: "Full change log" })).toHaveCount(0);
  const link = dialog.getByRole("link", { name: "here", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
});

test("What's new keeps the whole section, and still offers the link, when it has no highlights", async ({ page }) => {
  await page.route("**/assets/*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace("### Highlights", "### Summary");
    await route.fulfill({ response, body });
  });
  await page.goto("/");
  await create(page, "What's new no highlights");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: `What's new in Writing Software ${VERSION}` });
  await expect(dialog).toContainText(LAST_LINE);
  await expect(dialog.getByRole("listitem")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "here", exact: true })).toBeVisible();
});

// FP1A repair: Close keeps the first focus, so Enter closes What's new and does not open the change log.
test("What's new opens with Close focused, and Enter closes it without opening the change log", async ({ page }, testInfo) => {
  await page.goto("/");
  await create(page, "What's new focus");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: `What's new in Writing Software ${VERSION}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`fp1a-whatsnew-focus-${scheme}.png`) });
  }
  // The change log button leaves the dialog open (see the highlights case), so a closed dialog means Close was pressed.
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
});

// FP42: pictures of What's new (light and dark, three window widths); runs only with FP42_SHOTS=1.
test("FP42 shots: What's new at 900, 1280 and 1600", async ({ page }, testInfo) => {
  test.skip(!process.env.FP42_SHOTS, "pictures only");
  await page.goto("/");
  await create(page, "What's new pictures");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: `What's new in Writing Software ${VERSION}` });
  await expect(dialog).toBeVisible();
  for (const width of [900, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`whatsnew-${scheme}-${width}.png`) });
    }
  }
});

// Owner, 2026-12-07: Settings > General > Updates has a "What's new" button beside "Check for updates".
test("Settings > Updates: What's new opens this version's notes over Settings", async ({ page }) => {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  const updates = settings.getByRole("region", { name: "Updates" });
  const check = updates.getByRole("button", { name: "Check for updates" });
  const button = updates.getByRole("button", { name: "What's new" });
  await expect(button).toBeVisible();
  const [a, b] = [(await check.boundingBox())!, (await button.boundingBox())!];
  expect(Math.abs(a.y - b.y), "same line as Check for updates").toBeLessThan(2);
  const notes = page.getByRole("dialog", { name: `What's new in Writing Software ${VERSION}` });
  // By key, so the button has the keyboard to give back: WebKit does not focus a clicked button.
  await button.press("Enter");
  await expect(notes).toBeVisible();
  // Drawn on top of Settings, not behind it.
  const onTop = await notes.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(onTop, "What's new is on top of Settings").toBe(true);
  await page.keyboard.press("Escape");
  await expect(notes).toHaveCount(0);
  await expect(settings).toBeVisible();
  await expect(button).toBeFocused();
  // macOS WebKit may leave focus on the page body: Escape still closes only the top dialog.
  await button.click();
  await expect(notes).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Escape");
  await expect(notes).toHaveCount(0);
  await expect(settings).toBeVisible();
});
