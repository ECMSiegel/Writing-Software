import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lookupIdentifier } from "./lookup";

// Look up asks a real service here, one on this Mac that does not answer as it should. The 12 seconds are 0.8 here.

const real = { fetch: globalThis.fetch, timeout: AbortSignal.timeout.bind(AbortSignal) };
const ANSWER = JSON.stringify({ message: { type: "journal-article", title: ["Found there"], author: [] } });
const DOWN = "Couldn't reach Crossref -- check the connection and try again";
const LIMIT = 800;
let server: Server | undefined;

/** How a look-up of a DOI ends when Crossref answers in this way; `limits` are the limits that were asked for. */
async function lookup(answer: RequestListener) {
  const service = (server = createServer(answer));
  await new Promise<void>((ready) => service.listen(0, "127.0.0.1", ready));
  const { port } = service.address() as AddressInfo;
  vi.stubGlobal("fetch", (_url: string, options: RequestInit) => real.fetch(`http://127.0.0.1:${port}/`, options));
  const limits: number[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => (limits.push(ms), real.timeout(LIMIT)));
  const end = await Promise.race([
    lookupIdentifier("10.1234/example").then((found) => found.source.title, (error: Error) => error.message),
    new Promise<string>((go) => setTimeout(go, 5 * LIMIT, "still waiting")),
  ]);
  return { end, limits };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  server?.closeAllConnections();
  server?.close();
});

describe("a look-up gives up after the Mac app's 12 seconds", () => {
  it("when the service takes the call and never answers", async () => {
    expect(await lookup(() => {})).toEqual({ end: DOWN, limits: [12_000] });
  });

  it("when the answer stops in the middle and the line stays open", async () => {
    expect((await lookup((_, res) => void res.writeHead(200, { "Content-Length": ANSWER.length }).write(ANSWER.slice(0, 20)))).end).toBe(DOWN);
  });

  it("at once when the line drops in the middle", async () => {
    expect((await lookup((_, res) => {
      res.writeHead(200, { "Content-Length": ANSWER.length }).write(ANSWER.slice(0, 20));
      setTimeout(() => res.destroy(), 50);
    })).end).toBe(DOWN);
  });

  it("and not before: an answer that comes in small pieces within that time is read to its end", async () => {
    expect((await lookup(async (_, res) => {
      res.writeHead(200);
      for (let at = 0; at < ANSWER.length; at += 30) {
        res.write(ANSWER.slice(at, at + 30));
        await new Promise((go) => setTimeout(go, LIMIT / 10));
      }
      res.end();
    })).end).toBe("Found there");
  });
});
