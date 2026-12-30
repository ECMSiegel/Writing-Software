import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";

test("an open source reads Details with More details at its end, Citation, Used in", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "W9 research zones");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>(".research-aside")!;
    aside.style.width = "420px";
    aside.style.flexBasis = "420px";
  });

  // (g) the lookup line, visible with no source open.
  await expect(page.getByText("needs an internet connection")).toBeVisible();

  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByRole("button", { name: "Source type", exact: true }).click();
  await page.getByRole("option", { name: "Journal article", exact: true }).click();
  await page.getByLabel("Authors", { exact: true }).fill("Ada One\nBea Two\nCy Three\nDi Four");
  await page.getByLabel("Title", { exact: true }).fill("A Study of Zones");
  await page.getByLabel("Journal", { exact: true }).fill("Journal of Layout");
  await page.getByLabel("Year", { exact: true }).fill("2024");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveText("1");

  const panel = page.locator(".research-panel");
  // (a) three headings, in order.
  const heads = await panel.locator(".source-body h4.research-subhead, .source-body h3").allTextContents();
  const picked = heads.filter((t) => ["Details", "Citation", "Used in"].includes(t));
  expect(picked).toEqual(["Details", "Citation", "Used in"]);
  for (const name of ["Details", "Citation", "Used in"]) {
    await expect(panel.getByRole("heading", { name, exact: true })).toHaveCount(1);
  }

  // (b) Cite here stays near the top of the open source; 820 px at a 420 px panel (More details' own line is above it since 2026-12-29) fits today's rows and fails on
  // further growth.
  const titleTop = (await page.locator(".source-title").first().boundingBox())!.y;
  const citeTop = (await page.getByRole("button", { name: "Cite here", exact: true }).boundingBox())!.y;
  expect(citeTop - titleTop).toBeLessThan(820);

  // (c) More details is collapsed and holds the rest.
  const more = panel.locator('[data-fold="details"] details.source-more');
  await expect(more.locator("summary")).toHaveText("More details");
  await expect(more).not.toHaveAttribute("open", "");
  for (const label of ["Short title", "Edition", "DOI", "URL", "Manual full note", "Manual short note", "Manual bibliography entry"]) {
    await expect(more.getByLabel(label, { exact: true })).toBeHidden();
  }
  await expect(more.locator(".source-pdf-field")).toBeHidden();
  await more.locator("summary").click();
  for (const label of ["Short title", "Edition", "DOI", "URL", "Manual full note", "Manual short note", "Manual bibliography entry"]) {
    await expect(more.getByLabel(label, { exact: true })).toBeVisible();
  }
  await expect(more.locator(".source-pdf-field")).toBeVisible();

  // (d) the override sentence appears once.
  await expect(page.getByText("When supplied, this exact text overrides automatic formatting.")).toHaveCount(1);

  // (e) Authors label sits above its first input.
  const geo = await page.evaluate(() => {
    const label = document.querySelector<HTMLElement>('.research-panel label[for$="-authors"]')!.getBoundingClientRect();
    const input = document.querySelector<HTMLElement>('.research-panel [id$="-authors"]')!.getBoundingClientRect();
    return { labelBottom: label.bottom, inputTop: input.top };
  });
  expect(geo.labelBottom).toBeLessThanOrEqual(geo.inputTop);

  // (f) the repeat-citation boxes stand in Citation style, below the list.
  const listBox = (await panel.locator(".source-list").boundingBox())!;
  expect((await panel.locator(".citation-rules").boundingBox())!.y).toBeGreaterThanOrEqual(listBox.y + listBox.height - 1);
  await expect(page.getByLabel("Use repeat citation rules", { exact: true })).toBeVisible();

  // Used in: count line.
  await expect(panel.locator(".used-in")).toContainText("1 footnote, 0 quotes");

  // The required-details sentence is gone when core fields are present, back when one is missing.
  await expect(panel.getByText("Review required details")).toHaveCount(0);
  await page.getByLabel("Title", { exact: true }).fill("");
  await expect(panel.getByText("Review required details: title.")).toBeVisible();
});

test("Details folds, is remembered, and a source just added shows it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await create(page, "Folding details");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("First source");
  const details = page.locator("#details-heading");
  await details.click();
  await expect(page.getByLabel("Title", { exact: true })).toBeHidden();
  await expect(page.getByRole("button", { name: "Cite here", exact: true })).toBeVisible();
  const row = page.locator(".source-toggle.row").filter({ hasText: "First source" });
  await row.click();
  await row.click();
  await expect(details).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
});
