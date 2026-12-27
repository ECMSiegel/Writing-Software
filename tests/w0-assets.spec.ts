import { test, expect, type Page } from "@playwright/test";
import { insertAction } from "./helpers/toolbarMenus";
import { create, createHere } from "./pages-helpers";

// W0-8: the picture resolver and its caches in src/app/useProjectAssets.ts.
// A picture put into one project must still load after another project has been open and the
// first is opened again, and the blob address handed out in the first visit must be revoked once
// the project changes (the resolver effect's cleanup), while the new visit gets a fresh one.

test.use({ viewport: { width: 1280, height: 800 } });

/** Inserts a PNG (base64 `bytes`) through the Insert menu and gives it its alternative text. */
async function insertPicture(page: Page, bytes: string, name: string, alt: string) {
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: Buffer.from(bytes, "base64") });
  const field = page.getByRole("textbox", { name: "Image alternative text" });
  await field.fill(alt);
  await field.press("Enter");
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
  await create(page, "Assets A");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("Before the picture.");

  const imageBytes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await insertPicture(page, imageBytes, "assets-a.png", "Picture in A");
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
  await createHere(page, "Assets B");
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

  // A picture inserted into A after the round trip still works (the insert path and its cache). The return gives back the
  // selection as it was left, on the first picture, which an insert would replace: put the caret in the text first.
  await editor.getByText("Before the picture.").click();
  await page.keyboard.press("End");
  await insertPicture(page, imageBytes, "assets-a2.png", "Second picture in A");
  await expect(editor.locator("figure.doc-image")).toHaveCount(2);
  for (const img of await editor.locator("figure.doc-image img").all()) {
    await expect(img).toHaveAttribute("src", /^blob:/);
    await expect(img).toHaveJSProperty("naturalWidth", 1);
  }
});
