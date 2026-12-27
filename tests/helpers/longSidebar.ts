import { expect, type Page } from "@playwright/test";

/** Five sections (one empty), three fragments and six sources: a list taller than the window. Reloads. */
export async function seed(page: Page) {
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const base = project.entries.find((e: { kind: string }) => e.kind === "section");
    const entry = (id: string, kind: string, title: string, text: string) => ({
      ...base,
      id,
      kind,
      title,
      origin: null,
      content: { type: "doc", content: text ? [{ type: "paragraph", content: [{ type: "text", text }] }] : [{ type: "paragraph" }] },
      text,
    });
    const sections = ["Opening", "Second", "Third", "Fourth", "Empty"].map((title, i) =>
      entry(i === 0 ? base.id : crypto.randomUUID(), "section", title, title === "Empty" ? "" : `${title} words.`),
    );
    const fragments = ["Kept one", "Kept two", "Kept three"].map((title) => entry(crypto.randomUUID(), "fragment", title, `${title} text.`));
    project.entries = [...sections, ...fragments];
    project.order = sections.map((s: { id: string }) => s.id);
    project.research = {
      ...(project.research ?? {}),
      sources: ["Coastal Methods", "Kelp Forests", "Tide Tables", "Harbour Ledgers", "River Mouths", "Salt Marshes"].map((title, i) => ({
        id: `src-${i}`,
        kind: "book",
        title,
        authors: [`Author ${i}`],
        publisher: "Harbor Press",
        year: String(2010 + i),
      })),
      notes: project.research?.notes ?? [],
      footnotes: project.research?.footnotes ?? [],
    };
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.prose-check", "false");
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

export const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
