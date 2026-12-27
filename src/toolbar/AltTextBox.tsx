import type { RefObject } from "react";
import { composingKey } from "../components/boxKeys";
import { keepKeyFromText } from "../components/keepKeyFromText";
import { Popover } from "../components/Popover";
import type { ToolbarContext } from "./core";

/** The box for a picture's alt text: a picked file's before it goes in, or the selected picture's own. */
export function AltTextBox({ t, anchor }: { t: ToolbarContext; anchor: RefObject<HTMLElement | null> }) {
  const { altInputRef, pendingFile, editingAlt, altText, setAltText, isInsertingImage, handleCancelImage, handleCommitImage } = t;
  return (
    <Popover
      open={pendingFile !== null || editingAlt}
      anchor={anchor}
      role="dialog"
      label="Image alternative text"
      tabIndex={-1}
      className="toolbar-popover"
      onKeyDown={(e) => {
        if (composingKey(e)) return e.stopPropagation(); // nor may More around it close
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
              if (e.key === "Enter" && !composingKey(e)) {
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
  );
}
