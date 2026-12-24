import { expect, type BrowserContext, type Page, test } from "@playwright/test";

// HOLD: what is typed into a box, or being stored, is not lost when the page is handed to another tab. "Update now"
// goes the same way (src/web/handoff.ts, handOver). Set PW_BROWSER=webkit for the same cases in WebKit.

const UNSAVED = "Something typed is not saved yet. Go to the tab where it was typed, save or close what is open there, then try again.";

const main = (page: Page) => page.locator("main.library");
const isProjects = (page: Page) => expect(main(page)).toHaveAttribute("aria-label", "Projects");
const editor = (page: Page) => page.getByRole("textbox", { name: /^Writing editor/ }).first();
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** A tab with a new project open in it, "alpha" saved and selected. */
async function first(page: Page) {
  await page.goto("/");
  await button(page, "Start new project").click();
  await button(page, "Blank").click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type("alpha");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await editor(page).evaluate((el) => getSelection()!.selectAllChildren(el.querySelector("p")!));
}
/** Another tab of the same browser, which has asked for the writing. */
async function asked(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/");
  await button(page, "Use it here").click();
  return page;
}
/** The dialog that keeps what is typed until its own button. */
async function newSection(page: Page) {
  await page.locator('.sidebar-group[data-group="manuscript"] .group-heading').hover();
  await button(page, "New section").click();
  return page.getByLabel("Title", { exact: true });
}
async function open(page: Page) {
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(editor(page)).toBeVisible();
}

test("words typed in a dialog stop the hand-over; once the dialog is closed it goes", async ({ page, context }) => {
  await first(page);
  const title = await newSection(page);
  await title.fill("half a title");
  const other = await asked(context);
  await expect(other.getByText(UNSAVED)).toBeVisible();
  await expect(title).toHaveValue("half a title");
  await button(page, "Cancel").click();
  await button(other, "Use it here").click();
  await isProjects(other);
});

test("a dialog nobody typed in does not stop it, nor does what was typed to search the settings", async ({ page, context }) => {
  await first(page);
  await expect(await newSection(page)).toBeFocused();
  await isProjects(await asked(context));
  const next = await context.newPage();
  await next.goto("/");
  const holder = context.pages()[1]!;
  await open(holder);
  await button(holder, "Settings").click();
  await holder.getByRole("searchbox", { name: "Search settings" }).fill("font");
  await button(next, "Use it here").click();
  await isProjects(next);
});

const PICTURE = {
  name: "dot.png",
  mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
};
const choose = (page: Page) => page.locator('input[type="file"][accept="image/png,image/jpeg"]').setInputFiles(PICTURE);

test("words typed about a picture stop it until they are cancelled", async ({ page, context }) => {
  await first(page);
  await choose(page);
  await page.getByRole("textbox", { name: "Image alternative text" }).fill("A grey");
  const other = await asked(context);
  await expect(other.getByText(UNSAVED)).toBeVisible();
  await button(page, "Cancel").click();
  await button(other, "Use it here").click();
  await isProjects(other);
});

for (const way of ["Cancel", "Undo"])
  test(`words typed into a saved comment opened for Edit stop it, until ${way === "Undo" ? "the comment itself is undone" : "they are cancelled"}`, async ({ page, context }) => {
    await first(page);
    await button(page, "Comment on selection").click();
    await page.getByRole("textbox", { name: "Comment", exact: true }).fill("first remark");
    await page.keyboard.press("Enter");
    const card = page.getByRole("article", { name: "Comment on “alpha”" });
    await card.click();
    await card.getByRole("button", { name: "Edit", exact: true }).click();
    await card.getByRole("textbox", { name: "Comment" }).fill("first remark, and more");
    const other = await asked(context);
    await expect(other.getByText("A comment typed in “Tides” is not saved yet. Go to the tab where it was typed, turn on Comments in that project, save or cancel the comment, then try again.")).toBeVisible();
    await (way === "Undo" ? page.getByRole("toolbar", { name: "Formatting" }) : card).getByRole("button", { name: way, exact: true }).click();
    if (way === "Undo") await expect(card).toHaveCount(0);
    await button(other, "Use it here").click();
    await isProjects(other);
  });

/** Closes the tab as the writer does, and answers what the browser asks first: null when it just closes. */
async function closing(page: Page): Promise<string | null> {
  const asks = page.waitForEvent("dialog").then(async (dialog) => {
    const type = dialog.type();
    await dialog.dismiss(); // stay
    return type;
  }, () => null);
  const closes = page.waitForEvent("close").then(() => null, () => null);
  await page.close({ runBeforeUnload: true });
  return Promise.race([asks, closes]);
}

test("closing the tab asks first while a new comment is typed and not saved, from another project too; not once it is cancelled", async ({ page }) => {
  await first(page);
  await button(page, "Comment on selection").click();
  const box = page.getByRole("textbox", { name: "Comment", exact: true });
  await box.fill("keep me");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  expect(await closing(page)).toBe("beforeunload");
  await expect(box).toHaveValue("keep me");
  await button(page, "Projects").first().click();
  await isProjects(page);
  expect(await closing(page)).toBe("beforeunload");
  await open(page);
  await box.press("Escape");
  await expect(box).toHaveCount(0);
  expect(await closing(page)).toBeNull();
});

test("closing the tab asks first while a saved comment is being edited", async ({ page }) => {
  await first(page);
  await button(page, "Comment on selection").click();
  await page.getByRole("textbox", { name: "Comment", exact: true }).fill("first remark");
  await page.keyboard.press("Enter");
  const card = page.getByRole("article", { name: "Comment on “alpha”" });
  await card.click();
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  await card.getByRole("textbox", { name: "Comment" }).fill("first remark, and more");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  expect(await closing(page)).toBe("beforeunload");
  await card.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await closing(page)).toBeNull();
});

test("a picture still being stored is waited for, and is in the text the other tab opens", async ({ page, context }) => {
  await first(page);
  await page.keyboard.press("ArrowRight");
  // The file is read only when the test says so.
  await page.evaluate(() => {
    const real = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      return new Promise((resolve) => ((window as unknown as { letGo(): void }).letGo = () => resolve(real.call(this))));
    };
  });
  await choose(page);
  const alt = page.getByRole("textbox", { name: "Image alternative text" });
  await alt.fill("A grey dot");
  await alt.press("Enter");
  const other = await asked(context);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as { letGo?(): void }).letGo?.());
  await isProjects(other);
  await open(other);
  await expect(editor(other).locator('img[alt="A grey dot"]')).toBeVisible();
});
