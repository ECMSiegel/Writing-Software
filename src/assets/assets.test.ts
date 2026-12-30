import { describe, expect, it, vi } from "vitest";
import {
  browserAssetStore as _unused,
  collectAssetIds,
  createBrowserAssetStore,
  createPendingAsset,
  createPendingPageCopy,
  fromBase64,
  inspectImage,
  sha256Hex,
  toBase64,
  verifyPendingAsset,
} from "./assets";
import { fakeIndexedDB, png } from "../test/browserFakes";

void _unused;

export function jpeg(width: number, height: number): Uint8Array {
  return Uint8Array.from([
    0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, // APP0 with 2 payload bytes
    0xff, 0xc4, 0, 3, 0, // DHT must be skipped
    0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0,
    0xff, 0xd9,
  ]);
}

describe("inspectImage", () => {
  it("reads PNG and JPEG sizes", () => {
    expect(inspectImage(png(2, 3))).toEqual({ mime: "image/png", byteLength: 33, width: 2, height: 3 });
    expect(inspectImage(jpeg(300, 5))).toMatchObject({ mime: "image/jpeg", width: 300, height: 5 });
  });
  it("rejects GIF, empty, zero or huge dimensions, truncated, and oversize", () => {
    expect(() => inspectImage(new TextEncoder().encode("GIF89a......"))).toThrow(/PNG and JPEG/);
    expect(() => inspectImage(new Uint8Array())).toThrow(/empty/);
    expect(() => inspectImage(png(0, 5))).toThrow(/dimensions/);
    expect(() => inspectImage(png(20001, 5))).toThrow(/dimensions/);
    expect(() => inspectImage(png(20000, 20000))).not.toThrow();
    expect(() => inspectImage(png(1, 1).subarray(0, 20))).toThrow(/incomplete/);
    expect(() => inspectImage(jpeg(5, 5).subarray(0, 12))).toThrow(/JPEG/);
    expect(() => inspectImage(png(1, 1, 25 * 1024 * 1024))).toThrow(/25 MB/);
  });
});

describe("pending assets", () => {
  it("creates and verifies", async () => {
    const a = await createPendingAsset(png(4, 4));
    expect(a.id).toMatch(/^[0-9a-f]{64}$/);
    expect(a.id).toBe(await sha256Hex(a.bytes));
    await expect(verifyPendingAsset(a)).resolves.toBeUndefined();
  });
  it("rejects hash and meta mismatches", async () => {
    const a = await createPendingAsset(png(4, 4));
    await expect(verifyPendingAsset({ ...a, id: "0".repeat(64) })).rejects.toThrow(/identifier/);
    await expect(verifyPendingAsset({ ...a, id: "xyz" })).rejects.toThrow(/Invalid image identifier/);
    await expect(verifyPendingAsset({ ...a, meta: { ...a.meta, width: 5 } })).rejects.toThrow(/does not match/);
    await expect(verifyPendingAsset({ ...a, meta: { ...a.meta, mime: "image/jpeg" } })).rejects.toThrow(/does not match/);
    const tampered = a.bytes.slice();
    tampered[30] ^= 1;
    await expect(verifyPendingAsset({ ...a, bytes: tampered })).rejects.toThrow(/identifier/);
  });
});

describe("saved page-copy assets", () => {
  it("accepts bounded UTF-8 HTML and verifies its content address", async () => {
    const html = "<!doctype html><main>Harbor &amp; Home</main>";
    const asset = await createPendingPageCopy(html);
    expect(asset.meta).toEqual({
      mime: "text/html",
      byteLength: new TextEncoder().encode(html).length,
      width: 0,
      height: 0,
    });
    await expect(verifyPendingAsset(asset)).resolves.toBeUndefined();
  });

  it("rejects invalid UTF-8, empty data, and copies over 5 MB", async () => {
    await expect(createPendingPageCopy("")).rejects.toThrow(/empty/);
    await expect(createPendingPageCopy("x".repeat(5 * 1024 * 1024 + 1))).rejects.toThrow(/5 MB/);
    const invalid = new Uint8Array([0xc3, 0x28]);
    await expect(createPendingPageCopy(invalid)).rejects.toThrow(/UTF-8/);
    await expect(createPendingPageCopy("Plain text without markup")).rejects.toThrow(/HTML/);
  });
});

/** Runs `test` in a web view without its own base64 (macOS 15.0 and 15.1), or with this stand-in for it. */
function withOwnBase64(own: ((this: Uint8Array) => string) | undefined, test: () => void) {
  const had = Object.getOwnPropertyDescriptor(Uint8Array.prototype, "toBase64");
  delete (Uint8Array.prototype as { toBase64?: unknown }).toBase64;
  if (own) Object.defineProperty(Uint8Array.prototype, "toBase64", { value: own, configurable: true });
  try {
    test();
  } finally {
    delete (Uint8Array.prototype as { toBase64?: unknown }).toBase64;
    if (had) Object.defineProperty(Uint8Array.prototype, "toBase64", had);
  }
}
const noise = (length: number) => {
  const b = new Uint8Array(length);
  for (let i = 0, seed = 7; i < length; i++) b[i] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
  return b;
};

describe("base64", () => {
  it("lets the web view make the text when it can", () => {
    const encoded = vi.spyOn(globalThis, "btoa");
    const own = vi.fn(function (this: Uint8Array) {
      return Buffer.from(this).toString("base64");
    });
    withOwnBase64(own, () => expect(toBase64(noise(100_000))).toBe(Buffer.from(noise(100_000)).toString("base64")));
    expect(own).toHaveBeenCalledTimes(1);
    expect(encoded).not.toHaveBeenCalled();
    encoded.mockRestore();
  });
  it("otherwise makes the same text for every length, a piece at a time and not letter by letter", () => {
    const pieces = vi.spyOn(String, "fromCharCode");
    withOwnBase64(undefined, () => {
      const piece = 0x6000;
      const lengths = [0, 1, 2, 3, 4, 5, 255, 256, 25 * 1024 * 1024];
      for (const n of [piece, 2 * piece, 7 * piece]) lengths.push(n - 2, n - 1, n, n + 1, n + 2);
      const all = noise(Math.max(...lengths));
      for (const n of lengths) {
        pieces.mockClear();
        // A part of a longer run of bytes, as a picture inside a file is.
        const part = all.subarray(all.length - n);
        expect(toBase64(part) === Buffer.from(part).toString("base64"), `${n} bytes`).toBe(true);
        expect(pieces.mock.calls.length).toBeLessThanOrEqual(Math.ceil(n / piece));
      }
    });
    pieces.mockRestore();
  });
  it("round trips ~3 MB without stack overflow", () => {
    const big = new Uint8Array(3 * 1024 * 1024 + 1);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31 + 7) & 255;
    const text = toBase64(big);
    expect(text === Buffer.from(big).toString("base64")).toBe(true);
    expect(Buffer.from(fromBase64(text)).equals(big)).toBe(true);
  });
  it("handles padding lengths and rejects invalid input", () => {
    for (const n of [0, 1, 2, 3, 4]) {
      const b = Uint8Array.from({ length: n }, (_, i) => i + 250);
      expect(fromBase64(toBase64(b))).toEqual(b);
    }
    for (const bad of ["abc", "@@@@"])
      expect(() => fromBase64(bad)).toThrow(/base64/);
  });
});

describe("collectAssetIds", () => {
  const img = (id: string) => ({ type: "image", attrs: { assetId: id } });
  it("walks nested content and all entries", () => {
    const doc = { type: "doc", content: [img("a"), { type: "blockquote", content: [img("b"), img("a")] }, { type: "image", attrs: {} }] };
    expect([...collectAssetIds(doc)].sort()).toEqual(["a", "b"]);
    const project = { entries: [{ content: doc }, { content: { type: "doc", content: [img("c")] } }] };
    expect([...collectAssetIds(project as never)].sort()).toEqual(["a", "b", "c"]);
  });
  it("is safe with prototype keys", () => {
    const doc = JSON.parse('{"type":"doc","__proto__":{"polluted":1},"content":[{"type":"image","attrs":{"assetId":"__proto__"}}]}');
    expect([...collectAssetIds(doc)]).toEqual(["__proto__"]);
  });
});

describe("browserAssetStore", () => {
  it("keys by project and id", async () => {
    const store = createBrowserAssetStore(() => fakeIndexedDB(new Map()) as never);
    const a = await createPendingAsset(png(4, 4));
    await store.put("p1", a);
    expect(await store.get("p1", a.id)).toEqual(a);
    expect(await store.get("p2", a.id)).toBeNull();
    expect(await store.get("p1", "f".repeat(64))).toBeNull();
  });
  it("refuses unverifiable puts and reports unavailable storage", async () => {
    const store = createBrowserAssetStore(() => fakeIndexedDB(new Map()) as never);
    const a = await createPendingAsset(png(4, 4));
    await expect(store.put("p1", { ...a, id: "0".repeat(64) })).rejects.toThrow();
    const none = createBrowserAssetStore(() => undefined);
    await expect(none.get("p", a.id)).rejects.toThrow(/unavailable/);
  });
});
