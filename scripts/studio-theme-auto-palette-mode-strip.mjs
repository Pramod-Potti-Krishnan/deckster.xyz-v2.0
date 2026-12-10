// OWNER-G (S0800-THU Deck 2): preserve palette_mode ("light" | "dark") on mode "auto" across storage normalization, Director restore, equality check, and standard-theme hydration.
// Default-OFF behind NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED (exact "true").
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (ed451a4ab818).

export const STUDIO_THEME_AUTO_PALETTE_MODE_BASE_COMMIT = "ed451a4ab818"
export const STUDIO_THEME_AUTO_PALETTE_MODE_FLAGS = ["NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED"]

export const STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK = [
  "# STUDIO THEME AUTO PALETTE MODE (OWNER-G, S0800-THU Deck 2). Exact \"true\" enables it; default OFF.",
  "# Off: stored/restored Auto theme selections and buildThemeSelectionsEqual behave identically to baseline.",
  "# On: preserves `palette_mode` (\"light\" | \"dark\", never \"both\") and fonts on `mode: \"auto\"` across sessionStorage normalization, Director theme restore (`restoredThemeSelection` / `restoredAdoptedSelection`), `buildThemeSelectionsEqual` (auto + preset), and prevents standard-theme hydration from clobbering an explicit Auto palette_mode.",
  "NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED=\"false\"",
  ""
].join("\n")

const registryModule = "(await import('./studio-theme-auto-palette-mode-strip.mjs'))"
const registryMark = " // LATER-CHANGE: OWNER-G, preserve palette_mode on mode auto across storage, restore, equality and hydration (NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED)"
export const STUDIO_THEME_AUTO_PALETTE_MODE_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_THEME_AUTO_PALETTE_MODE_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK," + registryMark + "\n",
  "  " + registryModule + ".stripStudioThemeAutoPaletteMode," + registryMark + "\n",
]

export const STUDIO_THEME_AUTO_PALETTE_MODE_REVERSE_HUNKS = {
  "app/builder/page.tsx": [
    [
      "    if (typeof raw.preset_id !== 'string' && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE\n      return { mode: 'auto', ...(raw.palette_mode === 'light' || raw.palette_mode === 'dark' ? { palette_mode: raw.palette_mode } : {}), ...themeFontFields(raw) } // STUDIO-THEME-AUTO-PALETTE-MODE\n    } // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ],
    [
      "    if (!(next.primary_hex || next.secondary_hex || next.tertiary_hex || next.color_overrides) && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE\n      return { mode: 'auto', ...(raw.palette_mode === 'light' || raw.palette_mode === 'dark' ? { palette_mode: raw.palette_mode } : {}), ...themeFontFields(raw) } // STUDIO-THEME-AUTO-PALETTE-MODE\n    } // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ],
    [
      "  if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE\n    return { mode: 'auto', ...(raw.palette_mode === 'light' || raw.palette_mode === 'dark' ? { palette_mode: raw.palette_mode } : {}), ...themeFontFields(raw) } // STUDIO-THEME-AUTO-PALETTE-MODE\n  } // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ],
    [
      "  if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE\n    if (a.mode === 'auto') return (a.palette_mode || 'light') === (b.palette_mode || 'light') && themeFontsEqual(a, b) // STUDIO-THEME-AUTO-PALETTE-MODE\n    if (a.mode === 'preset') return a.preset_id === b.preset_id && (a.palette_mode || 'light') === (b.palette_mode || 'light') && themeFontsEqual(a, b) // STUDIO-THEME-AUTO-PALETTE-MODE\n  } // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ],
    [
      "    if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (buildThemeSelection.palette_mode === 'light' || buildThemeSelection.palette_mode === 'dark')) return // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ],
    [
      "        if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (buildThemeSelectionRef.current.palette_mode === 'light' || buildThemeSelectionRef.current.palette_mode === 'dark')) return // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ]
  ],
  "lib/studio-theme-restore.ts": [
    [
      "  if (theme.mode === 'auto' && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (theme.palette_mode === 'light' || theme.palette_mode === 'dark')) { // STUDIO-THEME-AUTO-PALETTE-MODE\n    return { mode: 'auto', palette_mode: theme.palette_mode, ...fonts } // STUDIO-THEME-AUTO-PALETTE-MODE\n  } // STUDIO-THEME-AUTO-PALETTE-MODE\n",
      ""
    ]
  ],
  "scripts/test-studio-theme-dark-toggle.mjs": [
    [
      "import { stripStudioThemeAutoPaletteMode } from './studio-theme-auto-palette-mode-strip.mjs' // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE): this test reads page.tsx through the strip of the change registered after it\n",
      ""
    ],
    [
      "const read = rel => stripStudioThemeAutoPaletteMode(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE)\n",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')\n"
    ]
  ]
}

const REGISTRY = "scripts/studio-later-changes.mjs"
const takeOut = (text, part) => {
  const at = text.indexOf(part)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + part.length)
}

/** Pure strip: restores every modified file byte-for-byte to base; leaves untouched files unchanged. */
export function stripStudioThemeAutoPaletteMode(rel, text) {
  if (typeof text !== "string") return text
  if (rel === REGISTRY) return STUDIO_THEME_AUTO_PALETTE_MODE_REGISTRY_LINES.reduce(takeOut, text)
  if (rel === ".env.example") return takeOut(text, "\n" + STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK)
  const hunks = STUDIO_THEME_AUTO_PALETTE_MODE_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) {
    const at = out.indexOf(now)
    if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length)
  }
  return out
}

export const STUDIO_THEME_AUTO_PALETTE_MODE_SCOPE_FILES = new Set([
  ".env.example",
  "app/builder/page.tsx",
  "lib/studio-theme-restore.ts",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-theme-auto-palette-mode-strip.mjs",
  "scripts/test-studio-theme-auto-palette-mode.mjs",
  "scripts/test-studio-theme-dark-toggle.mjs"
])
