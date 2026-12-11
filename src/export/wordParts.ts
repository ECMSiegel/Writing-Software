import JSZip from "jszip";

/** The XML parts of a Word file that the export tests read. An absent part is "". */
export type WordParts = {
  document: string;
  styles: string;
  settings: string;
  numbering: string;
  footnotes: string;
  endnotes: string;
  core: string;
};

const paths: Record<keyof WordParts, string> = {
  document: "word/document.xml",
  styles: "word/styles.xml",
  settings: "word/settings.xml",
  numbering: "word/numbering.xml",
  footnotes: "word/footnotes.xml",
  endnotes: "word/endnotes.xml",
  core: "docProps/core.xml",
};

export async function wordParts(blob: Blob): Promise<WordParts> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const out = {} as WordParts;
  for (const key of Object.keys(paths) as (keyof WordParts)[])
    out[key] = (await zip.file(paths[key])?.async("string")) ?? "";
  return out;
}
