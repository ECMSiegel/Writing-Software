import { test, expect, type Locator } from "@playwright/test";
import { create } from "./pages-helpers";

// FP22: every dialog closes with the same X at the top right, has no second "Close", and comes in three widths.
test.use({ viewport: { width: 1280, height: 900 } });

async function expectOneCloseX(dialog: Locator, width: number) {
  await expect(dialog).toBeVisible();
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  await expect(close).toHaveCount(1);
  const d = (await dialog.boundingBox())!;
  const alignment = await dialog.evaluate((el) => {
    const logo = el.querySelector(".dialog-brand svg")!.getBoundingClientRect();
    const cross = el.querySelector<SVGSVGElement>(".dialog-close svg")!;
    const r = cross.getBoundingClientRect();
    // Lucide's round line caps extend half a stroke beyond the path.
    const path = cross.getBBox();
    const inkRight = r.left + (path.x + path.width + Number(cross.getAttribute("stroke-width")) / 2) * r.width / cross.viewBox.baseVal.width;
    return { centre: r.top + r.height / 2 - logo.top - logo.height / 2, right: inkRight - el.querySelector(".dialog-brand")!.getBoundingClientRect().right };
  });
  expect.soft(Math.abs(alignment.centre), "X centred on WS").toBeLessThanOrEqual(0.5);
  expect.soft(Math.abs(alignment.right), "X ink on the content edge").toBeLessThanOrEqual(0.5);
  expect(Math.round(d.width), "dialog width").toBe(width);
  const hit = await close.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const after = getComputedStyle(el, "::after");
    return { w: Math.max(r.width, parseFloat(after.width) || 0), h: Math.max(r.height, parseFloat(after.height) || 0) };
  });
  expect(Math.min(hit.w, hit.h), "X hit area at least 24 x 24").toBeGreaterThanOrEqual(24);
  return close;
}

test("Settings: the X, large width, Escape, and a click close it", async ({ page }) => {
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await page.locator(".library-display > .library-settings").click();
  await expectOneCloseX(dialog, 920);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.locator(".library-display > .library-settings").click();
  const close = await expectOneCloseX(dialog, 920);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

test("Recently deleted: one X at the top right and no bottom Close", async ({ page }) => {
  await create(page, "Frame trash");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Delete project Frame trash" }).click();
  await page.getByRole("button", { name: /Recently deleted \(1\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  const close = await expectOneCloseX(dialog, 560);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

test("What's new: one X at the top right and no bottom Close", async ({ page }) => {
  await create(page, "Frame whats new");
  await page.evaluate(() => localStorage.removeItem("personal-word.lastSeenVersion"));
  await page.reload();
  const dialog = page.getByRole("dialog", { name: /what's new/i });
  const close = await expectOneCloseX(dialog, 420);
  await close.click();
  await expect(dialog).toHaveCount(0);
});

test("Import writing: one X at the top right", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "Draft.md", mimeType: "text/markdown", buffer: Buffer.from("# A heading\n\nSome writing.") });
  const dialog = page.getByRole("dialog", { name: "Import writing" });
  const close = await expectOneCloseX(dialog, 420);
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
