import { FilePicker } from "../../components/controls/FilePicker";
import type { ChangeEvent } from "react";
import { Image as ImageIcon, Table as TableIcon } from "lucide-react";
import { Popover } from "../../components/Popover";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "insert",
  order: 80,
  overflowRank: 6,
  render: (t) => {
    const { editor, ic, mp, lab, panel: panelButton, setPanel, tableActive, fileInputRef, imageButtonRef, altInputRef, pendingFile, editingAlt, altText, setAltText, isInsertingImage, handleFileChange, handleCancelImage, handleCommitImage } = t;
    return (
      <>
        <FilePicker
          label="Insert image file"
          accept="image/png,image/jpeg"
          inputRef={fileInputRef}
          onFiles={(files) => handleFileChange({ target: { files } } as unknown as ChangeEvent<HTMLInputElement>)}
        >{() => null}</FilePicker>
        <span className="toolbar-anchor" data-toolbar-panel="">
          <button
            ref={imageButtonRef}
            type="button"
            className={ic}
            {...mp}
            title="Insert image"
            aria-label="Insert image"
            aria-haspopup="dialog"
            aria-expanded={pendingFile !== null || editingAlt}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImageIcon size={16} aria-hidden="true" />
            {lab("Insert image")}
          </button>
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

        {!tableActive ? (
          <button
            type="button"
            className={ic}
            {...mp}
            title="Insert table"
            aria-label="Insert table"
            onClick={() => {
              editor
                .chain()
                .focus()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run();
              // Tiptap's focus() defers view.focus() one frame; focus now so
              // keystrokes typed right after the click reach the first cell.
              editor.view.focus();
            }}
          >
            <TableIcon size={16} aria-hidden="true" />
            {lab("Insert table")}
          </button>
        ) : (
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
            </div>)
        )}
      </>
    );
  },
});
