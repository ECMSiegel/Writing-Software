import { test, expect } from "@playwright/test";
import { SURFACES, settle } from "./helpers/galleryStates";
import { countTabStops } from "./helpers/baselineMeasures";

// KB-20 (ledger row KB-a): the Tab stops have fallen by half. Counted as card W0-B counted them
// (tests/w07-baseline.spec.ts): a fresh light context with reduced motion, the gallery surface, settle, countTabStops.
// The "before" counts are Wave 0's, from docs/agent-work/2026-12-13-0.7.0/BASELINE.md, "Tab stops".
const BEFORE: Record<string, Record<string, number>> = {
  "editor-sidebar": { "1240x840": 67, "2560x1415": 76 },
  projects: { "1240x840": 20, "2560x1415": 20 },
};
// OW-3: the Projects page header row is one stop. KB-20 measured 19 on this page; the nine header stops
// (the Name sort button, then a sort button and a resize handle for each of four columns) are now one, so 11.
const PROJECTS_AFTER = 11;
const SIZES: [number, number][] = [
  [1240, 840],
  [2560, 1415],
];

for (const scene of ["editor-sidebar", "projects"]) {
  for (const [w, h] of SIZES) {
    const size = `${w}x${h}`;
    test(`${scene} at ${size}: Tab stops against Wave 0's ${BEFORE[scene][size]}`, async ({ browser }, testInfo) => {
      const baseURL = testInfo.project.use.baseURL!;
      const context = await browser.newContext({ baseURL, viewport: { width: w, height: h }, colorScheme: "light", reducedMotion: "reduce" });
      const page = await context.newPage();
      try {
        await SURFACES.find((s) => s.name === scene)!.run(page);
        await page.evaluate(() => document.fonts.ready);
        await settle(page);
        const { count, stops } = await countTabStops(page);
        const before = BEFORE[scene][size];
        console.log(`KB-20 ${scene} ${size}: before ${before}, after ${count}`);
        await testInfo.attach(`tab-stops-${scene}-${size}`, {
          body: JSON.stringify({ scene, size, before, after: count, stops }, null, 2),
          contentType: "application/json",
        });
        // The project window must hold at most half its Wave 0 stops; the Projects page must hold exactly PROJECTS_AFTER.
        if (scene === "projects") expect(count, `${scene} ${size}: stops after OW-3`).toBe(PROJECTS_AFTER);
        if (scene === "editor-sidebar") expect(count, `${scene} ${size}: at most half of ${before}`).toBeLessThanOrEqual(before / 2);
      } finally {
        await context.close();
      }
    });
  }
}
