// The line-up check (tests/line-up.spec.ts) over the windows that only the web version has.
import { expect, test } from "@playwright/test";
import { lineUp } from "../tests/line-up/check";
import { windows } from "../tests/line-up/windows";
import { loadSurfaces } from "../tests/look-surfaces/types";

test.describe.configure({ mode: "parallel" });

for (const surface of await loadSurfaces("tests-web/look-surfaces")) for (const [width, height] of [[1240, 840], [1520, 900], [2560, 1415]] as const)
  test(`line-up: ${surface.name} ${width}x${height}`, async ({ page }) => {
    // "Bring back" sends a project to a second browser and back.
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await surface.open(page);
    expect(await lineUp(page, windows)).toEqual([]);
  });
