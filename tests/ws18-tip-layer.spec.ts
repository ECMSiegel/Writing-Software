import { test, expect, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

// WS-18 (2): the shared tip (WS-4 OverflowTip, drawn in document.body) must paint over whatever holds its child.
// The tucked sidebar, once brought out, is an overlay (z 60) and the context menu sits above it (z 70); a tip at
// the popover layer (45) was painted under both, so at 862 and 850 wide only the end of "Custom colour" showed.

function note(entry: { type: string; description: string }) {
  test.info().annotations.push(entry);
  console.log(`${entry.type}: ${entry.description}`);
}

async function createProject(page: Page, title: string) {
  await page.addInitScript(() =>
    localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

/** Opens the Manuscript heading's menu and rests the pointer on the Custom swatch until its tip shows. */
async function customTip(page: Page) {
  await showTuckedSidebar(page);
  const shell = page.locator(".sidebar-shell");
  await shell.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
  });
  const headingBox = (await page.locator('.sidebar-groups [data-group="manuscript"] .group-title').boundingBox())!;
  await page.mouse.click(headingBox.x + 20, headingBox.y + headingBox.height / 2, { button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toHaveAttribute("data-shown", "");
  await menu.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished));
  });
  await menu.getByRole("group", { name: "Colour" }).getByRole("menuitemradio", { name: "Custom colour", exact: true }).hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveText("Custom colour");
  return tip;
}

for (const size of [
  { width: 862, height: 682 },
  { width: 850, height: 600 },
  { width: 1440, height: 900 },
]) {
  test(`(2) at ${size.width} x ${size.height} the Custom colour tip paints over the sidebar and the menu`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await createProject(page, "Tip layer");
    const tip = await customTip(page);
    const overlay = await page.locator(".sidebar-shell").evaluate((el) => el.matches(".is-overlay"));
    // Five points inside the tip: its centre and 3 px in from each corner. The top element at each must be the tip.
    // The tip takes no pointer events (elementFromPoint would pass through it): let it take them while measuring.
    const hits = await tip.evaluate((el) => {
      (el as HTMLElement).style.pointerEvents = "auto";
      const r = el.getBoundingClientRect();
      const points = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + 3, r.top + 3],
        [r.right - 3, r.top + 3],
        [r.left + 3, r.bottom - 3],
        [r.right - 3, r.bottom - 3],
      ];
      const out = points.map(([x, y]) => {
        const top = document.elementFromPoint(x, y);
        return { x: Math.round(x), y: Math.round(y), onTip: !!top && el.contains(top), top: top ? `${top.tagName.toLowerCase()}.${[...top.classList].join(".")}` : "none" };
      });
      (el as HTMLElement).style.pointerEvents = "";
      return out;
    });
    note({ type: `tip at ${size.width}x${size.height}`, description: `sidebar overlay ${overlay}; ${JSON.stringify(hits)}` });
    await page.screenshot({ path: testInfo.outputPath(`ws18-tip-${size.width}x${size.height}.png`) });
    for (const h of hits) expect.soft(h.onTip, `the tip is on top at (${h.x}, ${h.y}); found ${h.top}`).toBe(true);
  });
}
