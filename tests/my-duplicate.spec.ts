import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

const pngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC";

test("duplicates an entry from its row menu and preserves its writing", async ({ page }) => {
  await create(page, "Duplicate entry check");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("A paragraph that belongs in both sections.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote text", { exact: true }).fill("A note copied with the section.");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  const chooser = page.waitForEvent("filechooser");
  const imageButton = page.getByRole("button", { name: "Insert image", exact: true });
  if (!(await imageButton.count())) await page.getByRole("button", { name: "More formatting" }).click();
  await imageButton.click();
  await (await chooser).setFiles({
    name: "figure.png",
    mimeType: "image/png",
    buffer: Buffer.from(pngBase64, "base64"),
  });
  await page.locator('input[aria-label="Image alternative text"]').fill("Copied figure");
  await page.locator('input[aria-label="Image alternative text"]').press("Enter");
  await expect(editor.locator("figure.doc-image")).toBeVisible();
  await expect(page.locator(".save-status")).toHaveText("Saved");

  const original = page.locator(".entry-main").filter({ hasText: "Opening" }).first();
  await original.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();

  const copy = page.locator(".entry-main").filter({ hasText: "Opening copy" });
  await expect(copy).toBeVisible();
  await copy.click();
  await expect(editor).toContainText("A paragraph that belongs in both sections.");
  await expect(editor.locator("figure.doc-image")).toBeVisible();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.getByRole("region", { name: /^Footnotes, page/ })).toContainText("A note copied with the section.");
});

test("duplicates a project from its Projects row menu", async ({ page }) => {
  await create(page, "Duplicate project check");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();

  const row = page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Duplicate project check", exact: true }) });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();

  await expect(page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Duplicate project check copy", exact: true }) })).toBeVisible();
  await expect(page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Duplicate project check", exact: true }) })).toHaveCount(1);
});

test("duplicates a fragment next to the original and the project keeps saving", async ({ page }) => {
  await create(page, "Duplicate fragment check");
  for (const title of ["Loose idea", "Other idea"]) {
    await page.getByRole("button", { name: "New fragment" }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
  }
  const rows = page.locator(".entry-main").filter({ hasText: /idea/ });
  await expect(rows).toHaveCount(2);

  await rows.filter({ hasText: "Loose idea" }).first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();

  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("Loose idea copy");
  // The copy must not break saving: a later edit still reaches "Saved".
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await page.keyboard.type("Still saving.");
  await expect(page.locator(".save-status")).toHaveText("Saved");
});

test("a duplicated project lands in the original's folder right after it, with its column value, never pinned (decision 18)", async ({ page }) => {
  const ids = ["eeee0001-0000-4000-8000-000000000001", "eeee0002-0000-4000-8000-000000000002", "eeee0003-0000-4000-8000-000000000003"];
  const titles = ["Alpha", "Bravo", "Charlie"];
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.evaluate(
    ({ ids, titles }) => {
      ids.forEach((id, i) =>
        localStorage.setItem(
          "folio.preview.project." + id,
          JSON.stringify({ id, title: titles[i], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", revision: 1, order: [], entries: [] }),
        ),
      );
      localStorage.setItem(
        "folio.preview.library",
        JSON.stringify({
          version: 1,
          folders: [{ id: "f-essays", name: "Essays", parent: null }],
          placement: { [ids[0]]: "f-essays", [ids[1]]: "f-essays", [ids[2]]: "f-essays" },
          order: { "items:f-essays": ["p:" + ids[1], "p:" + ids[0], "p:" + ids[2]] },
          pins: ["p:" + ids[0]],
          properties: [{ id: "st", name: "Status", kind: "text" }],
          values: { [ids[0]]: { st: "Draft one" } },
        }),
      );
      localStorage.setItem("folio.workspace.library", JSON.stringify({ sort: "custom", columns: ["prop:st"] }));
    },
    { ids, titles },
  );
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  // Alpha is pinned, so it shows in the band; duplicate it from there.
  const named = (title: string) => page.locator(".project-row").filter({ hasText: title });
  await named("Alpha").first().locator(".project-name").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  const copy = named("Alpha copy");
  await expect(copy).toBeVisible();

  // Saved library: same folder, directly after Alpha, same value, not pinned.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("folio.preview.library") ?? "null"));
  const copyId = Object.keys(saved.placement).find((id) => !ids.includes(id))!;
  expect(saved.placement[copyId]).toBe("f-essays");
  expect(saved.order["items:f-essays"]).toEqual(["p:" + ids[1], "p:" + ids[0], "p:" + copyId, "p:" + ids[2]]);
  expect(saved.values[copyId]).toEqual({ st: "Draft one" });
  expect(saved.pins).toEqual(["p:" + ids[0]]);

  // On screen: not in the pinned band; in the folder after Alpha's place; shows the value.
  await expect(page.locator(".outline-band").locator(".project-name", { hasText: "Alpha copy" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Status for Alpha copy" })).toHaveValue("Draft one");
  const names = await page.locator(".outline-body:not(.outline-band) .project-row").allTextContents();
  expect(names.map((n) => n.replace(/Draft one/, "").trim().split(/\s{2,}/)[0])).toEqual(["Bravo", "Alpha copy", "Charlie"]);
});

test("a library that cannot be read is left byte-identical when a project is duplicated, and the notice says so", async ({ page }) => {
  const id = "eeee0009-0000-4000-8000-000000000009";
  await page.addInitScript(() => {
    if (!localStorage.getItem("folio.preview.library")) localStorage.setItem("folio.preview.library", "{not json");
  });
  await page.goto("/");
  await page.evaluate((id) => {
    localStorage.setItem(
      "folio.preview.project." + id,
      JSON.stringify({ id, title: "Solo", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", revision: 1, order: [], entries: [] }),
    );
  }, id);
  await page.reload();
  const row = page.locator(".project-row").filter({ hasText: "Solo" });
  await row.first().locator(".project-name").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicate", exact: true }).click();
  await expect(page.getByText(/the copy is at the top level/)).toBeVisible();
  await expect(page.locator(".project-row").filter({ hasText: "Solo copy" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("folio.preview.library"))).toBe("{not json");
});
