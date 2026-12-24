import { expect, test, type Locator, type Page } from "@playwright/test";
import { createRequire } from "node:module";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";
import { expectSharedEdge, ink } from "./layout-helpers";

const require = createRequire(import.meta.url);
const esbuild = require("esbuild") as typeof import("esbuild");

// Valid 1x1 blue PNG
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPj/HwADBwIAMCbHYQAAAABJRU5ErkJggg==",
  "base64",
);

const bar = (page: Page) => page.getByRole("toolbar", { name: "Formatting" });
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const moreButton = (page: Page) => bar(page).getByRole("button", { name: "More formatting", exact: true });
const moreDialog = (page: Page) => page.getByRole("dialog", { name: "More formatting" });

async function openTrigger(page: Page, name: "Insert" | "Lists", via: "click" | "arrow", inMore = false): Promise<Locator> {
  if (inMore) {
    const more = moreDialog(page);
    if (!(await more.isVisible())) {
      await moreButton(page).click();
      await expect(more).toBeVisible();
    }
    const trigger = more.getByRole("button", { name, exact: true });
    await expect(trigger).toBeVisible();
    if (via === "arrow") {
      await trigger.focus();
      await page.keyboard.press("Enter");
    } else {
      await trigger.click();
    }
  } else {
    const trigger = bar(page).getByRole("button", { name, exact: true });
    await expect(trigger).toBeVisible();
    if (via === "arrow") {
      await trigger.focus();
      await page.keyboard.press("ArrowDown");
    } else {
      await trigger.click();
    }
  }
  const menu = page.getByRole("menu", { name, exact: true });
  await expect(menu).toBeVisible();
  if (via === "arrow") {
    await expect.poll(() => menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  return menu;
}

async function pickRow(
  page: Page,
  menu: Locator,
  name: string,
  via: "click" | "keyboard",
) {
  const row = menu.getByRole("menuitem", { name, exact: true }).or(menu.getByRole("menuitemradio", { name, exact: true }));
  await expect(row).toBeVisible();
  if (via === "click") {
    await row.click();
    return;
  }
  // Navigate from whichever row is focused using ArrowDown until the target row is focused.
  for (let i = 0; i < 8; i++) {
    const focused = await row.evaluate((el) => document.activeElement === el);
    if (focused) break;
    await page.keyboard.press("ArrowDown");
  }
  await expect(row).toBeFocused();
  await page.keyboard.press("Enter");
}

async function selectTextInEditor(page: Page, text: string) {
  const editor = editorOf(page);
  await editor.evaluate((root, target) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node: Node | null = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? "";
      const at = value.indexOf(target);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + target.length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    throw new Error(`Text not found: ${target}`);
  }, text);
  await editorCaughtUp(editor);
}

async function checkTriggerShape(page: Page, name: "Insert" | "Lists") {
  const trigger = bar(page).getByRole("button", { name, exact: true });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  const box = await trigger.boundingBox();
  expect(box, `${name} bounding box`).not.toBeNull();
  expect(Math.abs(box!.width - 28), `${name} width ${box!.width}`).toBeLessThanOrEqual(0.5);
  await expect(trigger.locator("svg"), `${name} svg count (one icon, no caret)`).toHaveCount(1);
}

async function checkMenuAlignment(page: Page, menu: Locator, expectTicks = 0) {
  const rows = menu.locator('[role="menuitem"], [role="menuitemradio"]');
  const count = await rows.count();
  expect(count).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < count; i++) {
    const b = await rows.nth(i).boundingBox();
    expect(b, `row ${i} box`).not.toBeNull();
    expect(Math.abs(b!.height - 32), `row ${i} height ${b!.height}`).toBeLessThanOrEqual(0.5);
  }
  const icons = menu.locator(".context-menu-icon svg");
  expect(await icons.count(), "every row carries an icon").toBe(count);
  await expectSharedEdge(page, icons, "left", 0.5);
  await expectSharedEdge(page, menu.locator(".row-label"), "left", 0.5);
  if (expectTicks >= 2) {
    const ticks = menu.locator(".dropdown-check svg");
    expect(await ticks.count(), "expected visible ticks").toBe(expectTicks);
    const tickEdges: number[] = [];
    for (let i = 0; i < expectTicks; i++) tickEdges.push((await ink(ticks.nth(i))).left);
    expect(
      Math.max(...tickEdges) - Math.min(...tickEdges),
      `tick left ink edges: ${tickEdges.map((x) => x.toFixed(1)).join(", ")}`,
    ).toBeLessThanOrEqual(0.5);
  }
}

test("Insert and Lists triggers are 28 px icons without a caret, and their rows share edges and 32 px height", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await create(page, "Menu geometry");
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.type("Opening sentence for the menu check.");
  await editorCaughtUp(editor);

  await checkTriggerShape(page, "Insert");
  await checkTriggerShape(page, "Lists");

  // Open Insert by click: four rows, icons and labels lined up.
  const insertMenu = await openTrigger(page, "Insert", "click");
  await expect(bar(page).getByRole("button", { name: "Insert", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(insertMenu.getByRole("menuitem")).toHaveCount(4);
  await checkMenuAlignment(page, insertMenu);
  await page.keyboard.press("Escape");
  await expect(insertMenu).toHaveCount(0);

  // Open Insert by ArrowDown: focus enters the menu on the first row.
  const byArrow = await openTrigger(page, "Insert", "arrow");
  await expect(byArrow.getByRole("menuitem", { name: "Add link", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(bar(page).getByRole("button", { name: "Insert", exact: true })).toBeFocused();

  // Put caret in both a block quote and a bullet list so two ticks appear in Lists at once.
  const lists1 = await openTrigger(page, "Lists", "click");
  await pickRow(page, lists1, "Block quote", "click");
  const lists2 = await openTrigger(page, "Lists", "click");
  await pickRow(page, lists2, "Bullet list", "click");
  const listsOpen = await openTrigger(page, "Lists", "click");
  await expect(listsOpen.getByRole("menuitemradio", { name: "Block quote", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(listsOpen.getByRole("menuitemradio", { name: "Bullet list", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(listsOpen.getByRole("menuitemradio", { name: "Numbered list", exact: true })).toHaveAttribute("aria-checked", "false");
  await checkMenuAlignment(page, listsOpen, 2);
  await page.keyboard.press("Escape");
});

for (const via of ["click", "keyboard"] as const) {
  test(`Insert menu actions work on the bar by ${via}, manage Table controls and Remove link, and undo`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 900 });
    await create(page, `Bar ${via}`);
    const editor = editorOf(page);
    await editor.click();
    await page.keyboard.type("Alpha beta gamma.");
    await editorCaughtUp(editor);

    // Table controls and Remove link are hidden at rest.
    await expect(bar(page).getByRole("button", { name: "Table controls", exact: true })).toHaveCount(0);
    await expect(bar(page).getByRole("button", { name: "Remove link", exact: true })).toHaveCount(0);

    // 1. Link
    await selectTextInEditor(page, "beta");
    const linkMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow");
    await pickRow(page, linkMenu, "Add link", via);
    const linkDialog = page.getByRole("dialog", { name: "Add link" });
    await expect(linkDialog).toBeVisible();
    const linkInput = linkDialog.getByLabel("Link address");
    await expect(linkInput).toBeFocused();
    await linkInput.fill("https://example.com");
    await linkDialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(linkDialog).toHaveCount(0);
    await expect(editor.locator('a[href="https://example.com"]')).toHaveText("beta");
    await expect(editor).toBeFocused();

    // Remove link shows only while inside a link.
    const removeLink = bar(page).getByRole("button", { name: "Remove link", exact: true });
    await expect(removeLink).toBeVisible();
    await removeLink.click();
    await expect(editor.locator("a")).toHaveCount(0);
    await expect(removeLink).toHaveCount(0);
    await page.keyboard.press("Meta+z");
    await expect(editor.locator('a[href="https://example.com"]')).toHaveText("beta");
    await expect(removeLink).toBeVisible();
    // Move away from link -> Remove link hides.
    await editor.focus();
    await page.keyboard.press("Meta+ArrowRight");
    await editorCaughtUp(editor);
    await expect(removeLink).toHaveCount(0);

    // 2. Image (opens file chooser synchronously from click / keyboard)
    const imgMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow");
    const chooserPromise = page.waitForEvent("filechooser");
    await pickRow(page, imgMenu, "Insert image", via);
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: "tiny.png", mimeType: "image/png", buffer: TINY_PNG });
    const altDialog = page.getByRole("dialog", { name: "Image alternative text" });
    await expect(altDialog).toBeVisible();
    const altInput = altDialog.getByRole("textbox", { name: "Image alternative text" });
    await expect(altInput).toBeFocused();
    await altInput.fill("Blue dot");
    await altDialog.getByRole("button", { name: "Insert", exact: true }).click();
    await expect(altDialog).toHaveCount(0);
    await expect(editor.locator('figure.doc-image img[alt="Blue dot"]')).toHaveCount(1);
    await expect(editor).toBeFocused();
    await page.keyboard.press("Meta+z");
    await expect(editor.locator("figure.doc-image")).toHaveCount(0);

    // 3. Table
    const tableMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow");
    await pickRow(page, tableMenu, "Insert table", via);
    await expect(editor.locator("table")).toHaveCount(1);
    await expect(editor).toBeFocused();
    await page.keyboard.type("Cell one");
    await expect(editor.locator("table th, table td").first()).toContainText("Cell one");
    // Inside a table: Table controls shows, and the Table row disappears from Insert.
    await expect(bar(page).getByRole("button", { name: "Table controls", exact: true })).toBeVisible();
    const insideTableMenu = await openTrigger(page, "Insert", "click");
    await expect(insideTableMenu.getByRole("menuitem", { name: "Insert table", exact: true })).toHaveCount(0);
    await expect(insideTableMenu.getByRole("menuitem")).toHaveCount(3);
    await page.keyboard.press("Escape");
    await editor.focus();
    await page.keyboard.press("Meta+z");
    await page.keyboard.press("Meta+z");
    await expect(editor.locator("table")).toHaveCount(0);
    await expect(bar(page).getByRole("button", { name: "Table controls", exact: true })).toHaveCount(0);

    // 4. Page break
    await page.keyboard.press("End");
    const breakMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow");
    await pickRow(page, breakMenu, "Insert page break", via);
    await expect(editor.locator(".manual-page-break")).toHaveCount(1);
    await expect(editor).toBeFocused();
    await page.keyboard.press("Meta+z");
    await expect(editor.locator(".manual-page-break")).toHaveCount(0);
  });
}

for (const via of ["click", "keyboard"] as const) {
  test(`Insert and Lists menus work inside More by ${via}`, async ({ page }) => {
    await page.setViewportSize({ width: 620, height: 600 });
    await create(page, `More ${via}`);
    const editor = editorOf(page);
    await editor.click();
    await page.keyboard.type("More menu sentence.");
    await editorCaughtUp(editor);

    await expect(bar(page).getByRole("button", { name: "Insert", exact: true })).toHaveCount(0);
    await expect(bar(page).getByRole("button", { name: "Lists", exact: true })).toHaveCount(0);

    // Link from inside More
    await selectTextInEditor(page, "sentence");
    const linkMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow", true);
    await pickRow(page, linkMenu, "Add link", via);
    const linkDialog = page.getByRole("dialog", { name: "Add link" });
    await expect(linkDialog).toBeVisible();
    const linkInput = linkDialog.getByLabel("Link address");
    await expect(linkInput).toBeFocused();
    await linkInput.fill("https://more.example.com");
    await linkDialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(editor.locator('a[href="https://more.example.com"]')).toHaveText("sentence");

    // Image from inside More: filechooser fires and More stays open for the alt popover
    const imgMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow", true);
    const chooserPromise = page.waitForEvent("filechooser");
    await pickRow(page, imgMenu, "Insert image", via);
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: "more.png", mimeType: "image/png", buffer: TINY_PNG });
    const altDialog = page.getByRole("dialog", { name: "Image alternative text" });
    await expect(altDialog).toBeVisible();
    await expect(moreDialog(page)).toBeVisible();
    const altInput = altDialog.getByRole("textbox", { name: "Image alternative text" });
    await expect(altInput).toBeFocused();
    await altInput.fill("Inside more");
    await altDialog.getByRole("button", { name: "Insert", exact: true }).click();
    await expect(altDialog).toHaveCount(0);
    await expect(moreDialog(page)).toHaveCount(0);
    await expect(editor.locator('figure.doc-image img[alt="Inside more"]')).toHaveCount(1);

    // Table from inside More
    const tableMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow", true);
    await pickRow(page, tableMenu, "Insert table", via);
    await expect(editor.locator("table")).toHaveCount(1);
    await editor.focus();
    await page.keyboard.press("Meta+z");
    await expect(editor.locator("table")).toHaveCount(0);

    // Page break from inside More
    const breakMenu = await openTrigger(page, "Insert", via === "click" ? "click" : "arrow", true);
    await pickRow(page, breakMenu, "Insert page break", via);
    await expect(editor.locator(".manual-page-break")).toHaveCount(1);
    await editor.focus();
    await page.keyboard.press("Meta+z");
    await expect(editor.locator(".manual-page-break")).toHaveCount(0);

    // Lists from inside More
    const listsMenu = await openTrigger(page, "Lists", via === "click" ? "click" : "arrow", true);
    await pickRow(page, listsMenu, "Numbered list", via);
    await expect(editor.locator("ol")).toHaveCount(1);
  });
}

test("alt-text popover keeps keys from reaching selected text in the editor", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await create(page, "Alt keep keys");
  const editor = editorOf(page);
  await editor.click();
  await page.keyboard.type("one two three four");
  await editorCaughtUp(editor);
  await selectTextInEditor(page, "four");

  const fileInput = page.locator('.format-bar input[type="file"][accept*="image"]');
  await fileInput.setInputFiles({ name: "guard.png", mimeType: "image/png", buffer: TINY_PNG });
  const altDialog = page.getByRole("dialog", { name: "Image alternative text" });
  await expect(altDialog).toBeVisible();

  // Focus the Cancel button inside the alt-text popover (not the text box).
  const cancelBtn = altDialog.getByRole("button", { name: "Cancel", exact: true });
  await cancelBtn.focus();
  for (const key of ["q", "Backspace", "Delete", "Control+h", "Control+d"]) {
    const prevented = await page.evaluate(
      async (k) => {
        const el = document.activeElement!;
        const parts = k.split("+");
        const keyName = parts.at(-1)!;
        const ev = new KeyboardEvent("keydown", {
          key: keyName,
          ctrlKey: parts.includes("Control"),
          bubbles: true,
          cancelable: true,
        });
        el.dispatchEvent(ev);
        return ev.defaultPrevented;
      },
      key,
    );
    expect(prevented, `key ${key} should be stopped in alt-text popover`).toBe(true);
    await page.keyboard.press(key);
  }
  await expect(editor).toContainText("one two three four");
  await cancelBtn.click();
  await expect(altDialog).toHaveCount(0);
});

test("old saved toolbar order and hidden list mentioning link load cleanly without changing other order", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await page.addInitScript(() => {
    const existing = JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}");
    localStorage.setItem(
      "folio.workspace.settings",
      JSON.stringify({
        ...existing,
        "toolbar.order": [
          "history", "lists", "link", "insert", "zoom", "paragraph", "font", "size", "marks",
          "colour", "align", "indent", "spacing", "view", "outline", "aids", "setup", "comment", "fragments",
        ],
        "toolbar.hidden": ["link"],
      }),
    );
  });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await create(page, "Old toolbar");

  const labels = await bar(page).evaluate((el) =>
    [...el.querySelectorAll(":scope > .toolbar-group button[aria-label]")].map((b) => b.getAttribute("aria-label")),
  );
  expect(errors).toEqual([]);
  // Lists stayed right after Undo/Redo and right before Insert; Insert is NOT hidden by old hidden "link".
  const listsAt = labels.indexOf("Lists");
  const insertAt = labels.indexOf("Insert");
  const zoomAt = labels.indexOf("Editor zoom");
  expect(listsAt).toBeGreaterThan(-1);
  expect(insertAt).toBe(listsAt + 1);
  expect(zoomAt).toBeGreaterThan(insertAt);
});

test("a disabled ToolbarMenu row is skipped by arrows and never runs on click or Enter", async ({ page }) => {
  const built = await esbuild.build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { Link, Table } from "lucide-react";
        import { ToolbarMenu } from "./src/toolbar/ToolbarMenu";
        window.__ran = [];
        const t = {
          ic: "toolbar-icon slot-toolbar",
          mp: {},
          inMore: false,
          editor: { view: { focus() {} } },
          setPanel() {},
        };
        const rows = [
          { id: "off", label: "Disabled row", icon: Link, disabled: true, run: () => window.__ran.push("off") },
          { id: "on", label: "Enabled row", icon: Table, run: () => window.__ran.push("on") },
        ];
        createRoot(document.getElementById("root")).render(
          React.createElement(ToolbarMenu, { t, label: "TestMenu", icon: Link, role: "menu", iconColumn: true, rows })
        );
      `,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    loader: { ".css": "empty" },
  });
  const code = built.outputFiles[0].text;
  await page.setContent(
    '<style>.toolbar-anchor{position:relative;display:inline-flex}.popover{position:absolute;top:100%;left:0;display:flex;flex-direction:column;min-width:200px;white-space:nowrap}button[role="menuitem"]{display:flex;width:100%;padding:6px 12px}</style><div id="root"></div>',
  );
  await page.addScriptTag({ content: code });

  const trigger = page.getByRole("button", { name: "TestMenu", exact: true });
  await trigger.focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.getByRole("menu", { name: "TestMenu", exact: true });
  await expect(menu).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));

  const off = menu.getByRole("menuitem", { name: "Disabled row", exact: true });
  const on = menu.getByRole("menuitem", { name: "Enabled row", exact: true });
  await expect(off).toHaveAttribute("aria-disabled", "true");
  // ArrowDown skips the disabled row and lands on the enabled row.
  await expect(on).toBeFocused();

  // Clicking the disabled row does not run it and leaves the menu open.
  await off.click({ force: true });
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __ran: string[] }).__ran)).toEqual([]);

  // Focusing it directly and pressing Enter/Space does not run it either.
  await off.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press(" ");
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __ran: string[] }).__ran)).toEqual([]);

  // Clicking the enabled row does run it.
  await on.click();
  expect(await page.evaluate(() => (window as unknown as { __ran: string[] }).__ran)).toEqual(["on"]);
});
