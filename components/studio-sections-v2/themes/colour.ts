// Colour helpers for the Themes & brand screens (OKLab), ported from the approved design (sections-v2/themes/app.js).
// They keep every slide text and every dark form readable. Pure functions, no imports.
const rgb = (h: string): number[] => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255)
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

export const lab = (h: string): number[] => {
  const [r, g, b] = rgb(h).map(lin)
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0515 * b)
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b)
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b)
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s]
}

export const hex = ([L, a, b]: number[]): string => {
  const l = (L + 0.3963 * a + 0.2158 * b) ** 3
  const m = (L - 0.1056 * a - 0.0639 * b) ** 3
  const s = (L - 0.0895 * a - 1.2915 * b) ** 3
  return '#' + [4.0767 * l - 3.3077 * m + 0.231 * s, -1.2685 * l + 2.6098 * m - 0.3413 * s, -0.0042 * l - 0.7034 * m + 1.7076 * s]
    .map(c => Math.round(gam(Math.min(1, Math.max(0, c))) * 255).toString(16).padStart(2, '0')).join('')
}

export const lum = (h: string): number => {
  const [r, g, b] = rgb(h).map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const con = (a: string, b: string): number => {
  const x = lum(a), y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
/** The colour `h` at lightness `L`, keeping its hue and at most `k` of its chroma (capped at `max`). */
export const at = (h: string, L: number, k = 1, max = 9): string => {
  const c = lab(h)
  const q = Math.hypot(c[1], c[2])
  const f = q ? Math.min(k, max / q) : 1
  return hex([L, c[1] * f, c[2] * f])
}
/** `c` moved lighter or darker until it reads on `bg` at ratio `r`. */
export const fit = (c: string, bg: string, r = 4.5): string => {
  let h = c
  let L = lab(c)[0]
  const d = lum(bg) > 0.2 ? -0.02 : 0.02
  for (let i = 0; i < 45 && con(h, bg) < r; i++) {
    L += d
    h = at(c, Math.min(0.99, Math.max(0.02, L)))
  }
  return h
}
export const on = (bg: string): string => (con('#ffffff', bg) >= 4.5 ? '#ffffff' : '#14181f')
export const far = (a: string, b: string): number => {
  const x = lab(a), y = lab(b)
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}
/** The colours of `l` that are not too much like an earlier one. */
export const keep = (l: string[]): string[] => l.filter((c, i) => l.slice(0, i).every(x => far(x, c) > 0.1))
export const HEX = /^#[0-9a-fA-F]{6}$/
