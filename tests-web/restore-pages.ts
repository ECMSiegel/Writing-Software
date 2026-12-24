import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { openDoor } from "./door";

// O16's steps for its spec and its look surface: a project in the browser, its backup folder on disk as the Mac
// writes one, and the restore dialog.

export const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export type Backup = { folder: string; id: string; picture: string; pdfs: string[]; page: string };

export const dialog = (page: Page) => page.getByRole("dialog", { name: "Restore from a backup folder" });
export const choose = (page: Page) => dialog(page).getByRole("button", { name: "Choose..." });
export const row = (page: Page, title: string) => page.locator("[data-key]", { hasText: title }).first();

/**
 * Makes "Tides" in this browser, with a picture, a saved page and two PDFs, writes its backup folder under `dir`
 * and leaves the page on Projects.
 */
export async function tidesWithBackup(page: Page, dir: string): Promise<Backup> {
  await openDoor(page);
  // A browser that already holds a project would open with "What's new" over the page.
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  const made = await page.evaluate(async (png) => {
    const { webHome, newProject, createPendingAsset, createPendingPageCopy, createPendingPdf } = window.door;
    const bytes = (text: string) => new TextEncoder().encode(text);
    const picture = await createPendingAsset(Uint8Array.from(atob(png), (c) => c.charCodeAt(0)));
    const copy = await createPendingPageCopy("<main>Saved page</main>");
    const one = await createPendingPdf(bytes("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF"));
    const two = await createPendingPdf(bytes("%PDF-1.4\n2 0 obj <<>> endobj\n%%EOF"));
    const project = newProject("Tides");
    project.entries[0].text = "Keep this.";
    project.entries[0].content = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this." }] },
        { type: "image", attrs: { assetId: picture.id, alt: "Map" } },
      ],
    };
    project.research!.sources.push(
      { id: "s-pdf", kind: "book", title: "With a PDF", authors: [], pdf: { assetId: one.id, name: "a.pdf", byteLength: one.bytes.length } },
      { id: "s-page", kind: "website", title: "With a page", authors: [], url: "https://example.org/", snapshot: { assetId: copy.id, fetchedAt: "2026-01-02T03:04:05.000Z" } },
    );
    project.research!.pdfs = [{ id: "r1", name: "second.pdf", assetId: two.id, byteLength: two.bytes.length }];
    await webHome.createProject(project, [picture, copy, one, two]);
    const files = [[picture, "png"], [copy, "html"], [one, "pdf"], [two, "pdf"]] as const;
    return {
      id: project.id,
      json: JSON.stringify(project, null, 2),
      picture: picture.id,
      page: copy.id,
      pdfs: [one.id, two.id],
      files: files.map(([file, kind]) => ({ name: `${file.id}.${kind}`, data: btoa(String.fromCharCode(...file.bytes)) })),
    };
  }, PNG);
  const folder = path.join(dir, "2026-01-02 0304");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(path.join(folder, "attachments"), { recursive: true });
  writeFileSync(path.join(folder, "project.json"), made.json);
  writeFileSync(path.join(folder, ".personal-word-backup.json"), JSON.stringify({ projectId: made.id, madeAt: "2026-01-02T03:04:05Z" }));
  for (const file of made.files) writeFileSync(path.join(folder, "attachments", file.name), Buffer.from(file.data, "base64"));
  await page.goto("/");
  await expect(row(page, "Tides")).toBeVisible();
  return { folder, id: made.id, picture: made.picture, page: made.page, pdfs: made.pdfs };
}

/** "Restore from a backup..." from the command palette. */
export async function openRestore(page: Page): Promise<void> {
  await page.keyboard.press("Meta+Shift+p");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.type("Restore from a backup");
  await page.keyboard.press("Enter");
  await expect(choose(page)).toBeVisible();
}

export async function pick(page: Page, folder: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await choose(page).click();
  await (await chooser).setFiles(folder);
}
