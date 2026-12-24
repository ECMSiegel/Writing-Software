// What people type when they do not know a thing's name. Keys are action ids, or "setting:<id>".
// None may answer to another command's whole name, as "save as" and "page view" did: registry.test.ts checks.

export const EVERYDAY_WORDS: Record<string, string[]> = {
  "file.print": ["printer"],
  exportDocument: ["pdf", "word", "docx", "download"],
  "edit.find": ["search"],
  zoomIn: ["bigger"],
  zoomOut: ["smaller"],
  "view.pageView": ["continuous", "pageless"],
  toggleAppearance: ["dark mode", "light mode", "theme"],
  focusMode: ["distraction free"],
  snapshot: ["version"],
  commentOnSelection: ["annotate"],
  newFragment: ["idea"],
  strikethrough: ["cross out", "strike through", "line through"],
};

export function wordsFor(id: string): string[] {
  return Object.hasOwn(EVERYDAY_WORDS, id) ? EVERYDAY_WORDS[id] : [];
}
