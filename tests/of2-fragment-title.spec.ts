import { test, expect, type Page } from "@playwright/test";
import { create, para, seedBlocks, seedFloating, setPageView, settle } from "./pages-helpers";

// OF2 (T285, owner report 2026-11-11, docs/agent-work/2026-11-11-owner-fixes/):
// with "Floating sidebar and research" on, the project title and the sidebar's
// top edge must not move when a fragment is open (the "Kept from" strip shows).

type Pos = { titleX: number; titleY: number; sidebarTop: number; originShown: boolean; bgBehindTitle: string };

const measure = (page: Page) =>
  page.evaluate((): Pos => {
    const title = document.querySelector(".sidebar-title-row")?.getBoundingClientRect();
    const side = document.querySelector("aside.sidebar")?.getBoundingClientRect();
    if (!title || !side) throw new Error("missing sidebar title or aside");
    // The first painted background under a point, so a white strip over the grey area shows up.
    const paintedAt = (x: number, y: number) => {
      for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
        const c = getComputedStyle(el).backgroundColor;
        if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") return c;
      }
      return "none";
    };
    const mid = Math.round(window.innerWidth / 2);
    return {
      bgBehindTitle: paintedAt(mid - 400, title.top + title.height / 2),
      titleX: title.left,
      titleY: title.top,
      sidebarTop: side.top,
      originShown: !!document.querySelector(".origin"),
    };
  });

test.describe("OF2 floating title", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("the title sits in the same place in a section and in a fragment", async ({ page }) => {
    await seedFloating(page, true);
    await create(page, "OF2 title");
    await setPageView(page, true);
    await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
    await seedBlocks(page, [para("Angela is my best friend"), para("I love her a lot")]);
    await settle(page);

    const section = await measure(page);
    expect(section.originShown).toBe(false);

    // Keep the selected text as a fragment: the new fragment opens with the "Kept from" strip.
    await page.locator(".ProseMirror").first().click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.getByRole("button", { name: "Move to Fragments", exact: true }).click();
    await page.locator("aside.sidebar").getByText("Angela is my best friend").first().click();
    await expect(page.locator(".origin")).toBeVisible();
    await expect(page.locator(".origin")).toContainText(/-- [A-Z][a-z]{2} \d{1,2}, \d{4}$/);
    await settle(page);
    const fragment = await measure(page);

    expect(fragment.originShown).toBe(true);
    expect(fragment.bgBehindTitle, "painted background behind the title row").toBe(section.bgBehindTitle);
    expect(Math.abs(fragment.titleX - section.titleX), `title x: section ${section.titleX} fragment ${fragment.titleX}`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(fragment.titleY - section.titleY), `title y: section ${section.titleY} fragment ${fragment.titleY}`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(fragment.sidebarTop - section.sidebarTop), `sidebar top: section ${section.sidebarTop} fragment ${fragment.sidebarTop}`).toBeLessThanOrEqual(0.5);
  });
});
