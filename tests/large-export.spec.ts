import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { png } from "./helpers/png";

// WebKit, which the Mac app and Safari run on, refuses to read more than 100 MiB in one go from a file still in memory.

const PICTURES = 9;

test("a project with more than 100 MiB of pictures exports to PDF and Word, and shows its PDF", async ({ page }, info) => {
  test.setTimeout(240_000);
  const assets = Array.from({ length: PICTURES }, () => {
    // Noise, so that packing saves nothing.
    const noise = randomBytes(2048 * 2048 * 3);
    let at = 0;
    const bytes = png(2048, 2048, () => [...noise.subarray(at, (at += 3))]);
    return {
      id: createHash("sha256").update(bytes).digest("hex"),
      meta: { mime: "image/png", width: 2048, height: 2048, byteLength: bytes.length },
      data: bytes.toString("base64"),
    };
  });
  const now = new Date().toISOString();
  const content = {
    type: "doc",
    content: assets.map(({ id }) => ({ type: "image", attrs: { assetId: id, alt: "noise", title: null, width: 400, height: 400 } })),
  };
  const section = randomUUID();
  const project = {
    id: randomUUID(), title: "Pictures", createdAt: now, updatedAt: now, revision: 1, order: [section],
    entries: [{ id: section, kind: "section", title: "Pictures", text: "", updatedAt: now, content }],
  };
  const file = info.outputPath("project.json");
  writeFileSync(file, JSON.stringify({ format: "personal-word", version: 2, project, assets }));

  await page.goto("/");
  await page.locator("#import-project-json").setInputFiles(file);
  await expect(page.locator("figure.doc-image")).toHaveCount(PICTURES, { timeout: 30_000 });

  const box = page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
  const exported = async (name: string) => {
    await box.click();
    const download = page.waitForEvent("download", { timeout: 90_000 });
    download.catch(() => {});
    await page.getByRole("menuitem", { name, exact: true }).click();
    const refused = page.locator(".error-banner");
    const done = await Promise.race([download, refused.waitFor({ timeout: 90_000 }).then(() => refused.innerText())]);
    expect(typeof done === "string" ? done : "a file").toBe("a file");
    return readFileSync((await (await download).path())!);
  };

  const pdf = await exported("PDF");
  expect(pdf.length).toBeGreaterThan(100 * 1024 * 1024);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdf.subarray(-6).toString()).toContain("%%EOF");

  const word = await JSZip.loadAsync(await exported("Word (.docx)"), { checkCRC32: true });
  expect(word.file(/^word\/media\//)).toHaveLength(PICTURES);

  await box.click();
  await page.getByRole("menuitem", { name: "Preview PDF" }).click();
  await expect(page.locator(".dialog-preview canvas").first()).toBeVisible({ timeout: 90_000 });
});
