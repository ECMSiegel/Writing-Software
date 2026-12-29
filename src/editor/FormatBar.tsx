import type { Editor } from "@tiptap/react";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { Mapping } from "@tiptap/pm/transform";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Ellipsis } from "lucide-react";
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";
import type { PageLayout } from "./formatting";
import type { ImageInserter } from "./media";
import { keepText, PanelButton, ToolbarTip } from "./ToolbarControls";
import { useRovingLists } from "../components/rovingList";
import { focusByKey } from "../components/focusByKey";
import {
  FONT_FACES,
  configuredAlwaysVisible,
  configuredOverflowOrder,
  configuredToolbarOrder,
  getToolbarGroup,
  type IconButtonSpec,
  type ToolbarContext,
  type ToolbarPanel,
} from "../toolbar/registry";
import { AltTextBox } from "../toolbar/AltTextBox";
import { hintForLabel, visibleLabel } from "../actions/registry";
import type { AppContext } from "../actions/context";
import { editsHeld } from "../app/saveGate";
import type { DocumentSettings } from "../research/types";
import type { Entry } from "../model";
import { sameFont } from "../fonts/names";
import { shownSize, type HeadingStyle } from "../page/headingLook";

type ToolbarGroup = string;

type GroupWidths = Partial<Record<ToolbarGroup, number>>;

export interface FormatBarProps extends Pick<ToolbarContext,
  "focusMode" | "onToggleFocusMode" | "proseCheck" | "onToggleProseCheck" | "proseIssues" | "dismissedIssues"
  | "setDismissedIssues" | "prosePending" | "proseUnavailable" | "prosePage" | "setProsePage"> {
  editor: Editor;
  editorRef: MutableRefObject<Editor | null>;
  actionCtx: AppContext;
  item: Entry;
  layout: PageLayout;
  /** The page's drawn scale against the zoom (1 outside Page view): the zoom control reads "Fit n%" under it. */
  fitScale: number;
  setLayout: (patch: Partial<PageLayout>) => void;
  documentSettings?: Partial<DocumentSettings>;
  onInsertImage?: (file: File) => Promise<Awaited<ReturnType<ImageInserter>> | null>;
  /** FormatBar sets this to the function that opens the alt-text popover for the selected picture. */
  editImageAltRef: MutableRefObject<(() => void) | null>;
  documentFontOptions: ToolbarContext["documentFontOptions"];
  defaultFont: string;
  defaultSize: number;
  headingStyle: HeadingStyle;
  defaultLine: number;
  panel: ToolbarPanel | null;
  setPanel: Dispatch<SetStateAction<ToolbarPanel | null>>;
  savedToolbarOrder: string[];
  hiddenToolbarGroups: string[];
  showToolbar: boolean;
  toolbarTarget?: HTMLElement | null;
  barRef: MutableRefObject<HTMLDivElement | null>;
  barEl: HTMLDivElement | null;
  setBar: (el: HTMLDivElement | null) => void;
  hidesBar: boolean;
  revealed: boolean;
  revealByKey: boolean;
  reveal: (byKey: boolean) => void;
  scheduleHide: () => void;
  hideNow: () => void;
}

export function FormatBar({
  editor,
  editorRef,
  actionCtx,
  item,
  layout,
  fitScale,
  setLayout,
  documentSettings,
  onInsertImage,
  editImageAltRef,
  documentFontOptions,
  defaultFont,
  defaultSize, headingStyle,
  defaultLine,
  focusMode,
  onToggleFocusMode,
  proseCheck,
  onToggleProseCheck,
  proseIssues,
  dismissedIssues,
  setDismissedIssues,
  prosePending,
  proseUnavailable,
  prosePage,
  setProsePage,
  panel,
  setPanel,
  savedToolbarOrder,
  hiddenToolbarGroups,
  showToolbar,
  toolbarTarget,
  barRef,
  barEl,
  setBar,
  hidesBar,
  revealed,
  revealByKey,
  reveal,
  scheduleHide,
  hideNow,
}: FormatBarProps) {
  // Preferences can change while this writer is open: calculate all three lists per render.
  const TOOLBAR_ORDER = configuredToolbarOrder(savedToolbarOrder, hiddenToolbarGroups);
  const OVERFLOW_ORDER = configuredOverflowOrder(savedToolbarOrder, hiddenToolbarGroups);
  const ALWAYS_VISIBLE = configuredAlwaysVisible(savedToolbarOrder, hiddenToolbarGroups);
  const groupEls = useRef<Partial<Record<ToolbarGroup, HTMLElement | null>>>(
    {},
  );
  const groupWidths = useRef<GroupWidths>({});
  const panelTriggers = useRef<
    Partial<Record<ToolbarPanel, HTMLButtonElement | null>>
  >({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const altInputRef = useRef<HTMLInputElement>(null);
  const imageButtonRef = useRef<HTMLButtonElement>(null);
  const altAnchorRef = useRef<HTMLSpanElement>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [altText, setAltText] = useState("");
  const [isInsertingImage, setIsInsertingImage] = useState(false);
  const [editingAlt, setEditingAlt] = useState(false);
  const [overflowCount, setOverflowCount] = useState(0);
  // KB-21 (owner decision 20): the bar is one Tab stop; Left, Right, Home and End move along it.
  const roving = useRovingLists(barRef, { lists: ".format-bar", rows: ".toolbar-group", line: true });
  // A focused control whose group folds into More would leave focus on the page: it goes to More formatting.
  const lastStop = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const gone = lastStop.current;
    if (!gone || gone.isConnected) return;
    lastStop.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    focusByKey(panelTriggers.current.more);
  });

  useEffect(() => {
    if (pendingFile || editingAlt) {
      altInputRef.current?.focus({ preventScroll: true });
    }
  }, [pendingFile, editingAlt]);

  // FX-21 (Decision 20): the picture the edit popover describes, pinned when it opens; Save writes there or nowhere.
  const altTarget = useRef<{ editor: Editor; pos: number; node: PMNode } | null>(null);
  // Set while the popover is shown inside More because Insert is folded there; closing More ends the edit.
  const altOpenedMore = useRef(false);
  const endAltEdit = () => {
    altTarget.current = null;
    setEditingAlt(false);
    if (altOpenedMore.current) {
      altOpenedMore.current = false;
      setPanel(null);
    }
  };
  useEffect(() => {
    if (!altOpenedMore.current || panel === "more") return;
    altOpenedMore.current = false;
    altTarget.current = null;
    setEditingAlt(false);
    setAltText("");
  }, [panel]);

  const handleFileChange = (files: File[]) => {
    const file = files[0];
    if (file && (file.type === "image/png" || file.type === "image/jpeg")) {
      setPendingFile(file);
      setAltText("");
    }
  };

  // The picked file being put in: a second Enter does not put it in again, and Cancel calls it off.
  const puttingIn = useRef<File | null>(null);
  const dropPendingFile = () => {
    setIsInsertingImage(false);
    setPendingFile(null);
    setAltText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleCancelImage = () => {
    endAltEdit();
    puttingIn.current = null;
    dropPendingFile();
    editorRef.current?.chain().focus().run();
  };

  const handleCommitImage = async () => {
    const editor = editorRef.current;
    if (editingAlt && editor) {
      // Checked again just before acting: the pinned picture must still be at its place, unchanged; else nothing is written.
      const target = altTarget.current;
      const node = target?.editor === editor && target.pos <= editor.state.doc.content.size ? editor.state.doc.nodeAt(target.pos) : null;
      if (target && node?.type.name === "image" && node.eq(target.node)) {
        const alt = altText.trim();
        // The alt change is its own undo step, never folded into the typing before it.
        editor.chain().focus().command(({ tr }) => {
          closeHistory(tr);
          tr.setNodeMarkup(target.pos, undefined, { ...node.attrs, alt });
          return true;
        }).run();
      }
      endAltEdit();
      setAltText("");
      return;
    }
    const file = pendingFile;
    if (!file || !editor || puttingIn.current === file) return;
    puttingIn.current = file;
    const customAlt = altText.trim();
    setIsInsertingImage(true);
    const { doc, selection } = editor.state;
    try {
      const res = await onInsertImage?.(file);
      if (puttingIn.current !== file || !res?.assetId) return;
      // Its section was closed meanwhile, or the project takes no change now: the picture has no place to go.
      if (editsHeld() || editor.isDestroyed || !editor.view.dom.isConnected) actionCtx.notify?.("The picture was not inserted.");
      else {
        // Words picked out while the file was being stored are not what the picture was to replace: they stay.
        const now = editor.state;
        if (now.doc !== doc || !now.selection.eq(selection)) editor.commands.setTextSelection(now.selection.to);
        // The writer may be in another section, the other pane or a box by now: the picture goes in here, the keyboard stays there.
        const at = document.activeElement;
        const free = !at || at === document.body || at === editor.view.dom || !!altInputRef.current?.closest(".popover")?.contains(at);
        const stays = editorRef.current !== editor || !free;
        const chain = stays ? editor.chain() : editor.chain().focus();
        let through: Mapping | undefined;
        chain.insertImage({
          assetId: res.assetId, alt: customAlt || res.alt,
          width: res.width, height: res.height,
        }).command(({ tr }) => {
          through = tr.mapping;
          return true;
        }).run();
        // Left selected behind the writer's back, alone or with what is round it, the picture would be written over when
        // they come back and type. A step of its own: in an empty section the line below the picture is there only now.
        if (stays && through) {
          const { tr } = editor.state;
          const [from, to] = [now.selection.from, now.selection.to].map((pos) => tr.doc.resolve(through!.map(pos, -1)));
          editor.view.dispatch(tr.setSelection(TextSelection.between(from, to)));
        }
      }
    } finally {
      if (puttingIn.current === file) dropPendingFile();
    }
  };

  // WS-2: the working column. While this pane's own bar is on screen (not portalled into a split), its full
  // width with every group is set on .workspace as --work-column-width; only the instance that set it removes it.
  const columnHost = useRef<HTMLElement | null>(null);
  const setColumn = (bar: HTMLElement | null, width: number | null) => {
    const host = bar?.closest<HTMLElement>(".workspace") ?? null;
    if (width === null || !host) {
      columnHost.current?.style.removeProperty("--work-column-width");
      columnHost.current = null;
      return;
    }
    const value = `${width}px`;
    // Written only when it changes: the band's padding must not feed back into another measure.
    if (host.style.getPropertyValue("--work-column-width") !== value) host.style.setProperty("--work-column-width", value);
    columnHost.current = host;
  };
  useLayoutEffect(() => {
    if (!showToolbar || toolbarTarget !== undefined) setColumn(null, null);
  }, [showToolbar, toolbarTarget]);
  useLayoutEffect(() => () => setColumn(null, null), []);

  const fitToolbar = () => {
    const bar = barRef.current;
    if (!bar) return;
    const widths = groupWidths.current;
    for (const id of Object.keys(groupEls.current) as ToolbarGroup[]) {
      const el = groupEls.current[id];
      if (el) widths[id] = el.offsetWidth;
    }
    const style = getComputedStyle(bar);
    // Groups are separated by the bar's gap, which is not part of their widths.
    const gap = parseFloat(style.columnGap) || 0;
    const sum = (ids: ToolbarGroup[]) =>
      ids.reduce((total, id) => total + (widths[id] ?? 0), 0);
    if (toolbarTarget === undefined) {
      // The content width with every group shown, as the loop below sums it at k = 0, plus 2 px (W6). offsetWidth
      // rounds each group, so the unrounded sum is taken when it is larger.
      const all = [...ALWAYS_VISIBLE, ...OVERFLOW_ORDER];
      const exact = all.reduce((total, id) => total + (groupEls.current[id]?.getBoundingClientRect().width ?? widths[id] ?? 0), 0);
      setColumn(bar, Math.ceil(Math.max(sum(all), exact) + gap * Math.max(0, all.length - 1)) + 2);
    }
    const available =
      bar.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    let count = OVERFLOW_ORDER.length;
    for (let k = 0; k <= OVERFLOW_ORDER.length; k++) {
      const visible = OVERFLOW_ORDER.slice(k);
      const children = ALWAYS_VISIBLE.length + visible.length + (k ? 1 : 0);
      const total =
        sum(ALWAYS_VISIBLE) +
        sum(visible) +
        (k ? (widths.more ?? 40) : 0) +
        gap * Math.max(0, children - 1);
      if (total <= available) {
        count = k;
        break;
      }
    }
    setOverflowCount(count);
  };
  const linkActive = editor.isActive("link");
  const tableActive = editor.isActive("table");
  useLayoutEffect(() => {
    fitToolbar();
    // Group widths only change when these inputs do; measuring on every
    // keystroke forces a full layout and slows typing.
  }, [
    editor,
    linkActive,
    tableActive,
    documentSettings?.font,
    layout.mode,
    overflowCount,
    showToolbar,
    savedToolbarOrder,
    hiddenToolbarGroups,
    toolbarTarget,
  ]);
  useEffect(() => {
    if (!barEl) return;
    const observer = new ResizeObserver(() => fitToolbar());
    observer.observe(barEl);
    // WS-2: the groups too, so a change of the interface font re-measures the band (the dock's hover grow is a
    // transform and resizes nothing).
    for (const el of Object.values(groupEls.current)) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [editor, barEl, savedToolbarOrder, hiddenToolbarGroups, overflowCount]);

  const hidden = OVERFLOW_ORDER.slice(0, overflowCount);
  const folded = (name: ToolbarPanel) => hidden.includes(name === "table" ? "insert" : name);
  editImageAltRef.current = () => {
    const ed = editorRef.current;
    const sel = ed?.state.selection;
    if (!ed || !(sel instanceof NodeSelection) || sel.node.type.name !== "image") return;
    altTarget.current = { editor: ed, pos: sel.from, node: sel.node };
    setAltText(String(sel.node.attrs.alt ?? ""));
    setEditingAlt(true);
    // With Insert folded into More, the popover can only show inside More's panel: open it there.
    if (hidden.includes("insert")) {
      altOpenedMore.current = true;
      setPanel("more");
    }
  };
  const closePanel = (name: ToolbarPanel) => {
    setPanel(name !== "more" && folded(name) ? "more" : null);
    panelTriggers.current[name]?.focus();
  };
  const paragraphAttrs = editor.getAttributes(
    editor.isActive("heading") ? "heading" : "paragraph",
  );
  const setParagraphFormat = (name: string, value: string) =>
    editor
      .chain()
      .updateAttributes("paragraph", { [name]: value })
      .updateAttributes("heading", { [name]: value })
      .run();
  const paragraphValue = editor.isActive("heading", { level: 1 })
    ? "1"
    : editor.isActive("heading", { level: 2 })
      ? "2"
      : "0";
  const rawFontValue: string =
    editor.getAttributes("textFormat").fontFamily ?? defaultFont;
  const fontCandidates = [
    ...FONT_FACES,
    ...documentFontOptions.map((option) => option.value),
  ];
  const fontValue =
    fontCandidates.find((candidate) => sameFont(candidate, rawFontValue)) ??
    rawFontValue;
  const size = shownSize(editor, headingStyle, defaultSize);
  const setSize = (n: number) =>
    editor
      .chain()
      .setMark("textFormat", { fontSize: `${Math.min(96, Math.max(8, n))}pt` })
      .run();
  const line = Number(paragraphAttrs.lineHeight ?? defaultLine);
  // Inside the More menu every control is a menu row: it takes part in the
  // sliding highlight and shows its shortcut. Elsewhere only the label span
  // (hidden unless the bar is wide enough) is added.
  const popoverItem = (inMore: boolean) =>
    inMore ? { "data-popover-item": "" } : {};
  const toolbarLabel = (label: string, inMore: boolean) => (
    <>
      <span className="toolbar-label" aria-hidden="true">
        {visibleLabel(label)}
      </span>
      {inMore && hintForLabel(label) && (
        <span className="popover-shortcut row-trail" aria-hidden="true">
          {hintForLabel(label)}
        </span>
      )}
    </>
  );
  const iconButton = (t: IconButtonSpec, inMore: boolean) => (
    <ToolbarTip key={t.label} label={t.label} hint={t.hint} inMore={inMore}>
      <button
        type="button"
        className={inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar"}
        {...popoverItem(inMore)}
        aria-label={t.label}
        aria-pressed={t.active}
        disabled={t.disabled}
        data-toolbar-button={t.id}
        onClick={(e) => {
          t.run();
          if (inMore && !t.stays) setPanel(null);
          // Tiptap's focus() defers view.focus() one frame; for a pointer click
          // focus now so a key typed right after does not land on this button.
          // Keyboard activation (detail 0) keeps its old behaviour.
          if (e.detail > 0) editor.view.focus();
        }}
      >
        <t.icon size={16} aria-hidden="true" />
        {toolbarLabel(t.label, inMore)}
      </button>
    </ToolbarTip>
  );
  const groupBody = (id: ToolbarGroup, inMore = false): ReactNode => {
    const mp = popoverItem(inMore);
    const lab = (label: string) => toolbarLabel(label, inMore);
    // On the bar an icon button is a 28 x 32 slot; in More it is a labelled row.
    const ic = inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar";
    const def = getToolbarGroup(id);
    if (def) {
      const t: ToolbarContext = {
        editor,
        ctx: actionCtx,
        inMore,
        icon: (button) => iconButton(button, inMore),
        panel: (panelId, label, Icon, body) => (
          <PanelButton
            inMore={inMore}
            label={label}
            dialogLabel={label}
            icon={Icon}
            open={panel === panelId}
            onToggle={() => setPanel(panel === panelId ? null : panelId)}
            onEscape={() => closePanel(panelId)}
            buttonRef={(el) => {
              panelTriggers.current[panelId] = el;
            }}
          >
            {body}
          </PanelButton>
        ),
        mp,
        ic,
        lab,
        setPanel,
        item,
        layout,
        fitScale,
        setLayout,
        documentSettings,
        paragraphValue,
        paragraphAttrs,
        setParagraphFormat,
        fontValue,
        documentFontOptions,
        size,
        setSize,
        line,
        tableActive,
        fileInputRef,
        imageButtonRef,
        altInputRef,
        pendingFile,
        editingAlt,
        altText,
        setAltText,
        isInsertingImage,
        handleFileChange,
        handleCancelImage,
        handleCommitImage,
        focusMode,
        onToggleFocusMode,
        proseCheck,
        onToggleProseCheck,
        proseIssues,
        dismissedIssues,
        setDismissedIssues,
        prosePending,
        proseUnavailable,
        prosePage,
        setProsePage,
      };
      // With Insert switched off, the box for a picture's alt text stands under Undo and Redo, which are always on the bar.
      if (id === "history" && !TOOLBAR_ORDER.includes("insert"))
        return <span ref={altAnchorRef} className="toolbar-anchor">{def.render(t)}<AltTextBox t={t} anchor={altAnchorRef} /></span>;
      return def.render(t);
    }
    switch (id) {
      case "more":
        return (
          <PanelButton
            inMore={inMore}
            label="More formatting"
            dialogLabel="More formatting"
            icon={Ellipsis}
            align="end"
            isMore
            open={panel === "more" || (panel !== null && folded(panel))}
            onToggle={() => setPanel(panel === "more" ? null : "more")}
            onEscape={() => closePanel("more")}
            buttonRef={(el) => { panelTriggers.current.more = el; }}
          >
            <div
              onClickCapture={(event) => {
                if (!(event.target instanceof Element)) return;
                const target = event.target;
                const morePopover = target.closest(".toolbar-popover.is-more");
                const panelAnchor = target.closest("[data-toolbar-panel]");
                if (panelAnchor && morePopover && panelAnchor !== morePopover.parentElement) return;
                // React flushes a capture-phase update before the bubble phase, and with Reduce Motion the
                // popover then unmounts at once, so the item's own onClick would never run: close after the click.
                if (target.closest("[data-popover-item]")) window.setTimeout(() => setPanel((p) => (p === "more" ? null : p)), 0);
              }}
            >
              {TOOLBAR_ORDER.filter((id) => hidden.includes(id)).map((group) =>
                renderGroup(group, true),
              )}
            </div>
          </PanelButton>
        );
    }
  };
  const renderGroup = (id: ToolbarGroup, inMore = false, body = groupBody(id, inMore), edge = "") => (
    <span
      key={id}
      className={"toolbar-group cluster gap-0" + edge + (inMore ? " in-more" : "")}
      ref={
        inMore
          ? undefined
          : (el) => {
              groupEls.current[id] = el;
            }
      }
    >
      {!inMore && !getToolbarGroup(id)?.fixed && !getToolbarGroup(id)?.end && (
        <span className="bar-divider" aria-hidden="true" />
      )}
      {body}
    </span>
  );
  const shown = TOOLBAR_ORDER.filter((id) => (id === "more" ? hidden.length > 0 : !hidden.includes(id)));
  const bodies = shown.map((id) => [id, groupBody(id)] as const);
  // The first end group takes the free space; an end group that draws the last button stands on the edge.
  const firstEnd = shown.find((id) => getToolbarGroup(id)?.end);
  const lastDrawn = bodies.reduce((last, [id, body]) => (body ? id : last), "");
  const bar = showToolbar ? (
    <div
      className="format-bar bar bar-main gap-0 work-column"
      role="toolbar"
      aria-label="Formatting"
      ref={setBar}
      {...keepText}
      data-focus-hidden={hidesBar ? "" : undefined}
      data-toolbar-revealed={hidesBar && revealed ? "" : undefined}
      data-reveal={hidesBar && revealed && revealByKey ? "key" : undefined}
      onFocus={(event) => {
        if (hidesBar) reveal(true);
        roving.onFocus(event);
        const target = event.target as HTMLElement;
        if (!target.closest(".popover")) lastStop.current = target;
      }}
      onBlur={(event) => {
        // Focus left the bar (from a bar control or from a panel drawn inside it): a later fold moves nothing.
        // A control removed by the fold itself is no longer connected, and stays remembered for the fold effect.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null) && (event.target as HTMLElement).isConnected)
          lastStop.current = null;
        if (
          hidesBar &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          scheduleHide();
      }}
      onKeyDown={(event) => {
        if (hidesBar && event.key === "Escape" && !panel) {
          event.preventDefault();
          hideNow();
          editor.chain().focus().run();
        }
        roving.onKeyDown(event);
      }}
    >
      {bodies.map(([id, body]) =>
        renderGroup(id, false, body, (id === firstEnd ? " is-end" : "") + (id === lastDrawn && getToolbarGroup(id)?.end ? " flush-end" : "")),
      )}
    </div>
  ) : null;
  return toolbarTarget === undefined
    ? bar
    : toolbarTarget && bar
      ? createPortal(bar, toolbarTarget)
      : null;
}
