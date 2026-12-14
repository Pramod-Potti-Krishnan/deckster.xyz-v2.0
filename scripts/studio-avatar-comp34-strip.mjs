// COMP-3 / COMP-4 (OWNER-F, CA2-231; CHIEF-UX Gold v3: AV-G3.7, AV-G4.1, AV-G6.11, AV-G7.7..9, AV-G9, AV-G10):
// Standalone floating presenter tile playback route + pure tile/helper player modules.
// Two default-off flags: NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED="false" and NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED="false".
// Plain node, no imports, nothing read from disk or git here.

export const AVATAR_COMP34_BASE_COMMIT = 'd417a867'
export const AVATAR_COMP34_MARK = 'AVATAR-COMP34'

export const AVATAR_COMP34_SCOPE_FILES = new Set([
  'app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts',
  'lib/avatar-tile-playback.ts',
  'lib/avatar-helper-player.ts',
  'lib/server/avatar-playback-access.ts',
  'scripts/test-studio-avatar-comp34.mjs',
  'scripts/studio-avatar-comp34-strip.mjs',
  'scripts/studio-later-changes.mjs',
  '.env.example',
])

export const AVATAR_COMP34_ENV_BLOCK =
  '# STUDIO AVATAR TILE PLAYBACK & HELPER PLAYER (OWNER-F, COMP-3 / COMP-4, CA2-231). Both flags take the exact string "true" and default off.\n' +
  '# Off: /api/avatar/playback/** returns uniform 404 before reading any deck grant, and floating tile playback / helper player stay inert.\n' +
  '# On (paired with NEXT_PUBLIC_STUDIO_V4_SHELL="true"): enables playback-only tile asset serving and grounded helper player speech controls.\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED="false"\n' +
  'NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED="false"\n'

export const AVATAR_COMP34_REGISTRY_LINES = [
  "  ...(await import('./studio-avatar-comp34-strip.mjs')).AVATAR_COMP34_SCOPE_FILES, // LATER-CHANGE: OWNER-F, COMP-3/COMP-4 floating tile playback route and helper player (NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED)\n",
  "  (await import('./studio-avatar-comp34-strip.mjs')).AVATAR_COMP34_ENV_BLOCK, // LATER-CHANGE: OWNER-F, COMP-3/COMP-4 floating tile playback route and helper player (NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED)\n",
  "  (await import('./studio-avatar-comp34-strip.mjs')).stripAvatarComp34, // LATER-CHANGE: OWNER-F, COMP-3/COMP-4 floating tile playback route and helper player (NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED / NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED)\n",
]

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

/**
 * Strips COMP-3/COMP-4's own registration lines from scripts/studio-later-changes.mjs
 * and its own env block from .env.example (idempotent). All other files return untouched
 * because zero existing app files are edited by COMP-3/COMP-4.
 */
export function stripAvatarComp34(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of AVATAR_COMP34_REGISTRY_LINES) {
      out = takeOut(out, line)
    }
    return out
  }
  if (rel === '.env.example') {
    let out = takeOut(text, '\n' + AVATAR_COMP34_ENV_BLOCK)
    out = takeOut(out, AVATAR_COMP34_ENV_BLOCK + '\n')
    out = takeOut(out, AVATAR_COMP34_ENV_BLOCK)
    return out
  }
  return text
}
