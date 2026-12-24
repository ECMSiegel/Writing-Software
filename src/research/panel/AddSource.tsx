import { FoldSection } from "../../components/FoldSection";
import { FilePicker } from "../../components/controls/FilePicker";
import { MAX_MANUSCRIPT_BYTES } from "../../import/manuscript";
import { acceptPdf } from "../SourceForm";
import { parseCslJson, type CslImportResult } from "../cslImport";
import { parseBibtex } from "../bibtexImport";
import { parseRis } from "../risImport";
import { parseEndnoteXml } from "../endnoteImport";
import { parseEnw } from "../enwImport";
import type { Source } from "../types";
import { useResearchPanel } from "./useResearchPanel";
import { capabilities } from "../../web/capabilities";

const ZOTERO_HINT = "In Zotero, enable the local API in Settings > Advanced before refreshing.";
const LOOKUP_PRIVACY =
  "Look up sends only this identifier to Crossref, Open Library or the website. It needs an internet connection; everything else works offline.";

/**
 * Reads one file the writer picked for Import file: checks its size and type, parses it, and says which
 * format it was. Throws an Error whose message the picker shows as it is (a refusal or a bad file).
 */
export async function readSourceFile(
  file: File,
  existing: Source[],
): Promise<CslImportResult & { format: string }> {
  const lowerName = file.name.toLowerCase();
  const isBib = lowerName.endsWith(".bib") || lowerName.endsWith(".bibtex");
  try {
    if (file.size > MAX_MANUSCRIPT_BYTES) throw new Error("Choose a file no larger than 5 MB.");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    const isJson = lowerName.endsWith(".json");
    const isRis = lowerName.endsWith(".ris");
    const isEndnote = lowerName.endsWith(".enw") || lowerName.endsWith(".xml");
    const isTagged = lowerName.endsWith(".enw") && !text.replace(/^\uFEFF/, "").trimStart().startsWith("<");
    if (isBib) return Object.assign(parseBibtex(text, existing), { format: "bibtex" });
    if (isRis) return Object.assign(parseRis(text, existing), { format: "ris" });
    if (isEndnote) {
      const result = isTagged ? parseEnw(text, existing) : parseEndnoteXml(text, existing);
      return Object.assign(result, { format: "endnote" });
    }
    if (isJson) return Object.assign(parseCslJson(text, existing), { format: "csl" });
    throw new Error("Choose a .json, .bib, .bibtex, .ris, .enw or .xml file.");
  } catch (error) {
    throw new Error(
      error instanceof Error
        ? error.message
        : isBib
          ? "Could not read this BibTeX file."
          : "Could not read this CSL JSON file.",
    );
  }
}

/** The Sources tab's add box: Import file, the lookup box, the action row, Zotero, Upload PDF, then the status line. */
export function AddSource() {
  const r = useResearchPanel();
  const { data, openId, input, busy, status, zoteroConnected, zoteroLoading, zoteroMessage, zoteroTipShown } = r;
  return (
    <>
      <FilePicker
        inputRef={r.importFile}
        accept=".json,application/json,.bib,.bibtex,text/x-bibtex,.ris,.enw,.xml,application/xml,text/xml"
        label="Zotero CSL JSON file, BibTeX, RIS or EndNote file"
        onFiles={async ([file]) => {
          if (!file) return;
          try {
            const result = await readSourceFile(file, r.latest.current.sources);
            if (r.onImportCsl) r.onImportCsl(result);
          } catch (error) {
            r.notify(error instanceof Error ? error.message : "Could not read this file.", true);
          }
        }}
      >{() => null}</FilePicker>
      <FoldSection
        id="addSource"
        title="Add a source"
        open={!r.collapsed.addSource}
        onOpenChange={() => r.toggleCollapsed("addSource")}
        headingLevel={3}
      >
        <div className="research-add stack gap-2">
          <div className="research-lookup field-row">
            <input
              type="text"
              aria-label="DOI, ISBN, or web address"
              aria-describedby={r.lookupTipId}
              placeholder="Paste a DOI, ISBN, or web address"
              value={input}
              onChange={(e) => r.setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void r.runLookup();
                }
              }}
            />
            <button
              type="button"
              className="button-primary"
              disabled={busy || !input.trim()}
              onClick={() => void r.runLookup()}
            >
              Look up
            </button>
          </div>
          <p id={r.lookupTipId} className="quiet-note">{LOOKUP_PRIVACY}</p>
          {/* RS-6: while a source is open these links are quiet (text colour), so its Cite here is the accent action. */}
          <div className={"research-actions research-actions-grid" + (openId ? " is-quiet" : "")}>
            <button type="button" className="settings-text-action" onClick={() => { r.setCaptureSourceId(undefined); r.setCapturingQuote(true); }}>
              Capture quote
            </button>
            <button type="button" className="settings-text-action" data-enter-manually onClick={r.startDraft}>
              Enter manually
            </button>
            <button type="button" className="settings-text-action" onClick={() => r.pdfFile.current?.click()}>
              Upload PDF
            </button>
            <button type="button" className="settings-text-action" onClick={() => r.importFile.current?.click()}>
              Import file
            </button>
          </div>
          <FilePicker
            inputRef={r.pdfFile}
            accept=".pdf,application/pdf"
            label="PDF file"
            onFiles={([file]) => {
              if (!file) return;
              const reason = acceptPdf({ name: file.name, size: file.size, type: file.type });
              if (reason) return r.notify(reason, true);
              r.notify("");
              void r.onUploadPdf?.(file);
            }}
          >{() => null}</FilePicker>
          {capabilities.zoteroRefresh() && (
            <div className={"zotero-refresh-section" + (openId ? " is-quiet" : "")} style={{ marginTop: 8, position: "relative" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {!zoteroConnected ? (
                  <button
                    type="button"
                    className="settings-text-action"
                    title={ZOTERO_HINT}
                    aria-describedby={r.zoteroTipId}
                    onFocus={() => r.setZoteroTipShown(true)}
                    onBlur={() => r.setZoteroTipShown(false)}
                    onClick={() => {
                      r.setZoteroConnected(true);
                      r.setZoteroMessage("Local Zotero refresh enabled -- not yet contacted.");
                    }}
                  >
                    Connect local Zotero
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="settings-text-action"
                      disabled={zoteroLoading}
                      onClick={() => void r.refreshZotero(false)}
                    >
                      {zoteroLoading ? "Refreshing…" : "Refresh from Zotero"}
                    </button>
                    <button type="button" className="settings-text-action" disabled={zoteroLoading} onClick={() => void r.refreshZotero(true)}>Refresh everything</button>
                    <button
                      type="button"
                      className="settings-text-action"
                      disabled={zoteroLoading}
                      onClick={() => {
                        r.setZoteroConnected(false);
                        r.setZoteroMessage("Disconnected from local Zotero.");
                      }}
                    >
                      Disconnect
                    </button>
                  </>
                )}
                <span
                  role="status"
                  className="zotero-status"
                  style={{ fontSize: "var(--type-small)", color: "var(--muted)" }}
                >
                  {zoteroMessage || (!zoteroConnected ? "Zotero refresh: disabled" : "Local Zotero refresh enabled -- not yet contacted.")}
                </span>
              </div>
              <span
                id={r.zoteroTipId}
                role="tooltip"
                className="lookup-tip"
                data-shown={zoteroTipShown ? "true" : undefined}
              >
                {ZOTERO_HINT}
              </span>
            </div>
          )}
        </div>
      </FoldSection>
      {(data.sources.length > 0 || !!r.draft || (data.pdfs ?? []).length > 0) && <hr className="research-rule" />}
      <p
        role="status"
        className={"research-status" + (status.error ? " is-error" : "")}
      >
        {status.text}
        {r.doiOffer && r.doiOffer.text === status.text && (
          <>
            {" "}
            <button type="button" onClick={() => void r.lookupDoiForSource(r.doiOffer!)}>
              Look up DOI
            </button>
          </>
        )}
      </p>
    </>
  );
}
