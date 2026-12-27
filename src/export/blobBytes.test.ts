import { afterEach, expect, it, vi } from "vitest";
import { blobBytes } from "./blobBytes";

afterEach(() => vi.restoreAllMocks());

it("reads a file of more than 100 MiB whole where one read may not be that large, as in WebKit", async () => {
  const real = Blob.prototype.arrayBuffer;
  vi.spyOn(Blob.prototype, "arrayBuffer").mockImplementation(function (this: Blob) {
    return this.size > 100 * 1024 * 1024 ? Promise.reject(new Error("The I/O read operation failed.")) : real.call(this);
  });
  const made = new Uint8Array(100 * 1024 * 1024 + 5).map((_, i) => i % 251);
  expect(Buffer.compare(await blobBytes(new Blob([made])), made)).toBe(0);
  expect(await blobBytes(new Blob([]))).toHaveLength(0);
});
