import { expect, test } from "@playwright/test";

async function createProject(page: import("@playwright/test").Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function addSearchableSections(page: import("@playwright/test").Page, query: string, count: number) {
  await page.evaluate(({ query: text, count: total }) => {
    const id = localStorage.getItem("folio.lastProject")!;
    const key = `folio.preview.project.${id}`;
    const project = JSON.parse(localStorage.getItem(key)!);
    const base = project.entries.find((entry: { kind: string }) => entry.kind === "section");
    for (let index = 0; index < total; index += 1) {
      const entry = structuredClone(base);
      entry.id = crypto.randomUUID();
      entry.title = `Search section ${index + 1}`;
      entry.text = `Prose with ${text}.`;
      entry.content = {
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: entry.text }] }],
      };
      entry.updatedAt = new Date().toISOString();
      project.entries.push(entry);
      project.order.push(entry.id);
    }
    project.revision += 1;
    localStorage.setItem(key, JSON.stringify(project));
  }, { query, count });
}

test("Projects page connects text search, find, peek and Trash", async ({ page }, testInfo) => {
  const scheme = process.env.MY48_SCHEME === "dark" ? "dark" : "light";
  await page.emulateMedia({ colorScheme: scheme });
  const title = "Searchable project";
  const bodyOnly = "needle-only-in-body";
  await createProject(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(`Opening prose with ${bodyOnly}.`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();

  const row = page.locator(".project-row").filter({ hasText: title });
  const openRow = row.locator(".outline-open");
  await openRow.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog", { name: `Peek at ${title}` })).toContainText(bodyOnly);
  if (process.env.MY_SHOTS)
    await page.getByRole("dialog", { name: `Peek at ${title}` }).screenshot({
      path: testInfo.outputPath(`my48-peek-v2-${scheme}.png`),
    });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: `Peek at ${title}` })).toHaveCount(0);

  await addSearchableSections(page, bodyOnly, 100);

  await page.getByRole("button", { name: "Search projects" }).click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill(bodyOnly);
  await expect(page.getByRole("region", { name: "In the text" })).toBeVisible();
  const result = page.getByRole("button", { name: `Open Opening in ${title}` });
  await expect(result).toBeVisible();
  await expect(page.locator(".search-results .search-result")).toHaveCount(100);
  await expect(page.getByText("Showing the first 100 results.", { exact: true })).toBeVisible();
  if (process.env.MY_SHOTS)
    await page.screenshot({ path: testInfo.outputPath(`my48-search-${scheme}.png`), fullPage: true });
  // A letter typed and deleted inside the 150 ms debounce must bring the same results back.
  const searchbox = page.getByRole("searchbox", { name: "Filter projects by title" });
  await searchbox.press("s");
  await searchbox.press("Backspace");
  await expect(searchbox).toHaveValue(bodyOnly);
  await expect(page.locator(".search-results").getByText("Searching…")).toHaveCount(0, { timeout: 1000 });
  await expect(page.locator(".search-results .search-result")).toHaveCount(100, { timeout: 1000 });
  await result.click();
  await expect(page.getByRole("search", { name: "Find in this section" }).getByRole("textbox", { name: "Find" })).toHaveValue(bodyOnly);

  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: `Delete project ${title}` }).click();
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toBeVisible();
  await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const trash = page.getByRole("dialog", { name: "Recently deleted" });
  await expect(trash).toContainText(title);
  if (process.env.MY_SHOTS)
    await page.screenshot({ path: testInfo.outputPath(`my48-trash-${scheme}.png`), fullPage: true });
  await expect(page.getByRole("dialog", { name: "Recently deleted" })).toHaveCount(1);
  await trash.getByRole("button", { name: "Restore" }).click();
  await expect(page.locator(".project-row").filter({ hasText: title })).toBeVisible();
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toHaveCount(0);
  await trash.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: `Delete project ${title}` }).click();
  const afterSecondDelete = page.getByRole("button", { name: /Recently deleted \(1\)/ });
  await expect(afterSecondDelete).toBeVisible();
  await afterSecondDelete.click();
  const emptiedTrash = page.getByRole("dialog", { name: "Recently deleted" });
  await emptiedTrash.getByRole("button", { name: "Delete now" }).click();
  await emptiedTrash.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(emptiedTrash).toContainText("The Mac's Trash is only available in the Writing Software app.");
  await page.evaluate(() => {
    localStorage.setItem("folio.preview.trash", "[]");
    window.dispatchEvent(new Event("personal-word:trash-changed"));
  });
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toHaveCount(0);
});

// Owner, 2026-12-07: an italic "ECMS" credit, right-aligned on the storage note's line, in its font.
test("The storage note carries an italic ECMS credit at the right of the same line", async ({ page }) => {
  await page.goto("/");
  const note = page.locator(".storage-note");
  const credit = note.locator("em");
  await expect(credit).toHaveText("ECMS");
  const [n, c] = [(await note.boundingBox())!, (await credit.boundingBox())!];
  expect(Math.abs(c.y + c.height - (n.y + n.height)), "same line").toBeLessThan(3);
  expect(n.height, "one line").toBeLessThan(c.height * 1.6);
  expect(Math.abs(n.x + n.width - (c.x + c.width)), "right-aligned").toBeLessThan(1);
  const style = await credit.evaluate((el) => {
    const s = getComputedStyle(el), p = getComputedStyle(el.closest(".storage-note")!);
    return { italic: s.fontStyle, same: s.fontFamily === p.fontFamily && s.fontSize === p.fontSize && s.color === p.color };
  });
  expect(style.italic).toBe("italic");
  expect(style.same, "same font, size and colour as the note").toBe(true);
});
