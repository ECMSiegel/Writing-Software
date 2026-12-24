import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// D2: raised and lowered text. A raised or lowered word never makes its line taller, and the browser's own
// parser reads it from pasted HTML without turning a note number into raised text.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

type Run = [text: string, mark?: "superscript" | "subscript"];
/** Three short lines, parted by line breaks so nothing wraps; `marked` raises and lowers some of the words. */
const paragraph = (marked: boolean, lineHeight: string | null) => {
  const lines: Run[][] = [
    [["Area is x"], ["2", "superscript"], [" and y"], ["2", "superscript"], [" here"]],
    [["Water is H"], ["2", "subscript"], ["O in the "], ["glass", "subscript"]],
    [["The 14"], ["th", "superscript"], [" of June, CO"], ["2", "subscript"]],
  ];
  return {
    type: "paragraph",
    attrs: { lineHeight },
    content: lines.flatMap((line, i) => [
      ...(i ? [{ type: "hardBreak" }] : []),
      ...line.map(([text, mark]) => ({ type: "text", text, ...(marked && mark ? { marks: [{ type: mark }] } : {}) })),
    ]),
  };
};

const setContent = (page: Page, content: unknown) =>
  editorOf(page).evaluate((el: any, value) => el.editor.commands.setContent(value), content);

test("raised and lowered words leave every line its height, and are still there after reopening", async ({ page }) => {
  await create(page, "Raised text");
  // Single spacing is where a taller raised word shows; null is the document's own spacing.
  const spacings = ["1", "1.15", null];
  await setContent(page, { type: "doc", content: spacings.flatMap((s) => [paragraph(false, s), paragraph(true, s)]) });
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", JSON.parse(localStorage.getItem(key)!).id);
  });
  await page.reload();
  const editor = editorOf(page);
  await expect(editor.locator("sup.script")).toHaveCount(9);
  await expect(editor.locator("sub.script")).toHaveCount(9);

  const heights = await editor.locator("p").evaluateAll((all) => all.map((p) => p.getBoundingClientRect().height));
  spacings.forEach((spacing, i) => {
    const [plain, marked] = [heights[i * 2], heights[i * 2 + 1]];
    expect(plain, `spacing ${spacing}`).toBeGreaterThan(30);
    expect(Math.abs(marked - plain), `spacing ${spacing}: ${marked} px with raised words, ${plain} px without`).toBeLessThan(0.5);
  });

  // The raise and the size are the browser's own: smaller, and above or below the words beside it.
  const look = await editor.locator("p").nth(1).evaluate((p) => {
    const box = (node: Node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getClientRects()[0];
    };
    const sup = p.querySelector("sup")!;
    const sub = p.querySelector("sub")!;
    return {
      size: parseFloat(getComputedStyle(p).fontSize),
      supSize: parseFloat(getComputedStyle(sup).fontSize),
      subSize: parseFloat(getComputedStyle(sub).fontSize),
      supAbove: box(sup.previousSibling!).top - box(sup).top,
      subBelow: box(sub).bottom - box(sub.previousSibling!).bottom,
    };
  });
  expect(look.supSize).toBeLessThan(look.size);
  expect(look.subSize).toBeLessThan(look.size);
  expect(look.supAbove).toBeGreaterThan(1);
  expect(look.subBelow).toBeGreaterThan(0);
});

test("the browser reads raised text from HTML, and a note number stays a note number", async ({ page }) => {
  await create(page, "Pasted raised text");
  const marksOf = async (html: string) => {
    await setContent(page, html);
    return editorOf(page).evaluate((el: any) => {
      const out: string[] = [];
      el.editor.state.doc.descendants((n: any) => {
        if (n.isInline) out.push(`${n.isText ? n.text : n.type.name}:${n.marks.map((m: any) => m.type.name).join("+")}`);
      });
      return out;
    });
  };
  expect(await marksOf("<p>x<sup>2</sup> H<sub>2</sub>O</p>")).toEqual(["x:", "2:superscript", " H:", "2:subscript", "O:"]);
  expect(await marksOf('<p>x<span style="vertical-align:super">2</span><span style="vertical-align: sub">3</span></p>')).toEqual([
    "x:",
    "2:textFormat+superscript",
    "3:textFormat+subscript",
  ]);
  expect(await marksOf('<p>x<sup data-footnote-id="a">1</sup></p>')).toEqual(["x:", "footnoteReference:"]);
});
