import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { textPdf } from "../src/research/pdf/testPdfs";
import { create } from "./pages-helpers";

// O8: outside the web version a project is read piece by piece (the project, each version, each file).
// The same file must come out: a named version and an attached PDF travel in it.

test("a complete project file carries a named version and an attached PDF", async ({ page }) => {
  const pdf = Buffer.from(await textPdf([["A page of the source."]]));
  await create(page, "Carried");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Words as they were.");
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("First draft");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Snapshot name")).toHaveCount(0);
  await editor.fill("Words as they are now.");

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "paper.pdf", mimeType: "application/pdf", buffer: pdf,
  });
  await source.locator("details.source-more").evaluate((el) => void ((el as HTMLDetailsElement).open = true));
  await expect(source.getByText("paper.pdf", { exact: true })).toBeVisible();

  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  const download = await downloaded;
  await expect(page.locator(".notice")).toContainText("A copy was handed to your browser.");

  const zip = await JSZip.loadAsync(readFileSync((await download.path())!));
  const text = (name: string) => zip.file(name)!.async("string");
  const manifest = JSON.parse(await text("manifest.json"));
  expect(manifest.versions.map((v: { name: string }) => v.name)).toContain("First draft");
  expect(manifest.missing).toEqual([]);
  expect(manifest.files).toHaveLength(1);
  expect(await zip.file(manifest.files[0].path)!.async("nodebuffer")).toEqual(pdf);
  expect(await text("manuscript.txt")).toContain("Words as they are now.");
  const at = manifest.versions.findIndex((v: { name: string }) => v.name === "First draft");
  expect(await text(manifest.versions[at].path)).toContain("Words as they were.");
});
