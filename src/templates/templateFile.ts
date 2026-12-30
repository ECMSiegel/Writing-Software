import type { JSONContent } from "@tiptap/react";
import { safeFontFamily } from "../fontValues";
import { entry, newProject, textOf, validateProject } from "../model";
import { PAPERS } from "../page/paper";
import { defaultDocumentSettings, type DocumentSettings } from "../research/types";
import type { WritingTemplate } from "../templates";

const FORMAT = "personal-word-template";
export type FileResult<T> = ({ ok: true } & T) | { ok: false; reason: string };

export const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown) => typeof v === "string";
const bool = (v: unknown) => typeof v === "boolean";
const oneOf = (...options: string[]) => (v: unknown) => typeof v === "string" && options.includes(v);
const margins = (v: unknown) =>
  isObject(v) && ["top", "right", "bottom", "left"].every((k) => num(v[k]) && (v[k] as number) >= 0) && Object.keys(v).length === 4;
const between = (min: number, max: number) => (v: unknown) => num(v) && (v as number) >= min && (v as number) <= max;
const word = (v: unknown) => typeof v === "string" && v.trim() !== "";

/**
 * How deep rich text may nest. store.rs refuses depth > 100, but serde_json stops at 128 JSON levels first
 * (each node is two: the node and its content list), about 60 nodes; 50 stays under both.
 */
const MAX_DEPTH = 50;
/** True when no node is nested deeper than MAX_DEPTH; stops descending at the cap, so it never recurses far. */
function depthOk(node: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  const children = isObject(node) && Array.isArray(node.content) ? node.content : [];
  return children.every((child) => depthOk(child, depth + 1));
}
/** The largest look or template file anything here will read. */
export const MAX_FILE_BYTES = 1_000_000;

/** The object in a setup, look or template file, or why the file is refused; `noun` names the kind in the sentence. */
export function readEnvelope(text: string, format: string, noun: string, max = MAX_FILE_BYTES): FileResult<{ parsed: Record<string, unknown> }> {
  if (text.length > max) return { ok: false, reason: `The ${noun} file is over ${max / 1_000_000} MB.` };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { ok: false, reason: `The ${noun} file is not valid JSON.` }; }
  if (!isObject(parsed) || parsed.format !== format) return { ok: false, reason: `This is not a Writing Software ${noun} file.` };
  if (typeof parsed.version === "number" && parsed.version > 1) return { ok: false, reason: `This ${noun} was saved by a newer version of Writing Software.` };
  if (parsed.version !== 1) return { ok: false, reason: `This ${noun} file has an unknown version.` };
  return { ok: true, parsed };
}

/** Every export setting a template may carry, with what its value must be. */
const DOC_KEYS: Record<keyof DocumentSettings, (v: unknown) => boolean> = {
  font: word, screenFont: (v) => safeFontFamily(v) !== null, fontSize: between(4, 200), lineSpacing: between(0.5, 10), marginInches: between(0, 10), firstLineIndent: bool,
  bibliography: bool, pageNumbers: bool,
  pageNumberPosition: oneOf("top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"),
  pageHeaderText: str, pageFirstDifferent: bool,
  bibliographyOrder: oneOf("author", "cited", "type"), bibliographyScope: oneOf("cited", "all"),
  margins, pageFooterText: str, pageNumberStyle: oneOf("n", "n-of-total"), frontMatterEnd: str,
  notes: oneOf("foot", "end"), noteNumbering: oneOf("continuous", "per-section"),
  toc: bool, sectionHeadings: bool, hyphenate: bool, paragraphLook: oneOf("indent", "space"),
};

/** Export settings from untrusted data (some of them, or all): null when a key is unknown or a value is wrong. */
export function parseDocumentSettingsPart(raw: unknown): Partial<DocumentSettings> | null {
  if (!isObject(raw)) return null;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(DOC_KEYS, key)) return null;
    if (!(DOC_KEYS as Record<string, (v: unknown) => boolean>)[key](value)) return null;
    out[key] = value;
  }
  return out as Partial<DocumentSettings>;
}

/** The paper and margins from untrusted data: null when a value is wrong. A key it does not know is left out. */
function parseTemplatePage(raw: unknown): WritingTemplate["page"] | null {
  if (!isObject(raw) || !oneOf(...Object.keys(PAPERS))(raw.paper)) return null;
  if ((raw.margins !== undefined && !margins(raw.margins)) || (raw.marginsLinked !== undefined && !bool(raw.marginsLinked))) return null;
  return Object.fromEntries(["paper", "margins", "marginsLinked"].flatMap((key) => raw[key] === undefined ? [] : [[key, raw[key]]])) as WritingTemplate["page"];
}

/** The export settings that hold a book's own words (running header and footer, front matter, screen face): a new project never starts with them. */
export const RUNNING_KEYS = ["pageHeaderText", "pageFooterText", "frontMatterEnd", "screenFont"] as const;

/** A copy of an export settings part without the running keys; the input is not changed. */
export function withoutRunningKeys<T extends object>(part: T): Partial<T> {
  const out = { ...part } as Record<string, unknown>;
  for (const key of RUNNING_KEYS) delete out[key];
  return out as Partial<T>;
}

export function exportTemplateFile(template: WritingTemplate): string {
  const { id: _id, hidden: _hidden, ...rest } = template;
  return JSON.stringify({ format: FORMAT, version: 1, template: rest }, null, 2);
}

/** A template from a file; null when anything in it is wrong. The id is always made fresh. */
export function readTemplateFile(text: string): FileResult<{ template: WritingTemplate }> {
  const read = readEnvelope(text, FORMAT, "template");
  if (!read.ok) return read;
  const t = read.parsed.template;
  if (!isObject(t)) return { ok: false, reason: "The template file has no template in it." };
  // Saving a template limits neither names nor sections, so neither does this: MAX_FILE_BYTES bounds the whole.
  if (!str(t.name) || !(t.name as string).trim()) return { ok: false, reason: "The template needs a name." };
  if (t.description !== undefined && (!str(t.description) || (t.description as string).length > 300)) return { ok: false, reason: "The template description is not usable." };
  if (!Array.isArray(t.sections) || t.sections.length < 1) return { ok: false, reason: "The template needs at least one section." };
  const sections: WritingTemplate["sections"] = [];
  for (const s of t.sections) {
    if (!isObject(s) || !str(s.title) || !isObject(s.content) || s.content.type !== "doc"
      || (s.content.content !== undefined && !Array.isArray(s.content.content))) {
      return { ok: false, reason: "A section in the template is not usable." };
    }
    if (!depthOk(s.content)) return { ok: false, reason: "A section in the template is nested too deeply to save." };
    sections.push({ title: s.title as string, content: s.content as JSONContent });
  }
  if (t.citationStyle !== undefined && t.citationStyle !== "apa") return { ok: false, reason: "The template's citation style is not usable." };
  const part = t.settings === undefined ? {} : parseDocumentSettingsPart(t.settings);
  if (!part) return { ok: false, reason: "The template's export settings are not usable." };
  const page = t.page === undefined ? undefined : parseTemplatePage(t.page);
  if (page === null) return { ok: false, reason: "The template's paper or margins are not usable." };
  // The same check a project gets when it opens: schema, tables, titles.
  try {
    const stub = newProject("Template check");
    stub.entries = sections.map((s) => ({ ...entry("section", s.title), content: structuredClone(s.content), text: textOf(s.content) }));
    stub.order = stub.entries.map((e) => e.id);
    stub.documentSettings = { ...defaultDocumentSettings, ...part };
    validateProject(stub);
  } catch {
    return { ok: false, reason: "A section in the template has content or a title Writing Software cannot open." };
  }
  return {
    ok: true,
    template: {
      id: crypto.randomUUID(),
      name: (t.name as string).trim(),
      description: str(t.description) ? (t.description as string) : "A template loaded from a file.",
      sections,
      settings: { ...defaultDocumentSettings, ...part },
      ...(page ? { page } : {}),
      custom: true,
      ...(t.citationStyle === "apa" ? { citationStyle: "apa" as const } : {}),
    },
  };
}
