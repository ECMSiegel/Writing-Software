import { test, expect, type Page } from "@playwright/test";
import { closeSettings } from "./helpers/settings";
import { create as newProject, setPageView } from "./pages-helpers";

async function create(page: Page, title: string, template = "Blank") {
  await newProject(page, title, template);
  // These specs were written for continuous view; new projects now open paged, so state the view.
  await setPageView(page, template === "Chicago");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("an unpinned sidebar has an invisible edge strip that reveals it on hover", async ({
  page,
}) => {
  await create(page, "Edge");
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  const strip = page.getByRole("button", { name: "Show sidebar" });
  await expect(strip).toHaveAttribute("aria-expanded", "false");
  const box = await strip.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(10);
  await expect(strip).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-revealed/);
});

test("page view typing and caret movement never shift the layout sideways", async ({
  page,
}) => {
  await create(page, "Wide", "Chicago");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(page.getByLabel("Page count")).toBeVisible();
  await editor.fill(
    "A long sentence with enough words to flow across paper. ".repeat(300),
  );
  await editor.press("End");
  await editor.press("ControlOrMeta+ArrowRight");
  await editor.press("ControlOrMeta+ArrowLeft");
  await editor.press("ControlOrMeta+End");
  await expect
    .poll(() =>
      page.evaluate(
        () => document.querySelector<HTMLElement>(".app")!.scrollLeft,
      ),
    )
    .toBe(0);
  const sidebar = await page.locator(".sidebar").boundingBox();
  expect(sidebar!.x).toBe(0);
});

test("the writing area starts near the top of the workspace at 1280x800", async ({
  page,
}) => {
  await create(page, "Room");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const workspace = await page.locator(".workspace").boundingBox();
  const box = await editor.boundingBox();
  expect(box!.y - workspace!.y).toBeLessThan(140);
});

test("the sidebar starts with the project title and the hover switch lives in Settings", async ({
  page,
}) => {
  await create(page, "Title row");
  const geometry = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar")!.getBoundingClientRect();
    const title = document.querySelector(".sidebar .project-switch")!.getBoundingClientRect();
    const space4 = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--space-4"),
    );
    return { gap: title.top - sidebar.top, space4 };
  });
  expect(geometry.gap).toBeLessThanOrEqual(geometry.space4 + 1);
  // The title is the first visible row: nothing above it inside the sidebar.
  const firstTop = await page.evaluate(() => {
    const sidebar = document.querySelector(".sidebar")!;
    const tops = [...sidebar.querySelectorAll<HTMLElement>("button, input, .group-title")]
      .filter((el) => el.getClientRects().length && getComputedStyle(el).opacity !== "0")
      .map((el) => el.getBoundingClientRect().top);
    return Math.min(...tops) - document.querySelector(".sidebar .project-switch")!.getBoundingClientRect().top;
  });
  expect(firstTop).toBeGreaterThanOrEqual(-1);

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  const hover = page.getByLabel("Reveal sidebar on hover");
  await expect(hover).toBeChecked();
  await hover.uncheck();
  await closeSettings(page);
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  await page.mouse.move(700, 400);
  await page.mouse.move(3, 400);
  await page.waitForTimeout(400);
  await expect(page.locator(".sidebar-shell")).not.toHaveClass(/is-revealed/);
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.reload();
  const strip = page.getByRole("button", { name: "Show sidebar" });
  await strip.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await expect(page.getByLabel("Reveal sidebar on hover")).not.toBeChecked();
  // Escape, not the X: focus goes back to the Settings row, which keeps the revealed sidebar open.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  // Changing the width afterwards keeps hover off.
  await page.getByRole("separator", { name: "Sidebar width" }).focus();
  await page.keyboard.press("ArrowRight");
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}"),
  );
  expect(saved.hover).toBe(false);
});
