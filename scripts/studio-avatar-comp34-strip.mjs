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

/** Zero existing app files are edited by COMP-3/COMP-4, so every text returns untouched. */
export function stripAvatarComp34(_rel, text) {
  return text
}
