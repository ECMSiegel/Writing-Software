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
  const file = parsed as { format?: unknown; version?: unknown; shortcuts?: unknown } | null;
  if (
    !file ||
    typeof file !== "object" ||
    file.format !== FORMAT ||
    file.version !== 1 ||
    !file.shortcuts ||
    typeof file.shortcuts !== "object" ||
    Array.isArray(file.shortcuts)
  ) {
    return {
      applied: 0,
      refused: ["This is not a supported Writing Software key set."],
    };
  }
  const result = updateShortcutSet({
    type: "replace",
    shortcuts: file.shortcuts,
  });
  return { applied: result.applied, refused: result.refused };
}
