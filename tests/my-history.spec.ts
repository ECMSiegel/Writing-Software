import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

const shotsOn = !!process.env.MY_SHOTS;
const shots = "node_modules/.cache/personal-word-beta/t471-shots";

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

test("slide back through automatic saves, see the earlier text, restore it with a safety snapshot", async ({ page }) => {
  await createProject(page, "Slider history");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  for (const text of ["First draft words", "Second draft words", "Third draft words"]) {
    await editor.fill(text);
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  }
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
  const slider = page.getByRole("slider", { name: "Slide through your automatic saves" });
  await expect(slider).toBeVisible();
  const preview = page.getByLabel("Read-only saved state");
  await expect(preview).toContainText("Second draft words");
  if (shotsOn) await page.locator(".versions").screenshot({ path: `${shots}/history-light.png` });

  for (let i = 0; i < 30 && !(await slider.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(slider).toBeFocused();
  expect(await slider.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
  if (shotsOn) await page.locator(".versions").screenshot({ path: `${shots}/history-focus-light.png` });

  const now = async () => Number(await slider.getAttribute("aria-valuenow"));
  expect(await slider.getAttribute("aria-orientation")).toBe("horizontal");
  expect(await slider.getAttribute("aria-valuemin")).toBe("0");
  expect(await slider.getAttribute("aria-valuemax")).toBe("2");
  expect(await slider.getAttribute("aria-valuetext")).toMatch(/\d/);
  expect(await now()).toBe(2);
  await slider.press("ArrowLeft");
  await expect(preview).toContainText("First draft words");
  await expect(preview).not.toContainText("Second draft words");
  await expect(editor).toContainText("Third draft words");
  expect(await now()).toBe(1);
  // At the first and the last save the thumb lies wholly inside the strip (and so inside its focus ring).
  const thumbInside = () => slider.evaluate((el) => {
    const s = el.getBoundingClientRect();
    const t = el.querySelector(".time-slider-thumb")!.getBoundingClientRect();
    return t.left >= s.left && t.right <= s.right && t.top >= s.top && t.bottom <= s.bottom;
  });
  await slider.press("End");
  expect(await now()).toBe(2);
  expect(await thumbInside()).toBe(true);
  await slider.press("Home");
  expect(await now()).toBe(0);
  expect(await thumbInside()).toBe(true);
  await slider.press("PageUp");
  expect(await now()).toBe(2);
  await slider.press("ArrowUp");
  expect(await now()).toBe(2);
  await slider.press("ArrowDown");
  expect(await now()).toBe(1);

  // Pointer: click the right end, then drag back to the left end of the strip.
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.click(box.x + box.width - 2, y);
  expect(await now()).toBe(2);
  await expect(preview).toContainText("Second draft words");
  await page.mouse.move(box.x + box.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, y, { steps: 4 });
  expect(await now()).toBe(1);
  await expect(preview).toContainText("First draft words");
  await page.mouse.move(box.x + 2, y, { steps: 4 });
  await page.mouse.up();
  expect(await now()).toBe(0);
  await expect(preview).not.toContainText("First draft words");
  await expect(preview).not.toContainText("Second draft words");
  await expect(editor).toContainText("Third draft words");
  const thumb = slider.locator(".time-slider-thumb");
  const sizes = await thumb.evaluate((el) => { const c = getComputedStyle(el); return [c.width, c.height, c.borderTopLeftRadius, c.backgroundColor]; });
  expect(sizes.slice(0, 3)).toEqual(["12px", "12px", "0px"]);
  expect(sizes[3]).not.toBe("rgba(0, 0, 0, 0)");
  await page.emulateMedia({ colorScheme: "dark" });
  if (shotsOn) await page.locator(".versions").screenshot({ path: `${shots}/history-dark.png` });
  if (shotsOn) {
    await page.setViewportSize({ width: 900, height: 700 });
    await slider.focus();
    await page.locator(".versions").screenshot({ path: `${shots}/history-dark-900.png` });
    await page.emulateMedia({ colorScheme: "light" });
    await page.locator(".versions").screenshot({ path: `${shots}/history-light-900.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  await slider.press("ArrowRight");
  await expect(preview).toContainText("First draft words");
  await page.locator(".versions").getByRole("button", { name: "Restore this" }).click();
  await expect(page.getByText("Version restored")).toBeVisible();
  await expect(editor).toContainText("First draft words");
  await expect(editor).not.toContainText("Third draft words");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: "Snapshots", exact: true }).click();
  await expect(page.locator(".versions").getByText(/Before restoring/)).toBeVisible();
});

test("a footnote mark in the recovery preview shows its number, not a question mark", async ({ page }) => {
  await createProject(page, "Preview footnote");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote text", { exact: true }).fill("A text-only note");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  // Two more automatic saves after the note, so the preview holds a state with the footnote either way.
  for (const more of [" One more.", " And another."]) {
    await editor.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(more);
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  }
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await page.locator(".versions").getByRole("button", { name: "Recovery history" }).click();
  const preview = page.getByLabel("Read-only saved state");
  await expect(preview).toContainText("Evidence here.");
  const mark = preview.locator("sup[data-footnote-id]");
  await expect(mark).toHaveCount(1);
  await expect(mark).toHaveText("1");
});
