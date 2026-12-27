import { IndentDecrease, IndentIncrease } from "lucide-react";
import { changeIndent } from "../../editor/indent";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "indent",
  order: 100,
  overflowRank: 5,
  render: (t) => (
    <>
      {t.icon({ label: "Decrease indent", icon: IndentDecrease, stays: true, run: () => changeIndent(t.editor, -1) })}
      {t.icon({ label: "Increase indent", icon: IndentIncrease, stays: true, run: () => changeIndent(t.editor, 1) })}
    </>
  ),
});
