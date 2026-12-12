import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";

test.use({ viewport: { width: 1280, height: 800 } });

const shots = "node_modules/.cache/personal-word-beta/MY28-shots";

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function insertTable(page: Page) {
  const insert = page.getByRole("button", { name: "Insert table", exact: true });
  if (!(await insert.isVisible()))
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await insert.click();
}

const tableMenu = (page: Page) => page.getByRole("menu", { name: "Table actions" });

async function center(page: Page, selector: string, index: number) {
  const box = await page.locator(selector).nth(index).boundingBox();
  expect(box).not.toBeNull();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2, box: box! };
}

// Drags across the first two body cells (row 2) to select them as a block.
async function selectTwoCells(page: Page) {
  const a = await center(page, ".ProseMirror table td", 0);
  const b = await center(page, ".ProseMirror table td", 1);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
  return a;
}

test("merge two cells, split them again, with the menu in light and dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await createProject(page, "Merge cells");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  const table = editor.locator("table");
  await expect(table.locator("td")).toHaveCount(6);

  // With one cell selected there is nothing to merge or split.
  await table.locator("td").first().click({ button: "right" });
  await expect(tableMenu(page).getByRole("menuitem", { name: "Merge cells" })).toBeDisabled();
  await expect(tableMenu(page).getByRole("menuitem", { name: "Split cell" })).toBeDisabled();
  await page.keyboard.press("Escape");

  const at = await selectTwoCells(page);
  await page.mouse.click(at.x, at.y, { button: "right" });
  const menu = tableMenu(page);
  await expect(menu.getByRole("menuitem", { name: "Merge cells" })).toBeEnabled();
  await expect(menu.getByRole("menuitem", { name: "Split cell" })).toBeDisabled();
  await page.waitForTimeout(600); // let the menu finish its open animation before measuring and shooting
  const box = (await menu.boundingBox())!;
  const clip = { x: box.x, y: box.y, width: box.width, height: box.height };
  await page.screenshot({ path: `${shots}/table-menu-light.png`, clip });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({ path: `${shots}/table-menu-dark.png`, clip });
  await page.emulateMedia({ colorScheme: "light" });

  await menu.getByRole("menuitem", { name: "Merge cells" }).click();
  await expect(table.locator("td")).toHaveCount(5);
  await expect(table.locator("td[colspan='2']")).toHaveCount(1);

  // The merged cell survives a reload of the project.
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("td[colspan='2']")).toHaveCount(1);

  await page.getByRole("textbox", { name: "Writing editor" }).locator("td[colspan='2']").click({ button: "right" });
  await expect(menu.getByRole("menuitem", { name: "Split cell" })).toBeEnabled();
  await menu.getByRole("menuitem", { name: "Split cell" }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("table td")).toHaveCount(6);
  await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("td[colspan]")).toHaveCount(0);
});

test("dragging a column border sets that column's width and keeps it after reload", async ({ page }) => {
  await createProject(page, "Column widths");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  await editor.locator("table td").first().click();
  // Measured after the click: the click may scroll the page while it settles (gate T414 race).
  const first = await center(page, ".ProseMirror table td", 0);
  const edge = first.box.x + first.box.width - 2;
  await page.mouse.move(edge, first.y);
  await expect(editor).toHaveClass(/resize-cursor/);
  await page.mouse.down();
  await page.mouse.move(edge + 80, first.y, { steps: 8 });
  await page.mouse.up();
  const width = await editor.locator("table td").first().getAttribute("data-colwidth");
  expect(Number(width)).toBeGreaterThan(first.box.width + 40);

  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("table td").first()).toHaveAttribute(
    "data-colwidth",
    width!,
  );
});

test("Tab steps through a merged cell once", async ({ page }) => {
  await createProject(page, "Tab across merged");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  const at = await selectTwoCells(page);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await tableMenu(page).getByRole("menuitem", { name: "Merge cells" }).click();
  const cells = editor.locator("table td");
  await cells.first().click();
  await page.keyboard.type("A");
  await page.keyboard.press("Tab");
  await page.keyboard.type("B");
  await page.keyboard.press("Tab");
  await page.keyboard.type("C");
  await expect(cells.nth(0)).toHaveText("A");
  await expect(cells.nth(1)).toHaveText("B");
  await expect(cells.nth(2)).toHaveText("C");
});

test("merged table and column-resize handle, light and dark shots", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await createProject(page, "Merge all");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  // Merge the two body cells of row 2 first so a merged table can be photographed.
  const at = await selectTwoCells(page);
  await page.mouse.click(at.x, at.y, { button: "right" });
  await tableMenu(page).getByRole("menuitem", { name: "Merge cells" }).click();
  await expect(editor.locator("table td[colspan='2']")).toHaveCount(1);
  await editor.locator("table td").first().click();
  await page.waitForTimeout(500);
  const table = (await editor.locator("table").boundingBox())!;
  const clip = { x: table.x - 8, y: table.y - 8, width: table.width + 16, height: table.height + 16 };
  await page.screenshot({ path: `${shots}/merged-table-light.png`, clip });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/merged-table-dark.png`, clip });
  await page.emulateMedia({ colorScheme: "light" });
  // The column-resize handle, while the pointer sits on a column border.
  const first = await center(page, ".ProseMirror table th", 0);
  await page.mouse.move(first.box.x + first.box.width - 2, first.y);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/column-resize-handle-light.png`, clip });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/column-resize-handle-dark.png`, clip });
  await page.emulateMedia({ colorScheme: "light" });
});

test("merging every cell of a table leaves one valid cell that survives a reload", async ({ page }) => {
  await createProject(page, "Merge all");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  const table = editor.locator("table");
  const firstCell = await center(page, ".ProseMirror table th", 0);
  const lastCell = await center(page, ".ProseMirror table tr:last-child td", 2);
  await page.mouse.move(firstCell.x, firstCell.y);
  await page.mouse.down();
  await page.mouse.move(lastCell.x, lastCell.y, { steps: 8 });
  await page.mouse.up();
  await page.mouse.click(lastCell.x, lastCell.y, { button: "right" });
  await tableMenu(page).getByRole("menuitem", { name: "Merge cells" }).click();
  await expect(table.locator("td, th")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  const again = page.getByRole("textbox", { name: "Writing editor" }).locator("table");
  await expect(again).toHaveCount(1);
  await expect(again.locator("td, th")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
});

// Pastes HTML the way the clipboard does: a paste event carrying text/html on the editor.
async function pasteHtml(page: Page, html: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.evaluate((el, markup) => {
    const data = new DataTransfer();
    data.setData("text/html", markup);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, html);
}

test("Add column after is disabled inside a cell spanning 50 columns; Add row below still works", async ({ page }) => {
  await createProject(page, "Fifty wide");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const fifty = Array.from({ length: 50 }, (_, i) => `<td>c${i}</td>`).join("");
  await pasteHtml(page, `<table><tr><td colspan="50">wide</td></tr><tr>${fifty}</tr></table>`);
  await expect(editor.locator("td[colspan='50']")).toHaveCount(1);
  await editor.locator("tr").nth(1).locator("td").nth(1).click({ button: "right" });
  const menu = tableMenu(page);
  await expect(menu.getByRole("menuitem", { name: "Add column after" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Add row below" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(editor.locator("td[colspan='50']")).toHaveCount(1);
  await expect(editor.locator("td[colspan='51']")).toHaveCount(0);
});

test("pasting a table whose spans overlap gives a full grid that survives a reload", async ({ page }) => {
  await createProject(page, "Overlapping paste");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await pasteHtml(page, '<table><tr><td>a</td><td rowspan="2">b</td></tr><tr><td colspan="2">c</td></tr></table>');
  const check = async () => {
    const rows = page.getByRole("textbox", { name: "Writing editor" }).locator("table tr");
    await expect(rows).toHaveCount(2);
    for (const r of [0, 1]) await expect(rows.nth(r).locator("td, th")).toHaveCount(2);
    await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("td[rowspan], td[colspan]")).toHaveCount(0);
    for (const t of ["a", "b", "c"]) await expect(page.getByRole("textbox", { name: "Writing editor" }).locator("table")).toContainText(t);
  };
  await check();
  await expect(editor.locator("table")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await page.reload();
  await check();
});

// A real keyboard paste: the HTML goes on the system clipboard and Cmd/Ctrl+V is pressed. Unlike a synthetic
// ClipboardEvent, this lets the browser run its own paste when ProseMirror does not call preventDefault, which
// is how an exception inside a paste handler showed up as a nested table (third review of T375).
async function realPaste(page: Page, html: string, text: string) {
  await page.evaluate(
    async ([markup, plain]) => {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([markup], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        }),
      ]);
    },
    [html, text],
  );
  await page.keyboard.press("ControlOrMeta+V");
}

// What the native save (store.rs) checks, read from the page: no table inside a table, and every table a full
// grid once spans are counted (the same rules as tableIsValid and the unit tests' rustProblem).
const tableProblems = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor" }).evaluate((root) => {
    const problems: string[] = [];
    if (root.querySelectorAll("td table, th table").length) problems.push("nested");
    root.querySelectorAll("table").forEach((table, t) => {
      const rows = [...table.querySelectorAll(":scope > tbody > tr, :scope > tr")];
      const taken: boolean[][] = rows.map(() => []);
      let columns = 0;
      rows.forEach((tr, r) => {
        let col = 0;
        for (const c of [...tr.children].filter((e) => e.matches("td, th"))) {
          const across = Number(c.getAttribute("colspan") ?? 1);
          const down = Number(c.getAttribute("rowspan") ?? 1);
          if (!(across >= 1 && across <= 50 && down >= 1 && down <= 50)) problems.push(`table ${t}: span`);
          while (taken[r][col]) col++;
          if (r + down > rows.length) problems.push(`table ${t}: rowspan past end`);
          for (let rr = r; rr < Math.min(r + down, rows.length); rr++)
            for (let cc = col; cc < col + across; cc++) {
              if (taken[rr][cc]) problems.push(`table ${t}: overlap`);
              taken[rr][cc] = true;
            }
          col += across;
          columns = Math.max(columns, col);
        }
      });
      taken.forEach((row, r) => {
        for (let c = 0; c < columns; c++) if (!row[c]) problems.push(`table ${t}: hole in row ${r}`);
      });
    });
    return problems;
  });

const tableTexts = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor" }).evaluate((root) =>
    [...root.querySelectorAll("table")].map((t) => [...t.querySelectorAll("td, th")].map((c) => c.textContent).join("|")),
  );

async function expectSavedAndCleanReload(page: Page) {
  await expect.soft(page.locator(".save-status")).toHaveText("Saved", { timeout: 10000 });
  await page.reload();
  // After a refused save, the reload opens the recovery dialog ("The recovery journal for this project is
  // damaged.", seen in the failing run) instead of the editor.
  await expect(page.locator("[role='dialog'], .ProseMirror table").first()).toBeVisible();
  await page.waitForTimeout(1000);
  await expect.soft(page.getByRole("dialog")).toHaveCount(0);
  await expect.soft(page.getByText(/recovery journal|Recovered pending edits|Two copies of this project/)).toHaveCount(0);
  await expect.soft(page.getByRole("textbox", { name: "Writing editor" }).locator("table").first()).toBeVisible();
  expect.soft(await tableProblems(page)).toEqual([]);
}

test("a real paste the table library cannot do changes nothing, saves, and reloads without recovery", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await createProject(page, "Throwing paste");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const merged = [
    `<tr><th>H0</th><th rowspan="49">H1</th></tr>`,
    ...Array.from({ length: 48 }, (_, i) => `<tr><td>r${i + 1}</td></tr>`),
    `<tr><td>L0</td><td>L1</td></tr>`,
  ].join("");
  const first = "<table><tr><th>F0</th><th>F1</th><th>F2</th></tr><tr><td>f0</td><td>f1</td><td>f2</td></tr></table>";
  await pasteHtml(page, `${first}<table>${merged}</table>`);
  await expect(editor.locator("th[rowspan='49']")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  const before = await tableTexts(page);
  // CI-3s2: the editor reads a click's caret on the selectionchange that follows; give it focus first (its post-focus
  // timer would put the old caret back), then wait until it has read the click before acting.
  await editor.focus();
  await editorCaughtUp(editor);
  await editor.locator("table").nth(1).locator("th").first().click();
  await editorCaughtUp(editor);
  await realPaste(page, "<table><tr><td>pa</td><td>pb</td></tr><tr><td>pc</td><td>pd</td></tr></table>", "pa\tpb\npc\tpd");
  await page.waitForTimeout(1000);
  expect.soft(errors).toEqual([]);
  expect.soft(await tableTexts(page)).toEqual(before);
  expect.soft(await tableProblems(page)).toEqual([]);
  await expectSavedAndCleanReload(page);
});

test("a real paste of a paragraph and a table into a cell nests nothing and keeps every word", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createProject(page, "Nested paste");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await pasteHtml(page, "<table><tr><td>A</td><td>B</td></tr><tr><td>C</td><td>D</td></tr></table><p>after</p>");
  await expect(editor.locator("table")).toHaveCount(1);
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await editor.locator("td").first().click();
  await realPaste(page, "<p>lead</p><table><tr><td>in1</td><td>in2</td></tr></table>", "lead\nin1\tin2");
  await page.waitForTimeout(1000);
  expect.soft(await tableProblems(page)).toEqual([]);
  await expect.soft(editor.locator("td table, th table")).toHaveCount(0);
  for (const w of ["lead", "in1", "in2", "A", "D", "after"]) await expect.soft(editor).toContainText(w);
  await expectSavedAndCleanReload(page);
});

test("when Add row below is disabled the table menu focuses the first enabled item", async ({ page }) => {
  await createProject(page, "Fifty tall");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const rows = [`<tr><td rowspan="50">tall</td><td>c0</td></tr>`, ...Array.from({ length: 49 }, (_, i) => `<tr><td>c${i + 1}</td></tr>`)];
  await pasteHtml(page, `<table>${rows.join("")}</table>`);
  await expect(editor.locator("td[rowspan='50']")).toHaveCount(1);
  await editor.locator("td[rowspan='50']").click({ button: "right" });
  const menu = tableMenu(page);
  await expect(menu.getByRole("menuitem", { name: "Add row below" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Delete row" })).toBeFocused();
  await page.keyboard.press("Escape");
});
