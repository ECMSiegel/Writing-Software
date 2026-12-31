import { createElement } from "react";
import type { DocumentSettings } from "../../research/types";
import type { PageLayout } from "../../editor/formatting";
import { MACHINE } from "../../machineWord";
import { newProject, validateProject, type Project } from "../../model";
import { parseDocumentSettingsPart, withoutRunningKeys } from "../../templates/templateFile";
import { writingTemplates } from "../../templates";
import { LookFileButtons, NewProjectBlock, SetupBlock, TemplatesBlock } from "../SetupBlock";
import { defineSetting, readSetting, writeSetting } from "../store";
import { scrollThroughSections } from "./scrollThroughSections";

/** What a new project starts with, taken from a project the person set up. */
export type NewProjectDefaults = {
  documentSettings?: Partial<DocumentSettings>;
  pageLayout?: PageLayout;
  templateId?: string;
  scrollThroughSections?: boolean;
};

/** Every label the file and new-project buttons show (SetupBlock.tsx reads them here). */
export const SETUP_LABELS = {
  saveSetup: "Copy settings to a file...",
  loadSetup: "Bring settings in...",
  setupFileChooser: "Choose settings file",
  undoSetup: "Undo",
  useThisProject: "Start them like this project",
  clearDefaults: "Back to standard",
  saveLook: "Save this look...",
  loadLook: "Load a look...",
  deleteLook: "Delete this look",
  lookDeleted: (name: string) => `Deleted the look ${name}`,
  lookPutBack: (name: string) => `Put back the ${name} look.`,
  lookFileChooser: "Choose look file",
  addTemplate: "Make one from this project",
  // The list of the person's own templates, and Delete beside it ("template" is added for a screen reader).
  template: "My templates",
  deleteTemplate: "Delete",
};

function parseDefaults(raw: unknown): NewProjectDefaults | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: NewProjectDefaults = {};
  if (r.documentSettings !== undefined) {
    const part = parseDocumentSettingsPart(r.documentSettings);
    if (!part) return undefined;
    out.documentSettings = withoutRunningKeys(part);
  }
  if (r.pageLayout !== undefined) {
    const l = r.pageLayout;
    if (!l || typeof l !== "object" || Array.isArray(l)) return undefined;
    const known: Record<string, unknown> = {};
    for (const key of ["mode", "paper", "margin", "zoom", "margins", "marginsLinked", "lineLength", "topGap"])
      if (Object.hasOwn(l, key)) known[key] = (l as Record<string, unknown>)[key];
    // The page margin the page view clamps to (24..192 px).
    if (typeof known.margin !== "number" || known.margin < 24 || known.margin > 192) return undefined;
    out.pageLayout = known as PageLayout;
  }
  // The proof: what a new project would hold must pass the same check a project gets when it opens.
  try {
    const probe = newProject("x");
    if (out.documentSettings) probe.documentSettings = out.documentSettings;
    if (out.pageLayout) probe.pageLayout = out.pageLayout;
    validateProject(probe);
  } catch {
    return undefined;
  }
  if (r.templateId !== undefined) {
    if (typeof r.templateId !== "string" || !r.templateId) return undefined;
    out.templateId = r.templateId;
  }
  if (r.scrollThroughSections !== undefined) {
    if (typeof r.scrollThroughSections !== "boolean") return undefined;
    out.scrollThroughSections = r.scrollThroughSections;
  }
  return out;
}

/** The words of the Start over row: the "Reset everything to defaults" button with its confirm dialog. */
export const RESET_LABELS = {
  everything: "Reset everything to defaults",
  title: "Reset everything to defaults?",
  body: "Every setting goes back to its default, the hidden ones, the sidebar width and pin, and shortcuts included, and the saved new-project defaults are cleared. Your writing, projects, custom looks, templates and ignored words and phrases are kept.",
  confirm: "Reset everything",
  cancel: "Cancel",
  done: "Every setting is back to its default. Your writing, projects, custom looks, templates and ignored words and phrases were kept.",
};

export const newProjectDefaults = defineSetting<NewProjectDefaults>({
  id: "newProject.defaults",
  help: "The page and export settings every new blank project starts with. Use a project you have already set up as the model.",
  reach: "app",
  default: {},
  parse: parseDefaults,
  label: "Blank projects",
  tab: "general",
  group: "New projects",
  order: 10,
  keywords: ["new project", "defaults", "page", "export", "template"],
  control: { kind: "custom", render: () => createElement(NewProjectBlock) },
});

// The three below hold nothing; each only draws buttons (setupFile.ts leaves them out).
const buttonsOnly = (id: string, label: string, tab: "general" | "appearance" | "writing", group: string, order: number, keywords: string[], block: () => ReturnType<typeof createElement>, help?: string) =>
  defineSetting<null>({
    id, help, reach: "app", default: null, parse: () => undefined, label, tab, group, order, keywords, buttonsOnly: true,
    control: { kind: "custom", render: block },
  });
export const setupFileButtons = buttonsOnly("setup.file", import.meta.env.VITE_FOLIO_HOME === "web" ? `Another ${MACHINE}` : "Another Mac", "general", "All my settings", 10,
  ["setup", "settings", "copy", "move", "transfer", "new computer", "save", "load", "backup", "export", "import"], () => createElement(SetupBlock),
  "Copies your app-wide settings, shortcuts, own looks and own templates to a file, or brings them in from one. Settings for a single project and your writing are not included.");
export const lookFileButtons = buttonsOnly("look.file", "Look file", "appearance", "Theme", 50,
  ["look", "share", "save", "load", "file"], () => createElement(LookFileButtons));
export const templatesRow = buttonsOnly("template.file", "My templates", "general", "New projects", 20,
  ["template", "templates", "save", "new project", "delete"], () => createElement(TemplatesBlock));

/** The id of the template a new project starts from when none is chosen, if the person set one. */
export const newProjectTemplateId = (): string | undefined => readSetting(newProjectDefaults).templateId;

/** A new project with the person's saved page and export settings on top of what it was given. */
export function applyNewProjectDefaults(project: Project): Project {
  const d = readSetting(newProjectDefaults);
  // Only a Blank project, or one made from the template the person saved, starts from the saved settings.
  // A template the person picked keeps its own.
  if (project.templateId && project.templateId !== "blank" && project.templateId !== d.templateId) return project;
  let next = project;
  if (d.documentSettings) next = { ...next, documentSettings: { ...next.documentSettings, ...d.documentSettings } as DocumentSettings };
  if (d.pageLayout) next = { ...next, pageLayout: { ...next.pageLayout, ...d.pageLayout } };
  // A Blank project has Scroll through sections on unless the person saved it off.
  const scroll = d.scrollThroughSections ?? (project.templateId !== "blank" ? undefined : true);
  if (scroll !== undefined) next = scrollThroughSections.project!.set(next, scroll);
  return next;
}

/** A new project that brings no look of its own starts with Blank's; a value it already holds is never changed. */
export function startsFromBlank(project: Project): Project {
  const next = { ...project, documentSettings: { ...writingTemplates[0].settings, ...project.documentSettings } };
  return project.settings?.[scrollThroughSections.id] === undefined ? scrollThroughSections.project!.set(next, true) : next;
}

/**
 * Save the open project's page and export settings as the start of new projects. The value goes through the
 * setting's own check first; if a new project could not open with it, nothing is written and the reason is given.
 */
export function saveProjectAsDefaults(doc: Partial<DocumentSettings>, layout: PageLayout | undefined, scroll?: boolean): { ok: true } | { ok: false; reason: string } {
  if (!layout && Object.keys(doc).length === 0) return { ok: false, reason: "Open a project first, then use its settings." };
  // The page setup is this project's, or none: one saved from an earlier project must not stay behind.
  const { pageLayout: _earlier, ...kept } = readSetting(newProjectDefaults);
  const value = {
    ...kept,
    documentSettings: withoutRunningKeys(doc),
    ...(layout ? { pageLayout: layout } : {}),
    ...(scroll !== undefined ? { scrollThroughSections: scroll } : {}),
  };
  const checked = newProjectDefaults.parse(value);
  if (checked === undefined) {
    const margin = layout?.margin;
    const reason = typeof margin === "number" && (margin < 24 || margin > 192)
      ? `Nothing was saved. This project's page margin (${Math.round(margin)} px) is outside what a new project can start with (24 to 192 px).`
      : "Nothing was saved. This project's page or export settings are outside what a new project can start with.";
    return { ok: false, reason };
  }
  writeSetting(newProjectDefaults, checked);
  return { ok: true };
}
