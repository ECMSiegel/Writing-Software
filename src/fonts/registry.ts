// Font registry: built-in fonts, the interface font and document font options.
import { useSyncExternalStore } from "react";
import { settingsStorage, storeChoice } from "../settings/store";
import { fontValue, sameFont } from "./names";
import { listUserFonts, userFontBytes } from "./store";
import { listSystemFamilies } from "./system";
import type { UserFont } from "./types";

export const BUILT_IN_FONTS = [
  { label: "Futura", stack: 'Futura, "Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif' },
  { label: "Avenir Next", stack: '"Avenir Next", -apple-system, BlinkMacSystemFont, sans-serif' },
  { label: "Helvetica Neue", stack: '"Helvetica Neue", Helvetica, sans-serif' },
  { label: "System", stack: '-apple-system, BlinkMacSystemFont, sans-serif' },
  { label: "Gill Sans", stack: '"Gill Sans", sans-serif' },
  { label: "Optima", stack: 'Optima, sans-serif' },
  { label: "Verdana", stack: 'Verdana, sans-serif' },
  { label: "Georgia", stack: 'Georgia, serif' },
  { label: "Charter", stack: 'Charter, serif' },
  { label: "Times New Roman", stack: '"Times New Roman", serif' },
];

/** The interface font when nothing is chosen: the System entry. */
export const DEFAULT_FONT = BUILT_IN_FONTS.find((font) => font.label === "System")!.stack;

const PREF_KEY = "folio.workspace.interfaceFont";
let fonts: UserFont[] = [];
let systems: string[] = [];
let listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const notify = () => listeners.forEach((listener) => listener());
const getFonts = () => fonts;
const getSystems = () => systems;
const getInterfaceFont = () => settingsStorage.getItem(PREF_KEY) ?? DEFAULT_FONT;

export function setInterfaceFont(stack: string): void {
  storeChoice(PREF_KEY, stack);
  document.documentElement.style.setProperty("--ui-font", stack);
  notify();
}

export function useInterfaceFont(): string {
  return useSyncExternalStore(subscribe, getInterfaceFont, () => DEFAULT_FONT);
}

export function useUserFonts(): UserFont[] {
  return useSyncExternalStore(subscribe, getFonts, () => []);
}

export function useSystemFamilies(): string[] {
  return useSyncExternalStore(subscribe, getSystems, () => []);
}

const faceListeners = new Set<() => void>();
const facesChanged = () => faceListeners.forEach((listener) => listener());

/** Told when a face has joined or left the page, so pages measured in the old one are laid out again. Returns the way to stop. */
export function onFacesChange(listener: () => void): () => void {
  faceListeners.add(listener);
  return () => void faceListeners.delete(listener);
}

export async function refreshFonts(): Promise<void> {
  fonts = await listUserFonts();
  restoreDeclaredFaces();
  // A removed file's face leaves the page: left there, it would go on being drawn, also in place of a new file.
  for (const [id, face] of faces) {
    if (fonts.some((font) => font.id === id)) continue;
    document.fonts.delete(face);
    faces.delete(id);
    facesChanged();
  }
  await loadFaces(fonts);
  notify();
}

/** The app's own faces that gave way to an added file, in their order. */
let dropped: { family: string; sheet: CSSStyleSheet; rule: string }[] = [];

/** An added file wins over the app's own face of that name (bundledFaces.css), as it does in an export. */
function dropDeclaredFaces(family: string): void {
  for (const sheet of Array.from(document.styleSheets)) {
    for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
      const rule = sheet.cssRules[i];
      if (!(rule instanceof CSSFontFaceRule && sameFont(rule.style.getPropertyValue("font-family"), family))) continue;
      dropped.unshift({ family, sheet, rule: rule.cssText });
      sheet.deleteRule(i);
    }
  }
}

/** Puts them back once no added file has their name. The page loads their files only then, and is laid out again after. */
function restoreDeclaredFaces(): void {
  dropped = dropped.filter(({ family, sheet, rule }) => {
    if (fonts.some((font) => sameFont(font.family, family))) return true;
    sheet.insertRule(rule, sheet.cssRules.length);
    document.fonts.addEventListener("loadingdone", facesChanged, { once: true });
    return false;
  });
}

/** The face made for each added file, by the file's id. */
const faces = new Map<string, FontFace>();

let latest = 0;

/** A newer call takes over: this one then puts nothing more on the page, since its list may be out of date. */
async function loadFaces(available: UserFont[]): Promise<void> {
  const run = ++latest;
  for (const font of available) {
    if (run !== latest) return;
    const weight = font.style === "bold" || font.style === "boldItalic" ? "700" : "400";
    const style = font.style === "italic" || font.style === "boldItalic" ? "italic" : "normal";
    try {
      dropDeclaredFaces(font.family);
      if (faces.has(font.id)) continue;
      const bytes = await userFontBytes(font.id);
      const face = new FontFace(font.family, new Uint8Array(bytes).buffer, { weight, style });
      await face.load();
      if (run !== latest) return;
      document.fonts.add(face);
      faces.set(font.id, face);
      facesChanged();
    } catch { /* An unavailable or invalid file should not prevent startup. */ }
  }
}

export async function initFonts(): Promise<void> {
  const saved = getInterfaceFont();
  document.documentElement.style.setProperty("--ui-font", saved);
  let addedFailed = false;
  const run = latest;
  const available = await listUserFonts().catch(() => { addedFailed = true; return []; });
  const installed = await listSystemFamilies();
  const selected =
    BUILT_IN_FONTS.some((font) => sameFont(font.stack, saved)) ||
    available.some((font) => sameFont(font.family, saved)) ||
    installed.some((family) => sameFont(family, saved))
      ? saved
      : DEFAULT_FONT;
  // A failed or empty list proves nothing: keep the saved choice.
  const reset = selected !== saved && installed.length > 0 && !addedFailed;
  if (reset) settingsStorage.setItem(PREF_KEY, selected);
  document.documentElement.style.setProperty("--ui-font", reset ? selected : saved);
  // A font added or removed meanwhile has already brought a newer list.
  if (run === latest) {
    fonts = available;
    await loadFaces(available);
  }
  systems = installed;
  notify();
}

export type FontOption = {
  value: string;
  label: string;
  style?: { fontFamily: string };
};

export function buildDocumentFontOptions(userFonts: UserFont[], systemFamilies: string[]): FontOption[] {
  const options: FontOption[] = [];
  const seen = new Set<string>();
  for (const font of userFonts) {
    const key = font.family.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const value = fontValue(font.family);
    options.push({ value, label: font.family, style: { fontFamily: value } });
  }
  for (const family of systemFamilies) {
    const key = family.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ value: fontValue(family), label: family });
  }
  return options;
}

/** Added families, then installed families. Empty until then. */
export function useDocumentFontOptions(): FontOption[] {
  const added = useUserFonts();
  const installed = useSystemFamilies();
  return buildDocumentFontOptions(added, installed);
}
