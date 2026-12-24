import { expect, test, type Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

async function openResearch(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

async function capture(page: Page, name: string) {
  if (!process.env.MY_SHOTS) return;
  await page.screenshot({ path: test.info().outputPath(name), fullPage: false });
}

test("RIS and EndNote files use the research review screen", async ({ page }) => {
  await openResearch(page, "Research file import");
  await expect(page.getByRole("button", { name: "Import file" })).toBeVisible();
  const input = page.getByLabel("Zotero CSL JSON file, BibTeX, RIS or EndNote file");

  await input.setInputFiles({
    name: "references.ris",
    mimeType: "application/x-research-info-systems",
    buffer: Buffer.from("TY  - JOUR\nTI  - RIS study\nAU  - Lovelace, Ada\nPY  - 2024\nER  -\n"),
  });
  const dialog = page.getByRole("dialog", { name: "Import research sources" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("RIS study");
  await capture(page, "ris-review-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "ris-review-dark.png");
  await page.emulateMedia({ colorScheme: "light" });
  await dialog.getByRole("button", { name: "Add sources", exact: true }).click();
  await expect(page.locator(".source-item")).toContainText("RIS study");

  const enw = [
    "%0 Journal Article",
    "%A Hopper, Grace",
    "%A Lovelace, Ada",
    "%T EndNote study",
    "%J Journal of Examples",
    "%V 4",
    "%N 2",
    "%P 10-20",
    "%D 2023",
    "%R 10.5555/example.7",
    "",
    "%0 Book",
    "%A Turing, Alan",
    "%T Second tagged record",
    "%I Press House",
    "%D 2021",
    "",
  ].join("\n");
  await input.setInputFiles({ name: "references.enw", mimeType: "text/plain", buffer: Buffer.from(enw) });
  const endnoteDialog = page.getByRole("dialog", { name: "Import research sources" });
  await expect(endnoteDialog).toBeVisible();
  await expect(endnoteDialog).toContainText("EndNote study");
  await expect(endnoteDialog).toContainText("Second tagged record");
  await capture(page, "enw-review-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "enw-review-dark.png");
  await page.emulateMedia({ colorScheme: "light" });
  await endnoteDialog.getByRole("button", { name: "Add sources", exact: true }).click();
  await expect(page.locator(".source-item").filter({ hasText: "EndNote study" })).toBeVisible();
  await expect(page.locator(".source-item").filter({ hasText: "Second tagged record" })).toBeVisible();

  await input.setInputFiles({
    name: "references.xml",
    mimeType: "application/xml",
    buffer: Buffer.from(
      "<?xml version=\"1.0\"?><xml><records><record><ref-type name=\"Journal Article\">17</ref-type><contributors><authors><author>Hopper, Grace</author></authors></contributors><titles><title>EndNote XML study</title><secondary-title>Journal of Examples</secondary-title></titles><dates><year>2023</year></dates></record></records></xml>",
    ),
  });
  const xmlDialog = page.getByRole("dialog", { name: "Import research sources" });
  await expect(xmlDialog).toBeVisible();
  await expect(xmlDialog).toContainText("EndNote XML study");
  await xmlDialog.getByRole("button", { name: "Add sources", exact: true }).click();
  await expect(page.locator(".source-item").filter({ hasText: "EndNote XML study" })).toBeVisible();

  await input.setInputFiles({ name: "notes.enw", mimeType: "text/plain", buffer: Buffer.from("just some words") });
  await expect(page.getByRole("status").filter({ hasText: "does not contain any EndNote records" })).toBeVisible();
});

test("PDF attachment fills only empty source details; Look up DOI fills the rest of the SAME source", async ({ page }) => {
  await page.route("https://api.crossref.org/works/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        status: "ok",
        message: {
          type: "journal-article",
          DOI: "10.1234/research-example",
          title: ["Crossref title must not win"],
          "container-title": ["Journal of Examples"],
          author: [{ given: "Someone", family: "Else" }],
          issued: { "date-parts": [[2024, 5, 2]] },
        },
      }),
    }),
  );
  await openResearch(page, "PDF metadata import");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Keep my title");
  const source = page.locator(".source-item");
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });

  const pdf = await PDFDocument.create({ updateMetadata: false });
  pdf.addPage();
  pdf.setTitle("PDF title");
  pdf.setAuthor("Grace Hopper");
  pdf.setSubject("doi: 10.1234/research-example");
  // Creation dates are not publication dates and must not fill the Year field.
  pdf.setCreationDate(new Date("2020-02-03T00:00:00Z"));
  const bytes = Buffer.from(await pdf.save());
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "metadata.pdf",
    mimeType: "application/pdf",
    buffer: bytes,
  });

  await expect(page.locator(".research-status")).toContainText("PDF details added");
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText("metadata.pdf", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Keep my title");
  await expect(page.getByLabel("Authors", { exact: true })).toHaveValue("Grace Hopper");
  await expect(page.getByLabel("DOI", { exact: true })).toHaveValue("10.1234/research-example");
  await expect(page.getByLabel("Year", { exact: true })).toHaveValue("");
  // The DOI is NOT copied into the top box (that would add a second source).
  await expect(page.getByLabel("DOI, ISBN, or web address")).toHaveValue("");
  await capture(page, "pdf-source-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "pdf-source-dark.png");
  await page.emulateMedia({ colorScheme: "light" });

  await page.getByRole("button", { name: "Look up DOI", exact: true }).click();
  await expect(page.locator(".research-status")).toContainText("Filled the empty fields");
  await expect(page.locator(".source-item")).toHaveCount(1);
  await expect(page.getByLabel("Year", { exact: true })).toHaveValue("2024");
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Keep my title");
  await expect(page.getByLabel("Authors", { exact: true })).toHaveValue("Grace Hopper");
  await expect(page.getByRole("button", { name: "Look up DOI", exact: true })).toHaveCount(0);
});

test("export checks citations and always offers Export anyway", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
  await openResearch(page, "Citation check");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Incomplete source");
  await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Check citations before export" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Review these citation issues before you export.");
  await expect(dialog.getByRole("button", { name: "Export anyway", exact: true })).toBeVisible();
  if (process.env.MY_SHOTS) {
    await capture(page, "citation-check-light.png");
    await page.emulateMedia({ colorScheme: "dark" });
    await capture(page, "citation-check-dark.png");
    await page.emulateMedia({ colorScheme: "light" });
  }
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("shows sources from the current folder tab", async ({ page }) => {
  await openResearch(page, "Folder research");
  await expect(page.getByRole("button", { name: "From this folder", exact: true })).toBeVisible();
});

// The source is saved first, then its page copy is kept, then the reference is saved (src/research/lookupFlow.ts).
test("a website source opens its saved copy", async ({ page }) => {
  await page.route("https://example.test/article", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: { "access-control-allow-origin": "*" },
      body: "<html><head><title>Saved article</title></head><body><main><p>Readable article text.</p></main></body></html>",
    }),
  );
  await openResearch(page, "Saved website source");
  await page.getByLabel("DOI, ISBN, or web address").fill("https://example.test/article");
  await page.getByRole("button", { name: "Look up", exact: true }).click();
  await expect(page.locator(".research-status")).toContainText("saved a copy");
  await expect(page.locator(".research-status")).not.toContainText("could not be kept");
  await expect(page.getByRole("button", { name: "Open saved copy", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Saved copy", exact: true })).toContainText(/Saved copy -- [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M/);
  await capture(page, "saved-copy-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "saved-copy-dark.png");
  await page.emulateMedia({ colorScheme: "light" });
  await page.getByRole("button", { name: "Open saved copy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Saved page copy", exact: true })).toBeVisible();
  await expect(page.getByText(/Readable article text\./)).toBeVisible();
  await expect(page.getByText(/^Saved: /)).toHaveText(/^Saved: [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M$/);
  await capture(page, "saved-copy-open-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "saved-copy-open-dark.png");
  await page.emulateMedia({ colorScheme: "light" });
});

test("Go to citation closes the citation check dialog", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); // WS-17: wide enough that the Research panel does not tuck the sidebar
  await openResearch(page, "Go to citation");
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByRole("button", { name: "Cite here" }).click();
  await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Check citations before export" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Go to citation" }).first().click();
  await expect(dialog).toHaveCount(0);
});

// "From this folder": two readable siblings, one damaged one. Preview storage only (cloned from the open project).
const FOLDER_SOURCE = (id: string, title: string) => ({ id, kind: "book", title, authors: ["Writer, Ada"], year: "2020" });
async function seedSiblings(page: Page, titles: { good: [string, string]; damaged: string; damagedId?: string }) {
  await page.evaluate(({ good, damaged, damagedId, source }) => {
    const prefix = "folio.preview.project.";
    const key = Object.keys(localStorage).find((k) => k.startsWith(prefix))!;
    const host = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem("folio.lastProject", host.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    const clone = (id: string, title: string, sources: unknown) => {
      const copy = { ...host, id, title, research: { ...(host.research ?? {}), sources } };
      localStorage.setItem(prefix + id, JSON.stringify(copy));
    };
    clone("sib-one", good[0], [{ ...source, id: "src-one", title: "Alpha book", authors: ["Alphonse, Anna"], year: "2011" }]);
    clone("sib-two", good[1], [{ ...source, id: "src-two", title: "Beta book", authors: ["Bettelheim, Bo"], year: "2022" }]);
    clone(damagedId, damaged, "not a list");
  }, { good: titles.good, damaged: titles.damaged, damagedId: titles.damagedId ?? "sib-bad", source: FOLDER_SOURCE("x", "x") });
}
test("From this folder lists the readable siblings, names the damaged one once, and fits the narrowest sidebar", async ({ page }) => {
  await openResearch(page, "Folder host");
  const damagedId = "33333333-3333-4333-8333-333333333333";
  await seedSiblings(page, { good: ["Project Alpha", "Project Beta"], damaged: "", damagedId });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  if (!(await page.locator(".research-panel").isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await expect(page.locator(".research-panel")).toBeVisible();
  const handle = page.getByRole("separator", { name: "Resize side panel" });
  await handle.focus();
  for (let i = 0; i < 60 && (await handle.getAttribute("aria-valuenow")) !== "260"; i++) await page.keyboard.press("ArrowRight");
  await expect(handle).toHaveAttribute("aria-valuenow", "260");
  await page.getByRole("button", { name: "From this folder", exact: true }).click();
  const panel = page.locator(".research-panel");
  await expect(panel.getByText("Loading sources…")).toHaveCount(0);
  await expect(panel.getByRole("button", { name: "Add to this project" })).toHaveCount(2);
  const rows = panel.locator("li.row");
  await expect(rows.filter({ hasText: "Alpha book" })).toContainText(" -- Project Alpha");
  await expect(rows.filter({ hasText: "Beta book" })).toContainText(" -- Project Beta");
  await expect(panel.getByText(`Could not read: ${damagedId}`, { exact: true })).toHaveCount(1);
  await expect(panel.getByText(/Could not read/)).toHaveCount(1);
  const overflow = await panel.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const tab of ["Sources", "Notes"]) {
    await panel.getByRole("button", { name: tab, exact: true }).click();
    await capture(page, `tab-${tab.toLowerCase()}-light.png`);
    await page.emulateMedia({ colorScheme: "dark" });
    await capture(page, `tab-${tab.toLowerCase()}-dark.png`);
    await page.emulateMedia({ colorScheme: "light" });
  }
  await panel.getByRole("button", { name: "From this folder", exact: true }).click();
  await capture(page, "folder-tab-light.png");
  await page.emulateMedia({ colorScheme: "dark" });
  await capture(page, "folder-tab-dark.png");
  await page.emulateMedia({ colorScheme: "light" });
});

test("From this folder shows no Could not read line when nothing is skipped", async ({ page }) => {
  await openResearch(page, "Folder host clean");
  await seedSiblings(page, { good: ["Project Alpha", "Project Beta"], damaged: "Broken draft" });
  await page.evaluate(() => localStorage.removeItem("folio.preview.project.sib-bad"));
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  if (!(await page.locator(".research-panel").isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "From this folder", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add to this project" })).toHaveCount(2);
  await expect(page.getByText(/Could not read/)).toHaveCount(0);
});

test("a lookup that answers after a switch never writes into the project now open", async ({ page }) => {
  // Copied from the reviewer's probe R3 (T470 re-review): this once replaced Other's whole research with Alpha's.
  const newProject = async (title: string, goto = true) => {
    if (goto) await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  };
  const researchOf = (title: string) => page.evaluate((t) => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      if (p.title === t) return p.research ?? null;
    }
    return null;
  }, title);
  await page.setViewportSize({ width: 1440, height: 900 });
  await newProject("Other");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Other book");
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await page.locator(".note-list textarea").first().fill("Other note");
  await page.locator(".group-title").filter({ hasText: /^Manuscript$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const before = await researchOf("Other");
  expect(before.sources.map((s: { title: string }) => s.title)).toEqual(["Other book"]);
  expect(before.notes.map((n: { text: string }) => n.text)).toContain("Other note");

  await newProject("Alpha", false);
  await page.route("https://example.test/slow", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", headers: { "access-control-allow-origin": "*" },
      body: "<html><head><title>Alpha article</title></head><body><p>Alpha text.</p></body></html>" });
  });
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByLabel("DOI, ISBN, or web address").fill("https://example.test/slow");
  await page.getByRole("button", { name: "Look up", exact: true }).click();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ hasText: "Other" }).locator("button").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.waitForTimeout(6000);

  // Other keeps exactly its own sources, notes and footnote records.
  expect(await researchOf("Other")).toEqual(before);
  // Alpha either gained the looked-up source or nothing; it lost nothing either way.
  const alpha = await researchOf("Alpha");
  const alphaTitles = (alpha?.sources ?? []).map((s: { title: string }) => s.title);
  expect(alphaTitles.filter((t: string) => t !== "Alpha article")).toEqual([]);
});

// Shared helpers for the two switch specs below (copied from the reviewer's probes P7 and P4, T470 re-review 2).
async function freshProject(page: Page, title: string, goto = true) {
  if (goto) await page.goto("/");
  else await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}
const storedProject = (page: Page, title: string) => page.evaluate((t) => {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith("folio.preview.project.")) continue;
    const p = JSON.parse(localStorage.getItem(key)!);
    if (p.title === t) return p;
  }
  return null;
}, title);
const groupTitle = (page: Page, name: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });
const projectTab = (page: Page, name: string) => page.locator(".project-tab").filter({ hasText: new RegExp(`^${name}$`) }).locator("button").first();
const savedNow = (page: Page) => expect(page.getByText("Saved", { exact: true })).toBeVisible();

test("a PDF attached in one project never lands in another opened while it is read", async ({ page }) => {
  // Probe P7: a duplicate shares source ids, so a late attach once wrote Alpha's PDF into "Alpha copy".
  await page.setViewportSize({ width: 1440, height: 900 });
  await freshProject(page, "Alpha");
  await groupTitle(page, "Research").click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Shared src");
  await savedNow(page);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const rowOf = (name: string) => page.locator(".project-row").filter({ has: page.getByRole("button", { name, exact: true }) });
  await rowOf("Alpha").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(rowOf("Alpha copy")).toBeVisible();
  await rowOf("Alpha copy").locator("button").first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).or(page.locator(".research-aside")).first()).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await rowOf("Alpha").locator("button").first().click();
  await expect(page.locator(".research-aside")).toBeVisible();
  const copyBefore = await storedProject(page, "Alpha copy");
  const alphaBefore = await storedProject(page, "Alpha");
  // The case only bites when the ids are shared.
  expect(copyBefore.research.sources[0].id).toBe(alphaBefore.research.sources[0].id);
  expect(copyBefore.research.sources[0].pdf).toBeFalsy();

  const item = page.locator(".source-item").filter({ hasText: "Shared src" });
  if (await item.locator('.source-pdf-field input[type="file"]').count() === 0) await item.locator("button").first().click();
  await page.route(/pdfDetails\.worker/, async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.continue();
  });
  await item.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "second.pdf", mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n% second\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "ascii"),
  });
  await projectTab(page, "Alpha copy").click();
  await page.waitForTimeout(7000);

  expect((await storedProject(page, "Alpha copy")).research).toEqual(copyBefore.research);
  const alphaPdf = (await storedProject(page, "Alpha")).research.sources[0].pdf;
  // Alpha either has no PDF (the attach was dropped) or its own second.pdf.
  if (alphaPdf) expect(alphaPdf.name).toBe("second.pdf");
});

test("a citation card lookup that answers after a tab switch never writes into the project now open", async ({ page }) => {
  // Probe P4: floating on, the card stays mounted across the switch, and Other once gained "Card article".
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await page.route("https://api.crossref.org/works/**", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ status: "ok", message: { type: "journal-article", DOI: "10.1234/x", title: ["Card article"], author: [{ given: "A", family: "B" }], issued: { "date-parts": [[2024]] } } }) });
  });
  await page.setViewportSize({ width: 1800, height: 1000 });
  const manual = async (title: string) => {
    await groupTitle(page, "Research").click();
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await savedNow(page);
  };
  await freshProject(page, "Other");
  await manual("Other book");
  await freshProject(page, "Alpha", false);
  await manual("Alpha own");
  await groupTitle(page, "Manuscript").click();
  await groupTitle(page, "Research").click();
  // Other also remembers Research, so the card is shown in both and stays mounted across the switch.
  await projectTab(page, "Other").click();
  await groupTitle(page, "Manuscript").click();
  await groupTitle(page, "Research").click();
  const otherBefore = (await storedProject(page, "Other")).research;
  expect(otherBefore.sources.map((s: { title: string }) => s.title)).toEqual(["Other book"]);
  await projectTab(page, "Alpha").click();
  await expect(page.locator(".citation-card")).toBeVisible();
  await page.getByLabel("DOI, ISBN or web address", { exact: true }).fill("10.1234/x");
  await page.locator(".citation-card").getByRole("button", { name: "Look up", exact: true }).click();
  await projectTab(page, "Other").click();
  await expect(page.locator(".citation-card")).toHaveCount(1);
  await page.waitForTimeout(7000);

  expect((await storedProject(page, "Other")).research).toEqual(otherBefore);
  const alphaTitles = (await storedProject(page, "Alpha")).research.sources.map((s: { title: string }) => s.title);
  expect(alphaTitles.filter((t: string) => t !== "Card article")).toEqual(["Alpha own"]);
});
