// In a window as narrow as a phone every control in Settings can be seen, whole and wide enough to use.
import { expect, test } from "@playwright/test";
import { openProject } from "./print-page";

for (const width of [390, 600, 601]) test(`every control in Settings shows in a window ${width} px wide`, async ({ page }) => {
  await openProject(page);
  await page.setViewportSize({ width, height: 844 });
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  const tabs = await settings.getByRole("tab").allInnerTexts();
  for (const [i, tab] of tabs.entries()) {
    // By the arrow keys: a tab at the end of the strip can be out of sight.
    if (i) await settings.getByRole("tab", { name: tabs[i - 1], exact: true }).press("ArrowRight");
    await expect(settings.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
    const shut = settings.locator(".tabs-panel :is(h2, h3) button[aria-expanded=false]");
    while (await shut.count()) await shut.first().click();
    const narrow = await settings.locator(".tabs-panel").evaluate((panel) => {
      const edge = panel.getBoundingClientRect();
      return [...panel.querySelectorAll<HTMLElement>("button, input, textarea, .quiet-note")].filter((e) => e.checkVisibility()).flatMap((e) => {
        const r = e.getBoundingClientRect(), short = e.matches('.dropdown-button, input[type="text"], input[type="date"], .quiet-note') && r.width < 100;
        return short || r.left < edge.left - 8 || r.right > edge.right + 8 ? [`${e.className} "${e.getAttribute("aria-label") ?? e.textContent}" ${Math.round(r.left)} to ${Math.round(r.right)}, panel ${Math.round(edge.left)} to ${Math.round(edge.right)}`] : [];
      });
    });
    expect(narrow, tab).toEqual([]);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ph${width}-${tab}.png` });
  }
});
