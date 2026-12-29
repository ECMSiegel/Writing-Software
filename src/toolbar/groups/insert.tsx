import { useEffect, useLayoutEffect, useRef } from "react";
import {
  FileInput,
  Image as ImageIcon,
  Link as LinkIcon,
  SeparatorHorizontal,
  Table as TableIcon,
  Unlink,
} from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { takesPageBreak } from "../../editor/pageBreakKeys";
import { FilePicker } from "../../components/controls/FilePicker";
import { TABLE_COMMANDS } from "../../editor/TableContextMenu";
import { coarsePointer, defineToolbarGroup, type ToolbarContext, type ToolbarMenuRow } from "../core";
import { AltTextBox } from "../AltTextBox";
import { ToolbarMenu } from "../ToolbarMenu";

function InsertGroup({ t }: { t: ToolbarContext }) {
  const {
    editor,
    ctx: actionCtx,
    inMore,
    panel: panelButton,
    setPanel,
    tableActive,
    fileInputRef,
    imageButtonRef,
    pendingFile,
    handleFileChange,
  } = t;

  const anchorRef = useRef<HTMLSpanElement>(null);
  // Keep More open when Image opens the file picker from inside More, so FilePicker and the alt popover stay mounted.
  const keepMoreRef = useRef(false);
  // Once a picked file's alt popover finishes (Insert or Cancel) inside More, close More as every other row does.
  const hadPendingRef = useRef(false);
  useEffect(() => {
    if (pendingFile) {
      hadPendingRef.current = true;
    } else if (hadPendingRef.current) {
      hadPendingRef.current = false;
      if (inMore) setPanel(null);
    }
  }, [pendingFile, inMore, setPanel]);

  useLayoutEffect(() => {
    const button = anchorRef.current?.querySelector<HTMLButtonElement>('button[aria-label="Insert"]') ?? null;
    imageButtonRef.current = button;
    return () => {
      if (imageButtonRef.current === button) imageButtonRef.current = null;
    };
  }, [imageButtonRef]);

  const menuT: ToolbarContext = inMore
    ? {
        ...t,
        setPanel: (next) => {
          if (keepMoreRef.current && next === null) {
            keepMoreRef.current = false;
            return;
          }
          setPanel(next);
        },
      }
    : t;

  const rows: ToolbarMenuRow[] = [
    {
      id: "link",
      label: "Link",
      ariaLabel: getAction("link")!.label,
      icon: LinkIcon,
      run: () => runAction("link", actionCtx),
    },
    {
      id: "image",
      label: "Image",
      ariaLabel: "Insert image",
      icon: ImageIcon,
      run: () => {
        if (inMore) keepMoreRef.current = true;
        fileInputRef.current?.click();
      },
    },
    ...(tableActive
      ? []
      : [
          {
            id: "table",
            label: "Table",
            ariaLabel: getAction("insertTable")!.label,
            icon: TableIcon,
            run: () => runAction("insertTable", actionCtx),
          },
        ]),
    {
      id: "pageBreak",
      label: "Page break",
      ariaLabel: getAction("insertPageBreak")!.label,
      icon: SeparatorHorizontal,
      disabled: !takesPageBreak(editor),
      run: () => runAction("insertPageBreak", actionCtx),
    },
  ];

  return (
    <>
      <FilePicker
        label="Insert image file"
        accept="image/png,image/jpeg"
        inputRef={fileInputRef}
        onFiles={handleFileChange}
      >{() => null}</FilePicker>

      <span ref={anchorRef} className="toolbar-anchor" data-toolbar-panel="">
        <ToolbarMenu t={menuT} label="Insert" icon={FileInput} rows={rows} iconColumn />
        <AltTextBox t={t} anchor={imageButtonRef} />
      </span>

      {tableActive &&
        panelButton("table", "Table controls", TableIcon,
          <div className="toolbar-popover-body panel">
            <span className="toolbar-field-title">Table controls</span>
            <div className="table-controls-grid stack gap-1">
              {TABLE_COMMANDS.filter((command) => !command.menuOnly || coarsePointer()).map(({ name, label, danger, menuOnly }) => (
                <button
                  key={name}
                  type="button"
                  className={danger ? "toolbar-text-button is-danger" : "toolbar-text-button"}
                  disabled={menuOnly && !editor.can()[name]()}
                  onClick={(e) => {
                    if (danger) setPanel(null);
                    editor.chain().focus()[name]().run();
                    if (danger && e.detail > 0) editor.view.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>)}

      {editor.isActive("link") &&
        t.icon({ label: "Remove link", icon: Unlink, stays: true, run: () => editor.chain().focus().unsetLink().run() })}
    </>
  );
}

defineToolbarGroup({
  id: "insert",
  order: 80,
  overflowRank: 6,
  render: (t) => <InsertGroup t={t} />,
});
