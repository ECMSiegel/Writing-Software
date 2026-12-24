import { useEffect, useLayoutEffect, useRef, type ChangeEvent } from "react";
import {
  FileInput,
  Image as ImageIcon,
  Link as LinkIcon,
  SeparatorHorizontal,
  Table as TableIcon,
  Unlink,
} from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { FilePicker } from "../../components/controls/FilePicker";
import { keepKeyFromText } from "../../components/keepKeyFromText";
import { Popover } from "../../components/Popover";
import { ToolbarTip } from "../../editor/ToolbarControls";
import { defineToolbarGroup, type ToolbarContext, type ToolbarMenuRow } from "../core";
import { ToolbarMenu } from "../ToolbarMenu";

function InsertGroup({ t }: { t: ToolbarContext }) {
  const {
    editor,
    ctx: actionCtx,
    inMore,
    ic,
    mp,
    lab,
    panel: panelButton,
    setPanel,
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
      ariaLabel: getAction("link")?.label ?? "Add link",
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
            ariaLabel: getAction("insertTable")?.label ?? "Insert table",
            icon: TableIcon,
            run: () => runAction("insertTable", actionCtx),
          },
        ]),
    {
      id: "pageBreak",
      label: "Page break",
      ariaLabel: getAction("insertPageBreak")?.label ?? "Insert page break",
      icon: SeparatorHorizontal,
      run: () => runAction("insertPageBreak", actionCtx),
    },
  ];

  return (
    <>
      <FilePicker
        label="Insert image file"
        accept="image/png,image/jpeg"
        inputRef={fileInputRef}
        onFiles={(files) => handleFileChange({ target: { files } } as unknown as ChangeEvent<HTMLInputElement>)}
      >{() => null}</FilePicker>

      <span ref={anchorRef} className="toolbar-anchor" data-toolbar-panel="">
        <ToolbarMenu t={menuT} label="Insert" icon={FileInput} role="menu" rows={rows} iconColumn />
        <Popover
          open={pendingFile !== null || editingAlt}
          anchor={imageButtonRef}
          role="dialog"
          label="Image alternative text"
          tabIndex={-1}
          className="toolbar-popover"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              handleCancelImage();
            } else {
              keepKeyFromText(e);
            }
          }}
        >
          <div className="toolbar-popover-body panel">
            {!editingAlt && (
              <span className="toolbar-field-title">
                {pendingFile?.name}
              </span>
            )}
            <div className="row">
              <span>Alt text</span>
              <input
                ref={altInputRef}
                type="text"
                className="toolbar-input"
                aria-label="Image alternative text"
                placeholder="Describe the picture"
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCommitImage();
                  }
                }}
              />
            </div>
            <div className="row">
              <span className="row-trail gap-2">
                <button
                  type="button"
                  className="toolbar-text-button"
                  onClick={handleCancelImage}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="toolbar-text-button"
                  disabled={isInsertingImage}
                  onClick={handleCommitImage}
                >
                  {editingAlt ? "Save" : isInsertingImage ? "Inserting..." : "Insert"}
                </button>
              </span>
            </div>
          </div>
        </Popover>
      </span>

      {tableActive &&
        panelButton("table", "Table controls", TableIcon,
          <div className="toolbar-popover-body panel">
            <span className="toolbar-field-title">Table controls</span>
            <div className="table-controls-grid stack gap-1">
              <button
                type="button"
                className="toolbar-text-button"
                onClick={() => editor.chain().focus().addRowAfter().run()}
              >
                Add row below
              </button>
              <button
                type="button"
                className="toolbar-text-button"
                onClick={() => editor.chain().focus().deleteRow().run()}
              >
                Delete row
              </button>
              <button
                type="button"
                className="toolbar-text-button"
                onClick={() =>
                  editor.chain().focus().addColumnAfter().run()
                }
              >
                Add column after
              </button>
              <button
                type="button"
                className="toolbar-text-button"
                onClick={() =>
                  editor.chain().focus().deleteColumn().run()
                }
              >
                Delete column
              </button>
              <button
                type="button"
                className="toolbar-text-button"
                onClick={() =>
                  editor.chain().focus().toggleHeaderRow().run()
                }
              >
                Toggle header row
              </button>
              <button
                type="button"
                className="toolbar-text-button is-danger"
                onClick={(e) => {
                  setPanel(null);
                  editor.chain().focus().deleteTable().run();
                  if (e.detail > 0) editor.view.focus();
                }}
              >
                Delete table
              </button>
            </div>
          </div>)}

      {editor.isActive("link") && (
        <ToolbarTip label="Remove link" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Remove link"
            onClick={(e) => {
              editor.chain().focus().unsetLink().run();
              if (e.detail > 0) editor.view.focus();
            }}
          >
            <Unlink size={16} aria-hidden="true" />
            {lab("Remove link")}
          </button>
        </ToolbarTip>
      )}
    </>
  );
}

defineToolbarGroup({
  id: "insert",
  order: 80,
  overflowRank: 6,
  render: (t) => <InsertGroup t={t} />,
});
