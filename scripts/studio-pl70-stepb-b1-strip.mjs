// PL-70 Step B Slice B1 (Platform, 29 Nov 2026): server-side Duplicate Deck route (STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED / NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED).
// One existing source file gets marked lines carrying PL-70-STEPB-B1 (lib/studio-duplicate-deck.ts); removing those lines restores it byte for byte.
// Plain node, nothing is read from disk or git here.

export const PL70_B1_BASE_COMMIT = 'db03081007e3a6cf402b1d51051ea81423e1aed7'
export const PL70_B1_MARK = 'PL-70-STEPB-B1'
export const PL70_B1_CLIENT_FILE = 'lib/studio-duplicate-deck.ts'

/** Every file this change's commits touch: what the older scope checks skip once the registry names it. */
export const PL70_B1_SCOPE_FILES = new Set([
  'app/api/presentations/[id]/duplicate/route.ts',
  'lib/studio-duplicate-deck-server.ts',
  'lib/studio-duplicate-deck.ts',
  '.env.example',
  'scripts/studio-pl70-stepb-b1-strip.mjs',
  'scripts/test-studio-pl70-b1-server-duplicate.mjs',
  'scripts/test-studio-compose-entitlement.mjs',
  'scripts/test-studio-pl61-dashboard-thumbnail.mjs',
  'scripts/studio-later-changes.mjs',
])

/** The .env.example block, exactly as added (the registry takes it out). */
export const PL70_B1_ENV_BLOCK =
  '# STUDIO SERVER DUPLICATE DECK (PL-70 Step B Slice B1). Both flags take the exact string "true" and default off; off, POST /api/presentations/[id]/duplicate returns 404 and the browser keeps the existing flow unchanged.\n' +
  '# Server flag enables POST /api/presentations/[id]/duplicate (calls Layout with X-Layout-Service-Token + X-Deckster-User-Id after verifying source session ownership, creates and finalizes the copy session server-side, optionally adopts in Director).\n' +
  '# Client build-time flag switches lib/studio-duplicate-deck.ts to call POST /api/presentations/[id]/duplicate instead of calling Layout and session routes from the browser.\n' +
  'STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"\n' +
  'NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"\n'

/** The three lines this change adds to scripts/studio-later-changes.mjs, exactly as registered. */
export const PL70_B1_REGISTRY_LINES = [
  "  ...(await import('./studio-pl70-stepb-b1-strip.mjs')).PL70_B1_SCOPE_FILES, // LATER-CHANGE: PLATFORM (LEAD-PLATFORM-GEMINI), PL-70 Step B Slice B1 server duplicate deck (STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED / NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED)\n",
  "  (await import('./studio-pl70-stepb-b1-strip.mjs')).PL70_B1_ENV_BLOCK, // LATER-CHANGE: PLATFORM (LEAD-PLATFORM-GEMINI), PL-70 Step B Slice B1 server duplicate deck (STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED / NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED)\n",
  "  (await import('./studio-pl70-stepb-b1-strip.mjs')).stripPl70B1, // LATER-CHANGE: PLATFORM (LEAD-PLATFORM-GEMINI), PL-70 Step B Slice B1 server duplicate deck (STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED / NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED)\n",
]

export function stripPl70B1(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let reg = text
    for (const line of PL70_B1_REGISTRY_LINES) {
      const at = reg.indexOf(line)
      if (at >= 0) reg = reg.slice(0, at) + reg.slice(at + line.length)
    }
    return reg
  }
  if (rel === 'scripts/test-studio-pl61-dashboard-thumbnail.mjs') {
    return text.replace(
      "  assert.ok(registry.LATER_STRIPS.includes(strip.stripPl61DashboardThumbnail), 'the strip is registered') // LATER-CHANGES: registry read (PL-70-STEPB-B1)\n",
      "  assert.equal(registry.LATER_STRIPS.at(-1), strip.stripPl61DashboardThumbnail, 'the strip is registered, last')\n",
    )
  }
  if (rel === PL70_B1_CLIENT_FILE || rel === 'scripts/test-studio-compose-entitlement.mjs') {
    return text.split('\n').filter((line) => !line.includes(PL70_B1_MARK)).join('\n')
  }
  return text
}
