import { test, expect, type Locator, type Page } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { lineStartKey } from "./helpers/tab";
import { insertAction } from "./helpers/toolbarMenus";

async function createProject(page: Page, title: string, template: string) {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await create(page, title, template);
  // New projects open paged, so state the view (paged for Chicago, continuous for the rest).
  await setPageView(page, template === "Chicago");
}

// Arm the observer before input and inspect completion only after the entire
// action. A save during typing must not acknowledge the later Tab transaction.
async function savedEdit(page: Page, edit: () => Promise<void>) {
  await expect(page.locator(".save-status")).toHaveClass(/\bsaved\b/);
  await page.evaluate(() => {
    const status = document.querySelector(".save-status")!;
    const state = { pending: false, error: "" };
    (window as any).__indentSave = state;
    const observer = new MutationObserver(() => {
      if (status.classList.contains("pending")) state.pending = true;
      if (status.classList.contains("error"))
        state.error = status.textContent?.trim() || "Save failed.";
    });
    observer.observe(status, { attributes: true, attributeFilter: ["class"] });
    (window as any).__indentSaveObserver = observer;
  });
  try {
    await edit();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const state = (window as any).__indentSave;
          if (state.error) throw new Error(state.error);
          return (
            state.pending &&
            document
              .querySelector(".save-status")
              ?.classList.contains("saved") &&
            !Object.keys(localStorage).some((key) =>
              key.startsWith("folio.recovery."),
            )
          );
        }),
      )
      .toBe(true);
  } finally {
    await page.evaluate(() =>
      (window as any).__indentSaveObserver.disconnect(),
    );
  }
}

async function tabAtLineStart(page: Page, editor: Locator) {
  await editor.press(lineStartKey(page));
  // Browser Home updates the DOM selection before ProseMirror consumes it.
  // Wait for the command's actual selection, not a transient DOM offset.
  await expect
    .poll(() =>
      editor.evaluate((element: any) => ({
        offset: element.editor.state.selection.$from.parentOffset,
        empty: element.editor.state.selection.empty,
        domOffset: window.getSelection()?.anchorOffset,
      })),
    )
    .toEqual({ offset: 0, empty: true, domOffset: 0 });
  await editor.press("Tab");
}

test.use({ viewport: { width: 1280, height: 800 } });

test("Blank start indent survives undo, redo, save, and reload", async ({
  page,
}) => {
  await createProject(page, "Blank indentation", "Blank");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await paragraph.click();
  await savedEdit(page, async () => {
    await editor.pressSequentially("A blank-template paragraph.");
    await tabAtLineStart(page, editor);
  });

  await expect(editor).toBeFocused();
  await expect(paragraph).toHaveAttribute("style", /text-indent: 0\.5in/);
  await expect(paragraph).not.toHaveAttribute("style", /margin-left/);

  await savedEdit(page, () => editor.press("ControlOrMeta+z"));
  await expect(paragraph).not.toHaveAttribute("style", /text-indent: 0\.5in/);
  await savedEdit(page, () => editor.press("ControlOrMeta+Shift+z"));
  await expect(paragraph).toHaveAttribute("style", /text-indent: 0\.5in/);

  await page.reload();
  await expect(editor).toContainText("A blank-template paragraph.");
  await expect(editor.locator("p").first()).toHaveAttribute(
    "style",
    /text-indent: 0\.5in/,
  );
});

test("Chicago inherited indent uses left indent and survives undo, redo, and reload", async ({
  page,
}) => {
  await createProject(page, "Chicago indentation", "Chicago");
  const introduction = page.getByRole("button", {
    name: /^Introduction$/,
  });
  await introduction.click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await paragraph.click();
  await savedEdit(page, async () => {
    await editor.pressSequentially("An inherited Chicago paragraph.");
    await tabAtLineStart(page, editor);
  });

  await expect(paragraph).toHaveAttribute("style", /margin-left: 0\.5in/);
  await expect(paragraph).not.toHaveAttribute("style", /text-indent: 0\.5in/);

  await savedEdit(page, () => editor.press("ControlOrMeta+z"));
  await expect(paragraph).not.toHaveAttribute("style", /margin-left: 0\.5in/);
  await savedEdit(page, () => editor.press("ControlOrMeta+Shift+z"));
  await expect(paragraph).toHaveAttribute("style", /margin-left: 0\.5in/);

  await page.reload();
  await page
    .getByRole("navigation", { name: "Open projects" })
    .getByRole("button", { name: "Chicago indentation", exact: true })
    .click();
  await expect(introduction).toBeVisible();
  await introduction.click();
  const reloadedEditor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(reloadedEditor).toContainText("An inherited Chicago paragraph.");
  await expect(reloadedEditor.locator("p").first()).toHaveAttribute(
    "style",
    /margin-left: 0\.5in/,
  );
});

test("in a table of a screenplay Tab and Shift+Tab move between the cells, and add a row after the last", async ({ page }) => {
  await createProject(page, "Screenplay table", "Screenplay");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await insertAction(page, "Insert table");
  const cells = editor.locator("table :is(th, td)");
  const count = await cells.count();
  const style = await cells.last().locator("p").getAttribute("data-paragraph-style");
  await cells.last().click();
  await page.keyboard.type("last");
  await page.keyboard.press("Tab");
  await page.keyboard.type("new row");
  await expect(cells).toHaveCount(count + 3);
  await expect(cells.nth(count)).toHaveText("new row");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type(" cell");
  await expect(cells.nth(count - 1)).toContainText("cell");
  expect(await cells.nth(count - 1).locator("p").getAttribute("data-paragraph-style")).toBe(style);
  // No cell before the first one, and no step deeper for a list's first item: the keyboard stays in the page all the same.
  await cells.first().click();
  await page.keyboard.press("Shift+Tab");
  await expect(editor).toBeFocused();
  await page.keyboard.type("- item");
  await expect(cells.first().locator("li")).toHaveText("item");
  await page.keyboard.press("Tab");
  await expect(editor).toBeFocused();
});

test("Screenplay Tab keeps cycling paragraph styles", async ({ page }) => {
  await createProject(page, "Screenplay indentation", "Screenplay");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await editor.press("End");
  // FX-19: the starter line is already a Scene, so Tab takes it on to Action and Shift+Tab back to Scene.
  await editor.press("Tab");
  await expect(paragraph).toHaveAttribute("data-paragraph-style", "action");
  await expect(paragraph).not.toHaveAttribute("style", /text-indent: 0\.5in/);

  await editor.press("Shift+Tab");
  await expect(paragraph).toHaveAttribute("data-paragraph-style", "scene");
  await editor.press("Shift+Tab");
  await expect(paragraph).toHaveAttribute(
    "data-paragraph-style",
    "parenthetical",
  );
});

test("Backspace at the start of a Tab-indented paragraph removes the indent first", async ({
  page,
}) => {
  await createProject(page, "Backspace indentation", "Blank");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.locator("p").first().click();
  await editor.pressSequentially("First line.");
  await editor.press("Enter");
  await editor.press("Tab");
  await editor.pressSequentially("Indented");
  const indented = editor.locator("p").nth(1);
  await expect(indented).toHaveAttribute("style", /text-indent: 0\.5in/);

  await editor.press(lineStartKey(page));
  await expect
    .poll(() =>
      editor.evaluate((element: any) => ({
        offset: element.editor.state.selection.$from.parentOffset,
        empty: element.editor.state.selection.empty,
      })),
    )
    .toEqual({ offset: 0, empty: true });
  await editor.press("Backspace");

  await expect(editor.locator("p")).toHaveCount(2);
  await expect(indented).toHaveText("Indented");
  await expect(indented).not.toHaveAttribute("style", /text-indent: 0\.5in/);

  await editor.press("Backspace");
  await expect(editor.locator("p")).toHaveCount(1);
  await expect(editor).toContainText("First line.Indented");
});

test("Shift+Tab after typing, and Decrease indent, take off the indent that Tab gave", async ({
  page,
}) => {
  await createProject(page, "Unindent", "Blank");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await paragraph.click();
  await editor.press("Tab");
  await editor.pressSequentially("Indented, then not.");
  await expect(paragraph).toHaveAttribute("style", /text-indent: 0\.5in/);
  await editor.press("Shift+Tab");
  await expect(paragraph).not.toHaveAttribute("style", /text-indent: 0\.5in/);
  await expect(paragraph).toHaveText("Indented, then not.");

  await editor.press("Enter");
  await editor.press("Tab");
  await editor.pressSequentially("Again.");
  const second = editor.locator("p").nth(1);
  await expect(second).toHaveAttribute("style", /text-indent: 0\.5in/);
  const decrease = page.getByRole("button", { name: "Decrease indent", exact: true });
  if (!(await decrease.isVisible()))
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  await decrease.click();
  await expect(second).not.toHaveAttribute("style", /text-indent: 0\.5in/);
  await expect(second).toHaveText("Again.");
});

async function enterEditorByKeyboard(page: Page, editor: Locator) {
  // Start outside the editor; only actual Tab input enters its contenteditable.
  await page.getByRole("button", { name: "Bold (⌘B)", exact: true }).focus();
  const journey: string[] = [];
  for (let step = 0; step < 100; step += 1) {
    await page.keyboard.press("Tab");
    journey.push(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent?.slice(0, 60) ?? ""));
    if (await editor.evaluate((root: HTMLElement) => root === document.activeElement)) {
      await test.info().attach("keyboard-focus-journey", { body: JSON.stringify(journey), contentType: "application/json" });
      return;
    }
  }
  throw new Error(`Keyboard could not reach writing editor: ${JSON.stringify(journey)}`);
}

test("Keyboard focus: Blank start indent survives undo, redo, save, and reload", async ({
  page,
}) => {
  await createProject(page, "Blank indentation", "Blank");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = editor.locator("p").first();
  await enterEditorByKeyboard(page, editor);
  await savedEdit(page, async () => {
    await editor.pressSequentially("A blank-template paragraph.");
    // ProseMirror puts the caret back if it lands on the doc start within 200 ms of focus.
    await page.waitForTimeout(250);
    await tabAtLineStart(page, editor);
  });

  await expect(editor).toBeFocused();
  await expect(paragraph).toHaveAttribute("style", /text-indent: 0\.5in/);
  await expect(paragraph).not.toHaveAttribute("style", /margin-left/);

  await savedEdit(page, () => editor.press("ControlOrMeta+z"));
  await expect(paragraph).not.toHaveAttribute("style", /text-indent: 0\.5in/);
  await savedEdit(page, () => editor.press("ControlOrMeta+Shift+z"));
  await expect(paragraph).toHaveAttribute("style", /text-indent: 0\.5in/);

  await page.reload();
  await expect(editor).toContainText("A blank-template paragraph.");
  await expect(editor.locator("p").first()).toHaveAttribute(
    "style",
    /text-indent: 0\.5in/,
  );
});

test("Tab in a list stops where one list more could not be saved, says so, and the project is still saved", async ({ page }) => {
  await createProject(page, "Deep lists", "Blank");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.locator("p").first().click();
  await editor.pressSequentially("- line");
  for (let deep = 2; deep <= 30; deep++) {
    await editor.press("Enter");
    await editor.press("Tab");
    await editor.pressSequentially("line");
  }
  await expect(page.locator(".notice")).toContainText("Nothing was changed: here it would nest lists or tables deeper than a section can be saved.");
  await savedEdit(page, () => editor.pressSequentially(" the last"));
  await page.reload();
  await expect(editor).toContainText("line the last");
  await expect(editor.locator("li")).toHaveCount(30);
});
