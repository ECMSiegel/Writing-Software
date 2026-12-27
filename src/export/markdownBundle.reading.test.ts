// "Markdown with images (.zip)" brought back: what stands inside quotes, lists and table cells stays there.
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { validateProject } from "../model";
import { createPendingAsset } from "../assets/assets";
import { importMarkdownBundle } from "./markdownBundle";
import { outline, type Node } from "../import/outline";
import { tinyPng, zipOf } from "./media-fixtures";

async function read(manuscript: (picture: string) => string) {
  const asset = await createPendingAsset(tinyPng);
  const file = await zipOf({ "manuscript.md": manuscript(`assets/${asset.id}.png`), [`assets/${asset.id}.png`]: asset.bytes });
  const draft = await importMarkdownBundle(file, "a.zip");
  expect(() => validateProject(draft.project)).not.toThrow();
  return { draft, text: outline(draft.project.entries[0].content.content as Node[]) };
}

describe("the zip is read at any depth", () => {
  it("finds the notes below a list item that opens with a code block", async () => {
    const { text } = await read(() => "1. ```\n   ls\n   ```\n2. Then[^a].\n\n[^a]: Ibid.");
    expect(text).toBe("ol[li[p() code(ls)] li[p(Then^.)]]");
  });

  it.each([
    ["> ## Quoted head\n>\n> q", "quote[h(Quoted head) p(q)]"],
    ["> q\n>\n> ```\n> let a\n> ```\n>\n> - b", "quote[p(q) code(let a) ul[li[p(b)]]]"],
    ["> a\n> > b\n\nafter", "quote[p(a) quote[p(b)]] p(after)"],
    ["- # Head\n- ", "ul[li[p() h(Head)] li[p()]]"],
    ["> - x\n\n- > y", "quote[ul[li[p(x)]]] ul[li[p() quote[p(y)]]]"],
    ["> | a | b |\n> | - | - |\n> | c |  |", "quote[table[tr[th[p(a)] th[p(b)]] tr[td[p(c)] td[p()]]]]"],
  ])("reads %j", async (md, expected) => {
    expect((await read(() => md)).text).toBe(expected);
  });

  it("keeps pictures in quotes, lists and table cells", async () => {
    const { draft, text } = await read((png) =>
      [`> ![one](${png})`, `- ![two](${png})`, `- words ![three](${png}) more`, "", `| ![four](${png}) | b |\n| - | - |\n| c<br>![five](${png}) | d |`].join("\n\n"),
    );
    expect(text).toBe("quote[img(one)] ul[li[p() img(two)] li[p(words) img(three) p(more)]] table[tr[th[img(four)] th[p(b)]] tr[td[p(c) img(five)] td[p(d)]]]");
    expect(draft.warnings).toEqual([]);
    expect(draft.assets).toHaveLength(1);
  });

  it("keeps a picture written in a heading beside it", async () => {
    const { draft, text } = await read((png) => `## ![logo](${png}) Title`);
    expect(text).toBe("h( Title) img(logo)");
    expect(draft.warnings).toEqual([]);
  });

  it("keeps the words of a picture that is not in the zip, with its warning", async () => {
    const { draft, text } = await read(() => '> ![far](https://example.com/a.png "T")');
    expect(text).toBe('quote[p(![far](https://example.com/a.png "T"))]');
    expect(draft.warnings).toContain("Image https://example.com/a.png could not be resolved from bundle assets and was retained as text.");
  });

  it("opens code inside bold words and in a link", async () => {
    expect((await read(() => "**`dig()`** and [`man`](https://example.com)")).text).toBe("p({dig()} and {man})");
  });

  it("keeps notes inside an item and a quote", async () => {
    const { draft, text } = await read(() => "- a[^1]\n  - > b[^2]\n\n[^1]: One\n[^2]: Two");
    expect(text).toBe("ul[li[p(a^) ul[li[p() quote[p(b^)]]]]]");
    expect(draft.counts.notes).toBe(2);
  });

  it("refuses a manuscript that is not UTF-8 text, as a .md file is refused", async () => {
    const zip = new JSZip();
    zip.file("manuscript.md", new Uint8Array([0x63, 0x61, 0x66, 0xe9]));
    const file = await zip.generateAsync({ type: "uint8array" });
    await expect(importMarkdownBundle(file, "a.zip")).rejects.toThrow("This file is not valid UTF-8 text.");
  });
});
