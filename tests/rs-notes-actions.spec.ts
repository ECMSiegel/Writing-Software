import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// RS-6: while a source is open, the acquisition links (Capture quote, Enter manually, Upload PDF, Import file) and the
// Zotero button take the text colour, so the open source's Cite here is the one accent action; with none open they are
// accent as before. On Notes, "Delete note" stays on its dropdown's row, set --space-5 off it (RS-D12). Scenes "Sources"
// (L079) and "Rules, notes and folder" measure where a saved source and each Delete note sit.

const panelOf = (page: Page) => page.locator(".research-panel");
const tab = (page: Page, name: string) => panelOf(page).getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });
const ACQUIRE = ["Capture quote", "Enter manually", "Upload PDF", "Import file", "Connect local Zotero"];

async function setUp(page: Page, title: string, count: number) {
  await page.goto("/");
  await create(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panelOf(page)).toBeVisible();
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`, type: "book", title: `Source number ${i + 1}`, author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press", issued: { "date-parts": [[2000 + i]] },
  }));
  await panelOf(page).getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({ name: "six.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(items)) });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(panelOf(page).locator("button.source-toggle.row")).toHaveCount(count);
}

/** The computed colours of the acquisition links and Cite here, with the panel's text and accent colours resolved by probes. */
const colours = (page: Page) =>
  page.evaluate((names) => {
    const panel = document.querySelector<HTMLElement>(".research-panel")!;
    const probe = (value: string) => {
      const el = document.createElement("span");
      el.style.color = value;
      panel.appendChild(el);
      const colour = getComputedStyle(el).color;
      el.remove();
      return colour;
    };
    const button = (name: string) => [...panel.querySelectorAll("button")].find((b) => b.textContent!.trim() === name);
    return {
      text: probe("var(--text)"), accent: probe("var(--accent)"),
      links: Object.fromEntries(names.map((name) => [name, button(name) ? getComputedStyle(button(name)!).color : "missing"])),
      cite: button("Cite here") ? getComputedStyle(button("Cite here")!).color : "missing",
    };
  }, ACQUIRE);

/** Notes: each note's dropdown and Delete note boxes, the gap between them, and --space-5 resolved by a probe. */
const notes = (page: Page) =>
  page.evaluate(() => {
    const panel = document.querySelector<HTMLElement>(".research-panel")!;
    const probe = document.createElement("div");
    probe.style.width = "var(--space-5)";
    panel.appendChild(probe);
    const space5 = probe.getBoundingClientRect().width;
    probe.remove();
    const items = [...panel.querySelectorAll<HTMLElement>(".note-item")];
    const body = document.querySelector(".research-body")!.getBoundingClientRect();
    return {
      space5,
      body: { top: body.top, bottom: body.bottom },
      items: items.map((item) => {
        const drop = item.querySelector(".note-source-field .dropdown-button")!.getBoundingClientRect();
        const del = [...item.querySelectorAll("button")].find((b) => b.textContent!.trim() === "Delete note")!.getBoundingClientRect();
        const box = item.getBoundingClientRect();
        const first = item.querySelector("textarea")!.getBoundingClientRect();
        return {
          gap: del.left - drop.right,
          sameRow: del.top < drop.bottom && del.bottom > drop.top,
          inside: del.left >= box.left && del.right <= box.right && del.top >= box.top && del.bottom <= box.bottom,
          del: { left: del.left, right: del.right, top: del.top, bottom: del.bottom },
          box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
          first: { top: first.top, bottom: first.bottom },
        };
      }),
    };
  });

async function addNotes(page: Page, count: number) {
  await tab(page, "Notes").click();
  for (let i = 0; i < count; i++) {
    await panelOf(page).getByRole("button", { name: "Add note", exact: true }).click();
    await panelOf(page).locator(".note-item textarea").nth(i).fill(`Note number ${i + 1}: a line of thought to keep.`);
  }
  await expect(panelOf(page).locator(".note-item")).toHaveCount(count);
}

test("acquisition links are quiet while a source is open; Cite here stays the accent", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await setUp(page, "RS-6 colours", 6);
  const closed = await colours(page);
  expect(closed.text).not.toBe(closed.accent);
  for (const name of ACQUIRE) expect.soft(closed.links[name], `${name} with no source open`).toBe(closed.accent);
  await panelOf(page).locator("button.source-toggle.row").first().click();
  const open = await colours(page);
  for (const name of ACQUIRE) expect.soft(open.links[name], `${name} with a source open`).toBe(open.text);
  expect.soft(open.cite, "Cite here with a source open").toBe(open.accent);
  // Closing the source brings the accent back.
  await panelOf(page).locator("button.source-toggle.row").first().click();
  const again = await colours(page);
  for (const name of ACQUIRE) expect.soft(again.links[name], `${name} after closing the source`).toBe(again.accent);
});

test("Delete note sits --space-5 off its dropdown, on the same row", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await setUp(page, "RS-6 note gap", 2);
  await addNotes(page, 1);
  const n = await notes(page);
  console.log(`RS-6 Delete note gap: ${n.items[0].gap.toFixed(2)} px, --space-5 ${n.space5} px`);
  expect(n.items[0].sameRow, "Delete note on the dropdown's row").toBe(true);
  expect(Math.abs(n.items[0].gap - n.space5), "gap equals --space-5").toBeLessThanOrEqual(0.5);
});

test("scene Sources (L079): back on Sources, the first saved source is near the top of the body", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await setUp(page, "RS-6 sources scene", 6);
  await tab(page, "Notes").click();
  await tab(page, "Sources").click();
  const distance = await page.evaluate(() => {
    const body = document.querySelector(".research-body")!.getBoundingClientRect();
    const row = document.querySelector(".research-panel button.source-toggle.row")!.getBoundingClientRect();
    return row.top - body.top;
  });
  console.log(`RS-6 first saved source row: ${distance.toFixed(1)} px below the top of .research-body`);
  expect(distance).toBeLessThanOrEqual(420);
});

test("scene Rules, notes and folder: each Delete note belongs to its own note; a rail jump shows the note whole", async ({ page }) => {
  // 600 px high so that three notes overflow the body and the rail shows (as tests/rs-rail-open.spec.ts).
  await page.setViewportSize({ width: 1240, height: 600 });
  await setUp(page, "RS-6 notes scene", 2);
  await addNotes(page, 3);
  const n = await notes(page);
  n.items.forEach((item, i) => {
    expect.soft(item.inside, `note ${i + 1}: Delete note inside its .note-item`).toBe(true);
    expect.soft(item.sameRow, `note ${i + 1}: Delete note on its dropdown's row`).toBe(true);
    n.items.forEach((other, j) => {
      if (j === i) return;
      const d = item.del, b = other.box;
      expect.soft(d.left >= b.left && d.right <= b.right && d.top >= b.top && d.bottom <= b.bottom, `note ${i + 1}'s Delete note inside note ${j + 1}`).toBe(false);
    });
  });
  const rail = page.locator(".research-rail .spy-rail .spy-line");
  await expect(rail.first()).toBeVisible();
  await rail.nth(1).click();
  await expect.poll(async () => {
    const after = await notes(page);
    const second = after.items[1];
    return second.first.top >= after.body.top - 0.5 && second.del.bottom <= after.body.bottom + 0.5;
  }, { message: "the second note's first control and its Delete note are both in view" }).toBe(true);
});

// SHOTS: 2560 x 1415 first, then 1240 x 840; light and dark. Sources with a source open ("Is a saved source the first
// thing under the links?" and which links are quiet), then Notes with three notes ("Which note does this Delete note
// belong to?").
for (const scheme of ["light", "dark"] as const) {
  test(`pictures: ${scheme}`, async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 2560, height: 1415 });
    await setUp(page, `RS-6 shots ${scheme}`, 6);
    await addNotes(page, 3);
    await tab(page, "Sources").click();
    await panelOf(page).locator("button.source-toggle.row").first().click();
    for (const [w, h] of [[2560, 1415], [1240, 840]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await tab(page, "Sources").click();
      await page.locator(".research-body").evaluate((el) => { el.scrollTop = 0; });
      await page.mouse.move(5, 5);
      await page.screenshot({ path: testInfo.outputPath(`sources-open-${w}x${h}-${scheme}.png`) });
      await tab(page, "Notes").click();
      await page.mouse.move(5, 5);
      await page.screenshot({ path: testInfo.outputPath(`notes-${w}x${h}-${scheme}.png`) });
    }
  });
}

// L3: "Add a source" and "Used in" fold with FoldSection and remember their state; older 0.7.0 keys keep working.
test("L3: Add a source folds, persists, and leaves Tab order; Used in folds and persists", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
  });
  await page.setViewportSize({ width: 1240, height: 840 });
  await setUp(page, "L3 fold state", 2);
  const panel = panelOf(page);

  const addToggle = panel.getByRole("button", { name: "Add a source", exact: true });
  await expect(addToggle).toHaveClass(/fold-row/);
  await expect(addToggle).toHaveAttribute("aria-expanded", "true");

  // Headings are drawn in --text, not --accent.
  const headingColours = await panel.evaluate(() => {
    const probe = (v: string) => {
      const s = document.createElement("span");
      s.style.color = v;
      document.querySelector(".research-panel")!.appendChild(s);
      const c = getComputedStyle(s).color;
      s.remove();
      return c;
    };
    return { text: probe("var(--text)"), accent: probe("var(--accent)") };
  });
  expect(headingColours.text).not.toBe(headingColours.accent);
  expect(await addToggle.evaluate((el) => getComputedStyle(el).color)).toBe(headingColours.text);

  // Fold Add a source: its fields leave Tab order and stay folded after reload.
  await addToggle.click();
  await expect(addToggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel.getByRole("textbox", { name: "DOI, ISBN, or web address" })).toBeHidden();
  await addToggle.focus();
  await page.keyboard.press("Tab");
  const afterTab = await page.evaluate(() => document.activeElement?.closest("#addSource-body") !== null);
  expect(afterTab, "Tab must skip folded Add a source body").toBe(false);

  // Fold Used in on the first source and reload.
  await panel.locator("button.source-toggle.row").first().click();
  const usedInToggle = panel.locator("section.used-in").getByRole("button", { name: "Used in", exact: true });
  await expect(usedInToggle).toHaveClass(/fold-row/);
  await expect(usedInToggle).toHaveAttribute("aria-expanded", "true");
  expect(await usedInToggle.evaluate((el) => getComputedStyle(el).color)).toBe(headingColours.text);
  await usedInToggle.click();
  await expect(usedInToggle).toHaveAttribute("aria-expanded", "false");

  await page.reload();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add a source", exact: true })).toHaveAttribute("aria-expanded", "false");
  await panel.locator("button.source-toggle.row").first().click();
  await expect(panel.locator("section.used-in").getByRole("button", { name: "Used in", exact: true })).toHaveAttribute("aria-expanded", "false");
});

test("L3: stored 0.7.0 collapse keys still fold Note and Used in, and Citation rules starts folded", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.researchCollapsed", JSON.stringify({ note: true, usedIn: true }));
  });
  await page.setViewportSize({ width: 1240, height: 840 });
  await setUp(page, "L3 legacy keys", 2);
  const panel = panelOf(page);
  await panel.locator("button.source-toggle.row").first().click();
  const noteToggle = panel.locator(".citation-previews").getByRole("button", { name: "Note", exact: true });
  const usedInToggle = panel.locator("section.used-in").getByRole("button", { name: "Used in", exact: true });
  await expect(noteToggle).toHaveAttribute("aria-expanded", "false");
  await expect(usedInToggle).toHaveAttribute("aria-expanded", "false");
  await expect(panel.locator(".citation-rules").getByRole("button", { name: "Citation rules", exact: true })).toHaveAttribute("aria-expanded", "false");
});

test("L3: lookup row uses field-row, links use settings-text-action, all fit at 260 px, and fade updates on fold", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.asidePanelWidth", "260");
  });
  await page.setViewportSize({ width: 1240, height: 600 });
  await setUp(page, "L3 260px layout", 6);
  const panel = panelOf(page);
  await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");

  // Shared classes.
  await expect(panel.locator(".research-lookup")).toHaveClass(/field-row/);
  for (const name of ["Capture quote", "Enter manually", "Upload PDF", "Import file"]) {
    await expect(panel.getByRole("button", { name, exact: true })).toHaveClass(/settings-text-action/);
  }
  const privacy = panel.locator(".research-add p.quiet-note");
  await expect(privacy).toBeVisible();

  // Everything inside Add a source lies within the aside at 260 px.
  const outside = await page.evaluate(() => {
    const aside = document.querySelector(".research-aside")!.getBoundingClientRect();
    const els = [
      document.querySelector(".research-lookup input")!,
      document.querySelector(".research-lookup button")!,
      document.querySelector(".research-add p.quiet-note")!,
      ...document.querySelectorAll(".research-actions button"),
      ...document.querySelectorAll(".zotero-refresh-section button"),
    ];
    return els.flatMap((el) => {
      const r = el.getBoundingClientRect();
      const bad: string[] = [];
      if (r.left < aside.left - 0.5) bad.push(`${el.textContent?.trim() || el.tagName} left by ${(aside.left - r.left).toFixed(1)}`);
      if (r.right > aside.right + 0.5) bad.push(`${el.textContent?.trim() || el.tagName} right by ${(r.right - aside.right).toFixed(1)}`);
      return bad;
    });
  });
  expect(outside).toEqual([]);

  // watchScrollFade(scroller, "y", true): folding Add a source updates the scroll fade on .research-body.
  const body = panel.locator(".research-body");
  await expect(body).toHaveAttribute("data-scroll-bottom", "1");
  // Shrink the list so folding Add a source makes it fit (no scroll), proving hidden changes are observed.
  await page.evaluate(() => {
    const list = document.querySelectorAll(".source-item");
    list.forEach((el, i) => { if (i >= 2) (el as HTMLElement).style.display = "none"; });
  });
  // L4: the block under the list adds to its height, and engines differ: a window that leaves it 20 px too tall.
  // The list goes back to its top first: where it was scrolled to would hide the fade at its bottom.
  const over = await body.evaluate((el) => { el.scrollTop = 0; return el.scrollHeight - el.clientHeight; });
  await page.setViewportSize({ width: 1240, height: 600 + over - 20 });
  await expect(body).toHaveAttribute("data-scroll-bottom", "1");
  await panel.getByRole("button", { name: "Add a source", exact: true }).click();
  await expect(body).not.toHaveAttribute("data-scroll-bottom");
});
