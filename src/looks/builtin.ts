import type { Look } from "./looks";

// The default look has no tokens: the stylesheet's own light and dark values stay in charge.
// Paper and Sepia fix their own mode (base), so each is one set of colours. Night and High
// contrast have both: `tokens` is the day version, `darkTokens` the night one, and the person's
// Theme choice (or the Mac, under System) picks between them like it does for Default.
export const BUILT_IN_LOOKS: Look[] = [
  { id: "default", name: "Default", base: "auto", tokens: {} },
  {
    id: "paper",
    name: "Paper",
    base: "light",
    tokens: {
      "--paper": "#fbfaf6", "--surface": "#f1efe8", "--sidebar": "#ebe8df", "--line": "#d9d5c9",
      "--text": "#26241f", "--muted": "#625e53", "--accent-plain": "#1f5c99", "--selection": "#dfe8f2",
      "--page": "#ffffff", "--desk": "#e8e5dc",
    },
  },
  {
    id: "sepia",
    name: "Sepia",
    base: "light",
    tokens: {
      "--paper": "#f4ecd8", "--surface": "#ece2c8", "--sidebar": "#e6dabb", "--line": "#cfc19c",
      "--text": "#3d2f1c", "--muted": "#66553a", "--accent-plain": "#8a4a0e", "--selection": "#e8d49c",
      "--page": "#faf3e1", "--desk": "#e0d3b0",
    },
  },
  {
    id: "night",
    name: "Night",
    base: "auto",
    tokens: {
      "--paper": "#f4f6fb", "--surface": "#eaeef6", "--sidebar": "#e4e9f3", "--line": "#c9d1e2",
      "--text": "#1a1e2a", "--muted": "#4a5266", "--accent-plain": "#1f5fc0", "--selection": "#cfdcf5",
      "--page": "#ffffff", "--desk": "#dfe4ee",
    },
    darkTokens: {
      "--paper": "#14161c", "--surface": "#1b1e26", "--sidebar": "#181b22", "--line": "#2f3440",
      "--text": "#e6e8ee", "--muted": "#9ca3b4", "--accent-plain": "#86b6ff", "--selection": "#26395c",
      "--page": "#1a1d25", "--desk": "#0e1014",
    },
  },
  {
    id: "high-contrast",
    name: "High contrast",
    base: "auto",
    tokens: {
      "--paper": "#ffffff", "--surface": "#f0f0f0", "--sidebar": "#f7f7f7", "--line": "#000000",
      "--text": "#000000", "--muted": "#2b2b2b", "--accent-plain": "#0040a0", "--selection": "#bcd6ff",
      "--page": "#ffffff", "--desk": "#e0e0e0",
    },
    darkTokens: {
      "--paper": "#000000", "--surface": "#141414", "--sidebar": "#0a0a0a", "--line": "#ffffff",
      "--text": "#ffffff", "--muted": "#d6d6d6", "--accent-plain": "#6cb6ff", "--selection": "#17305e",
      "--page": "#000000", "--desk": "#1f1f1f",
    },
  },
];
