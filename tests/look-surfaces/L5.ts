// L5: the citation check dialog rows with quiet-note place lines.
import { expect } from "@playwright/test";
import { showTuckedSidebar } from "../helpers/settings";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  {
    name: "citation-check-rows",
    async open(page) {
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await page.getByLabel("Project title").fill("Citation Check Look");
      await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
      await page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
        const project = JSON.parse(localStorage.getItem(key)!);
        const sources = [
          { id: "s1", kind: "book", title: "Alpha Book", authors: ["Ada"], year: "2020" },
          { id: "s2", kind: "book", title: "Beta Book", authors: ["Ben"], year: "2021" },
          { id: "s3", kind: "book", title: "Gamma Book", authors: ["Cam"], year: "2022" },
        ];
        const footnotes = [
          { id: "f1", text: "", sourceId: "s1", form: "auto" },
          { id: "f2", text: "", sourceId: "s2", form: "auto" },
          { id: "f3", text: "", sourceId: "s3", form: "auto" },
        ];
        const section = project.entries.find((e: { kind: string }) => e.kind === "section");
        section.content = {
          type: "doc",
          content: footnotes.map((f, i) => ({
            type: "paragraph",
            content: [{ type: "text", text: `Line ${i + 1}.` }, { type: "footnoteReference", attrs: { id: f.id } }],
          })),
        };
        project.research = { ...project.research, sources, footnotes };
        localStorage.setItem(key, JSON.stringify(project));
      });
      await page.reload();
      await page.getByText("Citation Check Look").first().click();
      await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
      await showTuckedSidebar(page);
      await page.getByRole("button", { name: "Export", exact: true }).click();
      await page.getByRole("menuitem", { name: "PDF", exact: true }).click();
      await expect(page.getByRole("dialog", { name: "Check citations before export" })).toBeVisible();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".dialog ul > li .row-label", ".dialog ul > li .quiet-note"] },
      { kind: "edge", side: "left", of: "box", items: [".dialog ul > li .row-trail"] },
      { kind: "edge", side: "right", of: "box", items: [".dialog ul > li .row-trail"] },
      { kind: "apart", items: [".dialog ul > li"] },
      { kind: "inside", items: [".dialog", ".dialog ul > li .row-label", ".dialog ul > li .quiet-note", ".dialog ul > li .row-trail"] },
    ],
  },
];

export default surfaces;
