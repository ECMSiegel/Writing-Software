import { FileText, AlignJustify } from "lucide-react";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "view",
  order: 120,
  overflowRank: 3,
  render: (t) => {
    const { ic, mp, lab, layout, setLayout } = t;
    return (
      <>
        <button
          type="button"
          className={ic}
          {...mp}
          title={layout.mode === "pages" ? "Page view" : "Continuous view"}
          aria-label="Page view"
          aria-pressed={layout.mode === "pages"}
          onClick={() =>
            setLayout({
              mode: layout.mode === "pages" ? "continuous" : "pages",
            })
          }
        >
          {layout.mode === "pages" ? (
            <FileText size={16} aria-hidden="true" />
          ) : (
            <AlignJustify size={16} aria-hidden="true" />
          )}
          {lab("Page view")}
        </button>
      </>
    );
  },
});
