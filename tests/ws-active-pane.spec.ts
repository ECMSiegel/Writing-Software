import { test, expect, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { textPdf } from "../src/research/pdf/testPdfs";

// WS-6: the focused pane's title is bold in the normal colour; the other titles are regular and muted.
// Also checks that the top bar, the formatting bar and the footer follow the focused pane (WS-k, review V4),
// that focus on a divider keeps the bold title, and that a PDF pane beside a writing pane never takes the bold title.

const PAGE_SIZE = { width: 1800, height: 900 };

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
const beside = (page: Page, title: string) => row(page, title).click({ modifiers: ["ControlOrMeta"] });
const crumb = (page: Page) => page.getByRole("button", { name: "Rename section" });
const editor = (page: Page, side: "left" | "middle" | "right") =>
  page.getByRole("textbox", {
    name: side === "left" ? "Writing editor" : `Writing editor, ${side} pane`,
    exact: side === "left",
  });
const focusedTitle = (page: Page) =>
  page.locator('.split-pane[data-focused] .split-pane-title');

/** The computed colour of a CSS token, as the browser draws it (rgb(...)). */
const tokenColour = (page: Page, token: string) =>
  page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, token);

async function twoPanes(page: Page) {
  await page.goto("/");
  await createProject(page, "Active pane fixture");
  await addSection(page, "Bravo");
  await addSection(page, "Alpha");
  await row(page, "Alpha").click();
  await beside(page, "Bravo");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
}

/** Every title's weight and colour, left to right, with the focused flag. */
async function titleStyles(page: Page) {
  return page.locator(".split-pane").evaluateAll((panes) =>
    panes.map((pane) => {
      const title = pane.querySelector(".split-pane-title") as HTMLElement;
      const style = getComputedStyle(title);
      return { focused: pane.hasAttribute("data-focused"), weight: style.fontWeight, colour: style.color };
    }),
  );
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(PAGE_SIZE);
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("(a) the focused title is bold in the normal colour; the other titles are regular and muted", async ({ page }) => {
  await twoPanes(page);
  const text = await tokenColour(page, "--text");
  const muted = await tokenColour(page, "--muted");
  const styles = await titleStyles(page);
  expect(styles).toEqual([
    { focused: false, weight: "400", colour: muted },
    { focused: true, weight: "700", colour: text },
  ]);
});

test("(b) clicking into the other pane swaps the bold title", async ({ page }) => {
  await twoPanes(page);
  await editor(page, "left").click();
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  const styles = await titleStyles(page);
  expect(styles.map((s) => s.weight)).toEqual(["700", "400"]);
});

test("(c) the header height and the close button do not move on the swap", async ({ page }) => {
  await twoPanes(page);
  const measure = () =>
    page.locator(".split-pane").evaluateAll((panes) =>
      panes.map((pane) => {
        const header = (pane.querySelector(".split-pane-header") as HTMLElement).getBoundingClientRect();
        const close = (pane.querySelector(".split-close") as HTMLElement).getBoundingClientRect();
        return { height: header.height, closeX: close.x };
      }),
    );
  const before = await measure();
  await editor(page, "left").click();
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  const after = await measure();
  for (let i = 0; i < before.length; i++) {
    expect(Math.abs(after[i].height - before[i].height)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(after[i].closeX - before[i].closeX)).toBeLessThanOrEqual(0.5);
  }
});

test("(d) the top bar's section name is the focused pane's title after each swap", async ({ page }) => {
  await twoPanes(page);
  await expect(crumb(page)).toHaveText("Bravo");
  await editor(page, "left").click();
  await expect(crumb(page)).toHaveText("Alpha");
  await expect(focusedTitle(page)).toHaveText("Alpha");
});

test("(e) the formatting bar and the footer word count follow the focused pane", async ({ page }) => {
  await twoPanes(page);
  const left = editor(page, "left");
  const right = editor(page, "right");
  await left.click();
  await page.keyboard.type("Left words here now");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(left.locator("strong")).toHaveText("Left words here now");
  await right.click();
  await page.keyboard.type("Right");
  await expect(right).toContainText("Right");
  // Caret in the right pane: plain text, so the shared Bold button is not pressed.
  await expect(page.locator(".split-toolbar .format-bar").getByRole("button", { name: /^Bold/ })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator('.pane-footer[data-side="right"] .pane-footer-words')).toContainText("1 words");
  // Caret back in the bold left pane: Bold is pressed, and the footer shows the left pane's count.
  await left.click();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".split-toolbar .format-bar").getByRole("button", { name: /^Bold/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.pane-footer[data-side="left"] .pane-footer-words')).toContainText("4 words");
});

test("(f) focus on a divider or an open formatting menu keeps the bold title on the pane that had focus", async ({ page }) => {
  await twoPanes(page);
  await editor(page, "left").click();
  await page.locator(".split-divider").first().focus();
  let styles = await titleStyles(page);
  expect(styles.map((s) => s.weight)).toEqual(["700", "400"]);
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");
  await editor(page, "left").click();
  await page.getByRole("button", { name: "Font family", exact: true }).click();
  await expect(page.getByRole("listbox", { name: "Font family" })).toBeVisible();
  styles = await titleStyles(page);
  expect(styles.map((s) => s.weight)).toEqual(["700", "400"]);
  expect(await page.locator(".split-pane-title").evaluateAll((els) => els.filter((e) => getComputedStyle(e).fontWeight === "700").length)).toBe(1);
});

test("(g) a PDF beside one writing pane never takes the bold title", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.goto("/");
  await createProject(page, "Active pane PDF");
  await addSection(page, "Alpha");
  await row(page, "Alpha").click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "ws.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["Page 1", "Plain filler text only."]])),
  });
  await source.locator("details.source-more").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
  });
  await expect(source.getByText("ws.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const pdfFind = page.getByRole("textbox", { name: "Find in this PDF", exact: true });
  await expect(pdfFind).toBeVisible();
  await pdfFind.focus();
  const writing = page.locator(".split-pane").filter({ has: page.locator(".split-pane-title", { hasText: "Alpha" }) });
  const pdf = page.locator(".split-pane").filter({ has: page.locator(".split-pane-title", { hasText: "ws.pdf" }) });
  await expect(writing).toHaveCount(1);
  await expect(pdf).toHaveCount(1);
  await expect(writing.locator(".split-pane-title")).toHaveCSS("font-weight", "700");
  await expect(pdf.locator(".split-pane-title")).toHaveCSS("font-weight", "400");
  expect(await pdf.locator(".split-pane-title").evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColour(page, "--muted"));
});

test("(i) three panes at 1800 x 1000: one bold title, it moves with each click, and the headers stay still", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto("/");
  await createProject(page, "Active pane three");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await beside(page, "Three");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two", "Three"]);
  const text = await tokenColour(page, "--text");
  const muted = await tokenColour(page, "--muted");
  const measure = () =>
    page.locator(".split-pane").evaluateAll((panes) =>
      panes.map((pane) => {
        const header = (pane.querySelector(".split-pane-header") as HTMLElement).getBoundingClientRect();
        const close = (pane.querySelector(".split-close") as HTMLElement).getBoundingClientRect();
        return { height: header.height, closeX: close.x };
      }),
    );
  const sides = ["left", "middle", "right"] as const;
  // The new right pane has focus: its title alone is bold in the normal colour.
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
  expect(await titleStyles(page)).toEqual(
    sides.map((s) => (s === "right" ? { focused: true, weight: "700", colour: text } : { focused: false, weight: "400", colour: muted })),
  );
  const before = await measure();
  for (const side of sides) {
    await editor(page, side).click();
    await expect(page.locator(`.split-pane[data-side="${side}"]`)).toHaveAttribute("data-focused", "");
    expect(await titleStyles(page)).toEqual(
      sides.map((s) => (s === side ? { focused: true, weight: "700", colour: text } : { focused: false, weight: "400", colour: muted })),
    );
    const after = await measure();
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(after[i].height - before[i].height)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(after[i].closeX - before[i].closeX)).toBeLessThanOrEqual(0.5);
    }
  }
});

// SHOTS: two panes at the sizes in the card (862 x 682 brings 850 x 600 with it), Plain and Color, light and dark,
// with focus in the left and in the right pane.
const SHOT_SIZES = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
];

test("(h) pictures of two panes, Plain and Color, light and dark, focus left and right", async ({ page }, testInfo) => {
  await page.goto("/");
  await createProject(page, "Active pane shots");
  await addSection(page, "Bravo");
  await addSection(page, "Alpha");
  await row(page, "Alpha").click();
  await beside(page, "Bravo");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  for (const palette of ["Plain", "Color"] as const) {
    await page.setViewportSize(PAGE_SIZE);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    for (const size of SHOT_SIZES) {
      await page.setViewportSize(size);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        for (const side of ["left", "right"] as const) {
          await editor(page, side).click();
          await expect(page.locator(`.split-pane[data-side="${side}"]`)).toHaveAttribute("data-focused", "");
          await page.screenshot({
            path: testInfo.outputPath(`ws6-${palette}-${size.width}x${size.height}-${scheme}-focus-${side}.png`),
          });
        }
      }
    }
  }
});
