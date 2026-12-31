// Makes the first draft of welcome.pwproject through the app's own code: `node web/welcome/draft.mjs`.
// The owner's own file replaces the draft, so it is never written over unless asked: `--force`.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const out = fileURLToPath(new URL("./welcome.pwproject", import.meta.url));
if (existsSync(out) && !process.argv.includes("--force")) throw new Error(`${out} is there already (--force writes over it).`);

const RELEASES = "https://github.com/ECMSiegel/Writing-Software/releases";
const SOURCE = "https://github.com/ECMSiegel/Writing-Software";

const link = (text, href) => ({ type: "text", text, marks: [{ type: "link", attrs: { href } }] });
const block = (type, parts, attrs) => ({
  type, ...(attrs && { attrs }), content: parts.map((t) => (typeof t === "string" ? { type: "text", text: t } : t)),
});
const p = (...parts) => block("paragraph", parts, { spaceAfter: "8pt" });
const h = (...parts) => block("heading", parts, { level: 2 });
const list = (...items) => ({ type: "bulletList", content: items.map((t) => ({ type: "listItem", content: [block("paragraph", [t])] })) });

const SECTIONS = [
  ["Start here", [
    p("This is a page you can type in. Writing Software is a free, open-source app for long writing, and it runs in this browser."),
    p("Click anywhere and type. Your changes are saved as you go."),
    h("What it does"),
    list(
      "You write in sections. The list at the side holds them, and you can drag them into a new order.",
      "You keep sources and notes beside the draft, and cite them in Chicago footnotes or APA 7.",
      "You comment on words you have selected.",
      "You export to Word or PDF.",
    ),
    h("Start a project"),
    p("Go to Projects, press Start new project, pick a template and type a title."),
  ]],
  ["Your writing", [
    h("Where your writing is kept"),
    p("It is kept in this browser, on this computer. You do not need an account."),
    p("If you sign in with Google, your projects are also kept in your own Google Drive, and you can open them on another computer."),
    p("In your Google Drive the app can see the files it made or that you opened with it. It cannot see the rest. Your writing goes between your browser and Google; our server only handles the sign-in."),
    p("A browser can clear what it keeps, so save a copy now and then: Export, then Complete project."),
    p(link("Privacy: what is kept and what is sent", "/privacy.html")),
  ]],
  ["The Mac app", [
    h("The Mac app"),
    p("There is also an app for Apple silicon Macs with macOS 15 or later. ", link("Download it from GitHub", RELEASES), "."),
    h("Free and open source"),
    p("Anyone may read and change the code, under the GPL-3.0 licence. ", link("See the source on GitHub", SOURCE), "."),
  ]],
];

const vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const load = (path) => vite.ssrLoadModule(path);
  const [{ buildProjectFromTemplate }, { writingTemplates }, { textOf }, { packCarryFile }] = await Promise.all([
    load("/src/templates/buildProject.ts"), load("/src/templates.ts"), load("/src/model.ts"), load("/src/carry/pack.ts"),
  ]);
  const blank = writingTemplates.find((t) => t.id === "blank");
  const project = buildProjectFromTemplate("Welcome", {
    ...blank, sections: SECTIONS.map(([title, content]) => ({ title, content: { type: "doc", content } })),
  });
  // A page to read, not a book's: no indented first lines, and a little room after each paragraph.
  project.documentSettings = { ...project.documentSettings, firstLineIndent: false };
  // One flowing page at any width: in Page view every section would start on a sheet of its own.
  project.pageLayout = { ...project.pageLayout, mode: "continuous" };
  project.settings = { "writing.scrollThroughSections": true };
  project.entries = project.entries.map((e) => ({ ...e, text: textOf(e.content) }));
  writeFileSync(out, await packCarryFile({ project, versions: [], files: [], missing: [] }, {}));
  console.log(out);
} finally {
  await vite.close();
}
