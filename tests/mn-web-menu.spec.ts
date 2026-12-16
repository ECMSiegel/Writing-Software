import { test, expect, type Locator, type Page } from "@playwright/test";

// MN-16: the system's web menu (Reload, Inspect, Download Image) must not show over the desk, a
// sidebar gap or a picture; editable text and text fields keep it (the spelling menu).

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

/** Sends a cancelable right-click to the element and says whether the page cancelled it. */
const rightClick = (target: Locator) =>
  target.evaluate((el) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event.defaultPrevented;
  });

test("the system web menu is blocked on the desk, a sidebar gap and a picture, and kept on text", async ({ page }) => {
  await createProject(page, "Web menu");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("A line of writing.");

  expect(await rightClick(page.locator(".writer-scroll").first()), "the desk").toBe(true);
  expect(await rightClick(page.locator(".sidebar").first()), "a sidebar gap").toBe(true);
  // The editor removes foreign nodes on its next tick, so insert and right-click in one step.
  const onPicture = await editor.evaluate((el) => {
    const img = document.createElement("img");
    img.alt = "";
    img.src = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    el.appendChild(img);
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    img.dispatchEvent(event);
    img.remove();
    return event.defaultPrevented;
  });
  expect(onPicture, "a picture").toBe(true);

  expect(await rightClick(editor), "editor text").toBe(false);
  expect(await rightClick(page.locator("input").first()), "a text field").toBe(false);
});
