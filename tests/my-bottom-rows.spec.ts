import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.MY_SHOTS;
const SCHEME = process.env.MY_SCHEME === "dark" ? "dark" : "light";

async function createProject(page: Page) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Bottom row order");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function createProjectFromLibrary(page: Page, title: string) {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

const bottomRows = (page: Page) =>
  page.locator(".sidebar-bottom-groups > [data-group]").evaluateAll((els) =>
    els.map((el) => el.getAttribute("data-group")),
  );

test("bottom rows reorder by drag and persist for this project", async ({ page }) => {
  await page.emulateMedia({ colorScheme: SCHEME });
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  await createProject(page);
  expect(await bottomRows(page)).toEqual(["read", "comments", "history", "settings"]);
  const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
  const read = page.locator('.sidebar-bottom-groups > [data-group="read"]');
  const from = (await history.boundingBox())!;
  const target = (await read.boundingBox())!;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, from.y + from.height / 2 - 8, { steps: 3 });
  await page.mouse.move(x, target.y + 2, { steps: 8 });
  await expect(page.locator('.sidebar-bottom-groups [data-group="history"][data-drag-state="lifted"]')).toHaveCount(1);
  await expect(page.locator('.sidebar-bottom-groups > [data-drag-edge="top"]')).toHaveAttribute("data-group", "read");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/bottom-rows-${SCHEME}.png` });
  await page.mouse.up();
  expect(await bottomRows(page)).toEqual(["history", "read", "comments", "settings"]);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const goOptions = await page.getByRole("dialog", { name: "Command palette" }).getByRole("option").evaluateAll((els) =>
    els.map((el) => (el.querySelector(".command-palette-label")?.textContent ?? "").trim()).filter((label) =>
      ["Go to Snapshots & history", "Go to Read", "Go to Comments", "Go to Settings"].includes(label),
    ),
  );
  expect(goOptions).toEqual(["Go to Snapshots & history", "Go to Read", "Go to Comments", "Go to Settings"]);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await bottomRows(page)).toEqual(["history", "read", "comments", "settings"]);
  await createProjectFromLibrary(page, "Another project");
  expect(await bottomRows(page)).toEqual(["read", "comments", "history", "settings"]);
});

test("bottom rows reorder by Option+Up and the context menu", async ({ page }) => {
  await createProject(page);
  const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
  await history.focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await bottomRows(page)).toEqual(["read", "history", "comments", "settings"]);
  await expect(page.locator('.sidebar [role="status"]')).toHaveText("Moved Snapshots & history to position 2 of 4");
  await expect(history).toBeFocused();

  await history.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move up", exact: true }).click();
  expect(await bottomRows(page)).toEqual(["history", "read", "comments", "settings"]);
  await expect(page.locator('.sidebar [role="status"]')).toHaveText("Moved Snapshots & history to position 1 of 4");
});
