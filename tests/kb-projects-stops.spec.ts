import { expect, test, type Page } from "@playwright/test";

// KB-10: every Tab stop on the Projects page has a box and a visible mark (ring or shared emphasis).

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
}

test("every Tab stop after Recently deleted has a box and a mark", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  for (const title of ["One", "Two", "Three", "Four", "Five"]) await createProject(page, title);
  await expect(page.locator(".project-row")).toHaveCount(5);
  await page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Five", exact: true }) }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  const trash = page.getByRole("button", { name: /Recently deleted \(1\)/ });
  await expect(trash).toBeVisible();
  await trash.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(trash).toBeFocused();

  const stops: string[] = [];
  const unmarked: string[] = [];
  let wraps = 0;
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return { body: true } as const;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const name = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || "";
      return {
        body: false,
        tag: el.tagName.toLowerCase(),
        cls: el.className.toString(),
        name,
        w: r.width,
        h: r.height,
        fv: el.matches(":focus-visible"),
        outline: cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0,
        shadow: cs.textShadow !== "none" || cs.boxShadow !== "none",
      };
    });
    if (s.body) {
      // The page's own wrap point: focus leaves the page for the web view before returning to the first stop.
      stops.push(`${i + 1}: document body (focus left the page)`);
      wraps++;
      continue;
    }
    const marked = s.fv && (s.outline || s.shadow);
    const line = `${i + 1}: <${s.tag}> .${s.cls} "${s.name}" box ${Math.round(s.w)}x${Math.round(s.h)} focus-visible=${s.fv} outline=${s.outline} shadow=${s.shadow}`;
    stops.push(line);
    if (s.w === 0 || s.h === 0 || !marked) unmarked.push(line);
    const inTab = await page.evaluate(() => Boolean(document.activeElement?.closest("[role=tablist], .tabs, .tab-bar")));
    if (inTab && (await page.evaluate(() => document.activeElement?.textContent?.trim() === "Projects"))) break;
  }
  console.log(stops.join("\n"));
  expect(unmarked, stops.join("\n")).toEqual([]);
  expect(wraps).toBeLessThanOrEqual(1);
});
