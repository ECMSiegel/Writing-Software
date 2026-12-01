import { IndentDecrease, IndentIncrease } from "lucide-react";
import { changeIndent } from "../../editor/indent";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "indent",
  order: 100,
  overflowRank: 5,
  render: (t) => {
    const { editor, ic, mp, lab } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Decrease indent"
          aria-label="Decrease indent"
          onClick={(e) => {
            changeIndent(editor, -1);
            if (e.detail > 0) editor.view.focus();
          }}
        >
          <IndentDecrease size={16} aria-hidden="true" />
          {lab("Decrease indent")}
        </button>
        <button
          type="button"
          className={ic}
          {...mp}
          title="Increase indent"
          aria-label="Increase indent"
          onClick={(e) => {
            changeIndent(editor, 1);
            if (e.detail > 0) editor.view.focus();
          }}
        >
          <IndentIncrease size={16} aria-hidden="true" />
          {lab("Increase indent")}
        </button>
      </>
    );
  },
});
