// OWNER-G (PR #675 reload-restore follow-up): preserve Auto palette_mode ("light" | "dark") across
// all 3 Director theme_sync { status: "restored" } paths when NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === "true".
// Plain Node, zero disk or git I/O: restores every modified file byte-for-byte to origin/uat (e72acea7bd637fb9e362b8da0c39428f764982e6).

export const STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT = "e72acea7bd637fb9e362b8da0c39428f764982e6"
export const STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_FLAGS = [
  "NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED",
]

const registryModule = "(await import('./studio-theme-auto-palette-mode-reload-strip.mjs'))"
const registryMark =
  " // LATER-CHANGE: OWNER-G, preserve Auto palette_mode across Director reload-restore paths (NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED; no .env.example block)"

export const STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_REGISTRY_LINES = [
  "  ..." + registryModule + ".STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_SCOPE_FILES," + registryMark + "\n",
  "  " + registryModule + ".stripStudioThemeAutoPaletteModeReload," + registryMark + "\n",
]

export const STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_SCOPE_FILES = [
  "app/builder/page.tsx",
  "lib/studio-theme-restore.ts",
  "lib/studio-theme-own-choice.ts",
  "scripts/studio-later-changes.mjs",
  "scripts/studio-theme-auto-palette-mode-reload-strip.mjs",
  "scripts/test-studio-theme-auto-palette-mode-reload.mjs",
  "scripts/test-studio-theme-dark-toggle.mjs",
]

const MARKED_LINE_RE = /^.*\/\/ STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD[ \t]*\r?\n/gm

const DARK_TOGGLE_TEST_REVERSE_HUNKS = [
  [
    "import { stripStudioThemeAutoPaletteModeReload } from './studio-theme-auto-palette-mode-reload-strip.mjs' // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD)\n",
    "",
  ],
  [
    "const read = rel => stripStudioThemeAutoPaletteMode(rel, stripStudioThemeAutoPaletteModeReload(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD)\n",
    "const read = rel => stripStudioThemeAutoPaletteMode(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // LATER-CHANGES: registry read (STUDIO-THEME-AUTO-PALETTE-MODE)\n",
  ],
]

const RESTORE_SIG_NEW =
  "export function restoredAdoptedSelection(payload: ThemeRestorePayload, held?: BuildThemeSelection | null): BuildThemeSelection | null { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD\n"
const RESTORE_SIG_OLD =
  "export function restoredAdoptedSelection(payload: ThemeRestorePayload): BuildThemeSelection | null {\n"

export function stripStudioThemeAutoPaletteModeReload(rel, text) {
  if (typeof text !== "string") return text
  if (rel === "scripts/studio-later-changes.mjs") {
    let out = text
    for (const line of STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_REGISTRY_LINES) {
      out = out.split(line).join("")
    }
    return out
  }
  if (rel === "lib/studio-theme-restore.ts") {
    let out = text
    const at = out.indexOf(RESTORE_SIG_NEW)
    if (at !== -1) out = out.slice(0, at) + RESTORE_SIG_OLD + out.slice(at + RESTORE_SIG_NEW.length)
    return out.replace(MARKED_LINE_RE, "")
  }
  if (rel === "app/builder/page.tsx" || rel === "lib/studio-theme-own-choice.ts") {
    return text.replace(MARKED_LINE_RE, "")
  }
  if (rel === "scripts/test-studio-theme-dark-toggle.mjs") {
    let out = text
    for (const [added, orig] of DARK_TOGGLE_TEST_REVERSE_HUNKS) {
      const at = out.indexOf(added)
      if (at !== -1) out = out.slice(0, at) + orig + out.slice(at + added.length)
    }
    return out
  }
  return text
}
