import { expect, type Page } from "@playwright/test";
import { insertAction } from "./toolbarMenus";

// Pictures put into sections, and the check that each one on screen has really painted: the steps of the CB-1 and CB-2
// specs.

/** A small PNG of one colour, drawn in the page, so each picture has its own bytes and asset id. */
export async function png(page: Page, colour: string, width: number, height: number, type = "image/png") {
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

export async function insertImage(page: Page, name: string, bytes: Buffer, alt: string) {
  const chooser = page.waitForEvent("filechooser");
  await insertAction(page, "Insert image");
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
      const label = `editor ${figure.getAttribute("data-asset-id")?.slice(0, 8)}`;
      if (!img || img.hidden) return `${label}: stand-in, no picture`;
      if (!img.getAttribute("src")) return `${label}: no src`;
      if (!img.complete) return `${label}: still loading`;
      if (img.naturalWidth === 0) return `${label}: empty frame (src did not load)`;
      return `${label}: ok`;
    }),
  );
}

/** After `move`, `count` pictures are on screen and every one of them has painted. */
export async function allPainted(page: Page, move: string, count: number | null) {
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
}
