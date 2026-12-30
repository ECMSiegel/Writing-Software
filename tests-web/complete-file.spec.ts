import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import type { Project } from "../src/model";
import { openDoor } from "./door";

// O8: a whole project leaves the built web app in one file, and the file holds what the browser stores.
// Set PW_BROWSER=webkit for the same case in WebKit.

/** A project with a picture, a saved page, a PDF, and a saved version that alone uses a second PDF. */
async function seed(page: Page): Promise<string> {
  await openDoor(page);
  // A browser that already holds a project would open with "What's new" over the page.
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  return page.evaluate(async () => {
    const { webHome, newProject, createPendingAsset, createPendingPageCopy, createPendingPdf } = window.door;
    const png = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
      0, 0, 0, 8, 0, 0, 0, 6, 8, 2, 0, 0, 0, 0, 0, 0, 0);
    const bytes = (text: string) => new TextEncoder().encode(text);
    const picture = await createPendingAsset(png);
    const saved = await createPendingPageCopy("<html><body>A saved page</body></html>");
    const paper = await createPendingPdf(bytes("%PDF-1.4 paper"));
    const old = await createPendingPdf(bytes("%PDF-1.4 only the old version has this"));
    const project = newProject("Round trip");
    project.entries[0].text = "Words that travel.";
    project.entries[0].content = { type: "doc", content: [
      { type: "paragraph", content: [{ type: "text", text: "Words that travel." }] },
      { type: "image", attrs: { assetId: picture.id, alt: "", title: null, width: null, height: null } },
    ] };
    project.research!.sources = [{
      id: "src1", kind: "website", title: "A page", authors: ["A. Writer"],
      pdf: { assetId: paper.id, name: "paper.pdf", byteLength: paper.meta.byteLength },
      snapshot: { assetId: saved.id, fetchedAt: project.createdAt },
    }];
    await webHome.createProject(project, [picture, saved, paper]);
    await webHome.stageAssets(project.id, [old]);
    const before = structuredClone(project);
    before.research!.pdfs = [{ id: "p2", name: "old.pdf", assetId: old.id, byteLength: old.meta.byteLength }];
    await webHome.snapshotStored(project.id, "First draft", before);
    return project.id;
  });
}

/** The download, opened by the app's own code, beside what the browser holds of the project. */
async function compare(page: Page, id: string, download: number[]) {
  await openDoor(page);
  return page.evaluate(async ([projectId, bytes]) => {
    const { webHome, unpackCarryFile, fingerprint } = window.door;
    const file = await unpackCarryFile(new Uint8Array(bytes as number[]));
    const held = (await webHome.readWhole!(projectId as string))!;
    const project = held.project as Project;
    const versions = held.versions.map((v) => ({ name: v.name, createdAt: v.createdAt, project: v.project as Project }));
    const byId = (list: { id: string; bytes: Uint8Array }[]) =>
      Object.fromEntries(list.map((f) => [f.id, Array.from(f.bytes)]));
    return {
      file: { fingerprint: file.fingerprint, files: byId(file.files), missing: file.missing },
      held: {
        fingerprint: await fingerprint(project, held.files.map((f) => [f.id, f.id] as const), versions),
        files: byId(held.files),
        revision: project.revision,
        versions: versions.map((v) => v.name),
      },
    };
  }, [id, download] as const);
}

test("too many saved versions stop the browser's one-moment read", async ({ page }) => {
  const id = await seed(page);
  const said = await page.evaluate((projectId) => {
    const { webHome, LIMITS } = window.door;
    LIMITS.entries = 4;
    return webHome.readWhole!(projectId).then(() => "read", (e: Error) => e.message);
  }, id);
  expect(said).toBe("This project is too large for one file. It has 4 saved versions and files; one file holds up to 3.");
});

test("a complete project file holds what the browser stores", async ({ page }) => {
  const id = await seed(page);
  await page.goto("/");
  await page.getByText("Round trip", { exact: false }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).first()).toContainText("Words that travel.");

  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Complete project (.pwproject)" }).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe("Round trip.pwproject");
  await expect(page.locator(".notice")).toContainText("A copy was handed to your browser.", { timeout: 25_000 });
  const bytes = Array.from(readFileSync((await download.path())!));

  const records = await page.evaluate((projectId) => [
    localStorage.getItem("folio.web.lastCopy." + projectId),
    localStorage.getItem("folio.carry.sync." + projectId),
  ].map((text) => JSON.parse(text!)), id);

  const { file, held } = await compare(page, id, bytes);
  expect(held.versions).toEqual(["First draft"]);
  // A picture, a saved page and two PDFs, each in use, byte for byte.
  expect(Object.keys(held.files)).toHaveLength(4);
  expect(file.files).toEqual(held.files);
  expect(file.fingerprint).toBe(held.fingerprint);
  expect(file.missing).toEqual([]);
  expect(records[0]).toMatchObject({ revision: held.revision, outcome: "handed" });
  expect(records[1]).toEqual({ originId: id, revision: held.revision });
});

test("versions that share their texts put each text once, and every version reads back whole", async ({ page }) => {
  await openDoor(page);
  const answer = await page.evaluate(async () => {
    const { storage, webHome, newProject, entry } = window.door;
    const puts: string[] = [], real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a: [any, any?]) {
      puts.push(this.name + " " + (a[0].key ?? a[0].id));
      return real.apply(this, a);
    };
    const say = (e: any, text: string) => ({ ...e, text, content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } });
    const project = newProject("Many versions");
    project.entries = Array.from({ length: 6 }, (_, i) => say(entry("section", `Part ${i + 1}`), `Part ${i + 1} as it is`));
    project.order = project.entries.map((e) => e.id);
    // Each version changes one section of the one before; the last two are the same.
    let old = project;
    const versions = Array.from({ length: 5 }, (_, v) => {
      if (v < 4) old = { ...old, entries: old.entries.map((e, i) => (i === v ? say(e, `Part ${i + 1} in version ${v}`) : e)) };
      return { key: crypto.randomUUID(), name: `Version ${v}`, createdAt: project.createdAt, project: old };
    });
    await storage.importComplete({ mode: { kind: "create" }, project, versions, files: [], allowedMissing: [] });
    const whole = (p: object) => JSON.stringify(Object.entries(p).sort(([a], [b]) => (a < b ? -1 : 1)));
    const read = await Promise.all(versions.map((v) => webHome.version(project.id, v.key, false)));
    return {
      puts: puts.length, distinct: new Set(puts).size, blobs: puts.filter((p) => p.startsWith("blobs")).length,
      same: read.map((p, i) => whole(p) === whole(versions[i].project)),
      now: whole((await webHome.loadRaw(project.id))!) === whole(project),
    };
  });
  // Six texts in the first version and one more in each of the next three; before, 30.
  expect(answer).toEqual({ puts: 9 + 5 + 6 + 1, distinct: 9 + 5 + 6 + 1, blobs: 9, same: [true, true, true, true, true], now: true });
});
