import { Minus, Plus } from "lucide-react";
import { NumberInput, ToolbarTip } from "../../editor/ToolbarControls";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "size",
  order: 50,
  overflowRank: 10,
  render: (t) => {
    const { editor, ic, mp, lab, size, setSize } = t;
    return (
      <>
        <ToolbarTip label="Decrease font size" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Decrease font size"
            onClick={(e) => {
              setSize(size - 1);
              if (e.detail > 0) editor.view.focus();
            }}
          >
            <Minus size={16} aria-hidden="true" />
            {lab("Decrease font size")}
          </button>
        </ToolbarTip>
        <NumberInput
          label="Font size"
          value={size}
          min={8}
          max={96}
          step={1}
          width={38}
          onCommit={setSize}
          barNav={!t.inMore}
        />
        <ToolbarTip label="Increase font size" inMore={t.inMore}>
          <button
            type="button"
            className={ic}
            {...mp}
            aria-label="Increase font size"
            onClick={(e) => {
              setSize(size + 1);
              if (e.detail > 0) editor.view.focus();
            }}
          >
            <Plus size={16} aria-hidden="true" />
            {lab("Increase font size")}
          </button>
        </ToolbarTip>
      </>
    );
  },
});
