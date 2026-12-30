import { expect, test, type Locator } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { showTuckedSidebar } from "./helpers/settings";
import { create } from "./pages-helpers";

// PIXW: what the reference pictures of 0.8.0 showed -- plain words on "Needs attention", counts of one, the Capture
// quote window drawn like the other windows, and a Settings button that needs a project.
// Browser preview storage only.

/** The words of an element that are drawn on more than one line. */
const cutWords = (at: Locator) =>
  at.evaluate((element) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const whole = element.textContent!;
    const nodes: { node: Node; from: number }[] = [];
    for (let node = walker.nextNode(), from = 0; node; node = walker.nextNode()) {
      nodes.push({ node, from });
      from += node.textContent!.length;
    }
    const point = (at: number) => {
      const found = [...nodes].reverse().find((n) => n.from <= at)!;
      return [found.node, at - found.from] as const;
    };
    const cut: string[] = [];
    for (const word of whole.matchAll(/[^\s-]+/g)) {
      const range = document.createRange();
      range.setStart(...point(word.index));
      range.setEnd(...point(word.index + word[0].length));
      if (new Set([...range.getClientRects()].filter((r) => r.width).map((r) => Math.round(r.top))).size > 1) cut.push(word[0]);
    }
    return cut;
  });

test("Needs attention speaks in plain words and cuts none of them", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Tides of the long harbour and every boat that was ever tied up there");
  const id = (await page.evaluate(() => localStorage.getItem("folio.lastProject")))!;
  await page.evaluate((id) => {
    localStorage.setItem("folio.recovery." + id, "{not json");
    localStorage.setItem("folio.recovery.corrupt-key", "{not json");
    localStorage.removeItem("personal-word.restoreTabs");
  }, id);
  await page.reload();
  const rows = page.getByRole("region", { name: "Needs attention" }).locator("small");
  await expect(rows).toHaveCount(2);
  for (const width of [1240, 560]) {
    await page.setViewportSize({ width, height: 840 });
    for (const row of await rows.all()) expect.soft(await cutWords(row), `words cut at ${width}`).toEqual([]);
  }
  await page.setViewportSize({ width: 1240, height: 840 });
  const said = "This journal cannot be read. Export keeps a copy of it.";
  await expect.soft(rows.filter({ hasText: "Tides" })).toHaveText(
    `“Tides of the long harbour and every boat that was ever tied up there” -- ${said}`,
  );
  await expect.soft(rows.filter({ hasNotText: "Tides" })).toHaveText(said);
});

/** How the X, Cancel and the main button of a window are drawn, and where the X stands in it. */
const dress = (window: Locator) =>
  window.evaluate((box) => {
    const at = (el: Element) => {
      const s = getComputedStyle(el);
      return { color: s.color, background: s.backgroundColor, padding: s.padding, size: s.fontSize };
    };
    const x = box.querySelector(".dialog-close")!;
    const outer = box.getBoundingClientRect();
    const rect = x.getBoundingClientRect();
    return {
      x: { ...at(x), right: Math.round(outer.right - rect.right), top: Math.round(rect.top - outer.top) },
      cancel: at([...box.querySelectorAll(".dialog-actions button")].find((b) => b.textContent === "Cancel")!),
      primary: at(box.querySelector(".dialog-actions button.primary")!),
    };
  });

test("Capture quote is drawn like every other window", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Quotes");
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByLabel("Zotero CSL JSON file").setInputFiles({
    name: "sources.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([{ type: "book", title: "Lamps and Ledgers", author: [{ literal: "Halloway" }] }])),
  });
  const other = page.getByRole("dialog", { name: "Import Zotero sources" });
  await expect(other).toBeVisible();
  await page.mouse.move(0, 0);
  const usual = await dress(other);
  await other.getByRole("button", { name: "Add sources", exact: true }).click();

  await page.getByRole("button", { name: "Capture quote" }).click();
  const window = page.getByRole("dialog", { name: "Capture quote" });
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await window.getByRole("button", { name: "Source", exact: true }).click();
  await page.getByRole("option", { name: /Lamps and Ledgers/ }).click();
  await window.getByLabel("Quotation").fill("The lamps were lit.");
  await page.mouse.move(0, 0);
  expect.soft(await dress(window)).toEqual(usual);
  await window.getByRole("button", { name: "Save to source", exact: true }).click();
  await expect(window).toHaveCount(0);
});

test("a fragment used once, and of one word, says so", async ({ page }) => {
  await create(page, "One fragment");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Harbour");
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await expect(editor).not.toContainText("Harbour");
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  const library = page.locator(".fragment-library");
  await library.getByRole("button", { name: "Harbour", exact: true }).click();
  await expect(library.locator(".fragment-meta")).toHaveText("One fragment -- Not yet placed -- 1 word");
  await library.getByRole("button", { name: "Insert Harbour at cursor" }).click();
  await expect(library.locator(".fragment-meta")).toHaveText("One fragment -- Used 1 time -- 1 word");
});

test("one existing source to update, and one PDF to search", async ({ page }) => {
  await create(page, "One of each");
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Old title");
  await page.getByLabel("Authors", { exact: true }).fill("Jane Smith");
  const source = page.locator(".source-item").filter({ hasText: "Old title" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "one.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["The archive is open to all."]])),
  });
  await source.locator("details.source-more").evaluate((el) => void ((el as HTMLDetailsElement).open = true));
  await source.getByLabel("DOI", { exact: true }).fill("10.1234/one");
  await expect(source.getByText("one.pdf", { exact: true })).toBeVisible();

  await page.getByLabel("Zotero CSL JSON file").setInputFiles({
    name: "sources.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([{ type: "book", title: "New title", DOI: "10.1234/one" }])),
  });
  const dialog = page.getByRole("dialog", { name: "Import Zotero sources" });
  await dialog.getByRole("button", { name: "Review field updates for New title" }).click();
  await dialog.getByRole("button", { name: "Update target for New title" }).click();
  await page.getByRole("option", { name: /Record 1/ }).click();
  await dialog.getByRole("checkbox", { name: "Update Title for New title" }).check();
  await expect(dialog.getByText(/^1 existing source to update\./)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();

  // The line that says which PDF is being searched is there for a moment only, so every text it takes is noted.
  await page.evaluate(() => {
    const seen = ((window as unknown as { __said: string[] }).__said = [] as string[]);
    new MutationObserver(() => {
      for (const line of document.querySelectorAll('[role="status"]')) if (line.textContent!.startsWith("Searching")) seen.push(line.textContent!);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page.getByRole("button", { name: "PDFs", exact: true }).click();
  await page.getByLabel("Search all PDFs").fill("archive");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said[0])).toBe("Searching 1 of 1 PDF");
});

test("a button that needs a project rests in Settings on the Projects page", async ({ page }) => {
  await page.goto("/");
  const general = async () => {
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    await settings.getByRole("tab", { name: "General", exact: true }).click();
    return settings;
  };
  const from = await general();
  await expect(from.getByRole("button", { name: "Start them like this project", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");
  await create(page, "Open one");
  const inside = await general();
  await expect(inside.getByRole("button", { name: "Start them like this project", exact: true })).toBeEnabled();
});

test("the answers to a question about the journal stand on one line", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Two answers");
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  const id = (await page.evaluate(() => localStorage.getItem("folio.lastProject")))!;
  const dialog = page.getByRole("dialog");
  /** How many lines the buttons at the foot of the window take. */
  const lines = () => dialog.locator(".dialog-actions button").evaluateAll((all) => {
    // A button starts a new line when it begins under the one before it.
    const boxes = all.map((b) => b.getBoundingClientRect());
    return 1 + boxes.filter((b, i) => i > 0 && b.top >= boxes[i - 1].bottom).length;
  });

  // A damaged journal: Cancel and two answers.
  await page.evaluate((id) => localStorage.setItem("folio.recovery." + id, "{not json"), id);
  await page.reload();
  await expect(dialog.getByRole("button", { name: "Set aside and open", exact: true })).toBeVisible();
  expect.soft(await lines(), "damaged journal").toBe(1);

  // Two copies that disagree: Cancel and three answers.
  await page.evaluate((id) => {
    const project = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    project.title = "Two answers, told two ways";
    localStorage.setItem("folio.recovery." + id, JSON.stringify(project));
  }, id);
  await page.reload();
  await expect(dialog.getByRole("button", { name: "Keep journal copy", exact: true })).toBeVisible();
  expect.soft(await lines(), "two copies").toBe(1);
  // What Enter does is as before: the focus starts on Cancel.
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
});
