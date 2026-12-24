import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { insertAction } from "./helpers/toolbarMenus";

test.use({ viewport: { width: 1280, height: 800 } });

const shots = "node_modules/.cache/personal-word-beta/MY28-shots";

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

async function insertTable(page: Page) {
  await insertAction(page, "Insert table");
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

// Region: last-cell-tab (N5) -- no clipboard calls used here.
const caretInTableCell = (page: Page, tableIndex = 0) =>
  page.getByRole("textbox", { name: "Writing editor" }).evaluate((el, tIdx) => {
    const editor = (el as any).editor;
    const { $from } = editor.state.selection;
    let tablePos = -1;
    let table = null as any;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name === "table") {
        tablePos = $from.start(d) - 1;
        table = $from.node(d);
        break;
      }
    }
    if (!table) return null;
    let seen = -1;
    let foundIndex = -1;
    editor.state.doc.descendants((node: any, pos: number) => {
      if (node.type.name === "table") {
        seen++;
        if (pos === tablePos) foundIndex = seen;
        return false;
      }
      return true;
    });
    if (foundIndex !== tIdx) return { tableIndex: foundIndex, row: -1, col: -1, text: "" };
    const rowDepth = $from.depth - 1;
    let row = -1;
    let col = -1;
    for (let d = $from.depth; d > 0; d--) {
      if ($from.node(d).type.name === "tableRow") {
        row = $from.index(d - 1);
        col = $from.index(d);
        break;
      }
    }
    void rowDepth;
    return { tableIndex: foundIndex, row, col, text: $from.parent.textContent };
  }, tableIndex);

test("Tab in the last cell adds a row, keeps Undo clean, and ignores middle or first cells", async ({ page }) => {
  await createProject(page, "Last cell Tab");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  const table = editor.locator("table");
  const rows = table.locator("tr");
  await expect(rows).toHaveCount(3);
  const emptyRowHeight = (await rows.nth(1).boundingBox())!.height;

  // Shift+Tab in the first cell adds nothing and stays put.
  await table.locator("th").first().click();
  await editorCaughtUp(editor);
  await page.keyboard.press("Shift+Tab");
  await expect(rows).toHaveCount(3);

  // Tab in a middle cell adds nothing and moves forward.
  await table.locator("td").nth(1).click();
  await editorCaughtUp(editor);
  await page.keyboard.press("Tab");
  await expect(rows).toHaveCount(3);
  expect((await caretInTableCell(page))?.row).toBe(1);
  expect((await caretInTableCell(page))?.col).toBe(2);

  // Type in the last cell and press Tab: adds one row as high as an empty row above it, caret in first cell.
  await table.locator("td").last().click();
  await editorCaughtUp(editor);
  await page.keyboard.type("end");
  await page.keyboard.press("Tab");
  await expect(rows).toHaveCount(4);
  const newRowHeight = (await rows.nth(3).boundingBox())!.height;
  expect(Math.abs(newRowHeight - emptyRowHeight)).toBeLessThanOrEqual(1);
  expect(await caretInTableCell(page)).toEqual({ tableIndex: 0, row: 3, col: 0, text: "" });
  await page.keyboard.type("new");
  await expect(rows.nth(3).locator("td").first()).toHaveText("new");

  // One Undo removes the typed text or the row cleanly: first check without typing in the new row.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows.nth(3).locator("td").first()).toHaveText("");
  await expect(rows).toHaveCount(4);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows).toHaveCount(3);
  await expect(table.locator("td").last()).toHaveText("end");
  expect(await caretInTableCell(page)).toEqual({ tableIndex: 0, row: 2, col: 2, text: "end" });
});

test("Tab right after clicking the last cell adds a row at the bottom even before state catches up", async ({ page }) => {
  await createProject(page, "Click then Tab last cell");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertTable(page);
  const table = editor.locator("table");
  const rows = table.locator("tr");
  await expect(rows).toHaveCount(3);

  // Park state.selection in the header row, mark the last cell's row, then click the last cell and press Tab straight away.
  await table.locator("tr").nth(2).locator("td").first().click();
  await editorCaughtUp(editor);
  await page.keyboard.type("tail");
  await table.locator("th").first().click();
  await editorCaughtUp(editor);
  await table.locator("td").last().click();
  await page.keyboard.press("Tab");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(2).locator("td").first()).toHaveText("tail");
  expect(await caretInTableCell(page)).toEqual({ tableIndex: 0, row: 3, col: 0, text: "" });

  // Deterministic lag test: move only the DOM selection to the last cell while state.selection is still
  // in row 0, then dispatch Tab in the same tick so selectionchange cannot arrive first.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(rows).toHaveCount(3);
  await table.locator("th").first().click();
  await editorCaughtUp(editor);
  await editor.evaluate((el) => {
    const cells = el.querySelectorAll("table td");
    const last = cells[cells.length - 1];
    const p = last.querySelector("p") ?? last;
    const range = document.createRange();
    range.setStart(p, 0);
    range.collapse(true);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", code: "Tab", bubbles: true, cancelable: true }));
  });
  await expect(rows).toHaveCount(4);
  // The row must be added after row 2 (leaving "tail" at row 2, caret in row 3 col 0), never after row 0.
  await expect(rows.nth(2).locator("td").first()).toHaveText("tail");
  expect(await caretInTableCell(page)).toEqual({ tableIndex: 0, row: 3, col: 0, text: "" });
});

test("Tab in the last cell works with merged cells, header rows, and a second table after it", async ({ page }) => {
  await createProject(page, "Merged and two tables Tab");
  const editor = page.getByRole("textbox", { name: "Writing editor" });

  // Two tables in the same section; first has header row + merged cells in last row and last column.
  await pasteHtml(
    page,
    `<table><tr><th>H1</th><th>H2</th><th>H3</th></tr>` +
      `<tr><td>a1</td><td>a2</td><td rowspan="2">span</td></tr>` +
      `<tr><td colspan="2">wide</td></tr></table>` +
      `<p>between</p>` +
      `<table><tr><td>t2a</td><td>t2b</td></tr></table>`,
  );
  const firstTable = editor.locator("table").nth(0);
  const secondTable = editor.locator("table").nth(1);
  await expect(firstTable.locator("tr")).toHaveCount(3);
  await expect(secondTable.locator("tr")).toHaveCount(1);

  await firstTable.locator("td", { hasText: "wide" }).click();
  await editorCaughtUp(editor);
  await page.keyboard.press("Tab");
  await expect(firstTable.locator("tr")).toHaveCount(4);
  await expect(secondTable.locator("tr")).toHaveCount(1);
  expect(await caretInTableCell(page, 0)).toEqual({ tableIndex: 0, row: 3, col: 0, text: "" });
  await expect(firstTable.locator("tr").nth(3).locator("td")).toHaveCount(3);
  // Undo removes the added row and returns caret to the merged last cell.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(firstTable.locator("tr")).toHaveCount(3);
  expect(await caretInTableCell(page, 0)).toEqual({ tableIndex: 0, row: 2, col: 0, text: "wide" });

  // Single-row header-only table: Tab in the last header cell adds an ordinary body row below.
  await editor.evaluate((el) => {
    const editorInst = (el as any).editor;
    editorInst.commands.setContent("<table><tr><th>Only1</th><th>Only2</th></tr></table>");
  });
  const headerTable = editor.locator("table");
  await expect(headerTable.locator("tr")).toHaveCount(1);
  await headerTable.locator("th").last().click();
  await editorCaughtUp(editor);
  await page.keyboard.press("Tab");
  await expect(headerTable.locator("tr")).toHaveCount(2);
  await expect(headerTable.locator("tr").nth(1).locator("td")).toHaveCount(2);
  expect(await caretInTableCell(page, 0)).toEqual({ tableIndex: 0, row: 1, col: 0, text: "" });
});
