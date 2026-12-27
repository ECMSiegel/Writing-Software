import { expect, test } from "@playwright/test";

// PIX: the page a browser too old for the app gets (boot.js) is a readable column with room round it.
const SIZES = [[2560, 1415], [1240, 840], [390, 844]] as const;

test("the too-old page stands in a column, clear of the window's edges", async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
  });
  await page.goto("/");
  await expect(page.locator("#root")).toContainText("This browser is too old for Writing Software.");
  const wrong: string[] = [];
  await page.emulateMedia({ colorScheme: "light" });
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: info.outputPath(`f4-too-old-${width}x${height}.png`) });
    const at = await page.locator("#root").evaluate((root) => {
      const range = document.createRange();
      range.selectNodeContents(root);
      const r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, width: r.width };
    });
    const label = `${width}x${height}`;
    if (at.left < 23 || width - at.right < 23) wrong.push(`${label}: ${at.left} px from the left, ${width - at.right} from the right`);
    if (at.top < 23) wrong.push(`${label}: ${at.top} px from the top`);
    if (at.width > 480) wrong.push(`${label}: a line of ${at.width} px`);
    if (Math.abs(at.left - (width - at.right)) > (width > 500 ? 60 : 400)) wrong.push(`${label}: not in the middle`);
  }
  expect(wrong).toEqual([]);
});
