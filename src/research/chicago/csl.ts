import type { Source } from "../types";
export const rawText = (s: Source, key: string): string => {
  const value = s.cslData?.[key];
  return typeof value === "string" ? value.trim() : "";
};
