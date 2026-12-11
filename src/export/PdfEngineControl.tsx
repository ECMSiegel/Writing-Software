import { isTauri } from "@tauri-apps/api/core";
import { Dropdown } from "../components/Dropdown";
import type { PdfEngine } from "./pdfEngine";

// Shared by the Settings row and the Export popover row. Typst needs the Mac app (its engine is a Rust command),
// so in the browser preview its option is greyed out and the dropdown shows Classic.
// `width` lines the box up with its neighbours (the Export popover passes Line spacing's); the Settings row passes none.
export function PdfEngineControl({ value, set, width }: { value: PdfEngine; set: (next: PdfEngine) => void; width?: number }) {
  const app = isTauri();
  return (
    <Dropdown<PdfEngine>
      label="PDF engine"
      width={width}
      value={app ? value : "classic"}
      onChange={set}
      options={[
        { value: "classic", label: "Classic" },
        { value: "typst", label: app ? "Typst" : "Typst -- needs the Mac app", disabled: !app },
      ]}
    />
  );
}
