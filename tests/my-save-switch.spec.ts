import { expect, test, type Page } from "@playwright/test";

// MY21f: an edit that lands while the next project is being opened is saved to its own project.
const editor = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor", exact: true });
const saved = (page: Page) =>
  expect(page.getByText("Saved", { exact: true })).toBeVisible();

async function newProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor(page)).toBeVisible();
}
async function typeAtEnd(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text, { delay: 0 });
}
const store = (page: Page) =>
  page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      out[p.title] = JSON.stringify(p.entries[0].content);
    }
    return out;
  });

test("an edit landing while the next project opens reaches its own project, with no journal recovery", async ({ page }) => {
  await newProject(page, "Alpha");
  await typeAtEnd(page, "base");
  await saved(page);
  await newProject(page, "Beta");
  await typeAtEnd(page, "beta text");
  await saved(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page
    .locator(".project-row")
    .filter({ has: page.getByRole("button", { name: "Alpha", exact: true }) })
    .locator("button")
    .first()
    .click();
  await expect(editor(page)).toBeVisible();
  // While Beta's copy is read (after the switch's flush), one more edit lands in Alpha.
  await page.evaluate(() => {
    let betaKey = "";
    for (const key of Object.keys(localStorage))
      if (
        key.startsWith("folio.preview.project.") &&
        JSON.parse(localStorage.getItem(key)!).title === "Beta"
      )
        betaKey = key;
    const ed = (document.querySelector('[aria-label="Writing editor"]') as any).editor;
    const original = Storage.prototype.getItem;
    let fired = false;
    Storage.prototype.getItem = function (key: string) {
      if (key === betaKey && !fired) {
        fired = true;
        ed.commands.insertContentAt(ed.state.doc.content.size - 1, "LATE");
      }
      return original.call(this, key);
    };
  });
  await page
    .locator(".project-tab")
    .filter({ hasText: /^Beta$/ })
    .locator("button")
    .first()
    .click();
  await typeAtEnd(page, "X");
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.getByRole("button", { name: "Projects", exact: true })).toBeVisible();
  const disk = await store(page);
  expect(disk["Alpha"]).toContain("LATE");
  expect(disk["Beta"]).toContain("beta textX");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page
    .locator(".project-row")
    .filter({ has: page.getByRole("button", { name: "Alpha", exact: true }) })
    .locator("button")
    .first()
    .click();
  await expect(editor(page)).toContainText("LATE");
  await expect(page.getByText(/Recovered pending edits/)).toHaveCount(0);
});
