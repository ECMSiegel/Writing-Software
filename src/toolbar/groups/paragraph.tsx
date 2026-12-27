import { Dropdown } from "../../components/Dropdown";
import { getAction, hintFor, runAction } from "../../actions/registry";
import { screenplayStyles, screenplayAttributes } from "../../editor/formatting";
import { onScreenFace } from "../../editor/documentFont";
import { defineToolbarGroup } from "../core";

const STYLES = ["normalText", "heading1", "heading2"];

defineToolbarGroup({
  id: "paragraph",
  order: 30,
  overflowRank: 12,
  render: (t) => {
    const { editor, ctx: actionCtx, paragraphValue, paragraphAttrs, documentSettings } = t;
    return (
      <>
        <Dropdown
          value={paragraphValue}
          options={STYLES.map((id, i) => ({ value: String(i), label: getAction(id)!.label, shortcut: hintFor(id) }))}
          onChange={(value) => {
            runAction(STYLES[Number(value)], actionCtx);
            // Tiptap's focus() defers view.focus() one frame; focus now so keys
            // typed right after choosing reach the editor, not the dropdown button.
            editor.view.focus();
          }}
          label="Paragraph style"
          tip={t.inMore ? false : "Paragraph style"}
          width={104}
        />
        {onScreenFace(documentSettings) === "mono" && (
          <Dropdown
            value={paragraphAttrs.paragraphStyle ?? "action"}
            options={screenplayStyles.map((style) => ({
              value: style,
              label: style[0].toUpperCase() + style.slice(1),
            }))}
            onChange={(style) => {
              editor
                .chain()
                .focus()
                .setParagraph()
                .updateAttributes("paragraph", screenplayAttributes(style))
                .run();
              editor.view.focus(); // see Paragraph style: no one-frame focus gap
            }}
            label="Screenplay paragraph style"
            tip={t.inMore ? false : "Tab advances paragraph style; Shift Tab reverses"}
            width={110}
          />
        )}
      </>
    );
  },
});
