import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PICTURE_ROOM, pictureAddresses } from "./pictures";
import type { PendingAsset } from "./types";

const MB = 1024 * 1024;
const picture = (id: string, mb = 4): PendingAsset =>
  ({ id, meta: { mime: "image/png", byteLength: mb * MB, width: 40, height: 30 }, bytes: { id, length: mb * MB } as unknown as Uint8Array });

/** The addresses that still work, each with the file it stands for, and the pictures drawn on the page. */
const live = new Map<string, { id: string; length: number }>();
const page = { images: [] as { src: string }[] };
const liveBytes = () => [...live.values()].reduce((sum, file) => sum + file.length, 0);

/** A store that answers after `slow` ms and counts its reads. */
function store(sizes: Record<string, number>, slow = 0) {
  const reads: string[] = [];
  const read = async (_project: string, id: string) => {
    reads.push(id);
    await new Promise((done) => setTimeout(done, slow));
    if (!(id in sizes)) throw new Error("This image is not stored in the project.");
    return picture(id, sizes[id]);
  };
  return { reads, pictures: pictureAddresses(read) };
}
const settle = () => vi.advanceTimersByTimeAsync(5000);
async function now<T>(answer: Promise<T>, ms = 0): Promise<T> {
  await vi.advanceTimersByTimeAsync(ms);
  return answer;
}

beforeEach(() => {
  live.clear();
  page.images = [];
  vi.useFakeTimers();
  vi.stubGlobal("document", page);
  vi.stubGlobal("Blob", class { constructor(readonly parts: unknown[]) {} });
  let next = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
    const url = `blob:${++next}`;
    live.set(url, (blob as unknown as { parts: { id: string; length: number }[] }).parts[0]);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void live.delete(url));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const forty = Array.from({ length: 40 }, (_, i) => `p${i}`);
const sizes = Object.fromEntries(forty.map((id) => [id, 4]));

describe("the addresses of a project's pictures", () => {
  it("reads a picture once however often it is asked for, with one address for all", async () => {
    const { reads, pictures } = store(sizes, 200);
    const asked = [1, 2, 3].map(() => pictures.address("a", "p0"));
    const answers = await now(Promise.all(asked), 200);
    expect(new Set(answers).size).toBe(1);
    expect(await pictures.address("a", "p0")).toBe(answers[0]);
    expect([reads.length, live.size]).toEqual([1, 1]);
  });

  it("holds no more than its room after forty pictures were looked at, and has read each once", async () => {
    const { reads, pictures } = store(sizes);
    for (const id of forty) {
      page.images = [{ src: (await now(pictures.address("a", id)))! }];
      await now(Promise.resolve(), 150);
    }
    await settle();
    expect(reads).toEqual(forty);
    expect(liveBytes()).toBe(PICTURE_ROOM);
    // The ones seen last are the ones kept.
    expect([...live.values()].map((file) => file.id).sort()).toEqual(forty.slice(-PICTURE_ROOM / (4 * MB)).sort());
  });

  it("reads a picture that was let go once more when it is shown again", async () => {
    const { reads, pictures } = store(sizes);
    const first = await now(pictures.address("a", "p0"));
    for (const id of forty) await now(pictures.address("a", id), 1000);
    expect(live.has(first!)).toBe(false);
    const again = await now(pictures.address("a", "p0"));
    expect(live.get(again!)?.id).toBe("p0");
    expect(reads.filter((id) => id === "p0")).toHaveLength(2);
  });

  it("never lets go of one that is on the page, nor of one handed out a moment ago", async () => {
    const { pictures } = store(sizes);
    const shown = await Promise.all(forty.slice(0, 30).map((id) => now(pictures.address("a", id))));
    page.images = shown.map((src) => ({ src: src! }));
    await settle();
    expect(live.size).toBe(30);
    // More is on the page than there is room for: the newest still stands while its editor draws it.
    const newest = await now(pictures.address("a", "p39"), 900);
    expect(live.has(newest!)).toBe(true);
    await settle();
    expect(live.has(newest!)).toBe(false);
    expect(shown.every((url) => live.has(url!))).toBe(true);
  });

  it("goes by when a picture was last in sight, not by when it was asked for", async () => {
    const { pictures } = store(sizes);
    const stays = await now(pictures.address("a", "p0"));
    page.images = [{ src: stays! }];
    for (const id of forty.slice(1, 20)) await now(pictures.address("a", id), 1000);
    page.images = [];
    for (const id of forty.slice(20, 24)) await now(pictures.address("a", id), 1000);
    expect(live.has(stays!)).toBe(true);
  });

  it("draws a picture pasted a moment ago without reading it, however much came after it", async () => {
    const { reads, pictures } = store(sizes);
    pictures.pasted(picture("new"));
    for (const id of forty) await now(pictures.address("a", id), 1000);
    const url = await now(pictures.address("a", "new"));
    expect(live.get(url!)?.id).toBe("new");
    expect(reads).not.toContain("new");
  });

  it("asks the store again for a picture it did not have", async () => {
    const files: Record<string, number> = {};
    const { reads, pictures } = store(files);
    expect(await now(pictures.address("a", "late"))).toBeNull();
    files.late = 1;
    expect(live.has((await now(pictures.address("a", "late")))!)).toBe(true);
    expect(reads).toHaveLength(2);
  });

  it("keeps no address once the project is left, not even of a read that ends later", async () => {
    const { reads, pictures } = store(sizes, 200);
    await now(pictures.address("a", "p0"), 200);
    const late = pictures.address("a", "p1");
    pictures.clear();
    expect(live.size).toBe(0);
    // The next project holds the same picture, and asks before the first read has ended.
    const next = pictures.address("b", "p1");
    expect(await now(late, 200)).toBeNull();
    expect(live.get((await next)!)?.id).toBe("p1");
    expect([reads.length, live.size]).toEqual([3, 1]);
    pictures.clear();
    await settle();
    expect(live.size).toBe(0);
  });

  it("answers as before over a thousand made-up visits: every stored picture, never a dead address", async () => {
    let seed = 9;
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    // Two are not in the store; one is as large as a picture may be; one is a single byte.
    const files: Record<string, number> = { ...sizes, huge: 25, tiny: 1 / MB };
    const ids = [...Object.keys(files), "lost", "gone"];
    const { pictures } = store(files, 30);
    for (let visit = 0; visit < 1000; visit++) {
      if (random(60) === 0) {
        page.images = [];
        pictures.clear();
      }
      if (random(20) === 0) pictures.pasted(picture(ids[random(42)], 4));
      const shown = Array.from({ length: random(6) }, () => ids[random(ids.length)]);
      const answers = await now(Promise.all(shown.map((id) => pictures.address("a", id))), 30);
      answers.forEach((url, i) => {
        if (shown[i] in files) expect(live.get(url!)?.id).toBe(shown[i]);
        else expect(url).toBeNull();
      });
      page.images = answers.filter((url) => url).map((src) => ({ src: src! }));
      await now(Promise.resolve(), random(4) ? random(300) : 5000);
      expect(page.images.every(({ src }) => live.has(src))).toBe(true);
    }
    await settle();
    expect(liveBytes()).toBeLessThanOrEqual(PICTURE_ROOM);
  });
});
