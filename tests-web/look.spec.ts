import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { loadSurfaces, lookTests, uniqueNames } from "../tests/look-surfaces/types";

const surfaces = await loadSurfaces("tests-web/look-surfaces");
lookTests(surfaces);

test("control: a folder with no surface file fails, and so does a repeated name", async ({}, testInfo) => {
  const empty = testInfo.outputPath("no-surfaces");
  mkdirSync(empty, { recursive: true });
  await expect(loadSurfaces(empty)).rejects.toThrow("no surface files");
  expect(() => uniqueNames([surfaces[0], surfaces[0]])).toThrow(surfaces[0].name);
});
