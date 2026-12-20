import { test, expect, type Page } from "@playwright/test";

// PJ-10: the pinned band, checked against the written rule ("a band at the top, no heading, no gap
// under it"; AGENTS.md, docs/design-system.md "Projects page (T274"). Reproduction of finding L110:
// a pinned row sits once, in the band, which comes before the list; unpinning removes the band.
// Browser preview storage only, seeded per test. Seed copied from tests/ob-pins.spec.ts.

type Seed = { id: string; title: string; createdAt: string; updatedAt: string };
const A = "dddd0001-0000-4000-8000-000000000001";
const B = "dddd0002-0000-4000-8000-000000000002";
const C = "dddd0003-0000-4000-8000-000000000003";
const D = "dddd0004-0000-4000-8000-000000000004";
const E1 = "dddd0005-0000-4000-8000-000000000005";
const E2 = "dddd0006-0000-4000-8000-000000000006";
const F1 = "dddd0007-0000-4000-8000-000000000007";
const stamp = (n: number) => `2026-0${n}-01T00:00:00.000Z`;
const seeds: Seed[] = [
  { id: A, title: "Alpha", createdAt: stamp(3), updatedAt: stamp(3) },
  { id: B, title: "Bravo", createdAt: stamp(2), updatedAt: stamp(1) },
  { id: C, title: "Charlie", createdAt: stamp(4), updatedAt: stamp(2) },
  { id: D, title: "Delta", createdAt: stamp(1), updatedAt: stamp(4) },
  { id: E1, title: "Essay one", createdAt: stamp(5), updatedAt: stamp(5) },
  { id: E2, title: "Essay two", createdAt: stamp(6), updatedAt: stamp(6) },
  { id: F1, title: "Novel", createdAt: stamp(5), updatedAt: stamp(5) },
];

type Lib = { version: 1; folders: object[]; placement: Record<string, string>; order: Record<string, string[]>; pins?: string[] };
/** Essays (Essay one, Essay two, subfolder Drafts), Fiction (Novel), then Alpha..Delta at the top. */
const tree = (pins?: string[]): Lib => ({
  version: 1,
  folders: [
    { id: "f-essays", name: "Essays", parent: null },
    { id: "f-fiction", name: "Fiction", parent: null },
    { id: "f-drafts", name: "Drafts", parent: "f-essays" },
  ],
  placement: { [E1]: "f-essays", [E2]: "f-essays", [F1]: "f-fiction" },
  order: {},
  ...(pins ? { pins } : {}),
});

async function seed(page: Page, size: { width: number; height: number }, lib: Lib) {
  await page.setViewportSize(size);
  await page.goto("/");
  await page.evaluate(
    ({ seeds, lib }) => {
      for (const s of seeds)
        localStorage.setItem(
          "folio.preview.project." + s.id,
          JSON.stringify({ ...s, revision: 1, order: [], entries: [] }),
        );
      localStorage.setItem("folio.preview.library", JSON.stringify(lib));
      localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "name" }));
    },
    { seeds, lib },
  );
  await page.reload();
  await expect(page.locator(".outline-row").first()).toBeVisible();
}

for (const size of [{ width: 860, height: 800 }, { width: 1240, height: 840 }]) {
  test(`one pinned project sits once, in the band above the list, at ${size.width}`, async ({ page }, testInfo) => {
    await seed(page, size, tree([`p:${A}`]));
    const row = (body: ReturnType<Page["locator"]>) => body.locator(".project-row").filter({ hasText: "Alpha" });
    const band = page.locator(".outline-band");
    const rest = page.locator(".outline-body:not(.outline-band)");

    // (a) the row is in the band and not in the second body.
    await expect(row(band)).toHaveCount(1);
    await expect(row(rest)).toHaveCount(0);
    await expect(page.locator(".project-row").filter({ hasText: "Alpha" })).toHaveCount(1);
    // (b) the band is the first body of .outline, above the second one.
    const bodies = page.locator(".outline > .outline-body");
    await expect(bodies).toHaveCount(2);
    await expect(bodies.first()).toHaveClass(/outline-band/);
    const bandBox = (await band.boundingBox())!;
    const restBox = (await rest.boundingBox())!;
    expect(bandBox.y).toBeLessThan(restBox.y);
    expect(restBox.y - (bandBox.y + bandBox.height)).toBeLessThanOrEqual(1);
    // (c) the pin mark is in the row.
    await expect(row(band).getByRole("img", { name: "Pinned" })).toHaveCount(1);
    testInfo.annotations.push({ type: "positions", description: JSON.stringify({ bandBox, restBox }) });
    await page.screenshot({ path: testInfo.outputPath(`pinned-${size.width}.png`) });

    // (d) unpin it: the band is gone and the project is in the second body.
    await row(band).locator(".project-name").first().click({ button: "right" });
    const unpin = page.getByRole("menu").getByRole("menuitem", { name: "Unpin", exact: true });
    // WebKit can dismiss the menu during locator.click's automatic scroll.
    // Check the item is already on screen and click it where the user sees it.
    await expect(unpin).toBeInViewport({ ratio: 1 });
    await unpin.evaluate(async (item) => {
      const menu = item.closest('[role="menu"]')!;
      await Promise.all(menu.getAnimations().map((animation) => animation.finished));
    });
    const box = (await unpin.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(band).toHaveCount(0);
    await expect(row(page.locator(".outline-body"))).toHaveCount(1);
    await expect(row(page.locator(".outline-body:not(.outline-band)"))).toHaveCount(1);
    await expect(page.getByRole("img", { name: "Pinned" })).toHaveCount(0);
  });
}
