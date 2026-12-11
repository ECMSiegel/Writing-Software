import CSL from "citeproc";
import type { CitationPart } from "../chicago/types";
import type { Source } from "../types";
import apaStyleXml from "./data/apa.csl?raw";
import enLocaleXml from "./data/locales-en-US.xml?raw";
import { dropRetrieved, narrativeParts, orderByList, sortTitleLed } from "./glue";
import { htmlToRuns } from "./htmlRuns";
import { locatorToCsl, sourceToCsl } from "./mapper";
import { apaInputKey, type ApaCite, type ApaFormatted, type ApaInput, type CslItem } from "./types";

/** The only file that imports `citeproc` and the style data. Loaded with a dynamic import, only for an APA project. */

let parsed: { style: unknown; locale: unknown } | undefined;
function styleData() {
  parsed ??= { style: CSL.parseXml(apaStyleXml), locale: CSL.parseXml(enLocaleXml) };
  return parsed;
}

const plain = (parts: CitationPart[]) => parts.map((part) => part.text).join("");

function clusterItems(cites: ApaCite[]): { id: string; locator?: string; label?: string }[] {
  return cites.map((cite) => {
    const { locator, label } = locatorToCsl(cite.locator, cite.locatorLabel);
    return locator ? { id: cite.sourceId, locator, label } : { id: cite.sourceId };
  });
}

function placeholder(source: Source): CitationPart[] {
  const manual = source.manualBibliography?.trim();
  return [{ text: manual || `[Manual reference entry required: ${source.title}]` }];
}

/** Formats the whole paper: every in-text citation, every text+source note and the reference list. Never throws. */
export function formatApa(input: ApaInput): ApaFormatted {
  const key = apaInputKey(input);
  try {
    const { style, locale } = styleData();
    const sources = new Map(input.sources.map((source) => [source.id, source]));
    const items = new Map<string, CslItem>(input.sources.map((source) => [source.id, sourceToCsl(source)]));
    const engine = new CSL.Engine({ retrieveLocale: () => locale, retrieveItem: (id) => items.get(id) }, style, "en-US", true);
    engine.setOutputFormat("html");
    engine.updateItems(input.sources.map((source) => source.id));

    // The reference list first: the engine's order is also the order of the items inside one cluster.
    const bibliography = engine.makeBibliography();
    // The engine lists an unpublished interview ("personal communication") but prints no entry for it.
    const ids = (bibliography ? bibliography[0].entry_ids.map((entry) => entry[0]) : []).filter((id) => items.get(id)?.type !== "personal_communication");
    const html = bibliography ? bibliography[1] : [];
    if (ids.length !== html.length) throw new Error("The reference list did not match the sources.");
    const sortedIds = engine.registry.getSortedIds();
    // A citation whose source is gone has nothing to format: its mark gets no entry.
    const known = (cites: ApaCite[]) => cites.filter((c) => sources.has(c.sourceId));
    const cite = (cites: ApaCite[]) => htmlToRuns(engine.makeCitationCluster(orderByList(clusterItems(cites), sortedIds)));

    const inText: Record<string, CitationPart[]> = {};
    for (const cluster of input.clusters) {
      const cites = known(cluster.cites);
      if (!cluster.ids.length || !cites.length) continue;
      const parenthetical = cite(cites);
      const lone = cites.length === 1 && cites[0].narrative;
      inText[cluster.ids[0]] = (lone ? narrativeParts(parenthetical) : undefined) ?? parenthetical;
      for (const id of cluster.ids.slice(1)) inText[id] = [];
    }
    const inNote: Record<string, CitationPart[]> = {};
    for (const note of input.noteCites) if (sources.has(note.cite.sourceId)) inNote[note.id] = cite([note.cite]);

    const listed = new Set(input.listIds);
    const entries = ids
      .map((id, index) => {
        const parts = htmlToRuns(dropRetrieved(html[index] ?? ""));
        const text = plain(parts);
        const title = (items.get(id)?.title ?? "").trim().toLowerCase();
        return { id, parts, text, titleLed: title !== "" && text.replace(/^[^\p{L}\p{N}]+/u, "").toLowerCase().startsWith(title) };
      })
      .filter((entry) => listed.has(entry.id));
    const references = sortTitleLed(entries).map(({ id, parts, text }) => {
      const source = sources.get(id);
      const shown = source?.kind === "other" ? placeholder(source) : parts;
      return { id, parts: shown, text: source?.kind === "other" ? plain(shown) : text };
    });
    return { key, inText, inNote, references };
  } catch (error) {
    return { key, inText: {}, inNote: {}, references: [], failed: error instanceof Error ? error.message : String(error) };
  }
}
