import { isTauri } from "@tauri-apps/api/core";
import { Dropdown } from "../components/Dropdown";
import type { PdfEngine } from "./pdfEngine";

// The Settings row's dropdown. Typst needs the Mac app (its engine is a Rust command), so in the browser preview its
// option is greyed out and the dropdown shows Classic.
export function PdfEngineControl({ value, set }: { value: PdfEngine; set: (next: PdfEngine) => void }) {
  const app = isTauri();
  return (
    <Dropdown<PdfEngine>
      label="PDF engine"
      value={app ? value : "classic"}
      onChange={set}
      options={[
        { value: "classic", label: "Classic" },
        { value: "typst", label: app ? "Typst" : "Typst -- needs the Mac app", disabled: !app },
      ]}
    />
  );
}
