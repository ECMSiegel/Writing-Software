import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// PJ-4: search shows what matched first. Text hits lead, names come first only when they matched, and
// nothing found shows exactly one message.

const EMPTY = "No matches in project names or text.";

async function addText(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
}

async function addProject(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  if (text) await addText(page, text);
  else await page.getByRole("button", { name: "Projects", exact: true }).click();
}

async function seed(page: Page) {
  await create(page, "Harbour notes");
  await addText(page, "A lantern was lit.");
  await addProject(page, "Other work", "");
  await addProject(page, "Quiet pier", "A lantern near the harbour wall.");
}

const search = async (page: Page, word: string) => {
  const button = page.getByRole("button", { name: "Search projects", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill(word);
};

const settled = async (page: Page) => {
  await expect(page.getByText("Searching…")).toHaveCount(0);
  await page.waitForTimeout(400);
};

const noOtherEmpty = async (page: Page) => {
  for (const text of ["No matching projects.", "No matching text.", "No results found."])
    await expect(page.getByText(text)).toHaveCount(0);
};

for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  test.describe(`at ${size.width}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
      await seed(page);
    });

    test("(a) a word only in the text: 'In the text' leads and the list is not drawn", async ({ page }) => {
      await search(page, "lantern");
      await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
      await settled(page);
      const heading = (await page.getByRole("heading", { name: "In the text" }).boundingBox())!;
      const toolbar = (await page.locator(".library-toolbar").boundingBox())!;
      expect(heading.y - (toolbar.y + toolbar.height)).toBeLessThanOrEqual(72);
      await expect(page.getByText(EMPTY)).toHaveCount(0);
      await expect(page.getByText("No matching projects.")).toHaveCount(0);
      await expect(page.locator(".outline .project-row")).toHaveCount(0);
      await expect(page.locator(".outline:visible")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Project names" })).toHaveCount(0);
    });

    test("(b) a word only in a name: the names show, no 'In the text', no empty line", async ({ page }) => {
      await search(page, "notes");
      await expect(page.locator(".outline .project-row")).toHaveCount(1);
      await expect(page.locator(".outline .project-row")).toContainText("Harbour notes");
      await settled(page);
      await expect(page.getByRole("region", { name: "In the text" })).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "In the text" })).toHaveCount(0);
      await expect(page.getByText(EMPTY)).toHaveCount(0);
      await noOtherEmpty(page);
    });

    test("(c) a word in one name and another project's text: names, then text", async ({ page }) => {
      await search(page, "harbour");
      await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
      await settled(page);
      const names = page.getByRole("heading", { name: "Project names" });
      const text = page.getByRole("heading", { name: "In the text" });
      await expect(names).toHaveCount(1);
      await expect(text).toHaveCount(1);
      expect((await names.boundingBox())!.y).toBeLessThan((await text.boundingBox())!.y);
      await expect(page.locator(".outline .project-row")).toHaveCount(1);
      await expect(page.getByText(EMPTY)).toHaveCount(0);
    });

    test("(d) a word nowhere: one message, and it never shows while the search runs", async ({ page }) => {
      await page.evaluate(() => {
        const w = window as unknown as { __early: number };
        w.__early = 0;
        const started = performance.now();
        const tick = () => {
          if (document.body.innerText.includes("No matches in project names or text.") && performance.now() - started < 120)
            w.__early++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await search(page, "zzzzz");
      await expect(page.getByText(EMPTY)).toHaveCount(1);
      await noOtherEmpty(page);
      expect(await page.evaluate(() => (window as unknown as { __early: number }).__early)).toBe(0);
      await expect(page.locator(".outline .project-row")).toHaveCount(0);
    });

    test("(e) clearing the field brings every row back, no message", async ({ page }) => {
      await search(page, "zzzzz");
      await expect(page.getByText(EMPTY)).toHaveCount(1);
      await search(page, "");
      await expect(page.locator(".outline .project-row")).toHaveCount(3);
      await expect(page.getByText(EMPTY)).toHaveCount(0);
      await search(page, "lantern");
      await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
      await search(page, "");
      await expect(page.locator(".outline .project-row")).toHaveCount(3);
      await expect(page.getByRole("region", { name: "In the text" })).toHaveCount(0);
      await search(page, "lantern");
      await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
      await expect(page.locator(".outline .project-row")).toHaveCount(0);
    });
  });
}

// SHOTS: four searches, two sizes, light and dark, Plain and Color. Prints what is first under the toolbar
// and how many empty messages show.
test("pictures: four searches at 2560 and 1240, Plain and Color, light and dark", async ({ page }, testInfo) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1240, height: 840 });
  await seed(page);
  const log: string[] = [];
  for (const palette of ["Plain", "Color"] as const) {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
      await page.setViewportSize(size);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const [kind, word] of [["body-only", "lantern"], ["name-only", "notes"], ["both", "harbour"], ["nowhere", "zzzzz"]] as const) {
          await search(page, word);
          await settled(page);
          const info = await page.evaluate(() => {
            const toolbar = document.querySelector(".library-toolbar")!.getBoundingClientRect();
            const heads = [...document.querySelectorAll(".library h2, .library .outline-heading, .library-empty")]
              .filter((e) => (e as HTMLElement).offsetParent !== null)
              .map((e) => ({ t: e.textContent?.trim().slice(0, 30), top: Math.round(e.getBoundingClientRect().top - toolbar.bottom) }))
              .sort((a, b) => a.top - b.top);
            const msgs = [...document.querySelectorAll(".library-empty")].filter((e) => (e as HTMLElement).offsetParent !== null).length;
            return { first: heads[0], msgs };
          });
          log.push(`${palette} ${size.width} ${scheme} ${kind}: first=${JSON.stringify(info.first)} emptyMessages=${info.msgs}`);
          await page.screenshot({ path: testInfo.outputPath(`${palette.toLowerCase()}-${size.width}-${scheme}-${kind}.png`) });
        }
      }
    }
  }
  console.log("SHOTS-LOG\n" + log.join("\n"));
});
