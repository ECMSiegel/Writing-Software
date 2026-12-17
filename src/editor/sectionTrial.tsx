// SC-21's trial harness (diagnostic only, sc-trial-harness): real section bodies (W0-S's body hooks, plugins and
// paper) in one scroller, each editor with a single owner from its creation, attached with Editor.mount and
// detached with Editor.unmount, parked in SC-1's keeper while out of the live window. Reached only from a
// VITE_SC_TRIAL=1 build when the page set window.__SC_TRIAL__ (src/main.tsx); an ordinary build has no copy.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import { createRoot } from "react-dom/client";
import type { Editor, JSONContent } from "@tiptap/react";
import "./editor.css";
import type { AppContext } from "../actions/context";
import type { Entry } from "../model";
import { useInterfaceFont } from "../fonts/registry";
import { editorSettings } from "../research/documentSettingsDefaults";
import { documentFontStack } from "./documentFont";
import { defaultPageLayout, paperGeometry, type PageLayout } from "./formatting";
import { useBodyPaper, useBodyPorts, type SectionBodyProps } from "./SectionBody";
import { createSectionEditor, type SectionPorts } from "./useSectionEditor";
import { holdOnMount } from "./mountRepair";
import { createSectionHistoryKeeper } from "./sectionHistory";
import { liveSections } from "./sectionWindow";
import { undoDepth } from "@tiptap/pm/history";
import { anchorCorrection, pickAnchor, type ScrollAnchor } from "./scrollAnchor";

export type SectionTrialInput = {
  sections: { id: string; content: JSONContent }[];
  cap: number;
  layout: "pages" | "continuous";
  /** "local": each body re-renders only itself on its transactions (SD14's comparison); default shared. */
  tick?: "shared" | "local";
  /** A fixture override of the window: exactly these ids live (plus protected bodies). */
  force?: string[];
  /**
   * SC-21b's diagnosis. Default: a scroll event that the harness's own correction caused keeps the anchor (SC-2 picks
   * the anchor before a swap, not after its own correction). "sc21": SC-21's fault, a new anchor on every scroll
   * event. "no-live": no correction in the live-set layout effect.
   */
  anchorMode?: "sc21" | "no-live";
};

type MountTime = { id: string; n: number; requestToReady: number; mountToReady: number; readyToFrame?: number; readyToSecondFrame?: number };
type Trial = {
  edits: Record<string, number>;
  log: string[];
  times: { firstReady?: number; allReady?: number };
  mounts: MountTime[];
  maxLive: number;
  live: () => string[];
  parked: () => number;
  force: (ids: string[] | null) => void;
  replace: (id: string, content: JSONContent) => void;
  info: (id: string) => {
    instance: string; schema: number; mount: number; attached: boolean; text: string; selection: [number, number]; end: number; json: string;
  } | null;
  /** (c), (h): evict `id` (live = `away`); once its body has unmounted, return it (live = `back`) in a microtask or after `delay` ms. */
  bounce: (id: string, away: string[], back: string[], delay: number) => void;
  /** (e): moves the first image of `id` to the end of its last paragraph in one transaction, as a drop does. */
  moveImage: (id: string) => boolean;
  /** Unmounts the harness and destroys every editor once (logged `destroy:<id>`). */
  dispose: () => void;
  probe: () => { id: string; top: number } | null;
  typeInto: (id: string, count: number) => boolean;
  /** SC-21b (2): one paste of `words` words at the end of `id`, one undo step. */
  pasteInto: (id: string, words: number) => boolean;
  /** SC-21b (2): undo steps the section's editor holds now (-1 when it has no editor). */
  undoDepth: (id: string) => number;
  /** SC-21b: every scroll event and correction, in order (kept to the last 400). */
  scrollLog: string[];
};

/** One section's editor and the body it reads now (`port.get`), kept by its single owner. */
type Owned = { id: string; editor: Editor; port: { get: () => SectionPorts }; mountNo: number; requestedAt: number };

const noop = () => {};
/** Searched for in ordinary builds by tests/sc-production-entry.spec.ts: it must not be there. */
const MARKER = "sc-trial-harness";
const KEY = (id: string) => ({ projectId: "trial", entryId: id, epoch: 0 });

export function mountSectionTrial(root: HTMLElement, input: SectionTrialInput): void {
  root.dataset.scTrial = MARKER;
  const keeper = createSectionHistoryKeeper();
  const contents = new Map(input.sections.map((s) => [s.id, s.content]));
  const titles = new Map(input.sections.map((s, i) => [s.id, `Section ${i + 1}`]));
  const records = new Map<string, Owned>();
  const mountCounts = new Map<string, number>();
  const schemaIds = new WeakMap<object, number>();
  let schemaCount = 0;
  const owners = new WeakMap<Editor, Owned>();
  let liveNow: string[] = [];
  const controls: { force: (ids: string[] | null) => void } = { force: noop };
  const onUnmount = new Map<string, () => void>();
  const trial: Trial = {
    edits: {},
    log: [],
    scrollLog: [],
    times: {},
    mounts: [],
    maxLive: 0,
    live: () => [...liveNow],
    parked: () => keeper.size,
    force: (ids) => controls.force(ids),
    replace: (id, content) => {
      contents.set(id, content);
      trial.log.push(`replace:${id}`);
    },
    info: (id) => {
      const owned = records.get(id);
      if (!owned) return null;
      if (!schemaIds.has(owned.editor.schema)) schemaIds.set(owned.editor.schema, ++schemaCount);
      return {
        instance: owned.editor.instanceId,
        schema: schemaIds.get(owned.editor.schema)!,
        mount: owned.mountNo,
        attached: !owned.editor.isDestroyed,
        text: owned.editor.state.doc.textContent,
        selection: [owned.editor.state.selection.from, owned.editor.state.selection.to],
        end: owned.editor.state.doc.content.size - 1,
        json: JSON.stringify(owned.editor.getJSON()),
      };
    },
    probe: () => null,
    bounce: (id, away, back, delay) => {
      if (!liveNow.includes(id)) throw new Error(`bounce: ${id} is not live`);
      onUnmount.set(id, () => {
        if (delay === 0) queueMicrotask(() => controls.force(back));
        else setTimeout(() => controls.force(back), delay);
      });
      controls.force(away);
    },
    moveImage: (id) => {
      const owned = records.get(id);
      if (!owned || owned.editor.isDestroyed) return false;
      const { state } = owned.editor;
      let from = -1;
      state.doc.descendants((node, pos) => {
        if (from < 0 && node.type.name === "image") from = pos;
        return from < 0;
      });
      if (from < 0) return false;
      const node = state.doc.nodeAt(from)!;
      const tr = state.tr.delete(from, from + node.nodeSize);
      const to = tr.doc.content.size;
      tr.insert(to, node).setMeta("uiEvent", "drop");
      owned.editor.view.dispatch(tr);
      return true;
    },
    dispose: () => {
      reactRoot.unmount();
      keeper.forgetAll();
      for (const owned of records.values()) owned.editor.destroy();
      records.clear();
    },
    // Load measure only: types `count` characters one transaction at a time at the end of an attached body.
    typeInto: (id, count) => {
      const owned = records.get(id);
      if (!owned || owned.editor.isDestroyed) return false;
      for (let i = 0; i < count; i++) {
        const end = owned.editor.state.doc.content.size - 1;
        owned.editor.view.dispatch(owned.editor.state.tr.insertText("x", end).setTime(Date.now() + i * 1000));
      }
      return true;
    },
    pasteInto: (id, words) => {
      const owned = records.get(id);
      if (!owned || owned.editor.isDestroyed) return false;
      const text = Array.from({ length: words }, (_, i) => `word${i % 101}`).join(" ");
      const end = owned.editor.state.doc.content.size - 1;
      owned.editor.view.dispatch(owned.editor.state.tr.insertText(` ${text}`, end).setMeta("uiEvent", "paste"));
      return true;
    },
    undoDepth: (id) => {
      const owned = records.get(id);
      return owned ? undoDepth(owned.editor.state) : -1;
    },
  };
  (window as unknown as { __scTrial: Trial }).__scTrial = trial;

  const countEdit = (id: string, who: string, content: JSONContent) => {
    trial.edits[id] = (trial.edits[id] ?? 0) + 1;
    contents.set(id, content);
    trial.log.push(`edit:${id}:${who}`);
  };
  // While parked an editor reads no body: its edits are counted and kept, nothing re-renders.
  const parkedPorts = (id: string, last: SectionPorts): SectionPorts => ({
    ...last,
    onEdit: (content) => countEdit(id, "parked", content),
    onSelectionChange: undefined,
    setTick: noop,
    setTableMenuAt: noop,
    setProseIssues: noop,
    setProsePage: noop,
    setProsePending: noop,
    setProseUnavailable: noop,
  });

  // Called outside render when an id joins the live set: its parked editor if the keeper still holds one for
  // the current content, else a new one. The previous holder parked it in its layout cleanup.
  const prepare = (id: string) => {
    const existing = records.get(id);
    if (existing) return;
    // The request starts here: the keeper's compare or the new editor's parse count toward the mount.
    const requestedAt = performance.now();
    const n = (mountCounts.get(id) ?? 0) + 1;
    mountCounts.set(id, n);
    const content = contents.get(id)!;
    const resumed = keeper.resume(KEY(id), content);
    trial.log.push(`${resumed ? "resume" : "create"}:${id}:${n}`);
    let owned: Owned;
    if (resumed) {
      owned = owners.get(resumed)!;
    } else {
      const port = { get: (() => { throw new Error("no body yet"); }) as () => SectionPorts };
      const editor = createSectionEditor(content, `Writing editor, ${titles.get(id)}`, () => port.get());
      holdOnMount(editor); // SC-22: the section's repairs on load stay in the editor until its first edit
      owned = { id, editor, port, mountNo: n, requestedAt: 0 };
      owners.set(editor, owned);
      editor.on("create", () => trial.log.push(`created:${id}:${owned.mountNo}`));
      // B1's record: every update, whether its own transaction or an appended one changed the document.
      editor.on("update", ({ transaction, appendedTransactions }) =>
        trial.log.push(`update:${id}:${owned.mountNo}:root=${transaction.docChanged ? 1 : 0}:appended=${appendedTransactions.filter((t) => t.docChanged).length}`));
      editor.on("destroy", () => trial.log.push(`destroy:${id}:${editor.instanceId}`));
    }
    owned.mountNo = n;
    owned.requestedAt = requestedAt;
    performance.mark(`sc-req:${id}:${n}`);
    records.set(id, owned);
  };

  function OwnedBody({ owned, base, sharedTick, local }: {
    owned: Owned;
    base: Omit<SectionBodyProps, "item" | "editorLabel" | "onEdit" | "setTick" | "onEditor" | "paperRef" | "onEditorReady">;
    sharedTick: Dispatch<SetStateAction<number>>;
    local: boolean;
  }) {
    const { id, mountNo: n } = owned;
    const [, setLocalTick] = useState(0);
    const paperRef = useRef<HTMLDivElement>(null);
    const mountStart = useRef(0);
    const shown = useRef(false);
    const registered = useRef(false);
    const item = useMemo<Entry>(() => ({
      id, kind: "section", title: titles.get(id)!, content: contents.get(id)!, text: "", updatedAt: "", origin: null,
    }), [id]);
    // Stable for this mount, as the shell's setters are: the body's hand-up effects depend on them.
    const hands = useMemo(() => ({
      onEdit: (content: JSONContent) => countEdit(id, String(n), content),
      onEditor: (editor: Editor | null) => {
        // Only real hand-ups: the first layout pass (no editor yet) reports nothing.
        if (!editor && !shown.current) return;
        shown.current = !!editor;
        trial.log.push(`${editor ? "ready" : "null"}:${id}:${n}`);
        if (!editor) return;
        const now = performance.now();
        trial.times.firstReady ??= now;
        if (trial.times.allReady === undefined && liveNow.every((each) => trial.log.includes(`ready:${each}:1`))) trial.times.allReady = now;
        performance.mark(`sc-ready:${id}:${n}`);
        const time: MountTime = { id, n, requestToReady: now - owned.requestedAt, mountToReady: now - mountStart.current };
        trial.mounts.push(time);
        // The first frame runs the body's pagination callback; the second starts after that frame's work.
        requestAnimationFrame(() => {
          time.readyToFrame = performance.now() - now;
          requestAnimationFrame(() => { time.readyToSecondFrame = performance.now() - now; });
        });
      },
      onEditorReady: (editor: Editor | null) => {
        if (!editor && !registered.current) return;
        registered.current = !!editor;
        trial.log.push(`${editor ? "reg" : "unreg"}:${id}:${n}`);
      },
    }), [id, n]);
    const props: SectionBodyProps = {
      ...base,
      ...hands,
      item,
      editorLabel: `Writing editor, ${titles.get(id)}`,
      paperRef,
      setTick: local ? setLocalTick : sharedTick,
    };
    const ports = useBodyPorts(props);
    const portsRef = useRef(ports);
    portsRef.current = ports;
    const [editor, setEditor] = useState<Editor | null>(null);
    useLayoutEffect(() => {
      const mine = () => portsRef.current;
      owned.port.get = mine;
      mountStart.current = performance.now();
      owned.editor.mount(document.createElement("div"));
      trial.log.push(`mount:${id}:${n}`);
      setEditor(owned.editor);
      return () => {
        owned.editor.unmount();
        const parked = parkedPorts(id, portsRef.current);
        if (owned.port.get === mine) owned.port.get = () => parked;
        trial.log.push(`unmount:${id}:${n}`);
        if (records.get(id) === owned) records.delete(id);
        keeper.park(KEY(id), owned.editor);
        const then = onUnmount.get(id);
        onUnmount.delete(id);
        then?.();
      };
    }, [owned]);
    return useBodyPaper(props, editor);
  }

  function TrialShell() {
    const ids = useMemo(() => input.sections.map((s) => s.id), []);
    const [, setTick] = useState(0);
    const layout: PageLayout = { ...defaultPageLayout, mode: input.layout };
    const geometry = paperGeometry(layout);
    const scrollRef = useRef<HTMLDivElement>(null);
    const slots = useRef(new Map<string, HTMLDivElement>());
    const heights = useRef(new Map<string, number>());
    const estimate = input.layout === "pages" ? geometry.height + geometry.gap : 400;
    const activeRef = useRef<string | null>(null);
    const forced = useRef<string[] | null>(input.force ?? null);
    const anchor = useRef<ScrollAnchor | null>(null);
    const frame = useRef(0);
    const [live, setLive] = useState<string[]>(() => {
      const viewHeight = window.innerHeight;
      const first = forced.current ?? liveSections({
        ids, tops: ids.map((_, i) => i * estimate), heights: ids.map(() => estimate),
        viewTop: 0, viewHeight, caretId: null, cap: input.cap,
      });
      first.forEach(prepare);
      return first;
    });
    liveNow = live;
    trial.maxLive = Math.max(trial.maxLive, live.length);

    const slotTops = () => {
      const scroller = scrollRef.current!;
      const base = scroller.getBoundingClientRect().top - scroller.scrollTop;
      return ids.map((id) => {
        const rect = slots.current.get(id)!.getBoundingClientRect();
        return { id, top: rect.top - base, bottom: rect.bottom - base };
      });
    };
    const ownScrollTop = useRef<number | null>(null);
    const note = (line: string) => {
      trial.scrollLog.push(line);
      if (trial.scrollLog.length > 400) trial.scrollLog.shift();
    };
    const correct = (why: string) => {
      const scroller = scrollRef.current;
      const a = anchor.current;
      if (!scroller || !a) return;
      const el = slots.current.get(a.id);
      if (!el) return;
      const newTop = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      const delta = anchorCorrection(a, newTop, scroller.scrollTop);
      if (Math.abs(delta) > 0.5) {
        const from = scroller.scrollTop;
        scroller.scrollTop += delta;
        ownScrollTop.current = scroller.scrollTop;
        note(`correct:${why}:${a.id}:${Math.round(a.offset)}:${Math.round(from)}->${Math.round(scroller.scrollTop)}`);
      }
    };
    const recompute = () => {
      const scroller = scrollRef.current;
      if (!scroller) return;
      const keep = new Set<string>();
      for (const owned of records.values()) {
        if (owned.editor.isDestroyed) continue;
        const view = owned.editor.view;
        if (view.composing) { keep.add(owned.id); trial.log.push(`protect:${owned.id}:composing`); }
        if (view.dragging) { keep.add(owned.id); trial.log.push(`protect:${owned.id}:dragging`); }
      }
      const caret = activeRef.current;
      let next: string[];
      if (forced.current) {
        const want = new Set([...forced.current, ...keep, ...(caret ? [caret] : [])]);
        next = ids.filter((id) => want.has(id));
      } else {
        const rects = slotTops();
        next = liveSections({
          ids, tops: rects.map((r) => r.top), heights: rects.map((r) => r.bottom - r.top),
          viewTop: scroller.scrollTop, viewHeight: scroller.clientHeight, caretId: caret, keep, cap: input.cap,
        });
      }
      if (caret && !next.includes(caret)) trial.log.push(`dropped-caret:${caret}`);
      for (const id of keep) if (!next.includes(id)) trial.log.push(`dropped-protected:${id}`);
      if (next.length === liveNow.length && next.every((id, i) => id === liveNow[i])) return;
      next.filter((id) => !liveNow.includes(id)).forEach(prepare);
      setLive(next);
    };
    const schedule = () => {
      if (frame.current) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        recompute();
      });
    };
    controls.force = (list) => {
      forced.current = list;
      recompute();
    };
    trial.probe = () => {
      const scroller = scrollRef.current;
      if (!scroller) return null;
      const picked = pickAnchor(slotTops(), scroller.scrollTop);
      return picked && { id: picked.id, top: picked.offset };
    };
    // After every change of the live set, before paint: put the anchor back (SC-2's case b).
    useLayoutEffect(() => {
      if (input.anchorMode !== "no-live") correct("live");
    }, [live]);
    // Heights settle a frame after a body mounts (pagination): keep the last height, put the anchor back.
    useLayoutEffect(() => {
      const observer = new ResizeObserver((items) => {
        for (const item of items) {
          const id = (item.target as HTMLElement).dataset.entry!;
          if (liveNow.includes(id)) heights.current.set(id, (item.target as HTMLElement).offsetHeight);
        }
        correct("resize");
        schedule();
      });
      for (const el of slots.current.values()) observer.observe(el);
      return () => observer.disconnect();
    }, []);
    const interfaceFont = useInterfaceFont();
    const look = editorSettings(undefined);
    const pageVars = {
      "--paper-zoom": 1,
      "--document-font": documentFontStack(look.font, interfaceFont, undefined),
      "--document-size": `${look.fontSize}pt`,
      "--document-line": look.lineSpacing,
      "--document-indent": look.firstLineIndent ? "0.5in" : "0",
      "--page-width": `${geometry.width}px`,
      "--page-height": `${geometry.height}px`,
      "--page-margin": `${geometry.margin}px`,
      "--page-margin-top": `${geometry.margins.top}px`,
      "--page-margin-right": `${geometry.margins.right}px`,
      "--page-margin-bottom": `${geometry.margins.bottom}px`,
      "--page-margin-left": `${geometry.margins.left}px`,
      "--page-top-gap": `${geometry.topGap}px`,
      "--content-width": `${geometry.contentWidth}px`,
      "--content-height": `${geometry.contentHeight}px`,
      "--page-gap": `${geometry.gap}px`,
      "--page-scale": 1,
    } as CSSProperties;
    const actionCtxRef = useRef({} as AppContext);
    const writerRootRef = useRef<HTMLDivElement>(null);
    const dismissed = useMemo(() => new Set<string>(), []);
    const base = {
      layout, geometry, paperStyle: { ...pageVars, zoom: 1 } as CSSProperties, fitScale: 1,
      focusMode: false, proseCheck: false, shortcuts: {}, actionCtxRef, writerRootRef,
      setTableMenuAt: noop as Dispatch<SetStateAction<{ x: number; y: number } | null>>,
      prose: { dismissed, setIssues: noop, setPending: noop, setUnavailable: noop, setPage: noop },
      ruler: {
        shown: false, sideShown: false, shownTopGap: geometry.topGap, startRulerDrag: noop, updateRulerDrag: noop,
        finishRulerDrag: noop, cancelRulerDrag: noop, adjustMarginWithSideKey: noop, adjustTopGapWithKey: noop,
      },
      onSheets: noop, onOverlongFootnote: noop,
    } as Omit<SectionBodyProps, "item" | "editorLabel" | "onEdit" | "setTick" | "onEditor" | "paperRef" | "onEditorReady">;
    const liveSet = new Set(live);
    return (
      <div className="writer" ref={writerRootRef} style={{ height: "100vh" }}>
        <div
          className="writer-scroll"
          ref={scrollRef}
          style={{ ...pageVars, overflowAnchor: "none" }}
          onScroll={() => {
            const scroller = scrollRef.current!;
            const own = ownScrollTop.current !== null && Math.abs(scroller.scrollTop - ownScrollTop.current) < 1;
            ownScrollTop.current = null;
            if (!own || input.anchorMode === "sc21") anchor.current = pickAnchor(slotTops(), scroller.scrollTop);
            note(`scroll:${Math.round(scroller.scrollTop)}:${own ? "own" : "user"}:${anchor.current?.id}:${Math.round(anchor.current?.offset ?? 0)}`);
            schedule();
          }}
        >
          <div
            className={`editor-viewport ${input.layout === "pages" ? "is-paged" : "is-continuous"}`}
            onFocusCapture={(event) => {
              const slot = (event.target as HTMLElement).closest<HTMLElement>(".section-slot");
              if (!slot || slot.dataset.entry === activeRef.current) return;
              activeRef.current = slot.dataset.entry!;
              trial.log.push(`caret:${activeRef.current}`);
              schedule();
            }}
            onMouseUp={schedule}
            onCompositionEnd={schedule}
            onDragEnd={schedule}
          >
            <div className="section-scroll stack gap-6">
              {ids.map((id) => {
                const owned = liveSet.has(id) ? records.get(id) : undefined;
                return (
                  <div
                    key={id}
                    className="section-slot"
                    data-entry={id}
                    ref={(el) => { if (el) slots.current.set(id, el); }}
                  >
                    {owned ? (
                      <OwnedBody key={`${id}:${owned.mountNo}`} owned={owned} base={base} sharedTick={setTick} local={input.tick === "local"} />
                    ) : (
                      <div className="section-placeholder" style={{ height: heights.current.get(id) ?? estimate }} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const reactRoot = createRoot(root);
  reactRoot.render(<TrialShell />);
}
