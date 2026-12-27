import { Minus, Plus } from "lucide-react";
import { NumberInput } from "../../editor/ToolbarControls";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "size",
  order: 50,
  overflowRank: 10,
  render: (t) => {
    const { size, setSize } = t;
    return (
      <>
        {t.icon({ label: "Decrease font size", icon: Minus, stays: true, run: () => setSize(size - 1) })}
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
        {t.icon({ label: "Increase font size", icon: Plus, stays: true, run: () => setSize(size + 1) })}
      </>
    );
  },
});
