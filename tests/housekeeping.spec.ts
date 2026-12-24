import { test, expect } from "@playwright/test";
import { insertAction } from "./helpers/toolbarMenus";
const editorOf = (page: import("@playwright/test").Page) =>
  page.getByRole("textbox", { name: "Writing editor" });
async function createProject(
  page: import("@playwright/test").Page,
  title: string,
) {
  await page.addInitScript(() =>
    localStorage.setItem("personal-word.restoreTabs", "true"),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
test("rename project, delete a section and a fragment with safety snapshots, delete the project", async ({
  page,
}) => {
  await createProject(page, "Working title");
  const editor = editorOf(page);
  await editor.fill("Words that will be deleted.");
  await page.locator(".project-switch").click();
  await page.getByLabel("Project title").fill("Final title");
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-switch")).toContainText("Final title");
  await page.getByRole("button", { name: "New fragment" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Delete fragment" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice").getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(
    page
      .locator(".sidebar-group")
      .filter({
        has: page.getByRole("button", { name: "Fragments", exact: true }),
      }),
  ).not.toContainText("Loose idea");
  await page.getByRole("button", { name: "Delete section" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("A little room to begin.")).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Snapshots & history", exact: true })
    .click();
  await expect(
    page
      .locator(".versions")
      .getByRole("button", { name: /Before deleting “Opening”/ }),
  ).toBeVisible();
  await expect(
    page
      .locator(".versions")
      .getByRole("button", { name: /Before deleting “Loose idea”/ }),
  ).toBeVisible();
  await page
    .locator(".versions")
    .getByRole("button", { name: /Before deleting “Opening”/ })
    .click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(editor).toContainText("Words that will be deleted.");
  await page.reload();
  await expect(editor).toContainText("Words that will be deleted.");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  // Moving a project to Trash needs no confirm dialog (MY77): the row's trash button acts at once.
  const keysOf = (prefix: string) =>
    page.evaluate((p) => Object.keys(localStorage).filter((k) => k.startsWith(p)).sort(), prefix);
  const liveKeys = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => /^folio\.preview\.(project|history|snapshots)\./.test(k))
        .sort(),
    );
  const before = await liveKeys();
  const id = before.find((k) => k.startsWith("folio.preview.project."))!.slice("folio.preview.project.".length);
  expect(id).toBeTruthy();
  const trashKeys = [
    "folio.preview.trash",
    `folio.preview.trash.history.${id}`,
    `folio.preview.trash.project.${id}`,
    `folio.preview.trash.snapshots.${id}`,
  ];
  const noticeUndo = page.locator(".notice").getByRole("button", { name: "Undo", exact: true });
  await page
    .getByRole("button", { name: "Delete project Final title" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("Moved to Recently deleted");
  await expect(noticeUndo).toBeVisible();
  await expect(page.locator(".project-row")).toHaveCount(0);
  // Storage rule: the live preview keys are gone, the data sits under the trash keys, nothing else is left.
  expect(await liveKeys()).toEqual([]);
  expect(await keysOf("folio.preview.")).toEqual(
    trashKeys.filter((k) => before.some((b) => b.replace("folio.preview.", "folio.preview.trash.") === k) || k === "folio.preview.trash").sort(),
  );
  expect(await keysOf("folio.recovery.")).toEqual([]);
  // Undo brings the live keys back and removes the trash copies.
  await noticeUndo.click();
  await expect(page.locator(".project-row")).toHaveCount(1);
  expect(await liveKeys()).toEqual(before);
  expect(await keysOf("folio.preview.trash.")).toEqual([]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.trash") ?? "[]"))).toEqual([]);
  // Trash it again for the rest of the test.
  await page
    .getByRole("button", { name: "Delete project Final title" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".project-row")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(0);
  // Exact: this project's three trash copies and the trash list, nothing else under either prefix.
  expect(await keysOf("folio.preview.")).toEqual(trashKeys.filter((k) => k === "folio.preview.trash" || before.some((b) => b.replace("folio.preview.", "folio.preview.trash.") === k)).sort());
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.trash") ?? "[]"))).map((item: { id: string }) => item.id)).toEqual([id]);
  expect(await keysOf("folio.recovery.")).toEqual([]);
});
test("a conflicting same-revision journal offers a choice instead of locking the project", async ({
  page,
}) => {
  await createProject(page, "Conflict");
  await page.evaluate(() => {
    const id = localStorage.getItem("folio.lastProject");
    const p = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    p.entries[0].content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Journal copy wins." }],
        },
      ],
    };
    p.entries[0].text = "Journal copy wins.";
    localStorage.setItem("folio.recovery." + id, JSON.stringify(p));
  });
  await page.reload();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Two copies of this project disagree.");
  await dialog.getByRole("button", { name: "Keep journal copy" }).click();
  await expect(editorOf(page)).toContainText("Journal copy wins.");
  await expect(page.locator(".notice")).toHaveText(
    "Recovered pending edits from the local journal. A copy of the earlier saved copy is kept in this browser's storage.",
  );
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(editorOf(page)).toContainText("Journal copy wins.");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("a corrupt recovery journal is listed as damaged without hiding the library", async ({
  page,
}) => {
  await createProject(page, "Healthy");
  await page.evaluate(() => {
    localStorage.setItem("folio.recovery.corrupt-key", "{not json");
    localStorage.removeItem("folio.lastProject");
    localStorage.setItem("personal-word.restoreTabs", "false");
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Healthy/ }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const region = page.getByRole("region", { name: "Needs attention" });
  await expect(region).toContainText("Damaged recovery journal");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await region.getByRole("button", { name: "Set aside journal" }).click();
  await expect(region).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      localStorage.getItem("folio.recovery.corrupt-key"),
    ),
  ).toBeNull();
  // E4: what was set aside is kept, as it was.
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith("folio.preview.recovery-aside.corrupt-key."))
        .map((k) => JSON.parse(localStorage.getItem(k)!).header),
    ),
  ).toEqual(["{not json"]);
});
test("links are added through the name dialog, not window.prompt", async ({
  page,
}) => {
  await createProject(page, "Links");
  const editor = editorOf(page);
  await editor.fill("Visit the site");
  await editor.press("ControlOrMeta+a");
  await insertAction(page, "Add link");
  await page.getByLabel("Link address").fill("not a url");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("http://");
  await page.getByLabel("Link address").fill("https://example.com");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor.locator('a[href="https://example.com"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Remove link" }).click();
  await expect(editor.locator("a")).toHaveCount(0);
});
