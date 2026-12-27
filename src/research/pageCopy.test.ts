import { describe, expect, it, vi } from "vitest";
import { expectLinear, repeatTo } from "../test/expectLinear";
import { readablePage } from "./pageCopy";
import { storage } from "../storage";
import { keepPageCopy } from "./pageCopy";

vi.mock("../storage", () => ({ storage: { stagePageCopy: vi.fn() } }));

vi.setConfig({ testTimeout: 120_000 }); // expectLinear runs eight timed passes; the 30 s backstop is the hang guard
describe("readablePage", () => {
  it("removes scripts, styles, comments, and markup while retaining readable text", () => {
    expect(
      readablePage(`<!doctype html><html><head>
      <style>body { display:none }</style><script>steal()</script>
    </head><body><!-- private --><h1>Harbor &amp; Home</h1>
      <p>First <strong>paragraph</strong>.</p><p>Second&nbsp;paragraph.</p>
      <script type="application/ld+json">{"secret":"metadata"}</script>
    </body></html>`),
    ).toBe("Harbor & Home\n\nFirst paragraph.\n\nSecond paragraph.");
  });

  it("still finds scripts and styles after a letter that is longer in lower case", () => {
    expect(readablePage("<h1>\u0130stanbul</h1><STYLE>body{color:red}</STYLE><p>Text</p><script>steal()</script><p>End</p>")).toBe("\u0130stanbul\n\nText\n\nEnd");
  });

  it("normalizes spacing and handles empty or text-only input", () => {
    expect(readablePage("  Plain   text\n\n with space  ")).toBe(
      "Plain text\n\nwith space",
    );
    expect(
      readablePage("<html><body> \n <script>hidden</script> </body></html>"),
    ).toBe("");
  });

  it("keeps entity-decoded tag-shaped text inert as plain text", () => {
    expect(readablePage("&lt;script&gt;shown as text&lt;/script&gt;")).toBe(
      "<script>shown as text</script>",
    );
  });
});

describe("readablePage with hostile pages", () => {
  const hostile = `<html><head><meta http-equiv="refresh" content="0;url=https://evil.example/">
    <link rel="stylesheet" href="https://evil.example/a.css"><base href="https://evil.example/">
    <style>@import url(https://evil.example/b.css); body{background:url(https://evil.example/p.png)}</style></head>
    <body onload="steal()"><p onclick="steal()">Real <b>text</b></p>
    <img src="https://evil.example/pixel.png" onerror="steal()"><iframe src="https://evil.example/f"></iframe>
    <form action="https://evil.example/post"><input name="q" value="typed"><button>Go</button></form>
    <a href="javascript:steal()">a link</a><svg onload="steal()"><script>steal()</script></svg>
    <SCRIPT >steal()</SCRIPT >
    <object data="https://evil.example/o"></object><embed src="https://evil.example/e"></body></html>`;
  it("leaves only visible text, with no tags, addresses or script bodies", () => {
    const text = readablePage(hostile);
    expect(text).toContain("Real text");
    expect(text).toContain("a link");
    for (const bad of ["<", ">", "evil.example", "steal", "onclick", "onerror", "javascript:", "refresh", "@import"])
      expect(text).not.toContain(bad);
  });
  it("treats an unclosed script, comment or tag as ending the page", () => {
    expect(readablePage("Seen<script>steal()")).toBe("Seen");
    expect(readablePage("Seen<!-- steal()")).toBe("Seen");
    expect(readablePage('Seen<a href="x" onclick="steal()')).toBe("Seen");
  });
  it.each([
    ["'<'", "<"],
    ["'<!--'", "<!--"],
    ["'<script>'", "<script>"],
    ["'&'", "&"],
    ["\"<a x='\"", "<a x='"],
  ])("scales linearly on a hostile page of %s", async (_label, pattern) => {
    await expectLinear(readablePage, (size) => repeatTo(pattern, size));
  });
});

describe("keepPageCopy", () => {
  it("stores fetched HTML as an inert source asset and returns its reference", async () => {
    const result = await keepPageCopy(
      "project-1",
      "source-1",
      "<main>Harbor &amp; Home</main>",
      "2026-01-02T03:04:05.000Z",
    );
    expect(storage.stagePageCopy).toHaveBeenCalledWith(
      "project-1",
      "source-1",
      expect.objectContaining({ meta: expect.objectContaining({ mime: "text/html" }) }),
    );
    expect(result).toMatchObject({
      assetId: expect.stringMatching(/^[0-9a-f]{64}$/),
      fetchedAt: "2026-01-02T03:04:05.000Z",
    });
  });
});
