import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY08: looks. The default look changes nothing (tests/my-defaults.spec.ts is the guard);
// each built-in look changes --paper; a look file with an unknown token is refused.
test.use({ viewport: { width: 1440, height: 900 } });

const LOOKS = ["paper", "sepia", "night", "high-contrast"] as const;
const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/t354-shots" : "";

async function chooseLook(page: Page, id: string) {
  await page.addInitScript((value) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": value }));
  }, id);
}
const paper = (page: Page) =>
  page.evaluate(() => {
    const probe = document.createElement("span");
    document.body.append(probe);
    probe.style.color = "var(--paper)";
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  });

for (const scheme of ["light", "dark"] as const) {
  test(`default look: --paper is today's, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    expect(await paper(page)).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(32, 32, 35)");
    expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).not.toContain("--paper");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/default-${scheme}-projects.png` });
  });
}

for (const id of LOOKS) {
  test(`look ${id} changes --paper and paints the page`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await chooseLook(page, id);
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    const value = await paper(page);
    expect(value).not.toBe("rgb(255, 255, 255)");
    await expect(page.locator(".library")).toHaveCSS("background-color", value);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${id}-projects.png` });
    await create(page, `Look ${id}`);
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    await expect(editor).toBeVisible();
    await editor.fill("A paragraph written in this look.");
    if (SHOTS) {
      // Let the editor's dimming transition finish before the picture.
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/${id}-writing.png` });
    }
  });
}

test("a stored look with an unknown token is refused: the default look shows", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    const bad = { id: "bad", name: "Bad", base: "light", tokens: { "--paper": "#112233", "--bogus": "#000" } };
    localStorage.setItem("folio.workspace.looks", JSON.stringify([bad]));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": "bad" }));
  });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  expect(await paper(page)).toBe("rgb(255, 255, 255)");
  expect(await page.evaluate(() => document.documentElement.getAttribute("style") ?? "")).not.toContain("--paper");
});

test("a good stored custom look is applied", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    const ok = { id: "mine", name: "Mine", base: "light", tokens: { "--paper": "#112233" } };
    localStorage.setItem("folio.workspace.looks", JSON.stringify([ok]));
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": "mine" }));
  });
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  expect(await paper(page)).toBe("rgb(17, 34, 51)");
});
