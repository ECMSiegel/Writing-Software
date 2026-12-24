import JSZip from "jszip";
import { afterEach, expect, it, vi } from "vitest";
import { sample } from "./fixtures";
import { LIMITS } from "./manifest";
import { packCarryFile } from "./pack";
import { unpackCarryFile } from "./unpack";

const limits = { ...LIMITS };
afterEach(() => {
  Object.assign(LIMITS, limits);
  vi.restoreAllMocks();
});
const many = async (n: number) => {
  const bundle = await sample();
  const [first] = bundle.versions;
  bundle.versions = Array.from({ length: n }, (_, i) => ({ ...first, key: "k" + i, name: `Before deleting “${i}”` }));
  return bundle;
};
it("carries more than 500 saved versions", async () => {
  expect((await unpackCarryFile(await packCarryFile(await many(501), {}))).versions).toHaveLength(501);
});
it.each([
  ["total", 3 * 1024 * 1024, /^This project is too large for one file\. It has \d+ MB; one file holds up to 3 MB\.$/],
  ["entries", 100, /^This project is too large for one file\. It has 1507 saved versions and files; one file holds up to 99\.$/],
] as const)("says a project is too large, before it zips anything (%s)", async (which, limit, words) => {
  const bundle = await many(1500);
  LIMITS[which] = limit;
  const zipped = vi.spyOn(JSZip.prototype, "generateAsync");
  const said = await packCarryFile(bundle, {}).then(() => "packed", (e: Error) => e.message);
  expect(said).toMatch(words);
  expect(said).not.toContain("damaged");
  expect(zipped).not.toHaveBeenCalled();
});

it("refuses by count before anything is put into the zip", async () => {
  const bundle = await many(1500);
  LIMITS.entries = 100;
  const put = vi.spyOn(JSZip.prototype, "file");
  await expect(packCarryFile(bundle, {})).rejects.toThrow("This project is too large for one file.");
  expect(put).not.toHaveBeenCalled();
});

it("says a list of names over its limit is too large, not damaged, before it zips anything", async () => {
  const bundle = await many(1);
  bundle.versions[0].name = "x".repeat(2 * 1024 * 1024);
  LIMITS.manifest = 1024 * 1024;
  const zipped = vi.spyOn(JSZip.prototype, "generateAsync");
  const said = await packCarryFile(bundle, {}).then(() => "packed", (e: Error) => e.message);
  expect(said).toBe("This project is too large for one file. It has 3 MB of version and file names; one file holds up to 1 MB.");
  expect(zipped).not.toHaveBeenCalled();
});
