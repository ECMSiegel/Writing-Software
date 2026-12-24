import { type ClipboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PdfHighlight, ResearchData } from "../types";
import type { DrawnHighlight } from "./HighlightLayer";
import { PdfPageView, type DrawnMark } from "./PdfPageView";
import { PdfToolbar, type CurrentHit } from "./PdfToolbar";
import { clampBrightness, readBrightness, writeBrightness } from "./brightness";
import { loadDocumentText } from "./documentText";
import { addHighlight, makeHighlight, removeHighlight, resolveHighlight } from "./highlights";
import { subscribePdfJump, takePdfJump } from "./jump";
import { cleanPastedQuote } from "../quoteText";
import { labelFor } from "./pageLabels";
import type { DocumentText, PageText, Rect } from "./pageText";
import { searchDocument } from "./search";
import { chooseOccurrence, type Occurrence } from "./selectionAnchor";
import { pdfWorkerMode } from "./pdfjs";
import { usePdfPages } from "./usePdfPages";
import "./pdf.css";

export type PdfViewerProps = {
  projectId: string;
  assetId: string;
  name: string;
  holderId: string;
  /** The PDF's bytes: the pane reads them. */
  bytes: Uint8Array;
  /** Called when the PDF cannot be opened at all: "reader" when no reader could start, "file" when PDF.js cannot read this file. */
  onUnavailable?: (reason: "reader" | "file") => void;
  /** This PDF's highlights (see `highlightsFor`). Keep the array the same one while nothing changed. */
  highlights: readonly PdfHighlight[];
  /** Asks the owner of the project's research data to change the highlight list (all the project's, not only this PDF's). */
  onHighlightsChange?: (next: (all: PdfHighlight[]) => PdfHighlight[]) => void;
  onCapture?: (selection: { text: string; locator: string }) => void;
};

/** Highlight helpers work on a whole `ResearchData`; the viewer only has the list. */
const withList = (all: PdfHighlight[]): ResearchData => ({ sources: [], notes: [], footnotes: [], highlights: all });
const NO_DRAWN: readonly DrawnHighlight[] = [];
const NO_MARKS: readonly DrawnMark[] = [];
const MAX_HITS = 1000;
const CAP_NOTICE = "This PDF has the most highlights it can hold.";

/** A usable selection: one stretch of one page's text, with the rectangles it covers (fractions of the page). */
type SelectionAnchor = { page: PageText; occurrence: Occurrence; rects: Rect[] };

const pageBoxOf = (node: Node | null): HTMLElement | null => (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(".pdf-page") ?? null;
const round4 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;

/** The selection's client rectangles as one rectangle per line, clipped to the page box, as fractions of it. */
function selectionRects(range: Range, box: DOMRect): Rect[] {
  const lines: { left: number; top: number; right: number; bottom: number }[] = [];
  const rects = Array.from(range.getClientRects())
    .map((r) => ({ left: Math.max(r.left, box.left), top: Math.max(r.top, box.top), right: Math.min(r.right, box.right), bottom: Math.min(r.bottom, box.bottom) }))
    .filter((r) => r.right - r.left >= 0.5 && r.bottom - r.top >= 0.5 && r.bottom - r.top <= box.height * 0.1)
    .sort((a, b) => a.top - b.top || a.left - b.left);
  for (const r of rects) {
    const line = lines.find((l) => Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top) > 0.5 * Math.min(l.bottom - l.top, r.bottom - r.top));
    if (line) {
      line.left = Math.min(line.left, r.left);
      line.right = Math.max(line.right, r.right);
      line.top = Math.min(line.top, r.top);
      line.bottom = Math.max(line.bottom, r.bottom);
    } else {
      lines.push({ ...r });
    }
  }
  return lines.map((l) => [round4((l.left - box.left) / box.width), round4((l.top - box.top) / box.height), round4((l.right - l.left) / box.width), round4((l.bottom - l.top) / box.height)]);
}

/** Copying from a page's text puts the selected text on the clipboard as plain text only, so a paste takes the paragraph's own face and size (FX-p). */
function copyPlainText(event: ClipboardEvent<HTMLElement>) {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return;
  const node = selection.anchorNode;
  const start = node instanceof Element ? node : node?.parentElement;
  if (!start?.closest(".textLayer")) return;
  event.clipboardData.setData("text/plain", selection.toString());
  event.preventDefault();
}

/** The PDF pane's reader: one box per page, drawn only while it is near what is on screen. */
export function PdfViewer(props: PdfViewerProps) {
  const { bytes, onUnavailable, holderId, name, projectId, assetId, highlights, onHighlightsChange, onCapture } = props;
  const { doc, labels, count, base, zoom, nearestPage, drawn, regionRef, listRef, register, boxOf, goToPage, measure } = usePdfPages({ bytes, onUnavailable });
  const [docText, setDocText] = useState<DocumentText | null>(null);
  const [picked, setPicked] = useState<SelectionAnchor | null>(null);
  // What is selected inside the viewer even when it cannot be placed in a page's text (it can still be captured as a quote).
  const [grabbed, setGrabbed] = useState<{ text: string; index: number } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [findText, setFindText] = useState("");
  const [find, setFind] = useState<{ query: string; index: number } | null>(null);
  const [reading, setReading] = useState<{ done: number; total: number } | null>(null);
  const [textFailed, setTextFailed] = useState(false);
  const [jumpMark, setJumpMark] = useState<CurrentHit | null>(null);
  const [dimState, setDimState] = useState(() => ({ assetId, value: readBrightness(localStorage, assetId) }));
  const brightness = dimState.assetId === assetId ? dimState.value : readBrightness(localStorage, assetId);
  useEffect(() => {
    setDimState((prev) => (prev.assetId === assetId ? prev : { assetId, value: readBrightness(localStorage, assetId) }));
  }, [assetId]);
  const changeBrightness = useCallback(
    (next: number) => {
      const value = clampBrightness(next);
      setDimState({ assetId, value });
      writeBrightness(localStorage, assetId, value);
    },
    [assetId],
  );
  const textJob = useRef<AbortController | null>(null);
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const docTextRef = useRef<DocumentText | null>(null);
  docTextRef.current = docText;

  // The PDF's text is read (once per viewer) only when it is needed: the PDF has highlights, or the writer selects something.
  const ensureText = useCallback(() => {
    if (textJob.current) return;
    const controller = new AbortController();
    textJob.current = controller;
    loadDocumentText(projectId, assetId, { signal: controller.signal, onProgress: (done, total) => !controller.signal.aborted && setReading({ done, total }) })
      .then((text) => {
        if (controller.signal.aborted) return;
        setDocText(text);
        setReading(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTextFailed(true);
      });
  }, [projectId, assetId]);
  useEffect(() => {
    setDocText(null);
    setSelectedId(null);
    setFind(null);
    setFindText("");
    setJumpMark(null);
    setReading(null);
    setTextFailed(false);
    return () => {
      textJob.current?.abort();
      textJob.current = null;
    };
  }, [projectId, assetId]);
  useEffect(() => {
    if (doc && highlights.length > 0) ensureText();
  }, [doc, highlights.length, ensureText]);

  /** The hits of the search that was run, once the text is read. */
  const hits = useMemo(() => (find && docText ? searchDocument(docText, find.query, { limit: MAX_HITS }) : null), [find?.query, docText]);
  const hit: CurrentHit | null = hits && find && hits.length > 0 ? hits[Math.min(find.index, hits.length - 1)] : null;
  const markedHit = hit ?? jumpMark;
  const hitMarksByPage = useMemo(() => {
    const byPage = new Map<number, DrawnMark[]>();
    if (!docText) return byPage;
    const add = (key: string, h: CurrentHit) => {
      const rects = docText.pages[h.page]?.rectsFor(h.variant, h.start, h.end) ?? [];
      if (rects.length > 0) byPage.set(h.page, [...(byPage.get(h.page) ?? []), { key, rects }]);
    };
    (hits ?? []).forEach((h, i) => add(`h${i}`, h));
    if (!hits && jumpMark) add("jump", jumpMark);
    return byPage;
  }, [docText, hits, jumpMark]);
  const currentHitKey = hit && find ? `h${Math.min(find.index, (hits?.length ?? 1) - 1)}` : !hits && jumpMark ? "jump" : null;
  let status = "";
  if (find && !hits) status = textFailed ? "The text of this PDF could not be read." : `Reading text ${reading?.done ?? 0} of ${reading?.total ?? count}`;
  else if (hits) status = hits.length === 0 ? "No matches" : `${Math.min(find?.index ?? 0, hits.length - 1) + 1} of ${hits.length}${hits.length >= MAX_HITS ? "+" : ""}`;

  /** Each stored highlight of a page, found again in that page's text and ready to draw. Nothing is written back. */
  const drawnByPage = useMemo(() => {
    const byPage = new Map<number, DrawnHighlight[]>();
    if (!docText) return byPage;
    for (const h of highlights) {
      const page = docText.pages[h.page];
      const at = page ? resolveHighlight(h, page) : null;
      if (!page || !at) continue;
      // The rectangles the writer's own selection made are exact; only a mark found somewhere else is placed by estimate.
      const rects = at.how === "offsets" && h.rects.length > 0 ? h.rects : page.rectsFor("joined", at.start, at.end);
      if (rects.length === 0) continue;
      byPage.set(h.page, [...(byPage.get(h.page) ?? []), { id: h.id, text: h.text, rects }]);
    }
    return byPage;
  }, [docText, highlights]);

  /** What is selected, if it is inside one page of this viewer and can be found in that page's text. */
  const readSelection = useCallback(() => {
    const root = regionRef.current;
    const selection = window.getSelection();
    const none = () => {
      setPicked((previous) => (previous === null ? previous : null));
      setGrabbed((previous) => (previous === null ? previous : null));
    };
    if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) return none();
    const range = selection.getRangeAt(0).cloneRange();
    const box = pageBoxOf(range.startContainer);
    // A triple click on the last line runs on to the start of what follows the pages (Research beside them), with none
    // of its words. A selection that holds words from there is no quote.
    if (box && !root.contains(range.endContainer)) {
      const past = range.cloneRange();
      past.setStartAfter(box);
      if (!past.toString().trim()) range.setEnd(box, box.childNodes.length);
    }
    const endBox = pageBoxOf(range.endContainer);
    if (!box || !endBox || !root.contains(box) || !root.contains(endBox)) return none();
    const selected = selection.toString();
    if (cleanPastedQuote(selected) === "") return none();
    const startIndex = Number(box.dataset.pageIndex);
    setGrabbed((previous) => (previous && previous.text === selected && previous.index === startIndex ? previous : { text: selected, index: startIndex }));
    ensureText();
    // A selection across two pages can be captured but not highlighted.
    if (box !== endBox) return setPicked((previous) => (previous === null ? previous : null));
    const unplaced = () => setPicked((previous) => (previous === null ? previous : null));
    const page = docTextRef.current?.pages[startIndex];
    if (!page) return unplaced();
    const bounds = box.getBoundingClientRect();
    let rects = selectionRects(range, bounds);
    const first = rects[0];
    const found = chooseOccurrence(page, selected, first ? { x: first[0], y: first[1] } : null);
    if (!found) return unplaced();
    if (rects.length === 0) rects = page.rectsFor(found.variant, found.start, found.end);
    setPicked({ page, occurrence: found, rects });
    setNotice("");
  }, [ensureText]);
  useEffect(() => {
    if (!doc) return;
    document.addEventListener("selectionchange", readSelection);
    readSelection();
    return () => document.removeEventListener("selectionchange", readSelection);
  }, [doc, docText, readSelection]);

  const highlightSelection = useCallback(() => {
    const fromHit = !picked && hit && docText?.pages[hit.page] ? { page: docText.pages[hit.page], occurrence: hit } : null;
    const source = picked ?? fromHit;
    if (!source || !onHighlightsChange) return;
    const { page, occurrence } = source;
    const rects = picked ? picked.rects : page.rectsFor(occurrence.variant, occurrence.start, occurrence.end);
    const [start, end] = occurrence.variant === "joined" ? [occurrence.start, occurrence.end] : page.convertRange(occurrence.variant, occurrence.start, occurrence.end, "joined");
    if (end <= start) return;
    const made = makeHighlight(page, holderId, assetId, start, end, rects);
    let capped = false;
    onHighlightsChange((all) => {
      // The same range highlighted again (Highlight pressed twice on one hit) stores nothing new.
      if (all.some((h) => h?.assetId === made.assetId && h.holderId === made.holderId && h.page === made.page && h.start === made.start && h.end === made.end)) return all;
      const next = addHighlight(withList(all), made);
      if (!next) {
        capped = true;
        return all;
      }
      return next.highlights ?? all;
    });
    setNotice(capped ? CAP_NOTICE : "");
    window.getSelection()?.removeAllRanges();
    setPicked(null);
  }, [picked, hit, docText, onHighlightsChange, holderId, assetId]);

  /** "Capture quote": the selected words (a real selection wins over a current search hit) and the printed label of the page they start on. */
  const captureQuote = useCallback(() => {
    if (!onCapture) return;
    if (grabbed) return onCapture({ text: cleanPastedQuote(grabbed.text), locator: labelFor(labels, grabbed.index) });
    const page = hit ? docText?.pages[hit.page] : null;
    if (!hit || !page) return;
    onCapture({ text: cleanPastedQuote(page.text(hit.variant).text.slice(hit.start, hit.end)), locator: labelFor(labels, hit.page) });
  }, [onCapture, grabbed, hit, docText, labels]);

  const removeById = useCallback(
    (id: string) => {
      onHighlightsChange?.((all) => removeHighlight(withList(all), id).highlights ?? all);
      setSelectedId((current) => (current === id ? null : current));
      regionRef.current?.focus();
    },
    [onHighlightsChange],
  );

  // A plain click (nothing selected) on a mark makes it the current one; a click anywhere else lets go.
  const pickHighlight = useCallback(
    (event: React.MouseEvent) => {
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed) return;
      const box = pageBoxOf(event.target as Node);
      if (!box) return setSelectedId(null);
      const at = box.getBoundingClientRect();
      const x = (event.clientX - at.left) / at.width;
      const y = (event.clientY - at.top) / at.height;
      const hit = (drawnByPage.get(Number(box.dataset.pageIndex)) ?? NO_DRAWN).find((h) => h.rects.some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]));
      setSelectedId(hit?.id ?? null);
    },
    [drawnByPage],
  );

  // A request to show a page (from a search result or Quote check): now if this viewer is open, or the waiting one on opening.
  useEffect(() => {
    if (!doc) return;
    const go = () => {
      const jump = takePdfJump(holderId);
      if (!jump) return;
      goToPage(jump.page);
      setFind(null);
      setJumpMark(jump.mark ? { page: jump.page, ...jump.mark } : null);
      if (jump.mark) ensureText();
    };
    go();
    return subscribePdfJump(holderId, go);
  }, [doc, holderId, goToPage, ensureText]);

  // Scroll to the current hit (or a jump mark) so it is a third of the way down the scroll area.
  useEffect(() => {
    const region = regionRef.current;
    const page = markedHit ? docText?.pages[markedHit.page] : null;
    const box = markedHit ? boxOf(markedHit.page) : null;
    if (!markedHit || !region || !page || !box) return;
    const first = page.rectsFor(markedHit.variant, markedHit.start, markedHit.end)[0];
    const at = box.getBoundingClientRect();
    region.scrollTop += at.top - region.getBoundingClientRect().top + (first ? first[1] * at.height : 0) - region.clientHeight / 3;
    measure();
  }, [markedHit, docText, measure]);

  /** Previous or Next: to the neighbouring hit of the search that was run, wrapping at the ends. */
  const stepFind = useCallback(
    (direction: 1 | -1) => {
      const n = hits?.length ?? 0;
      if (find && n > 0) setFind({ query: find.query, index: (find.index + direction + n) % n });
    },
    [find, hits],
  );
  /** Enter: a new phrase starts a search; the same phrase steps on (Shift+Enter steps back). */
  const submitFind = useCallback(
    (backwards: boolean) => {
      if (findText.trim() === "") return;
      if (find && find.query === findText) return stepFind(backwards ? -1 : 1);
      ensureText();
      setJumpMark(null);
      setFind({ query: findText, index: 0 });
    },
    [findText, find, stepFind, ensureText],
  );
  const clearFind = () => {
    setFind(null);
    setFindText("");
    setJumpMark(null);
    regionRef.current?.focus();
  };

  if (!doc || !base) return <div className="pdf-viewer"><p className="pdf-pane-loading">Loading PDF…</p></div>;
  return (
    <div
      className="pdf-viewer"
      data-pdf-worker-mode={pdfWorkerMode()}
      data-dimmed={brightness < 100 ? "true" : undefined}
      style={brightness < 100 ? ({ "--pdf-brightness": brightness / 100 } as React.CSSProperties) : undefined}
    >
      <PdfToolbar
        pageCount={count}
        labels={labels}
        nearest={nearestPage}
        percent={zoom.percent}
        onGoToPage={goToPage}
        onZoomBy={zoom.zoomBy}
        onFitWidth={zoom.fitWidth}
        brightness={{ value: brightness, onChange: changeBrightness }}
        canHighlight={picked !== null && !!onHighlightsChange}
        canRemove={selectedId !== null && highlights.some((h) => h.id === selectedId)}
        onCapture={onCapture ? captureQuote : undefined}
        canCapture={grabbed !== null}
        onHighlight={highlightSelection}
        onRemoveHighlight={() => selectedId && removeById(selectedId)}
        notice={notice}
        currentHit={hit}
        find={{
          query: findText,
          onQueryChange: setFindText,
          onSubmit: submitFind,
          onPrevious: () => stepFind(-1),
          onNext: () => stepFind(1),
          onEscape: clearFind,
          status,
          hasHits: (hits?.length ?? 0) > 0,
        }}
      />
      <div className="pdf-scroll" ref={regionRef} role="region" tabIndex={0} aria-label={`PDF: ${name}`} onClick={pickHighlight} onCopy={copyPlainText}>
        <div className="panel gap-4 pdf-pages" ref={listRef}>
          {Array.from({ length: count }, (_, index) => (
            <PdfPageView
              key={index}
              doc={doc}
              index={index}
              percent={zoom.percent}
              base={base}
              live={drawn.has(index)}
              register={register}
              highlights={drawnByPage.get(index) ?? NO_DRAWN}
              selectedId={selectedId}
              onSelectHighlight={setSelectedId}
              onRemoveHighlight={removeById}
              hitMarks={hitMarksByPage.get(index) ?? NO_MARKS}
              currentHitKey={currentHitKey}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
