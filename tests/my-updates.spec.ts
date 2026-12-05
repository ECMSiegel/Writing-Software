import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

const RELEASE_API =
  "https://api.github.com/repos/ECMSiegel/Personal-Word/releases/latest";

test("shows this version's bundled changelog once for an existing install, but not a first install", async ({
  page,
}) => {
  await page.goto("/");
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem("personal-word.lastSeenVersion"),
      ),
    )
    .toBe("0.4.0");
  await expect(page.getByRole("dialog", { name: /what's new/i })).toHaveCount(
    0,
  );
  await create(page, "What's new upgrade check");
  await page.evaluate(() =>
    localStorage.removeItem("personal-word.lastSeenVersion"),
  );
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.reload();
  const dialog = page.getByRole("dialog", {
    name: "What's new in Personal Word 0.4.0",
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Make it yours (2026-12-01");
  // The notes scroll inside the dialog: the title and Close stay on screen.
  const box = await dialog.boundingBox();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(800);
  await expect(dialog.getByRole("heading", { name: /what's new/i })).toBeInViewport();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  const notes = dialog.locator(".update-notes");
  expect(await notes.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await notes.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
  if (process.env.MY_SHOTS) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({
        path: `docs/agent-work/2026-12-01-make-it-yours/notes/my37-whatsnew-${scheme}.png`,
      });
    }
  }
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("dialog", { name: /what's new/i })).toHaveCount(
    0,
  );
});

test("checks GitHub only on request and shows a plain-text release disclosure", async ({
  page,
}) => {
  let calls = 0;
  await page.route(RELEASE_API, async (route) => {
    calls++;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        tag_name: "v0.5.0",
        html_url:
          "https://github.com/ECMSiegel/Personal-Word/releases/tag/v0.5.0",
        body: "New writing tools.\n<script>alert('safe')</script>",
      }),
    });
  });
  await create(page, "Update check");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "General" }).click();
  const update = page.getByRole("region", { name: "Updates" });
  await expect(
    update.getByRole("button", { name: "Check for updates", exact: true }),
  ).toBeVisible();
  await expect(update).toContainText("Not checked yet");
  expect(calls).toBe(0);
  await update
    .getByRole("button", { name: "Check for updates", exact: true })
    .click();
  await expect(update).toContainText("0.5.0 is available");
  expect(calls).toBe(1);
  await update.getByText("What changed", { exact: true }).click();
  await expect(update).toContainText("<script>alert('safe')</script>");
  await expect(update.locator("script")).toHaveCount(0);
  await expect(
    update.getByRole("button", { name: "Open the download page", exact: true }),
  ).toBeVisible();
  if (process.env.MY_SHOTS) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({
        path: `docs/agent-work/2026-12-01-make-it-yours/notes/my37-updates-${scheme}.png`,
        fullPage: true,
      });
    }
  }
});
