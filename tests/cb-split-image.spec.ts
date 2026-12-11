import { test, expect, type Page } from "@playwright/test";

// CB-2 (T650): closing one split pane must leave the other pane's pictures showing. CB-1 removed
// the per-pane clean-up that cleared the shared picture resolver; this guards both panes.

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function toolbarButton(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await expect(button).toBeVisible();
  return button;
}

/** A small PNG of one colour, drawn in the page, so each picture has its own bytes and asset id. */
async function png(page: Page, colour: string, width: number, height: number, type = "image/png") {
  const b64 = await page.evaluate(
    ({ colour, width, height, type }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, width, height);
      return canvas.toDataURL(type).split(",")[1];
    },
    { colour, width, height, type },
  );
  return Buffer.from(b64, "base64");
}

async function insertImage(page: Page, name: string, bytes: Buffer, alt: string) {
  const chooser = page.waitForEvent("filechooser");
  await (await toolbarButton(page, "Insert image")).click();
  const mimeType = name.endsWith(".jpg") ? "image/jpeg" : "image/png";
  await (await chooser).setFiles({ name, mimeType, buffer: bytes });
  const altBox = page.getByRole("textbox", { name: "Image alternative text" });
  await altBox.fill(alt);
  await altBox.press("Enter");
}

/** One line per picture on screen: "ok" only when its img is shown, finished loading and has pixels. */
async function pictureStates(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll("figure.doc-image")).map((figure) => {
      const img = figure.querySelector("img");
      const where = figure.closest(".read-prose") ? "read" : "editor";
      const label = `${where} ${figure.getAttribute("data-asset-id")?.slice(0, 8)}`;
      if (!img || img.hidden) return `${label}: stand-in, no picture`;
      if (!img.getAttribute("src")) return `${label}: no src`;
      if (!img.complete) return `${label}: still loading`;
      if (img.naturalWidth === 0) return `${label}: empty frame (src did not load)`;
      return `${label}: ok`;
    }),
  );
}

/** After `move`, `count` pictures are on screen and every one of them has painted. */
async function allPainted(page: Page, move: string, count: number | null) {
  if (count !== null)
    await expect
      .soft(page.locator("figure.doc-image"), `after "${move}": pictures on screen`)
      .toHaveCount(count);
  await expect
    .soft
    .poll(async () => (await pictureStates(page)).filter((s) => !s.endsWith(": ok")), {
      message: `after "${move}": every picture painted`,
      timeout: 15000,
    })
    .toEqual([]);
  // A failure names its move; the run keeps going so the notes can list every move that failed.
  return pictureStates(page);
}

for (const side of ["left", "right"] as const) {
  test(`closing the ${side} split pane leaves the other pane's picture showing`, async ({ page }) => {
    await createProject(page, `Split ${side}`);
    await addSection(page, "One");
    await addSection(page, "Two");
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await row(page, "One").click();
    await editor.click();
    await page.keyboard.type("Words one.");
    await insertImage(page, "red.png", await png(page, "#c00", 40, 30), "Red picture");
    await expect(page.locator("figure.doc-image")).toHaveCount(1);
    await row(page, "Two").click();
    await editor.click();
    await page.keyboard.type("Words two.");
    await insertImage(page, "blue.jpg", await png(page, "#00c", 50, 20, "image/jpeg"), "Blue picture");
    await expect(page.locator("figure.doc-image")).toHaveCount(1);
    await expect(page.locator(".save-status")).toHaveText("Saved");

    await row(page, "One").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await allPainted(page, "both panes open", 2);

    await page.getByRole("button", { name: `Close ${side} pane` }).click();
    await expect(page.locator(".split-pane")).toHaveCount(1);
    await allPainted(page, `close the ${side} pane`, 1);
    expect(await page.locator("figure.doc-image img").getAttribute("src")).toBeTruthy();
  });
}
