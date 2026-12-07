import { test, expect, type Page } from "@playwright/test";

const words = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).join(" ");

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Writing editor" }),
  ).toBeVisible();
}

async function keepAsFragment(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(text);
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Keep as fragment" }).click();
  await expect(editor).not.toContainText(text.split(" ")[0]);
}

async function openFragments(page: Page) {
  await page
    .locator(".group-title")
    .filter({ hasText: /^Fragments$/ })
    .click();
  await expect(page.locator(".fragment-library")).toBeVisible();
}

/** Every fragment starts closed; this opens the one with that title (click on the title). */
async function openFragment(page: Page, title: string | RegExp) {
  const head = page
    .locator(".fragment-library .fragment-item")
    .filter({ hasText: title })
    .first()
    .getByRole("button", { name: title, exact: typeof title === "string" });
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
});

test("fragments panel shows the whole fragment, a count, and search", async ({
  page,
}) => {
  await create(page, "Fragments panel");
  await keepAsFragment(page, words("alpha", 200));
  await openFragments(page);

  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
  await openFragment(page, /^alpha1 /);
  const text = page.locator(".fragment-library .fragment-text").first();
  await expect(text).toContainText("alpha1 ");
  await expect(text).toContainText("alpha200");
  expect(
    await text.evaluate((node) => getComputedStyle(node).webkitLineClamp),
  ).toBe("none");
  await expect(page.locator(".fragment-library .fragment-body")).not.toHaveClass(
    /is-collapsed/,
  );
  await expect(page.getByRole("button", { name: "Show all" })).toHaveCount(0);

  const search = page.getByRole("textbox", { name: "Search fragments" });
  await search.fill("alpha200");
  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
  await search.fill("nothing like this");
  await expect(page.locator(".fragment-count")).toHaveText("0 fragments");
  await expect(page.locator(".fragment-empty")).toContainText(
    "No fragments match “nothing like this”.",
  );
  await search.fill("");
  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
});

test("empty library explains how to make a fragment", async ({ page }) => {
  await create(page, "Empty fragments");
  await openFragments(page);
  await expect(page.locator(".fragment-count")).toHaveText("0 fragments");
  await expect(page.locator(".fragment-empty")).toContainText(
    "No fragments yet. Select text in a section and choose Keep as fragment",
  );
});

test("two fragments both start closed: title and one preview line, nothing else", async ({
  page,
}) => {
  await create(page, "Two fragments");
  await keepAsFragment(page, "First idea " + words("one", 80));
  await keepAsFragment(page, "Second idea " + words("two", 80));
  await openFragments(page);

  const items = page.locator(".fragment-item");
  await expect(items).toHaveCount(2);
  for (const i of [0, 1]) {
    const item = items.nth(i);
    await expect(item.locator(".fragment-title")).toHaveAttribute("aria-expanded", "false");
    await expect(item.locator(".fragment-preview")).toBeVisible();
    // one line only
    const box = await item.locator(".fragment-preview").boundingBox();
    const lh = await item
      .locator(".fragment-preview")
      .evaluate((n) => parseFloat(getComputedStyle(n).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh + 1);
    await expect(item.locator(".fragment-text")).toHaveCount(0);
    await expect(item.locator(".fragment-meta")).toHaveCount(0);
  }
  const lib = page.locator(".fragment-library");
  await expect(lib.getByRole("button", { name: /Insert .* at cursor/ })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: /^Append / })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: "Open in editor" })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: /^Delete / })).toHaveCount(0);
  await expect(lib.getByLabel(/^Tags for /)).toHaveCount(0);
  await expect(lib.getByRole("button", { name: "Show all" })).toHaveCount(0);

  // Opening one does not open the other.
  await items.first().locator(".fragment-title").click();
  await expect(items.first().locator(".fragment-title")).toHaveAttribute("aria-expanded", "true");
  await expect(items.nth(1).locator(".fragment-title")).toHaveAttribute("aria-expanded", "false");
  await expect(items.first().getByRole("button", { name: "Open in editor" })).toBeVisible();
  await expect(items.first().getByLabel(/^Tags for /)).toBeVisible();
  await expect(items.nth(1).getByRole("button", { name: "Open in editor" })).toHaveCount(0);
  await expect(items.first().locator(".fragment-text")).toContainText("one80");
});

test("the keyboard opens and closes a fragment from its title", async ({ page }) => {
  await create(page, "Keys fragments");
  await keepAsFragment(page, "Keyed idea " + words("k", 30));
  await openFragments(page);
  const title = page.locator(".fragment-item .fragment-title").first();
  await title.focus();
  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Open in editor" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Open in editor" })).toHaveCount(0);
});

// The next two tests depend on the App wiring the new FragmentLibrary props
// (onEdit, onInsert, activeId). They fail until the integrator passes them.
test("insert at cursor puts the whole fragment into the main editor (needs App wiring)", async ({
  page,
}) => {
  await create(page, "Insert fragment");
  await keepAsFragment(page, words("gamma", 200));
  await openFragments(page);
  await openFragment(page, /^gamma1 /);
  const insert = page.getByRole("button", {
    name: /Insert .* at cursor/,
  });
  await expect(insert).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await insert.click();
  await expect(editor).toContainText("gamma200");
});

test("inline edits in the panel are saved to the fragment (needs App wiring)", async ({
  page,
}) => {
  await create(page, "Inline fragment");
  await keepAsFragment(page, "Original fragment words.");
  await openFragments(page);
  await openFragment(page, "Original fragment words.");
  const text = page.getByRole("textbox", {
    name: "Fragment text: Original fragment words.",
  });
  await text.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Edited inline.");
  await expect(text).toContainText("Edited inline.");
  await page.getByRole("button", { name: "Close fragment library" }).click();
  await openFragments(page);
  await openFragment(page, "Original fragment words.");
  await expect(
    page.locator(".fragment-library .fragment-text").first(),
  ).toContainText("Edited inline.");
});

test("an unsplit fragment opens in the editor without a restore strip", async ({
  page,
}) => {
  await create(page, "Restore strip");
  await keepAsFragment(page, words("delta", 40));
  await openFragments(page);
  await openFragment(page, /^delta1 /);
  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText(words("delta", 40));
  await expect(page.getByText("Give these words a home")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Append to section" })).toHaveCount(0);
});

test.describe("FP39 screenshots", () => {
  test.skip(!process.env.FP39_SHOTS, "set FP39_SHOTS=1 to write screenshots");
  for (const floating of [false, true]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`six fragments closed, one open: ${floating ? "floating" : "docked"} ${scheme}`, async ({ page }, testInfo) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.addInitScript((on) => {
          const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
          localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: on }));
        }, floating);
        await page.setViewportSize({ width: floating ? 1600 : 1280, height: 800 });
        await page.goto("/");
        await create(page, "Shots");
        for (let i = 1; i <= 6; i++)
          await keepAsFragment(page, `Idea ${i} ` + words(`w${i}x`, 60));
        await openFragments(page);
        await page.screenshot({ path: testInfo.outputPath(`fp39-closed-${floating ? "floating" : "docked"}-${scheme}.png`) });
        await openFragment(page, /^Idea 2 /);
        await page.screenshot({ path: testInfo.outputPath(`fp39-open-${floating ? "floating" : "docked"}-${scheme}.png`) });
      });
    }
  }
});
