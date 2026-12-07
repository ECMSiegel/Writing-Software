// Dock icon colour variants. The bundled icon is two flat colours (navy tile, white "W" and "S").
// Each pixel is placed on the line between the two, then repainted at the same place between the
// variant's two colours; anti-aliased edges stay smooth and alpha is never touched.
export type Rgb = readonly [number, number, number];
export const ICON_VARIANTS = ["default", "dark", "cream", "blue", "green"] as const;
export type IconVariant = (typeof ICON_VARIANTS)[number];
export type TintedVariant = Exclude<IconVariant, "default">;

/** The colours of src-tauri/icons/128x128@2x.png. */
export const ICON_SOURCE: { tile: Rgb; letters: Rgb } = {
  tile: [10, 26, 74],
  letters: [255, 255, 255],
};

export const VARIANT_COLOURS: Record<TintedVariant, { tile: Rgb; letters: Rgb }> = {
  dark: { tile: [28, 28, 30], letters: [245, 245, 247] },
  cream: { tile: [247, 240, 224], letters: [58, 46, 32] },
  blue: { tile: [22, 78, 170], letters: [255, 255, 255] },
  green: { tile: [36, 92, 60], letters: [244, 250, 244] },
};

/**
 * What the Dock needs sent when the variant setting is applied: a tint, the plain bundled icon
 * (only after a tint this session, so Default puts the normal icon back at once), or nothing
 * (launch with Default: the Dock keeps the icon the app started with).
 */
export function dockIconAction(tintedThisSession: boolean, variant: IconVariant): "nothing" | "plain" | "tint" {
  if (variant !== "default") return "tint";
  return tintedThisSession ? "plain" : "nothing";
}

const sub = (a: Rgb, b: Rgb): Rgb => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Rgb, b: Rgb) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Returns new RGBA pixels; the input is not changed. */
export function tintIcon(pixels: Uint8ClampedArray, variant: IconVariant): Uint8ClampedArray {
  const out = new Uint8ClampedArray(pixels);
  if (variant === "default") return out;
  const to = VARIANT_COLOURS[variant];
  const { tile, letters } = ICON_SOURCE;
  // t = how far p sits from the tile towards the letters (0 = tile, 1 = letters).
  const u = sub(letters, tile);
  const uu = dot(u, u);
  for (let i = 0; i < out.length; i += 4) {
    const d: Rgb = [out[i] - tile[0], out[i + 1] - tile[1], out[i + 2] - tile[2]];
    const t = Math.min(1, Math.max(0, dot(d, u) / uu));
    for (let k = 0; k < 3; k++) out[i + k] = to.tile[k] + t * (to.letters[k] - to.tile[k]);
  }
  return out;
}
