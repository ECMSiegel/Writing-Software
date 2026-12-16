import { expect, test, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";

// RS-10 (RS-q): with Floating on, the citation card opened from the sidebar's Research heading -- by keyboard or by a
// click -- gives focus back to that heading on Escape. Run in Chromium and in WebKit (PW_BROWSER=webkit).
test.use({ viewport: { width: 2560, height: 1415 } });

// The Research heading by its row id, not its text: a built-in header can be renamed.
const heading = (page: Page) => page.locator('.group-title[data-row-id="research"]');
const card = (page: Page) => page.locator(".citation-card");

async function setUp(page: Page, title: string) {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await page.goto("/");
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
}

/** What has focus: the Research heading, the editor, the body, or something else (by its text). */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "body";
    if (el.closest(".ProseMirror")) return "editor";
    if (el.matches('.group-title[data-row-id="research"]')) return "Research heading";
    return `${el.tagName.toLowerCase()}: ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`;
  });

test("keyboard: Tab to the Research heading, Enter, Escape -- focus is back on the heading", async ({ page, browserName }) => {
  await setUp(page, "RS-10 keyboard");
  await heading(page).focus();
  // A key focus (focus-visible), as Tab gives: Shift+Tab away and Tab back. WebKit's Tab skips buttons unless Option is
  // held (its "Press Tab to highlight each item" setting off), as WS-24 found.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  await page.keyboard.press(`Shift+${tab}`);
  await page.keyboard.press(tab);
  expect(await focused(page)).toBe("Research heading");
  await page.keyboard.press("Enter");
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe("Research heading");
});

test("click: click the Research heading, Escape -- focus is back on the heading", async ({ page }) => {
  await setUp(page, "RS-10 click");
  await heading(page).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe("Research heading");
});

test("click on a renamed Research heading, Escape -- focus is back on it", async ({ page }) => {
  await setUp(page, "RS-10 renamed");
  await heading(page).click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Rename header", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Sources");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(heading(page)).toHaveText("Sources");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await heading(page).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe("Research heading");
});
