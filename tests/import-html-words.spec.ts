import { test, expect, type Page } from "@playwright/test";

// What a reader sees in an HTML file is there after the import, or the preview says what is not. The same rules are
// tried one by one in src/import/htmlImportWhole.test.ts, on a stand-in parser; here the browser's own reads the file.

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const FILE = `<!DOCTYPE html>
<main>
  <h2><img src="${PNG}" alt="Seal"> Harbour records</h2>
  <p><b>Very <b>bold</b></b> and <strong><code>dig()</code></strong>.</p>
  <ul>
    <li>Ropes</li>
    <ul><li>Tar</li></ul>
    <li><img src="${PNG}" alt="Anchor"> Anchors</li>
  </ul>
  <table>
    <caption>Ships lost</caption>
    <tr><th>Year</th></tr>
    <tr><td>1703 <img src="wreck.jpg" alt="wreck"></td></tr>
    <tr><td><table><tr><td>Crew</td><td>Forty</td></tr></table></td></tr>
  </table>
  <pre><code>keel</code>
<code>mast</code></pre>
  <p>The storm<a href="#fn1" class="footnote-ref" id="fnref1" role="doc-noteref"><sup>1</sup></a> and the fire<sup data-footnote-id="fn2">2</sup>.</p>
</main>
<section class="footnotes" role="doc-endnotes">
  <hr>
  <p>Dates are old style.</p>
  <ol>
    <li id="fn1"><p>Log book.</p>
      <p>Second leaf.<br>Margin hand.<a href="#fnref1" class="footnote-back" role="doc-backlink">↩︎</a></p></li>
    <li id="fn2">Fire book.</li>
  </ol>
</section>`;

const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const entry = project.entries.find((e: { id: string }) => e.id === project.order[0]);
    const records: { id: string; text: string }[] = project.research?.footnotes ?? [];
    const ids = [...JSON.stringify(entry.content).matchAll(/"footnoteReference","attrs":\{"id":"([^"]+)"/g)].map((m) => m[1]);
    return {
      blocks: entry.content.content.map((block: { type: string }) => block.type),
      code: entry.content.content.find((block: { type: string }) => block.type === "codeBlock")?.content[0].text,
      notes: ids.map((id) => records.find((r) => r.id === id)?.text ?? "no record"),
    };
  });

const WHOLE = {
  blocks: ["image", "heading", "paragraph", "bulletList", "paragraph", "table", "codeBlock", "paragraph", "horizontalRule", "paragraph"],
  code: "keel\nmast",
  notes: ["Log book.\n\nSecond leaf.\nMargin hand.", "Fire book."],
};

test("an HTML file comes in whole: captions, nested lists, code, pictures and notes, and it stays so", async ({ page }) => {
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "harbour.html", mimeType: "text/html", buffer: Buffer.from(FILE) });

  const dialog = page.getByRole("dialog", { name: "Import writing" });
  await expect(dialog.locator(".import-warnings")).toContainText("Image reference (wreck.jpg) was omitted.");
  await expect(dialog.locator(".count-pill").filter({ hasText: "2 images" })).toHaveCount(1);
  await expect(dialog.locator(".count-pill").filter({ hasText: "2 notes" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  const editor = page.getByRole("textbox", { name: /^Writing editor/ }).first();
  const whole = async () => {
    await expect(editor.locator("h2")).toHaveText("Harbour records");
    await expect(editor.locator("strong")).toHaveText("Very bold");
    await expect(editor.locator("table")).toHaveCount(1);
    await expect(editor.locator("table td").last().locator("p")).toHaveText(["Crew", "Forty"]);
    await expect(editor.locator("code").filter({ hasText: "dig()" })).toHaveCount(1);
    await expect(editor.locator("ul ul li")).toHaveText("Tar");
    await expect(editor.locator("figure.doc-image")).toHaveCount(2);
    await expect(editor.locator("table")).toContainText("1703");
    await expect(editor).toContainText("Ships lost");
    await expect(editor).toContainText("Dates are old style.");
    await expect(editor.locator("sup[data-footnote-id]")).toHaveCount(2);
    expect(await stored(page)).toEqual(WHOLE);
  };
  await whole();

  await page.reload();
  await page.locator(".project-row").filter({ hasText: "harbour" }).first().click();
  await whole();
});

test("what a page hides stays out and is said once; a note it hides until asked for comes", async ({ page }) => {
  const file = `<p>Amount: <span hidden>$50</span>$25</p><div style="display:none"><p>Old draft<sup><a href="#fn2">2</a></sup></p></div>
    <p>The storm<sup><a href="#fn1">1</a></sup>.</p><section class="footnotes" hidden><ol><li id="fn1">Log book.</li><li id="fn2">Old book.</li></ol></section>`;
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "hidden.html", mimeType: "text/html", buffer: Buffer.from(file) });
  const dialog = page.getByRole("dialog", { name: "Import writing" });
  await expect(dialog.locator(".import-warnings").getByText("Parts the page itself hides were left out.")).toHaveCount(1);
  await expect(dialog.locator(".count-pill").filter({ hasText: "1 note" })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  const editor = page.getByRole("textbox", { name: /^Writing editor/ }).first();
  await expect(editor).toContainText("Amount: $25");
  await expect(editor).not.toContainText("Old");
  await expect.poll(async () => (await stored(page)).notes).toEqual(["Log book."]);
});
