// What people type when they do not know a thing's name. Keys are action ids, or "setting:<id>".
// None may answer to another command's whole name, as "save as" and "page view" did: registry.test.ts checks.

export const EVERYDAY_WORDS: Record<string, string[]> = {
  documentSetup: [
    "page setup", "margin", "margins", "paper", "page size", "letter", "a4", "header", "footer",
    "page number", "line spacing", "double space", "single space", "indent", "font", "font size",
    "typeface", "ruler",
  ],
  "footnote.insert": ["footnote", "note", "endnote"],
  "help.userGuide": ["help", "guide", "manual", "how do i", "instructions", "shortcuts"],
  exportDocument: ["pdf", "word", "docx", "download"],
};

export function wordsFor(id: string): string[] {
  return Object.hasOwn(EVERYDAY_WORDS, id) ? EVERYDAY_WORDS[id] : [];
}
