import type { Editor } from "@tiptap/react";
import { Ellipsis, type LucideIcon } from "lucide-react";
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
import type { ProseIssue } from "./proseCheck";
import { PanelButton } from "./ToolbarControls";
import {
  FONT_FACES,
  configuredAlwaysVisible,
  configuredOverflowOrder,
  configuredToolbarOrder,
  getToolbarGroup,
  type ToolbarContext,
  type ToolbarPanel,
} from "../toolbar/registry";
import { hintForLabel, visibleLabel } from "../actions/registry";
import type { AppContext } from "../actions/context";
import type { DocumentSettings } from "../research/types";
import type { Entry } from "../model";
import { sameFont } from "../fonts/names";

type ToolbarGroup = string;

type GroupWidths = Partial<Record<ToolbarGroup, number>>;

export interface FormatBarProps {
  editor: Editor;
  editorRef: MutableRefObject<Editor | null>;
  actionCtx: AppContext;
  item: Entry;
  layout: PageLayout;
  setLayout: (patch: Partial<PageLayout>) => void;
  documentSettings?: Partial<DocumentSettings>;
  onDocumentSettingsChange?: (patch: Partial<DocumentSettings>) => void;
  onInsertImage?: (file: File) => Promise<{
    assetId: string;
    alt: string;
    width?: number | null;
    height?: number | null;
  } | null>;
  documentFontOptions: ToolbarContext["documentFontOptions"];
  defaultFont: string;
  defaultSize: number;
  defaultLine: number;
  focusMode: boolean;
  onToggleFocusMode?: () => void;
  proseCheck: boolean;
  onToggleProseCheck?: () => void;
  proseIssues: ProseIssue[];
  dismissedIssues: Set<string>;
  setDismissedIssues: Dispatch<SetStateAction<Set<string>>>;
  prosePending: boolean;
  proseUnavailable: boolean;
  prosePage: number;
  setProsePage: Dispatch<SetStateAction<number>>;
  rulerShown: boolean;
  sideRulerShown: boolean;
  toggleRuler: (which: "top" | "side") => void;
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
  setLayout,
  documentSettings,
  onDocumentSettingsChange,
  onInsertImage,
  documentFontOptions,
  defaultFont,
  defaultSize,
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
  rulerShown,
  sideRulerShown,
  toggleRuler,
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
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [altText, setAltText] = useState("");
  const [isInsertingImage, setIsInsertingImage] = useState(false);
  const [overflowCount, setOverflowCount] = useState(0);

  useEffect(() => {
    if (pendingFile) {
      altInputRef.current?.focus();
    }
  }, [pendingFile]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && (file.type === "image/png" || file.type === "image/jpeg")) {
      setPendingFile(file);
      setAltText("");
    }
  };

  const handleCancelImage = () => {
    setPendingFile(null);
    setAltText("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    editorRef.current?.chain().focus().run();
  };

  const handleCommitImage = async () => {
    const editor = editorRef.current;
    if (!pendingFile || !editor) return;
    const file = pendingFile;
    const customAlt = altText.trim();
    setIsInsertingImage(true);
    try {
      if (onInsertImage) {
        const res = await onInsertImage(file);
        if (res && res.assetId) {
          editor
            .chain()
            .focus()
            .insertImage({
              assetId: res.assetId,
              alt: customAlt || res.alt || "",
              width: res.width ?? null,
              height: res.height ?? null,
            })
            .run();
        }
      }
    } finally {
      setIsInsertingImage(false);
      setPendingFile(null);
      setAltText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const fitToolbar = () => {
    const bar = barRef.current;
    if (!bar) return;
    const widths = groupWidths.current;
    for (const id of Object.keys(groupEls.current) as ToolbarGroup[]) {
      const el = groupEls.current[id];
      if (el) widths[id] = el.offsetWidth;
    }
    const style = getComputedStyle(bar);
    const available =
      bar.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight);
    // Groups are separated by the bar's gap, which is not part of their widths.
    const gap = parseFloat(style.columnGap) || 0;
    const sum = (ids: ToolbarGroup[]) =>
      ids.reduce((total, id) => total + (widths[id] ?? 0), 0);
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
  const linkActive = editor?.isActive("link") ?? false;
  const tableActive = editor?.isActive("table") ?? false;
  useLayoutEffect(() => {
    fitToolbar();
    // Group widths only change when these inputs do; measuring on every
    // keystroke forces a full layout and slows typing.
  }, [
    editor,
    linkActive,
    tableActive,
    documentSettings?.font,
    documentSettings?.screenFont,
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
    return () => observer.disconnect();
  }, [editor, barEl, savedToolbarOrder, hiddenToolbarGroups]);

  const hidden = OVERFLOW_ORDER.slice(0, overflowCount);
  const closePanel = (name: ToolbarPanel) => {
    const isHidden =
      name === "table"
        ? hidden.includes("insert")
        : hidden.includes(name as ToolbarGroup);
    setPanel(name !== "more" && isHidden ? "more" : null);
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
  const size =
    parseFloat(editor.getAttributes("textFormat").fontSize ?? "") ||
    defaultSize;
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
  const iconButton = (
    t: {
      label: string;
      icon: LucideIcon;
      active: boolean;
      run: () => void;
    },
    inMore: boolean,
  ) => (
    <button
      key={t.label}
      type="button"
      className={inMore ? "toolbar-icon" : "toolbar-icon slot-toolbar"}
      {...popoverItem(inMore)}
      title={t.label}
      aria-label={t.label}
      aria-pressed={t.active}
      onClick={(e) => {
        t.run();
        if (inMore) setPanel(null);
        // Tiptap's focus() defers view.focus() one frame; for a pointer click
        // focus now so a key typed right after does not land on this button.
        // Keyboard activation (detail 0) keeps its old behaviour.
        if (e.detail > 0) editor.view.focus();
      }}
    >
      <t.icon size={16} aria-hidden="true" />
      {toolbarLabel(t.label, inMore)}
    </button>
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
        panel: (panelId, label, Icon, body, align) => (
          <PanelButton
            inMore={inMore}
            label={label}
            dialogLabel={label}
            icon={Icon}
            {...(align ? { align } : {})}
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
        setLayout,
        documentSettings,
        onDocumentSettingsChange,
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
        rulerShown,
        sideRulerShown,
        toggleRuler,
      };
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
            open={
              panel === "more" ||
              (panel !== null &&
                (hidden.includes(panel as ToolbarGroup) ||
                  (panel === "table" && hidden.includes("insert"))))
            }
            onToggle={() => setPanel(panel === "more" ? null : "more")}
            onEscape={() => closePanel("more")}
            buttonRef={(el) => {
              panelTriggers.current.more = el;
            }}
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
  const renderGroup = (id: ToolbarGroup, inMore = false) => (
    <span
      key={id}
      className={
        "toolbar-group cluster gap-0" +
        (id === "right" ? " is-end flush-end" : "") +
        (inMore ? " in-more" : "")
      }
      ref={
        inMore
          ? undefined
          : (el) => {
              groupEls.current[id] = el;
            }
      }
    >
      {!inMore && id !== "history" && id !== "right" && (
        <span className="bar-divider" aria-hidden="true" />
      )}
      {groupBody(id, inMore)}
    </span>
  );
  const bar = showToolbar ? (
    <div
      className="format-bar bar bar-main gap-0"
      role="toolbar"
      aria-label="Formatting"
      ref={setBar}
      data-focus-hidden={hidesBar ? "" : undefined}
      data-toolbar-revealed={hidesBar && revealed ? "" : undefined}
      data-reveal={hidesBar && revealed && revealByKey ? "key" : undefined}
      onFocus={() => {
        if (hidesBar) reveal(true);
      }}
      onBlur={(event) => {
        if (
          hidesBar &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          scheduleHide();
      }}
      onKeyDown={(event) => {
        if (!hidesBar || event.key !== "Escape" || panel) return;
        event.preventDefault();
        hideNow();
        editor?.chain().focus().run();
      }}
    >
      {TOOLBAR_ORDER.filter((id) =>
        id === "more" ? hidden.length > 0 : !hidden.includes(id),
      ).map((id) => renderGroup(id))}
    </div>
  ) : null;
  return toolbarTarget === undefined
    ? bar
    : toolbarTarget && bar
      ? createPortal(bar, toolbarTarget)
      : null;
}
