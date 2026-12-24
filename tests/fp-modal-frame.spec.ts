import { test, expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { create } from "./pages-helpers";

// FP22: every dialog closes with the same X at the top right, has no second "Close", and comes in three widths.
test.use({ viewport: { width: 1280, height: 900 } });

async function expectOneCloseX(page: Page, dialog: Locator, width: number, shot?: [TestInfo, string]) {
  await expect(dialog).toBeVisible();
  if (shot) for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: shot[0].outputPath(`${shot[1]}-${scheme}.png`) });
  }
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toHaveCount(1);
  const d = (await dialog.boundingBox())!;
  const b = (await close.boundingBox())!;
  const top = b.y - d.y;
  const right = d.x + d.width - (b.x + b.width);
  expect(top, "gap above the X").toBeGreaterThanOrEqual(8);
  expect(top, "gap above the X").toBeLessThanOrEqual(16);
  expect(right, "gap right of the X").toBeGreaterThanOrEqual(8);
  expect(right, "gap right of the X").toBeLessThanOrEqual(16);
  expect(Math.round(d.width), "dialog width").toBe(width);
  const hit = await close.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const after = getComputedStyle(el, "::after");
    return { w: Math.max(r.width, parseFloat(after.width) || 0), h: Math.max(r.height, parseFloat(after.height) || 0) };
  });
  expect(Math.min(hit.w, hit.h), "X hit area at least 24 x 24").toBeGreaterThanOrEqual(24);
  return close;
}

// Settings is the large frame: its X ends the header row, on the title's centre line and the content's edge.
async function expectHeaderCloseX(dialog: Locator, width: number) {
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toHaveCount(1);
  const d = (await dialog.boundingBox())!;
  expect(Math.round(d.width), "dialog width").toBe(width);
  const b = (await close.boundingBox())!;
  const title = (await dialog.locator(".dialog-head > h2").boundingBox())!;
  const edge = await dialog.locator(".dialog-head").evaluate((el) => el.getBoundingClientRect().right);
  expect(Math.abs(b.y + b.height / 2 - (title.y + title.height / 2)), "X on the title's line").toBeLessThanOrEqual(2);
  expect(Math.abs(b.x + b.width - edge), "X ends the header row").toBeLessThanOrEqual(8);
  expect(Math.min(b.width, b.height), "X hit area at least 24 x 24").toBeGreaterThanOrEqual(24);
  return close;
}

test("Settings: the X, large width, Escape, and a click close it", async ({ page }, testInfo) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await page.locator(".library-display > .library-settings").click();
  await expectHeaderCloseX(dialog, 920);
  await page.screenshot({ path: testInfo.outputPath("settings.png") });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.locator(".library-display > .library-settings").click();
  const close = await expectHeaderCloseX(dialog, 920);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

// FP36: the Trash is now "Recently deleted" and its dialog is 560 px wide.
test("Recently deleted: one X at the top right and no bottom Close", async ({ page }, testInfo) => {
  await create(page, "Frame trash");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Delete project Frame trash" }).click();
  await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  const close = await expectOneCloseX(page, dialog, 560, [testInfo, "trash"]);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

test("What's new: one X at the top right and no bottom Close", async ({ page }, testInfo) => {
  await create(page, "Frame whats new");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: /what's new/i });
  const close = await expectOneCloseX(page, dialog, 420, [testInfo, "whatsnew"]);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

test("Import writing: one X at the top right", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "Draft.md", mimeType: "text/markdown", buffer: Buffer.from("# A heading\n\nSome writing.") });
  const dialog = page.getByRole("dialog", { name: "Import writing" });
  const close = await expectOneCloseX(page, dialog, 420, [testInfo, "import"]);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

// Owner, 2026-12-07: dialogs show the logo (small, in the muted grey) where the words "WRITING SOFTWARE" were.
test("Dialogs show the small grey logo, not the words WRITING SOFTWARE", async ({ page }) => {
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const logo = dialog.getByRole("img", { name: "Writing Software" });
  await expect(logo).toBeVisible();
  await expect(logo.locator("svg")).toHaveAttribute("height", "16");
  await expect(dialog).not.toContainText("WRITING SOFTWARE");
  const colour = await logo.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--muted)";
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    return { logo: getComputedStyle(el.querySelector("svg")!).color, muted };
  });
  expect(colour.logo).toBe(colour.muted);
});
