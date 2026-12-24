// E4: the two recovery dialogs, the same dialog after a stop, the damaged-journal row on the Projects page and the
// notice that says where the copy is kept.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookCheck, LookSurface } from "./types";

/** A journal at the saved revision with other writing: the app asks which copy to keep. */
async function conflict(page: Page) {
  await openProjectWithEntry(page, "Look");
  await page.evaluate(() => {
    const id = localStorage.getItem("folio.lastProject")!;
    const p = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    const section = p.entries.find((e: { kind: string }) => e.kind === "section");
    const { entries, ...rest } = p;
    localStorage.setItem("folio.recovery." + id, JSON.stringify({ ...rest, entryIds: entries.map((e: { id: string }) => e.id), journaled: [section.id] }));
    localStorage.setItem(`folio.recovery-entry.${id}.${section.id}`, JSON.stringify({ ...section, text: "Journal words." }));
  });
  await page.reload();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Keep journal copy" })).toBeVisible();
}

/** A journal that names a section nobody has. */
async function damage(page: Page) {
  await openProjectWithEntry(page, "Look");
  await page.evaluate(() => {
    const id = localStorage.getItem("folio.lastProject")!;
    const { entries, ...rest } = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    localStorage.setItem("folio.recovery." + id, JSON.stringify({ ...rest, updatedAt: "2031-03-04T12:00:00.000Z", revision: rest.revision + 1, entryIds: [...entries.map((e: { id: string }) => e.id), "gone"], journaled: ["gone"] }));
  });
  await page.reload();
}

const dialogChecks = (more: string[] = []): LookCheck[] => {
  const all = [".dialog > h2", ".dialog-body", ...more, ".dialog > .dialog-close", ".dialog-actions button"];
  return [
    { kind: "edge", side: "left", of: "box", items: [".dialog-brand svg", ".dialog > h2", ".dialog-body"] },
    { kind: "edge", side: "right", of: "box", items: [".dialog-body", ".dialog-actions button:last-child"] },
    { kind: "apart", items: [".dialog-brand svg", ...all] },
    { kind: "inside", items: [".dialog", ".dialog-brand svg", ...all] },
  ];
};

const surfaces: LookSurface[] = [
  {
    name: "damaged-journal-dialog",
    async open(page) {
      await damage(page);
      await expect(page.getByRole("dialog").getByRole("button", { name: "Set aside and open" })).toBeVisible();
    },
    checks: dialogChecks(),
  },
  {
    name: "journal-conflict-dialog",
    open: conflict,
    checks: dialogChecks(),
  },
  {
    name: "journal-stopped-dialog",
    async open(page) {
      await conflict(page);
      await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (this === localStorage && key.startsWith("folio.preview.project.")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
          set.call(this, key, value);
        };
      });
      await page.getByRole("dialog").getByRole("button", { name: "Keep journal copy" }).click();
      await expect(page.locator(".choice-row")).toHaveCount(2);
      await expect(page.locator(".dialog-result")).toContainText("Nothing was opened.");
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".dialog > h2", ".dialog-body", ".choice-text > span:first-child", ".dialog-result"] },
      ...dialogChecks([".choice-row", ".dialog-result"]),
    ],
  },
  {
    name: "needs-attention-row",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      // A journal with no project of its own stays on the Projects page until it is set aside.
      await page.evaluate(() => {
        localStorage.setItem("folio.recovery.corrupt-key", "{not json");
        localStorage.removeItem("personal-word.restoreTabs");
      });
      await page.addInitScript(() => localStorage.removeItem("personal-word.restoreTabs"));
      await page.reload();
      await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
    },
    checks: [
      { kind: "centre", items: [".damaged-row button"] },
      { kind: "apart", items: [".damaged-row > span", ".damaged-row button"] },
      { kind: "inside", items: [".damaged-row", ".damaged-row strong", ".damaged-row small", ".damaged-row button"] },
    ],
  },
  {
    name: "notice-kept-copy",
    async open(page) {
      await damage(page);
      await page.getByRole("dialog").getByRole("button", { name: "Set aside and open" }).click();
      await expect(page.locator(".notice")).toContainText("A copy of the recovery journal is kept in this browser's storage.");
    },
    checks: [
      { kind: "apart", items: [".notice > span", ".notice > button"] },
      { kind: "inside", items: [".notice", ".notice > span", ".notice > button"] },
    ],
  },
];

export default surfaces;
