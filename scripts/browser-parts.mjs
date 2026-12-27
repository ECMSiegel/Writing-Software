// Shares the browser specs out by how long they take, so that every part of the CI run ends at about the same time.
// (Playwright's own --shard shares them out by number of tests; in 0.7.0 that gave parts of 24 to 49 minutes and more.)
//
//   node scripts/browser-parts.mjs 2/4              prints the spec files of part 2 of 4
//   node scripts/browser-parts.mjs --record a.json  writes tests/spec-seconds.json from Playwright JSON reports
//
// A spec that is not in tests/spec-seconds.json counts as an average one, so a new spec always runs. Record again when the parts drift apart.
import { globSync, readFileSync, writeFileSync } from "node:fs";

const TIMES = "tests/spec-seconds.json";
const [first, ...rest] = process.argv.slice(2);

if (first === "--record") {
  const seconds = {};
  // `file` is the spec Playwright was given; the tests of look.spec.ts are written in another file.
  const walk = (suite, file) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) seconds[file] = (seconds[file] ?? 0) + (test.results[0]?.duration ?? 0) / 1000;
    }
    (suite.suites ?? []).forEach((inner) => walk(inner, file));
  };
  for (const report of rest) JSON.parse(readFileSync(report, "utf8")).suites.forEach((suite) => walk(suite, `tests/${suite.file}`));
  const sorted = Object.keys(seconds).sort().map((file) => [file, Math.round(seconds[file] * 10) / 10]);
  writeFileSync(TIMES, `${JSON.stringify(Object.fromEntries(sorted), null, 1)}\n`);
} else {
  const [part, parts] = (first ?? "").split("/").map(Number);
  if (!(part >= 1 && part <= parts)) throw new Error("Say which part, for example 2/4");
  const times = JSON.parse(readFileSync(TIMES, "utf8"));
  const known = Object.values(times);
  const average = known.reduce((sum, value) => sum + value, 0) / known.length;
  const cost = (file) => times[file] ?? average;
  const files = globSync("tests/**/*.spec.ts").sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1));
  const shares = Array.from({ length: parts }, () => ({ sum: 0, files: [] }));
  for (const file of files) {
    const lightest = shares.reduce((a, b) => (b.sum < a.sum ? b : a));
    lightest.files.push(file);
    lightest.sum += cost(file);
  }
  console.log(shares[part - 1].files.join("\n"));
}
