import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

const groupLabelStyle = async (page: Page) => {
  const heading = page.locator(".dropdown-heading").filter({ hasText: "Sort by" }).first();
  return heading.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      textTransform: style.textTransform,
      letterSpacing: style.letterSpacing,
      fontWeight: style.fontWeight,
      color: style.color,
      fontSize: style.fontSize,
    };
  });
};

test("eyebrow labels share the Sort by group label look", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await create(page, "Group label project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Distinctive phrase for text search.");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Sort projects" }).click();
  const expected = await groupLabelStyle(page);
  expect(expected).toEqual({
    textTransform: "uppercase",
    letterSpacing: expect.any(String),
    fontWeight: "400",
    color: expect.any(String),
    fontSize: expect.any(String),
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Search projects" }).click();
  const search = page.getByRole("searchbox", { name: "Filter projects by title" });
  await search.fill("Distinctive phrase");
  const inText = page.locator(".library-text-search .eyebrow");
  await expect(inText).toBeVisible();
  await expect(inText).toHaveCSS("text-transform", "uppercase");
  await expect(inText).toHaveCSS("letter-spacing", expected.letterSpacing);
  await expect(inText).toHaveCSS("font-weight", expected.fontWeight);
  await expect(inText).toHaveCSS("color", expected.color);
  await expect(inText).toHaveCSS("font-size", expected.fontSize);

  await page.getByRole("button", { name: "Group label project", exact: true }).first().click();
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const readLabel = page.locator(".manuscript-read .eyebrow").first();
  await expect(readLabel).toBeVisible();
  await expect(readLabel).toHaveCSS("text-transform", "uppercase");
  await expect(readLabel).toHaveCSS("letter-spacing", expected.letterSpacing);
  await expect(readLabel).toHaveCSS("font-weight", expected.fontWeight);
  await expect(readLabel).toHaveCSS("color", expected.color);
  await expect(readLabel).toHaveCSS("font-size", expected.fontSize);
});

/** The Sort menu wholly open: its last row visible and its opening animation finished (review item 3). */
async function sortMenuOpen(page: Page) {
  const menu = page.getByRole("menu").filter({ has: page.locator(".dropdown-heading", { hasText: "Sort by" }) });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("menuitemradio").last()).toBeVisible();
  await menu.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
  });
}

const sizes = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
];

test("pictures: Sort menu, library In the text and Read, four sizes, light and dark", async ({ page }) => {
  await page.setViewportSize(sizes[0]);
  await page.goto("/");
  await create(page, "Group label project");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Distinctive phrase for text search.");
  for (const size of sizes) {
    for (const scheme of ["light", "dark"] as const) {
      const tag = `${size.width}x${size.height}-${scheme}`;
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await page.getByRole("button", { name: "Projects", exact: true }).click();
      await page.getByRole("button", { name: "Sort projects" }).click();
      await sortMenuOpen(page);
      await page.screenshot({ path: test.info().outputPath(`sort-menu-${tag}.png`) });
      await page.keyboard.press("Escape");
      const search = page.getByRole("searchbox", { name: "Filter projects by title" });
      if (!(await search.isVisible())) await page.getByRole("button", { name: "Search projects" }).click();
      await search.fill("Distinctive phrase");
      await expect(page.locator(".library-text-search .eyebrow")).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`in-the-text-${tag}.png`) });
      await page.getByRole("button", { name: "Group label project", exact: true }).first().click();
      if (!(await page.locator(".manuscript-read").isVisible()))
        await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
      await expect(page.locator(".manuscript-read .eyebrow").first()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`read-${tag}.png`) });
    }
  }
});

// Card step 3: `.eyebrow` also sits on the "Start new project" dialog's logo mark (`.eyebrow.dialog-brand`, an SVG).
// Its box and the mark's own box are recorded (annotation "brand-box") so a build with the old `.eyebrow` can be compared.
test("pictures: the Start new project dialog's logo mark, light and dark, with its box", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  // "Start new project" is a menu; Blank opens the dialog (with the title field) that carries the mark.
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await expect(page.getByLabel("Project title")).toBeVisible();
  const brand = page.locator(".dialog-brand");
  await expect(brand).toBeVisible();
  await brand.evaluate(async (el) => {
    const dialog = el.closest("dialog, [role=dialog]") ?? el;
    await Promise.all(dialog.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
  });
  const box = await brand.evaluate((el) => {
    const r = (e: Element) => {
      const b = e.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height].map((n) => Math.round(n * 100) / 100);
    };
    return { brand: r(el), mark: r(el.querySelector("svg")!), dialog: r(el.closest("dialog, [role=dialog]")!) };
  });
  test.info().annotations.push({ type: "brand-box", description: JSON.stringify(box) });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.waitForTimeout(100);
    await page.screenshot({ path: test.info().outputPath(`dialog-brand-${scheme}.png`) });
  }
});
