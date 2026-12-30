// H3: the page numbers of the Contents page, counted on a hidden sheet that holds the whole writing.
import type { JSONContent } from "@tiptap/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { defaultPageLayout, paperGeometry } from "../editor/formatting";
import { planPages, type PageGeometry } from "../editor/pagePlanner";
import { measureStatic, scaleOf, unpaginateStatic } from "../editor/staticPagination";
import { pageNumberLabel } from "../export/pageLabel";
import { projectLayout } from "../layoutTraits";
import type { Project } from "../model";
import type { ContentsItem } from "../organization/contents";
import { projectType } from "../page/headingLook";
import { onTimelineDropped } from "../undo/timeline";
import { exportSettings } from "./documentSettingsDefaults";

type Paper = Pick<ReturnType<typeof paperGeometry>, "height" | "gap">;
/** `topOf`: where a heading stands when that is not where it is drawn (`withNotes`). */
type Sheet = { surface: HTMLElement; pages: number; topOf?: (head: HTMLElement) => number; complete?: boolean };
type Found = { key: string; labels: Record<string, string> };
type Runs = { runs: JSONContent[][]; body: number };

/** The page of something `top` px under the first line of the first page; 0 is that page. */
export function pageIndexOf(top: number, geometry: Paper): number {
  // A heading first on its page stands exactly on the boundary: a px of grace against rounding.
  return Math.floor((top + 1) / (geometry.height + geometry.gap));
}

/** The writing as the files break it: each run of blocks starts on a new page. `body`: the run "Body starts at" begins, or 0. */
export function pageRuns(project: Project, titlePage: boolean): Runs {
  const blocks: JSONContent[] = [];
  let bodyAt = 0;
  for (const id of project.order) {
    const entry = project.entries.find((e) => e.id === id && e.kind === "section");
    if (entry && id === project.documentSettings?.frontMatterEnd) bodyAt = blocks.length;
    blocks.push(...(entry?.content.content ?? []));
    if (titlePage && id === project.order[0]) blocks.push({ type: "pageBreak" });
  }
  // After the title page and at the body's start the page is already new: a break of the section's own adds none.
  const afterTitle = titlePage ? blocks.findIndex((node) => node.type === "pageBreak") + 1 : 0;
  const runs: JSONContent[][] = [[]];
  let body = 0;
  blocks.forEach((node, i) => {
    if (bodyAt && i === bodyAt) {
      if (runs.at(-1)!.length) runs.push([]);
      body = runs.length - 1;
    }
    if (node.type !== "pageBreak") runs.at(-1)!.push(node);
    else if (!i || (i !== bodyAt && i !== afterTitle)) runs.push([]);
  });
  return { runs, body };
}

/** The words of a drawn heading, without what a note or a citation draws in it. */
function wordsOf(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? "";
  if (node.nodeType !== 1 || (node as Element).getAttribute("data-footnote-id") !== null) return "";
  return Array.from(node.childNodes, wordsOf).join("");
}

/** The sheet planned again with each note's room kept on the page of its mark, by the planner the editor's Page view uses. */
function withNotes(surface: HTMLElement, heights: Map<string, number>, geometry: PageGeometry): Sheet {
  unpaginateStatic(surface);
  const scale = scaleOf(surface);
  const topIn = (el: Element) => (el.getBoundingClientRect().top - surface.getBoundingClientRect().top) / scale;
  const blocks = measureStatic(surface);
  const elements = Array.from(surface.children);
  const noted = new Set<string>();
  blocks.forEach((block, i) => {
    block.notes = Array.from(elements[i].querySelectorAll<HTMLElement>("[data-footnote-id]")).flatMap((mark) => {
      const id = mark.dataset.footnoteId!;
      const height = heights.get(id);
      if (height === undefined || noted.has(id)) return [];
      noted.add(id);
      const middle = topIn(mark) + mark.getBoundingClientRect().height / scale / 2 - block.top;
      // Read only for a paragraph that is split.
      return [{ id, height, get line() { return Math.max(0, block.lines!().filter((top) => top <= middle).length - 1); } }];
    });
  });
  const plan = planPages(blocks, geometry);
  const tops: number[] = [];
  let end = 0;
  blocks.forEach((block, i) => {
    const above = blocks[i - 1];
    const here = plan.boundaries.filter((b) => b.pos === i);
    const opens = here.find((b) => b.line === undefined);
    tops[i] = !above ? block.top : opens ? end + above.mb + opens.height + block.mt : end + block.top - above.top - above.height;
    end = here.reduce((sum, b) => (b === opens ? sum : sum + b.height), tops[i] + block.height);
  });
  return {
    surface,
    pages: plan.pageCount,
    topOf: (head) => {
      const i = elements.findIndex((el) => el.contains(head));
      return tops[i] + topIn(head) - blocks[i].top;
    },
  };
}

/** The page of every listed heading, over the sheets in their order; null when the sheets hold other headings. */
export function headingPages(sheets: Sheet[], items: ContentsItem[], geometry: Paper): Map<string, number> | null {
  const found: number[] = [];
  let before = 0;
  for (const { surface, pages, topOf } of sheets) {
    const { top } = surface.getBoundingClientRect();
    const scale = scaleOf(surface);
    for (const head of surface.querySelectorAll<HTMLElement>("h1, h2"))
      if (!head.closest("td, th") && wordsOf(head).trim())
        found.push(before + pageIndexOf(topOf ? topOf(head) : (head.getBoundingClientRect().top - top) / scale, geometry));
    before += pages;
  }
  return found.length === items.length ? new Map(items.map((item, i) => [`${item.entryId}:${item.ordinal}`, found[i]])) : null;
}

/**
 * What a page number hangs on beside the project: the look and the interface font, the fonts there are, and the window
 * (a narrow one scales the sheet).
 */
function surroundings(project: Project): string {
  const pen = document.createElement("canvas").getContext("2d")!;
  pen.font = `100px ${projectType(project)["--document-font"]}`;
  return JSON.stringify([
    document.documentElement.getAttribute("style"),
    pen.measureText("A font put on this Mac a moment ago").width,
    // Not whether each one is loaded: WebKit also loads faces that this writing never asked for.
    Array.from(document.fonts, (face) => [face.family, face.weight, face.style]),
    window.innerWidth,
    window.devicePixelRatio,
  ]);
}

/** Every font and picture of a sheet is there: one that comes later moves what stands below it. */
const complete = (surface: HTMLElement) =>
  document.fonts.status !== "loading" &&
  Array.from(surface.querySelectorAll(".doc-image"), (picture) => picture.querySelector("img")).every((img) => img?.complete && img.naturalWidth);

/** The last answer, so that coming back to the page counts nothing. Every change makes a new project, which has none. */
let kept = new WeakMap<Project, Found & { around: string }>();
// The project's tab has closed.
onTimelineDropped(() => (kept = new WeakMap()));

/**
 * The page label of each listed heading (key `entryId:ordinal`). `drawn` is what changes the sheet without
 * changing the revision. While `due` is set the page draws a hidden sheet of the footnotes, which reports to `noted`,
 * then one per run, and each of those reports to `counted`.
 */
export function useContentsPages(project: Project, items: ContentsItem[], drawn: string) {
  const key = `${project.id}|${project.revision}|${drawn}`;
  const [found, setFound] = useState<Found>(() => {
    const last = kept.get(project);
    return last?.key === key && last.around === surroundings(project) ? last : { key: "", labels: {} };
  });
  const [waited, setWaited] = useState("");
  useEffect(() => {
    if (found.key === key) return;
    const timer = setTimeout(() => setWaited(key), 250);
    return () => clearTimeout(timer);
  }, [key]);
  const sheets = useRef({ key: "", list: [] as Sheet[] });
  const noteRows = useRef({ key: "", heights: new Map<string, number>() });
  const noted = useCallback((of: string, surface: HTMLElement) => {
    const scale = scaleOf(surface);
    noteRows.current = {
      key: of,
      heights: new Map(Array.from(surface.querySelectorAll<HTMLElement>("[data-note-id]"),
        (row) => [row.dataset.noteId!, row.getBoundingClientRect().height / scale])),
    };
  }, []);
  const latest = useRef(items);
  latest.current = items;
  const counted = useCallback((of: string, project: Project, run: number, { runs, body }: Runs, surface: HTMLElement, pages: number) => {
    if (sheets.current.key !== of) sheets.current = { key: of, list: [] };
    const { list } = sheets.current;
    const geometry = paperGeometry(project.pageLayout ?? { ...defaultPageLayout, mode: "pages" });
    const { height: pageHeight, gap, margin, margins } = geometry;
    list[run] = {
      ...(noteRows.current.key === of
        ? withNotes(surface, noteRows.current.heights, { pageHeight, gap, margin, marginTop: margins.top, marginBottom: margins.bottom, reserve: 0 })
        : { surface, pages }),
      complete: complete(surface),
    };
    if (Object.keys(list).length < runs.length) return;
    // The bare number, as a file's contents page shows it: whether pages print their numbers, and any words
    // beside them, do not come into it; only a title page has none.
    const settings = { ...exportSettings(project.documentSettings), pageNumbers: true, pageFirstDifferent: false };
    const traits = projectLayout(project);
    // The body starts again at 1, as in a file; the roman numerals of the pages before it are not shown on screen.
    const frontPages = list.slice(0, body).reduce((sum, sheet) => sum + sheet.pages, 0);
    const labels = Object.fromEntries(
      [...(headingPages(list, latest.current, geometry) ?? [])].map(([at, page]) =>
        [at, (page >= frontPages && pageNumberLabel(settings, traits, page, { style: "n", frontPages })) || ""]),
    );
    kept = new WeakMap(list.every((sheet) => sheet.complete) ? [[project, { key: of, labels, around: surroundings(project) }]] : []);
    setFound((previous) =>
      previous.key === of && JSON.stringify(previous.labels) === JSON.stringify(labels) ? previous : { key: of, labels });
  }, []);
  // Nothing until this very writing has been counted.
  return { labels: found.key === key ? found.labels : {}, due: waited === key ? key : "", noted, counted };
}
