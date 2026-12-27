// Strings that would do something if they were ever treated as Typst markup or code. The data module must
// carry each one as plain text, in exactly one run (PLAN-TY D2).
import hostile from "../../../src-tauri/src/typst_export/fixtures/hostile.json";

export const hostileStrings: string[] = hostile.blocks.slice(0, 22).map((block) => block.runs[0].text!);
