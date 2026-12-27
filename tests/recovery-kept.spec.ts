import { readFile } from "node:fs/promises";
import { test, expect, type Page } from "@playwright/test";
import { NO_ROOM } from "../src/storeHomes/web/idb";
import { create as newProject } from "./pages-helpers";

// E4 (T1150): whatever the writer chooses, both copies are kept and read back first, the dialog says when each was
// last written and where the kept copy is, and nothing is removed until what replaces it is stored.
// Browser preview storage only (the journal is localStorage in both builds; the saved copy here is localStorage too).

const RECOVERED = "Recovered pending edits from the local journal.";
const KEPT_JOURNAL = "A copy of the recovery journal is kept in this browser's storage.";
const KEPT_SAVED = "A copy of the earlier saved copy is kept in this browser's storage.";
const DAMAGED = "The recovery journal for this project is damaged.";
const CONFLICT = "Two copies of this project disagree.";
// NO_ROOM is the app's own sentence for a full browser, never the browser's "The quota has been exceeded."
const NOTHING_OPENED = NO_ROOM + " Nothing was opened.";

type Raw = { header: string; entries: Record<string, string> };
type Kept = Raw & { of: "journal" | "saved copy" };

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const press = (page: Page, name: string | RegExp) => dialog(page).getByRole("button", { name, exact: typeof name === "string" }).click();

const stored = (page: Page, id: string) =>
  page.evaluate((id) => localStorage.getItem("folio.preview.project." + id), id);
/** Every recovery-journal key of the project, with its text. */
const journal = (page: Page, id: string) =>
  page.evaluate(
    (id) =>
      Object.fromEntries(
        Object.keys(localStorage)
          .filter((k) => k.startsWith("folio.recovery") && k.includes(id))
          .map((k) => [k, localStorage.getItem(k)!]),
      ),
    id,
  );
const kept = (page: Page, id: string): Promise<Kept[]> =>
  page.evaluate(
    (id) =>
      Object.keys(localStorage)
        .filter((k) => k.startsWith(`folio.preview.recovery-aside.${id}.`))
        .map((k) => JSON.parse(localStorage.getItem(k)!)),
    id,
  );
const keptOf = async (page: Page, id: string, of: Kept["of"]) => (await kept(page, id)).filter((c) => c.of === of);

async function create(page: Page, title: string): Promise<string> {
  await newProject(page, title);
  await editor(page).fill("Saved words.");
  const id = (await page.evaluate(() => localStorage.getItem("folio.lastProject")))!;
  await expect.poll(() => stored(page, id)).toContain("Saved words.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  return id;
}

/** Same revision as the saved copy, other writing: the app has to ask which to keep. */
function conflictJournal(page: Page, id: string): Promise<Raw> {
  return page.evaluate((id) => {
    const p = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    const section = p.entries.find((e: { kind: string }) => e.kind === "section");
    const changed = JSON.stringify({
      ...section,
      text: "Journal words.",
      content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Journal words." }] }] },
    });
    const { entries, ...rest } = p;
    const header = JSON.stringify({ ...rest, entryIds: entries.map((e: { id: string }) => e.id), journaled: [section.id] });
    const key = `folio.recovery-entry.${id}.${section.id}`;
    localStorage.setItem("folio.recovery." + id, header);
    localStorage.setItem(key, changed);
    return { header, entries: { [key]: changed } };
  }, id);
}

/** A journal that names an entry nobody has: it cannot be read back into a project. */
function damagedJournal(page: Page, id: string, at: string | null = "2031-03-04T12:00:00.000Z"): Promise<Raw> {
  return page.evaluate(
    ({ id, at }) => {
      const p = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
      const section = p.entries.find((e: { kind: string }) => e.kind === "section");
      const { entries, ...rest } = p;
      const header =
        at === null
          ? "{broken"
          : JSON.stringify({ ...rest, updatedAt: at, revision: p.revision + 1, entryIds: [...entries.map((e: { id: string }) => e.id), "gone"], journaled: [section.id, "gone"] });
      const key = `folio.recovery-entry.${id}.${section.id}`;
      const changed = JSON.stringify({ ...section, text: "Journal words." });
      localStorage.setItem("folio.recovery." + id, header);
      localStorage.setItem(key, at === null ? "not json" : changed);
      return { header, entries: { [key]: at === null ? "not json" : changed } };
    },
    { id, at },
  );
}

/** Faults the store can be given by `fault`; they stay across reloads until it is cleared. */
async function faults(page: Page) {
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      const fault = this === localStorage ? sessionStorage.getItem("test.fault") : null;
      const full = () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      };
      if (fault === "no room for the project" && key.startsWith("folio.preview.project.")) full();
      if (fault === "no room for a copy" && key.startsWith("folio.preview.recovery-aside.")) full();
      if (fault === "the write does not land" && key.startsWith("folio.preview.project.")) return;
      if (fault === "another project is stored" && key.startsWith("folio.preview.project.")) {
        const p = JSON.parse(value);
        const section = p.entries.find((e: { kind: string }) => e.kind === "section");
        section.content.content[0].content[0].text = "Someone else's words.";
        return set.call(this, key, JSON.stringify(p));
      }
      return set.call(this, key, value);
    };
  });
}
const fault = (page: Page, name: string | null) =>
  page.evaluate((name) => (name ? sessionStorage.setItem("test.fault", name) : sessionStorage.removeItem("test.fault")), name);

const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent ?? "");

/**
 * Holds each keeping of a copy back by `window.__hold` ms, as a disk can: the preview's is over within one frame,
 * and only a longer step costs the pressed button the focus. Answers how many places of the app were slowed.
 */
async function slowKeeping(page: Page) {
  let slowed = 0;
  await page.route(/\/(assets\/[^/?]+\.js|src\/storage\.ts)(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/async keepRecoveryCopy\(\w+\)\s*\{(?=\s*return)/g, (found) => {
      slowed += 1;
      return found + "await new Promise((done) => setTimeout(done, window.__hold || 0));";
    });
    await route.fulfill({ response, body });
  });
  return () => slowed;
}

test("a damaged journal: both copies are kept before it is set aside, and the notice says where", async ({ page }) => {
  const id = await create(page, "Damaged");
  const seeded = await damagedJournal(page, id);
  const saved = await stored(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(DAMAGED);
  await press(page, "Set aside and open");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Saved words.");
  await expect.poll(() => kept(page, id)).toHaveLength(2);
  expect((await keptOf(page, id, "journal"))[0]).toMatchObject(seeded);
  expect(JSON.parse((await keptOf(page, id, "saved copy"))[0].header)).toEqual(JSON.parse(saved!));
  expect(await journal(page, id)).toEqual({});
  await expect(page.locator(".notice")).toContainText(KEPT_JOURNAL);
  // The preview has no file to show.
  await expect(page.locator(".notice").getByRole("button", { name: "Show in Finder" })).toHaveCount(0);
  await page.reload();
  await expect(editor(page)).toContainText("Saved words.");
  await expect(dialog(page)).toHaveCount(0);
});

test("the damaged journal's dialog says when each copy was written, that nothing is deleted, and starts on Cancel", async ({ page }) => {
  const id = await create(page, "Words");
  const seeded = await damagedJournal(page, id);
  await page.reload();
  const body = dialog(page).locator(".dialog-body");
  await expect(body).toContainText(/The saved copy last changed [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M\./);
  await expect(body).toContainText(/The recovery journal was last written Mar 4, 2031, \d{1,2}:00 [AP]M\./);
  await expect(body).toContainText("It may hold writing the saved copy does not.");
  await expect(body).toContainText("Setting it aside keeps a copy of both first. Nothing is deleted.");
  await expect(dialog(page).getByRole("button")).toHaveText(["Cancel", "Export journal", "Set aside and open", ""]);
  await expect(dialog(page).locator(".destructive, .text-danger")).toHaveCount(0);
  expect(await focused(page)).toBe("Cancel");

  const downloading = page.waitForEvent("download");
  await press(page, "Export journal");
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`${id} (recovery copy).json`);
  const file = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(file).toMatchObject({ format: "personal-word-recovery-copy", of: "journal", projectId: id, ...seeded });

  await press(page, "Cancel");
  await expect(dialog(page)).toHaveCount(0);
  expect((await journal(page, id))["folio.recovery." + id]).toBe(seeded.header);
  expect(await kept(page, id)).toEqual([]);
});

test("a damaged journal with no readable date says so, and does not claim to hold more", async ({ page }) => {
  const id = await create(page, "No date");
  await damagedJournal(page, id, null);
  await page.reload();
  await expect(dialog(page).locator(".dialog-body")).toContainText("its date could not be read.");
  await expect(dialog(page).locator(".dialog-body")).not.toContainText("It may hold writing");
});

test("sections a stop left with no header are kept and removed on opening, and a complete copy can then be made", async ({ page }) => {
  const id = await create(page, "Stray");
  const saved = await stored(page, id);
  expect(await journal(page, id)).toEqual({});
  const planted = await page.evaluate((id) => {
    const p = JSON.parse(localStorage.getItem("folio.preview.project." + id)!);
    const section = p.entries.find((e: { kind: string }) => e.kind === "section");
    const key = `folio.recovery-entry.${id}.${section.id}`;
    const text = JSON.stringify({ ...section, text: "Journal words." });
    localStorage.setItem(key, text);
    return { [key]: text };
  }, id);
  await page.reload();
  await expect(page.locator(".notice")).toContainText(KEPT_JOURNAL);
  await expect(editor(page)).toContainText("Saved words.");
  await expect(editor(page)).not.toContainText("Journal words.");
  expect(await journal(page, id)).toEqual({});
  expect(await kept(page, id)).toEqual([expect.objectContaining({ of: "journal", header: "", entries: planted })]);
  expect(await stored(page, id)).toBe(saved);
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  await downloaded;
  // It waits for the notice ahead of it to leave (M2).
  await expect(page.locator(".notice")).toContainText("A copy was handed to your browser.", { timeout: 15_000 });
  await page.reload();
  await expect(editor(page)).toContainText("Saved words.");
  expect(await kept(page, id)).toHaveLength(1);
});

test("Keep disk copy keeps both copies, then sets the journal aside", async ({ page }) => {
  const id = await create(page, "Disk");
  const seeded = await conflictJournal(page, id);
  const saved = await stored(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText("Both copies are kept first.");
  expect(await focused(page)).toBe("Cancel");
  await press(page, "Keep disk copy");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Saved words.");
  await expect(editor(page)).not.toContainText("Journal words.");
  await expect(page.locator(".notice")).toHaveText(new RegExp("^" + KEPT_JOURNAL));
  expect((await keptOf(page, id, "journal"))[0]).toMatchObject(seeded);
  expect(JSON.parse((await keptOf(page, id, "saved copy"))[0].header)).toEqual(JSON.parse(saved!));
  expect(await journal(page, id)).toEqual({});
  expect(await stored(page, id)).toBe(saved);
});

test("Keep journal copy keeps both copies, stores the journal's words and only then removes the journal", async ({ page }) => {
  const id = await create(page, "Journal");
  const seeded = await conflictJournal(page, id);
  const saved = JSON.parse((await stored(page, id))!);
  await page.reload();
  await press(page, "Keep journal copy");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Journal words.");
  await expect(page.locator(".notice")).toContainText(`${RECOVERED} ${KEPT_SAVED}`);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const after = JSON.parse((await stored(page, id))!);
  expect(after.revision).toBe(saved.revision + 1);
  expect(JSON.stringify(after)).toContain("Journal words.");
  expect((await keptOf(page, id, "journal"))[0]).toMatchObject(seeded);
  expect(JSON.parse((await keptOf(page, id, "saved copy"))[0].header)).toEqual(saved);
  expect(await journal(page, id)).toEqual({});
  await page.reload();
  await expect(editor(page)).toContainText("Journal words.");
  await expect(dialog(page)).toHaveCount(0);
});

test("no room to store the chosen copy: the dialog stays, says so and names both kept copies", async ({ page }) => {
  const id = await create(page, "Full");
  const seeded = await conflictJournal(page, id);
  const saved = await stored(page, id);
  await faults(page);
  await page.reload();
  await fault(page, "no room for the project");
  await press(page, "Keep journal copy");
  const result = dialog(page).locator(".dialog-result");
  await expect(result).toHaveText(NOTHING_OPENED);
  const rows = dialog(page).getByRole("listitem");
  await expect(rows).toHaveText([/Recovery journal.*this browser's storage/i, /Saved copy.*this browser's storage/i]);
  await expect(editor(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(saved);
  expect(await journal(page, id)).toEqual({ ["folio.recovery." + id]: seeded.header, ...seeded.entries });
  // A second press keeps no copy that is already kept and unchanged.
  await press(page, "Keep journal copy");
  await expect(result).toHaveText(NOTHING_OPENED);
  await expect(rows).toHaveCount(2);
  expect(await kept(page, id)).toHaveLength(2);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  await fault(page, null);
  await press(page, "Keep journal copy");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Journal words.");
  expect(await journal(page, id)).toEqual({});
});

test("a store that gives back another project: nothing opens, and it asks again, after a reload too", async ({ page }) => {
  const id = await create(page, "Other");
  await conflictJournal(page, id);
  await faults(page);
  await page.reload();
  await fault(page, "another project is stored");
  await press(page, "Keep journal copy");
  await expect(dialog(page).locator(".dialog-result")).toHaveText("The saved copy did not read back the same as what was written. Nothing was opened.");
  await expect(dialog(page)).toContainText(CONFLICT);
  await expect(editor(page)).toHaveCount(0);
  // The journal holds the chosen words beside what the store says it holds.
  expect(Object.values(await journal(page, id)).join()).toContain("Journal words.");
  await fault(page, null);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  await press(page, "Keep journal copy");
  await expect(editor(page)).toContainText("Journal words.");
});

test("when a copy cannot be kept, the journal is left as it was and nothing opens", async ({ page }) => {
  const id = await create(page, "No copy");
  const seeded = await damagedJournal(page, id);
  await faults(page);
  await page.reload();
  await fault(page, "no room for a copy");
  await press(page, "Set aside and open");
  await expect(dialog(page).locator(".dialog-result")).toHaveText(NOTHING_OPENED);
  await expect(dialog(page).getByRole("listitem")).toHaveCount(0);
  await expect(editor(page)).toHaveCount(0);
  expect(await journal(page, id)).toEqual({ ["folio.recovery." + id]: seeded.header, ...seeded.entries });
  expect(await kept(page, id)).toEqual([]);
});

test("a journal that changed after the dialog was shown: nothing is written and it asks again", async ({ page }) => {
  const id = await create(page, "Changed");
  const seeded = await damagedJournal(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(DAMAGED);
  const entry = Object.keys(seeded.entries)[0];
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ text: "Typed in another tab." })), entry);
  await press(page, "Set aside and open");
  await expect(dialog(page).locator(".dialog-result")).toHaveText("The recovery journal changed since you were asked. Nothing was opened.");
  await expect(dialog(page).getByRole("listitem")).toHaveText([/Recovery journal/]);
  await expect(editor(page)).toHaveCount(0);
  expect((await journal(page, id))[entry]).toContain("Typed in another tab.");
  expect((await kept(page, id))[0].entries[entry]).toContain("Typed in another tab.");
  await press(page, "Set aside and open");
  await expect(editor(page)).toContainText("Saved words.");
  expect(await journal(page, id)).toEqual({});
});

test("when a stop brings another question, the keyboard is on its first button and not on the page behind", async ({ page }) => {
  const id = await create(page, "Another question");
  await damagedJournal(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(DAMAGED);
  await conflictJournal(page, id);
  await dialog(page).getByRole("button", { name: "Set aside and open" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toContainText(CONFLICT);
  await expect(dialog(page).getByRole("button", { name: "Cancel" })).toBeFocused();
});

test("after a slow step that stops on the same question, the keyboard is still on the button and Enter presses it again", async ({ page }) => {
  const slowed = await slowKeeping(page);
  await faults(page);
  const id = await create(page, "Slow");
  await conflictJournal(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  expect(slowed()).toBeGreaterThan(0);
  await fault(page, "no room for the project");
  await page.evaluate(() => void ((window as { __hold?: number }).__hold = 400));
  const button = dialog(page).getByRole("button", { name: "Keep journal copy" });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(dialog(page).locator(".dialog-result")).toContainText("Nothing was opened.");
  await expect(button).toBeFocused();
  await fault(page, null);
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await expect(editor(page)).toContainText("Journal words.");
});

test("when a stop kept nothing and there is nothing left to ask, the dialog closes and says to open the project again", async ({ page }) => {
  const id = await create(page, "Gone");
  await conflictJournal(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  const gone = Object.keys(await journal(page, id));
  await page.evaluate((keys) => keys.forEach((key) => localStorage.removeItem(key)), gone);
  await press(page, "Keep disk copy");
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText("The recovery journal changed since you were asked. Nothing was opened. Open the project again.");
  await expect(editor(page)).toHaveCount(0);
  expect(await kept(page, id)).toEqual([]);
});

test("when only the journal's header is gone, what was left of it is kept and named", async ({ page }) => {
  const id = await create(page, "Half gone");
  await conflictJournal(page, id);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  await page.evaluate((id) => localStorage.removeItem("folio.recovery." + id), id);
  await press(page, "Keep disk copy");
  await expect(dialog(page).getByRole("heading")).toHaveText("The project was not opened.");
  await expect(dialog(page).locator(".dialog-result")).toHaveText("The recovery journal changed since you were asked. Nothing was opened. Open the project again.");
  await expect(dialog(page).getByRole("listitem")).toHaveText([/Recovery journal/]);
  expect(await kept(page, id)).toHaveLength(1);
  await expect(editor(page)).toHaveCount(0);
});

test("a winner that does not read back leaves nothing to ask: the dialog names both kept copies, and the words are there on the next opening", async ({ page }) => {
  const id = await create(page, "Not landed");
  await conflictJournal(page, id);
  const saved = await stored(page, id);
  await faults(page);
  await page.reload();
  await expect(dialog(page)).toContainText(CONFLICT);
  await fault(page, "the write does not land");
  await dialog(page).getByRole("button", { name: "Keep journal copy" }).focus(); // a click gives no focus in WebKit
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByRole("heading")).toHaveText("The project was not opened.");
  await expect(dialog(page).locator(".dialog-result")).toContainText("Nothing was opened. Open the project again.");
  await expect(dialog(page).getByRole("listitem")).toHaveText([/Recovery journal.*this browser's storage/i, /Saved copy.*this browser's storage/i]);
  await expect(editor(page)).toHaveCount(0);
  expect(await stored(page, id)).toBe(saved);
  expect(await kept(page, id)).toHaveLength(2);
  await expect(dialog(page).locator(".dialog-actions").getByRole("button")).toHaveText(["Close"]);
  await expect(dialog(page).locator(".dialog-actions").getByRole("button")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page)).toHaveCount(0);
  await fault(page, null);
  await page.locator(".project-row .outline-open").first().click();
  await expect(editor(page)).toContainText("Journal words.");
});

/** The project is closed and the Projects page is up, so no open queue will tidy its journal. */
async function library(page: Page, rows = 1) {
  await page.evaluate(() => {
    localStorage.setItem("personal-word.restoreTabs", "false");
    localStorage.removeItem("folio.lastProject");
  });
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(rows);
}

test("moving a project to Recently deleted keeps the journal it leaves behind", async ({ page }) => {
  const id = await create(page, "Leaving");
  await library(page);
  const seeded = await damagedJournal(page, id);
  await page.getByRole("button", { name: "Delete project Leaving" }).click();
  await expect(page.locator(".project-row")).toHaveCount(0);
  await expect.poll(() => kept(page, id)).toHaveLength(1);
  expect((await kept(page, id))[0]).toMatchObject(seeded);
  expect(await journal(page, id)).toEqual({});
});

test("the move to Recently deleted says where a journal left behind is kept, with Undo still there", async ({ page }) => {
  const id = await create(page, "Told");
  await library(page);
  await damagedJournal(page, id);
  await page.getByRole("button", { name: "Delete project Told" }).click();
  await expect(page.locator(".notice > span")).toHaveText(`Moved to Recently deleted. ${KEPT_JOURNAL}`);
  await page.locator(".notice").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".project-row")).toHaveCount(1);
});

test("with no journal, the move to Recently deleted says what it always said", async ({ page }) => {
  await create(page, "Plain");
  await library(page);
  await page.getByRole("button", { name: "Delete project Plain" }).click();
  await expect(page.locator(".notice > span")).toHaveText("Moved to Recently deleted");
});

test("a selection moved to Recently deleted says where the journal one of them left is kept", async ({ page }) => {
  await create(page, "First");
  await library(page);
  const id = await create(page, "Second");
  await library(page, 2);
  const row = (title: string) => page.locator(".project-row").filter({ hasText: title });
  await damagedJournal(page, id);
  for (const title of ["First", "Second"]) await row(title).locator(".outline-open").click({ modifiers: ["Meta"] });
  await row("First").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Move 2 to Recently deleted", exact: true }).click();
  await expect(page.locator(".notice > span")).toHaveText(`Moved 2 projects to Recently deleted. ${KEPT_JOURNAL}`);
  await expect(page.locator(".notice").getByRole("button", { name: "Undo" })).toBeVisible();
});

test("moving to Recently deleted stops when the journal cannot be kept", async ({ page }) => {
  const id = await create(page, "Staying");
  await faults(page);
  await library(page);
  const seeded = await damagedJournal(page, id);
  await fault(page, "no room for a copy");
  await page.getByRole("button", { name: "Delete project Staying" }).click();
  await expect(page.locator(".error-banner")).toContainText(NO_ROOM);
  await expect(page.locator(".project-row")).toHaveCount(1);
  expect(await stored(page, id)).not.toBeNull();
  expect(await journal(page, id)).toEqual({ ["folio.recovery." + id]: seeded.header, ...seeded.entries });
});

test("Set aside journal on the Projects page keeps both copies, and Export gives the whole journal", async ({ page }) => {
  const id = await create(page, "Listed");
  await library(page);
  // Only a journal whose header cannot be read is listed there; one that only lacks a section is asked about on opening.
  const seeded = await damagedJournal(page, id, null);
  const saved = await stored(page, id);
  await page.reload();
  const region = page.getByRole("region", { name: "Needs attention" });
  const downloading = page.waitForEvent("download");
  await region.getByRole("button", { name: "Export", exact: true }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe(`${id} (recovery copy).json`);
  expect(JSON.parse(await readFile((await download.path())!, "utf8"))).toMatchObject(seeded);
  await region.getByRole("button", { name: "Set aside journal", exact: true }).click();
  await expect(region).toHaveCount(0);
  await expect(page.locator(".notice")).toContainText(KEPT_JOURNAL);
  expect((await keptOf(page, id, "journal"))[0]).toMatchObject(seeded);
  expect(JSON.parse((await keptOf(page, id, "saved copy"))[0].header)).toEqual(JSON.parse(saved!));
  expect(await journal(page, id)).toEqual({});
});

test("Set aside journal that cannot keep the copy leaves the row and the journal", async ({ page }) => {
  await create(page, "Refused");
  await faults(page);
  await page.evaluate(() => localStorage.setItem("folio.recovery.corrupt-key", "{not json"));
  await library(page);
  const region = page.getByRole("region", { name: "Needs attention" });
  await fault(page, "no room for a copy");
  await region.getByRole("button", { name: "Set aside journal" }).click();
  await expect(page.locator(".error-banner")).toContainText(NO_ROOM);
  await expect(region).toContainText("Damaged recovery journal");
  expect(await page.evaluate(() => localStorage.getItem("folio.recovery.corrupt-key"))).toBe("{not json");
});
