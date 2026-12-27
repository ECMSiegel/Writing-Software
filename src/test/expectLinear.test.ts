import { describe, expect, it, vi } from "vitest";
import { expectLinear, repeatTo } from "./expectLinear";

const fill = (size: number) => "a".repeat(size);

// One pass over the text, repeated 20 times so each run is measurable.
const linear = (text: string) => {
  let total = 0;
  for (let pass = 0; pass < 20; pass++) for (let i = 0; i < text.length; i++) total += text.charCodeAt(i);
  return total;
};

// Every character is compared with every other character.
const quadratic = (text: string) => {
  let total = 0;
  for (let i = 0; i < text.length; i++) for (let j = 0; j < text.length; j++) total += text.charCodeAt(j) ^ i;
  return total;
};

vi.setConfig({ testTimeout: 120_000 }); // expectLinear runs eight timed passes; the 30 s backstop is the hang guard
describe("expectLinear", () => {
  it("passes a linear function", async () => {
    await expectLinear(linear, fill);
  });

  it("passes a function that is instant at both sizes", async () => {
    await expectLinear(() => 0, fill);
  });

  it("fails a quadratic function", async () => {
    await expect(expectLinear(quadratic, fill, { n: 2048 })).rejects.toThrow(/grows/i);
  });

  it("with a wider span, passes a linear function and fails a quadratic one at the span's own limit", async () => {
    await expectLinear(linear, fill, { n: 64 * 1024, factor: 16 });
    await expect(expectLinear(quadratic, fill, { n: 2048, factor: 8 })).rejects.toThrow(/grows .* when input grows 8x .*limit 22\.6/i);
  });

  it("supports an async function", async () => {
    await expect(expectLinear(async (text: string) => { await null; quadratic(text); }, fill, { n: 2048 })).rejects.toThrow(/grows/i);
  });

  it("fails when a run passes the absolute backstop", async () => {
    await expect(expectLinear(linear, fill, { backstopMs: 0 })).rejects.toThrow(/backstop/i);
  });

  it("repeatTo returns exactly the asked number of characters", () => {
    expect(repeatTo("< ", 5)).toBe("< < <");
    expect(repeatTo("<!--", 8)).toHaveLength(8);
  });
});
