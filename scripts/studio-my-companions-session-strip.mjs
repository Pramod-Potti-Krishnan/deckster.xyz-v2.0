// Account transitions change only the My companions page and its own proof.
// Earlier proofs check their paths in the committed range, never their contents.
export const MY_COMPANIONS_SESSION_SCOPE_FILES = new Set([
  'components/studio-avatar-spawn/my-companions-page.tsx',
  'scripts/test-studio-my-companions.mjs',
  'scripts/studio-my-companions-session-strip.mjs',
  'scripts/studio-later-changes.mjs',
])

// Older slide-list proofs reconstruct the registry via LATER_STRIPS.
// Remove only these complete rows. Preserve other owners' rows and any drift.
const moduleRef = "(await import('./studio-my-companions-session-strip.mjs'))"
const marker = ' // LATER-CHANGE: OWNER-F, My companions account transitions (NEXT_PUBLIC_STUDIO_MY_COMPANIONS)'
const scopeRow = '  ...' + moduleRef + '.MY_COMPANIONS_SESSION_SCOPE_FILES,' + marker
const stripRow = '  ' + moduleRef + '.stripMyCompanionsSession,' + marker

function stripRows(rel, text, rows) {
  if (rel !== 'scripts/studio-later-changes.mjs' || typeof text !== 'string') return text
  for (const row of rows) {
    const line = '\n' + row + '\n'
    if (text.indexOf(line) === text.lastIndexOf(line)) text = text.replace(line, '\n')
  }
  return text
}

export function stripMyCompanionsSession(rel, text) {
  return stripRows(rel, text, [scopeRow, stripRow])
}

// The scope row landed before the strip row. Proofs pinned between those
// commits must preserve the owner scope they actually had on their base.
export function stripMyCompanionsSessionForBase(rel, text, baseRegistry) {
  const keepsScope = baseRegistry?.includes('\n' + scopeRow + '\n')
  return stripRows(rel, text, keepsScope ? [stripRow] : [scopeRow, stripRow])
}
