import { getShortcutOverrides, updateShortcutSet } from "../shortcuts/store";

const FORMAT = "personal-word-keys";

export function exportKeySet(): string {
  return JSON.stringify(
    { format: FORMAT, version: 1, shortcuts: getShortcutOverrides() },
    null,
    2,
  );
}

/** Validate the complete file before applying anything. */
export function importKeySet(text: string): {
  applied: number;
  refused: string[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { applied: 0, refused: ["The key set is not valid JSON."] };
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    (parsed as any).format !== FORMAT ||
    (parsed as any).version !== 1 ||
    !(parsed as any).shortcuts ||
    typeof (parsed as any).shortcuts !== "object" ||
    Array.isArray((parsed as any).shortcuts)
  ) {
    return {
      applied: 0,
      refused: ["This is not a supported Writing Software key set."],
    };
  }
  const result = updateShortcutSet({
    type: "replace",
    shortcuts: (parsed as any).shortcuts,
  });
  return { applied: result.applied, refused: result.refused };
}
