/** The few members of citeproc-js that the APA engine uses. */
declare module "citeproc" {
  type Sys = {
    retrieveLocale(lang: string): unknown;
    retrieveItem(id: string): unknown;
    /** Written after the entry of an item that has a `system_id`. */
    embedBibliographyEntry?(id: string): string;
  };
  type BibliographyResult = [{ entry_ids: string[][] }, string[]];
  interface Engine {
    setOutputFormat(format: string): void;
    updateItems(ids: string[]): void;
    makeCitationCluster(items: Record<string, unknown>[]): string;
    makeBibliography(): BibliographyResult | false;
    registry: { getSortedIds(): string[] };
  }
  const CSL: {
    Engine: new (sys: Sys, style: unknown, lang: string, forceLang?: boolean) => Engine;
    parseXml(xml: string): unknown;
  };
  export default CSL;
}
