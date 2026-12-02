// Dock icon colour variants. The bundled icon is three flat colours (white ground, near-black
// "P", blue "w"). Each pixel is split into how much of each it holds, then repainted with the
// variant's three colours; anti-aliased edges stay smooth and alpha is never touched.
export type Rgb = readonly [number, number, number];
export const ICON_VARIANTS = ["default", "dark", "cream", "blue", "green"] as const;
export type IconVariant = (typeof ICON_VARIANTS)[number];
export type TintedVariant = Exclude<IconVariant, "default">;

/** The colours of src-tauri/icons/128x128@2x.png. */
export const ICON_SOURCE: { bg: Rgb; ink: Rgb; accent: Rgb } = {
  bg: [255, 255, 255],
  ink: [22, 22, 22],
  accent: [10, 104, 224],
};

export const VARIANT_COLOURS: Record<TintedVariant, { bg: Rgb; ink: Rgb; accent: Rgb }> = {
  dark: { bg: [28, 28, 30], ink: [245, 245, 247], accent: [90, 160, 255] },
  cream: { bg: [247, 240, 224], ink: [58, 46, 32], accent: [176, 98, 36] },
  blue: { bg: [22, 78, 170], ink: [255, 255, 255], accent: [150, 200, 255] },
  green: { bg: [36, 92, 60], ink: [244, 250, 244], accent: [160, 226, 150] },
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
  const { bg, ink, accent } = ICON_SOURCE;
  // p - accent = a (bg - accent) + b (ink - accent): least squares on the two unknowns.
  const u = sub(bg, accent);
  const v = sub(ink, accent);
  const uu = dot(u, u), uv = dot(u, v), vv = dot(v, v);
  const det = uu * vv - uv * uv;
  for (let i = 0; i < out.length; i += 4) {
    const d: Rgb = [out[i] - accent[0], out[i + 1] - accent[1], out[i + 2] - accent[2]];
    const du = dot(d, u), dv = dot(d, v);
    let a = Math.max(0, (du * vv - dv * uv) / det);
    let b = Math.max(0, (dv * uu - du * uv) / det);
    const total = a + b;
    if (total > 1) { a /= total; b /= total; }
    const c = 1 - a - b;
    for (let k = 0; k < 3; k++) out[i + k] = a * to.bg[k] + b * to.ink[k] + c * to.accent[k];
  }
  return out;
}
