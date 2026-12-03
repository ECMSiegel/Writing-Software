import { test, expect, type Page } from "@playwright/test";

// MY46b: Block quote, Heading 1, Heading 2 and a paste each start their own undo step. Everything that matters
// happens inside ONE page.evaluate, so the typing, the command and the undo are all within the same tick and
// well under the 500 ms grouping window. A real-time sequence would pass under load, when the gap is longer.

async function createProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Undo steps");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

type Probe = { text: string; blockquote: boolean; heading1: boolean; heading2: boolean };

// Types, runs one command through its real keyboard chord, then takes ONE undo, all synchronously.
const afterTypingThen = (page: Page, chord: { code: string; key: string; shift?: boolean; alt?: boolean }, expected: keyof Omit<Probe, "text">) =>
  page.evaluate(
    ({ chord, expected }) => {
      const el = document.querySelector<HTMLElement>(".ProseMirror")!;
      const ed = (el as any).editor;
      el.focus();
      ed.commands.insertContent("Typed text");
      if (expected === "blockquote") ed.commands.splitBlock(); // Enter first: the quote goes on the new empty paragraph
      el.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: chord.key,
          code: chord.code,
          metaKey: true,
          shiftKey: !!chord.shift,
          altKey: !!chord.alt,
          bubbles: true,
          cancelable: true,
        }),
      );
      const applied = ed.isActive(expected === "blockquote" ? "blockquote" : "heading", expected === "heading1" ? { level: 1 } : expected === "heading2" ? { level: 2 } : undefined);
      ed.commands.undo();
      const probe: Probe = {
        text: ed.getText(),
        blockquote: ed.isActive("blockquote"),
        heading1: ed.isActive("heading", { level: 1 }),
        heading2: ed.isActive("heading", { level: 2 }),
      };
      return { applied, ...probe };
    },
    { chord, expected },
  );

test("Block quote, Heading 1 and Heading 2 each undo on their own, keeping the typing before them", async ({ page }) => {
  await createProject(page);
  const cases: [string, { code: string; key: string; shift?: boolean; alt?: boolean }, keyof Omit<Probe, "text">][] = [
    ["blockquote", { code: "KeyB", key: "b", shift: true }, "blockquote"],
    ["heading1", { code: "Digit1", key: "1", alt: true }, "heading1"],
    ["heading2", { code: "Digit2", key: "2", alt: true }, "heading2"],
  ];
  for (const [name, chord, expected] of cases) {
    const result = await afterTypingThen(page, chord, expected);
    expect(result.applied, `${name} applied`).toBe(true);
    expect(result.text.trim(), `${name}: one undo keeps the typing`).toBe("Typed text");
    expect(result.blockquote || result.heading1 || result.heading2, `${name}: one undo removes only the command`).toBe(false);
    await page.evaluate(() => {
      const ed = (document.querySelector(".ProseMirror") as any).editor;
      ed.commands.clearContent();
    });
  }
});

test("a paste made right after typing undoes on its own, keeping the typing", async ({ page }) => {
  await createProject(page);
  const result = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".ProseMirror")!;
    const ed = (el as any).editor;
    el.focus();
    ed.commands.insertContent("Typed text");
    const data = new DataTransfer();
    data.setData("text/plain", " pasted");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    const pasted = ed.getText();
    ed.commands.undo();
    return { pasted, text: ed.getText() };
  });
  expect(result.pasted).toContain("pasted");
  expect(result.text).toBe("Typed text");
});
