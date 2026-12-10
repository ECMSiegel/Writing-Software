import { test, expect, type Page } from "@playwright/test";

// W0-8: the picture resolver and its caches in src/App.tsx (later src/app/useProjectAssets.ts).
// A picture put into one project must still load after another project has been open and the
// first is opened again, and the blob address handed out in the first visit must be revoked once
// the project changes (the resolver effect's cleanup), while the new visit gets a fresh one.

test.use({ viewport: { width: 1280, height: 800 } });

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function toolbarButton(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) {
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  }
  await expect(button).toBeVisible();
  return button;
}

// True when the blob address can still be read, false when the browser refuses it.
const readable = (page: Page, src: string) =>
  page.evaluate(
    (url) =>
      fetch(url).then(
        () => true,
        () => false,
      ),
    src,
  );

test("a stored picture loads again after another project was open, and blob addresses are revoked when the project changes", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await createProject(page, "Assets A");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Before the picture.");

  const chooser = page.waitForEvent("filechooser");
  await (await toolbarButton(page, "Insert image")).click();
  const imageBytes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await (await chooser).setFiles({
    name: "assets-a.png",
    mimeType: "image/png",
    buffer: Buffer.from(imageBytes, "base64"),
  });
  const alt = page.getByRole("textbox", { name: "Image alternative text" });
  await alt.fill("Picture in A");
  await alt.press("Enter");
  const figure = editor.locator("figure.doc-image");
  await expect(figure.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(figure.locator("img")).toHaveJSProperty("naturalWidth", 1);
  const assetId = await figure.getAttribute("data-asset-id");
  const firstSrc = (await figure.locator("img").getAttribute("src"))!;
  await expect(page.locator(".save-status")).toHaveText("Saved");
  expect(await readable(page, firstSrc)).toBe(true);

  // Leave A, make and open a second project.
  const tabs = page.getByRole("navigation", { name: "Open projects" });
  await tabs.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await createProject(page, "Assets B");
  await expect(editor).toBeVisible();
  await expect(editor.locator("figure.doc-image")).toHaveCount(0);

  // The address from the first visit is revoked once the project changed.
  expect(await readable(page, firstSrc)).toBe(false);

  // Back to A: the same picture loads from a fresh address.
  await tabs.getByRole("button", { name: "Assets A", exact: true }).click();
  const again = editor.locator("figure.doc-image");
  await expect(again).toHaveAttribute("data-asset-id", assetId!);
  await expect(again.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(again.locator("img")).toHaveJSProperty("naturalWidth", 1);
  const secondSrc = (await again.locator("img").getAttribute("src"))!;
  expect(secondSrc).not.toBe(firstSrc);
  expect(await readable(page, secondSrc)).toBe(true);

  // A picture inserted into A after the round trip still works (the insert path and its cache).
  const chooser2 = page.waitForEvent("filechooser");
  await (await toolbarButton(page, "Insert image")).click();
  await (await chooser2).setFiles({
    name: "assets-a2.png",
    mimeType: "image/png",
    buffer: Buffer.from(imageBytes, "base64"),
  });
  const alt2 = page.getByRole("textbox", { name: "Image alternative text" });
  await alt2.fill("Second picture in A");
  await alt2.press("Enter");
  await expect(editor.locator("figure.doc-image")).toHaveCount(2);
  for (const img of await editor.locator("figure.doc-image img").all()) {
    await expect(img).toHaveAttribute("src", /^blob:/);
    await expect(img).toHaveJSProperty("naturalWidth", 1);
  }

  // The Read view asks the App for its pictures directly (no editor cache in between), so those
  // addresses are only ever revoked by the resolver effect when the open project changes.
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const readImages = page.locator(".read-prose figure.doc-image img");
  await expect(readImages.first()).toHaveAttribute("src", /^blob:/);
  await expect(readImages.first()).toHaveJSProperty("naturalWidth", 1);
  const readSrc = (await readImages.first().getAttribute("src"))!;
  expect(await readable(page, readSrc)).toBe(true);
  await tabs.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  expect(await readable(page, readSrc)).toBe(false);
});
