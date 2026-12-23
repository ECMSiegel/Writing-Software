import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// LK-6: a measurement, not a fix. For each look, the page (first `.is-paged .page-sheet`) against the desk
// (`.is-paged`, or the nearest ancestor that paints a background): colours, shadow, top border and their WCAG
// contrast ratio, logged for the notes; plus pictures at 2560 x 1415 and 1240 x 840 for the question
// "where is the page's left edge, and is it as easy to find as in Paper?". It asserts only that both colours
// were read and that page and desk differ.

const CASES = [
  ["default", "light"], ["default", "dark"],
  ["paper", "light"], ["sepia", "light"],
  ["night", "light"], ["night", "dark"],
  ["high-contrast", "light"], ["high-contrast", "dark"],
] as const;
const SIZES = [[2560, 1415], [1240, 840]] as const;

async function chooseLook(page: Page, id: string) {
  await page.addInitScript((value) => {
    if (value !== "default") localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": value }) }));
    localStorage.setItem("folio.workspace.ruler", "false");
    localStorage.setItem("folio.workspace.side-ruler", "false");
  }, id);
}

const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
function luminance([r, g, b]: number[]) {
  const ch = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
const ratio = (a: string, b: string) => {
  const [x, y] = [luminance(rgb(a)), luminance(rgb(b))].sort((p, q) => q - p);
  return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
};

for (const [look, scheme] of CASES) {
  test(`page edge in ${look} (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: SIZES[0][0], height: SIZES[0][1] });
    await chooseLook(page, look);
    await create(page, `Edge ${look} ${scheme}`);
    const editor = page.getByRole("textbox", { name: "Writing editor" }).first();
    await editor.fill("A paragraph of prose to show where the page sits on the desk. ".repeat(6));
    await setPageView(page, true);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await expect(page.locator(".is-paged .page-sheet").first()).toBeVisible();
    await page.waitForTimeout(600); // the editor's dimming transition
    const read = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>(".is-paged .page-sheet")!;
      const s = getComputedStyle(sheet);
      const opaque = (v: string) => v !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(v);
      let desk: HTMLElement | null = document.querySelector<HTMLElement>(".is-paged");
      while (desk && !opaque(getComputedStyle(desk).backgroundColor)) desk = desk.parentElement;
      return {
        page: s.backgroundColor, shadow: s.boxShadow, borderTop: s.borderTopWidth,
        desk: desk ? getComputedStyle(desk).backgroundColor : "",
        deskFrom: desk ? desk.className.split(" ").slice(0, 2).join(".") : "",
      };
    });
    const measured = { look, scheme, ...read, ratio: read.page && read.desk ? ratio(read.page, read.desk) : 0 };
    console.log(`LK-6 ${JSON.stringify(measured)}`);
    testInfo.annotations.push({ type: "page edge", description: JSON.stringify(measured) });
    expect(read.page).not.toBe("");
    expect(read.desk).not.toBe("");
    expect(read.page, "page and desk have the same colour").not.toBe(read.desk);
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      await page.screenshot({ path: testInfo.outputPath(`page-edge-${look}-${scheme}-${w}x${h}.png`) });
    }
  });
}
