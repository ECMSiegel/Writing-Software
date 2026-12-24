import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// ED-13: in the Read view a footnote number is a Tab stop and shows its note while it has keyboard focus.

async function setUp(page: Page, noteText: string, body = "Evidence here.") {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await create(page, "Read peek project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(body);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote 1 text").fill(noteText);
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const marker = page.locator(".manuscript-read [data-footnote-id]").first();
  await expect(marker).toBeVisible();
  return marker;
}
const peek = (page: Page) => page.locator(".note-peek");

async function tabToMarker(page: Page) {
  for (let i = 0; i < 60; i++) {
    const on = await page.evaluate(() => !!document.activeElement?.closest?.(".manuscript-read [data-footnote-id]"));
    if (on) return;
    await page.keyboard.press("Tab");
    // A field the Tab has just left reports its selection a moment later, and that would close the note of the number
    // reached by the next Tab: a person's presses are never that close.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  }
  throw new Error("Tab never reached the footnote number");
}

test("Tab reaches a footnote number in Read view and its note shows; Escape hides it", async ({ page }, testInfo) => {
  await setUp(page, "Read peek words");
  await tabToMarker(page);
  await expect(peek(page)).toContainText("Read peek words");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`read-peek-focus-${scheme}.png`) });
  }
  await page.keyboard.press("Escape");
  await expect(peek(page)).toHaveCount(0);
});

test("Tab on past the number hides the note", async ({ page }) => {
  await setUp(page, "Read peek words");
  await tabToMarker(page);
  await expect(peek(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(peek(page)).toHaveCount(0);
});

test("a mouse click on the number leaves no stuck peek", async ({ page }) => {
  const marker = await setUp(page, "Read peek words");
  await marker.click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await expect(peek(page)).toHaveCount(0);
});

// RD-9: the written focus ring (design-system "States": 2 px accent square ring), and the margin
// note's level with its number.
test("a focused footnote number in Read has the app's own 2 px accent square ring", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  await setUp(page, "Read peek words");
  await tabToMarker(page);
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const probe = document.createElement("span");
    probe.style.color = "var(--accent)";
    document.body.appendChild(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const cs = getComputedStyle(el);
    // The ring is drawn offset + width outside the number's box; the character before it ends at its left edge.
    let before: Node | null = null;
    const walker = document.createTreeWalker(el.closest("p") ?? document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (el.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING && n.textContent) before = n;
    }
    let prevRight = NaN;
    if (before) {
      const range = document.createRange();
      range.setStart(before, before.textContent!.length - 1);
      range.setEnd(before, before.textContent!.length);
      prevRight = range.getBoundingClientRect().right;
    }
    return {
      style: cs.outlineStyle,
      width: cs.outlineWidth,
      color: cs.outlineColor,
      offset: parseFloat(cs.outlineOffset),
      accent,
      ringLeft: el.getBoundingClientRect().left - parseFloat(cs.outlineOffset) - parseFloat(cs.outlineWidth),
      prevRight,
    };
  });
  console.log("RD-9 ring", JSON.stringify(ring));
  expect(ring.style).toBe("solid");
  expect(ring.width).toBe("2px");
  expect(ring.color).toBe(ring.accent);
  expect(Number.isNaN(ring.prevRight), "found the character before the number").toBe(false);
  // Measured, not asserted (Default 15: the number takes the written ring): how far the ring's left
  // edge reaches over the character before the number, in px.
  const overlap = ring.prevRight - ring.ringLeft;
  console.log(`RD-9 ring reaches ${overlap.toFixed(2)} px over the preceding character`);
  await testInfo.attach("ring-overlap", { body: `${overlap.toFixed(2)} px`, contentType: "text/plain" });

  // Pictures: the ring and the note, at the owner's size first (2560 x 1415), then 1240 x 840,
  // across Plain and Color (Default look), then Paper, Sepia, Night and High contrast.
  const variants: ReadonlyArray<{ label: string; palette: "Plain" | "Color"; look: string; schemes: readonly ("light" | "dark")[] }> = [
    { label: "plain", palette: "Plain", look: "Default", schemes: ["light", "dark"] },
    { label: "color", palette: "Color", look: "Default", schemes: ["light", "dark"] },
    { label: "paper", palette: "Plain", look: "Paper", schemes: ["light"] },
    { label: "sepia", palette: "Plain", look: "Sepia", schemes: ["light"] },
    { label: "night", palette: "Plain", look: "Night", schemes: ["light", "dark"] },
    { label: "high-contrast", palette: "Plain", look: "High contrast", schemes: ["light", "dark"] },
  ];
  for (const v of variants) {
    await page.setViewportSize({ width: 1240, height: 840 });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: v.palette, exact: true }).click();
    // The dropdown by its row: the group above it is a button named Look too.
    await page.locator('[data-setting="look.id"] .dropdown-button').click();
    await page.getByRole("listbox").getByRole("option", { name: v.look, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);

    for (const [w, h] of [[2560, 1415], [1240, 840]] as const) {
      await page.setViewportSize({ width: w, height: h });
      for (const scheme of v.schemes) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await tabToMarker(page);
        await page.screenshot({ path: testInfo.outputPath(`read-ring-${v.label}-${w}x${h}-${scheme}.png`) });
      }
    }
  }
});

const LONG = "Evidence for the claim runs on for a good while so that the line wraps. ".repeat(12).trim();

for (const [name, body] of [["first line", "Evidence here."], ["later line", LONG]] as const) {
  test(`the margin note is level with its number, on the ${name}`, async ({ page }) => {
    await setUp(page, "Read peek words", body);
    if (name === "later line") {
      const lower = await page.evaluate(() => {
        const m = document.querySelector(".manuscript-read [data-footnote-id]") as HTMLElement;
        const p = m.closest("p") as HTMLElement;
        return m.getBoundingClientRect().top - p.getBoundingClientRect().top;
      });
      expect(lower, "the number is below the paragraph's first line").toBeGreaterThan(30);
    }
    // Start from a click in the paragraph so the Tab path does not pass through the sidebar search field:
    // that field's own selectionchange arrives late and closes a keyboard peek (seen with the long paragraph).
    await page.locator(".manuscript-read p").first().click({ position: { x: 5, y: 5 } });
    await page.waitForTimeout(400);
    await tabToMarker(page);
    await expect(peek(page)).toBeVisible();
    const { noteTop, numberTop } = await page.evaluate(() => ({
      noteTop: document.querySelector(".note-peek")!.getBoundingClientRect().top,
      numberTop: (document.activeElement as HTMLElement).getBoundingClientRect().top,
    }));
    expect(Math.abs(noteTop - numberTop), `${name}: note top ${noteTop}, number top ${numberTop}`).toBeLessThanOrEqual(2);
  });
}
