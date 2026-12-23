/**
 * Live parts: what the section editor runs on top of `documentExtensions()`, one file each in this folder.
 * Add a part = add a `.ts` file here that exports `part`. A part never changes the schema.
 */
import type { Extension } from "@tiptap/core";
import type { SectionPorts } from "../useSectionEditor";

/**
 * `build` gives the part's extension, or null where it does not belong; `ports` reads the body the editor is shown in.
 * `order` is the parts' place in the list. Tiptap runs a LATER extension's keys and rules first among equal
 * priorities, and the parts come after all of the editor's own: a part at the default priority therefore wins over
 * every default-priority extension, and a higher `order` over a lower one. Set `priority` to say otherwise.
 */
export type LivePart = { order: number; build(ports: () => SectionPorts): Extension | null };

/** The parts' extensions by `order`, then file name; skips a module with no `part` and a null build. */
export function collectLiveParts(modules: Record<string, { part?: LivePart }>, ports: () => SectionPorts): Extension[] {
  return Object.keys(modules)
    .sort()
    .flatMap((path) => modules[path].part ?? [])
    .sort((a, b) => a.order - b.order)
    .flatMap((part) => part.build(ports) ?? []);
}

const modules = import.meta.glob<{ part?: LivePart }>(["./*.ts", "!./index.ts", "!./*.test.ts"], { eager: true });

export function liveExtensions(ports: () => SectionPorts): Extension[] {
  return collectLiveParts(modules, ports);
}
