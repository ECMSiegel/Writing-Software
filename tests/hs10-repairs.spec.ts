import { test, expect } from "@playwright/test";
import { closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

test.use({ viewport: { width: 1280, height: 800 } });

// HS10: on a project with no saved document settings, changing page
// numbers in Document setup must not change the editor's font, size or line spacing.
test("Document setup page numbers on a project without document settings keep the editor look", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("HS10 old project");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(bar).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) =>
      k.startsWith("folio.preview.project."),
    )!;
    const p = JSON.parse(localStorage.getItem(key)!);
    delete p.documentSettings;
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  await expect(bar).toBeVisible();

  const look = () =>
    page.evaluate(() => {
      const el = document.querySelector<HTMLElement>(".ProseMirror")!;
      el.focus();
      const para = el.querySelector("p") ?? el;
      const cs = getComputedStyle(para);
      const root = getComputedStyle(el);
      return {
        font: root.fontFamily,
        size: root.fontSize,
        line: cs.lineHeight,
        indent: cs.textIndent,
      };
    });
  const before = await look();
  await page.reload();
  await expect(bar).toBeVisible();
  const stored = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) =>
        k.startsWith("folio.preview.project."),
      )!;
      return JSON.parse(localStorage.getItem(key)!).documentSettings;
    });
  expect(await stored()).toBeUndefined();

  await openDocumentSetup(page, "page-numbers");
  const numbers = setupRow(page, "pageNumbers").getByRole("checkbox");
  await numbers.uncheck();
  await numbers.check();
  await closeDocumentSetup(page);

  expect(await look()).toEqual(before);
  await expect.poll(stored).toEqual({ pageNumbers: true });
});

test("the Typeface option says what sans really is", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("HS10 label");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await openDocumentSetup(page, "text");
  await setupRow(page, "font").getByRole("button").click();
  await expect(
    page.getByRole("option", { name: "Sans (Arial)" }),
  ).toBeVisible();
});

test("Font box says Arial, the face on the page, whatever the interface font is", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "folio.workspace.interfaceFont",
      "-apple-system, BlinkMacSystemFont, sans-serif",
    ),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("HS10 font box");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(bar).toBeVisible();
  const box = bar.getByRole("button", { name: "Font family" });
  await expect(box).toBeVisible();
  await expect(box).toContainText("Arial");
});
