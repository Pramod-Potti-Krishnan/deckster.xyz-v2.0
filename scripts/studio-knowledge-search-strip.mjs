// KNOWLEDGE WP-8 (Studio chat search moment and "this computer", card 2026-12-20). Flag NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL).
// Off, the socket hook, the composer and the Drive composer are byte for byte what they were. Every line this change adds to an EXISTING file carries the marker KNOWLEDGE-SEARCH (matched as a whole token) and is a pure
// insertion, except two edits in components/builder/gdrive-composer.tsx (the Drive menu item is wrapped, the connect dialog's `open` reads one more term): KNOWLEDGE_SEARCH_REWRITES holds the marked text and the original it
// replaces, so putting them back and then taking out the marked lines gives the base file byte for byte. The new files have no base text.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const KNOWLEDGE_SEARCH_FLAG = 'NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH'
export const KNOWLEDGE_SEARCH_MARKER = 'KNOWLEDGE-SEARCH'
/** The marker as a WHOLE token: KNOWLEDGE-SEARCH is this change's; KNOWLEDGE-SEARCH-X and X-KNOWLEDGE-SEARCH are not. */
export const KNOWLEDGE_SEARCH_MARKER_RE = /(?<![\w-])KNOWLEDGE-SEARCH(?![\w-])/
/** The subject prefix of this change's own commits (its proof finds them by it). */
export const KNOWLEDGE_SEARCH_SUBJECT = 'Knowledge search moment'

/** Existing files that get marked lines. */
export const KNOWLEDGE_SEARCH_FILES = [
  'hooks/use-deckster-websocket-v2.ts',
  'components/builder/chat-input.tsx',
  'components/builder/gdrive-composer.tsx',
]

/** [the text the file has now, the text it had before] for the edits that are not pure insertions. */
export const KNOWLEDGE_SEARCH_REWRITES = {
  'components/builder/gdrive-composer.tsx': [
    [
      '        {!STUDIO_KNOWLEDGE_SEARCH_ON && ( // KNOWLEDGE-SEARCH\n          <DropdownMenuItem data-gdrive-menu-item="drive" disabled={busy} onSelect={() => onAddFromDrive()}>\n            <DriveIcon />Add from Google Drive\n          </DropdownMenuItem>\n        )}\n',
      '        <DropdownMenuItem data-gdrive-menu-item="drive" disabled={busy} onSelect={() => onAddFromDrive()}>\n          <DriveIcon />Add from Google Drive\n        </DropdownMenuItem>\n',
    ],
    [
      '      <Dialog open={gdrive.connectOpen && !STUDIO_KNOWLEDGE_SEARCH_ON /* KNOWLEDGE-SEARCH: no connect prompt */} onOpenChange',
      '      <Dialog open={gdrive.connectOpen} onOpenChange',
    ],
  ],
}

/** The older proofs this change teaches (a stub line, an import and one wrapped call): the marked lines come out, the rewrite goes back. */
export const KNOWLEDGE_SEARCH_PIN_FILES = ['scripts/test-studio-connectors-gdrive-composer.mjs', 'scripts/test-studio-researcher-owner-proof.mjs', 'scripts/test-studio-call-painted-boxes.mjs']
export const KNOWLEDGE_SEARCH_PIN_REWRITES = {
  'scripts/test-studio-researcher-owner-proof.mjs': [
    ['assert.equal(stripResearcherOwnerProof(file, stripKnowledgeSearch(file, source)) === base,', 'assert.equal(stripResearcherOwnerProof(file, source) === base,'],
  ],
  'scripts/test-studio-call-painted-boxes.mjs': [
    ['const issued = stripStudioCallTile(relative, stripKnowledgeSearch(relative, current) + suffix)', 'const issued = stripStudioCallTile(relative, current + suffix)'],
  ],
}

/** New files (no base text to put back). */
export const KNOWLEDGE_SEARCH_NEW_FILES = [
  'lib/studio-knowledge-search.ts',
  'lib/knowledge-local.ts',
  'components/builder/studio-knowledge-search.tsx',
  'scripts/studio-knowledge-search-strip.mjs',
  'scripts/test-studio-knowledge-search.mjs',
]

/** Every file this change's commits touch: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const KNOWLEDGE_SEARCH_SCOPE_FILES = new Set([
  ...KNOWLEDGE_SEARCH_FILES, ...KNOWLEDGE_SEARCH_NEW_FILES, ...KNOWLEDGE_SEARCH_PIN_FILES,
  'components/studio-sections-v2/knowledge/studio.tsx', 'components/studio-sections-v2/knowledge/knowledge.css',
  'scripts/test-studio-sv2-knowledge.mjs', 'scripts/studio-later-changes.mjs', 'package.json',
])

/** The file without this change's edits: the two rewrites put back, then every marked line taken out. Any other file is returned as it is. */
export function stripKnowledgeSearch(rel, text) {
  if (typeof text === 'string' && rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\('\.\/studio-knowledge-search-strip\.mjs'\).*\/\/ LATER-CHANGE: KNOWLEDGE WP-8,.*\n/gm, '')
  if (typeof text !== 'string' || !(KNOWLEDGE_SEARCH_FILES.includes(rel) || KNOWLEDGE_SEARCH_PIN_FILES.includes(rel))) return text
  let out = text
  for (const [has, was] of [...(KNOWLEDGE_SEARCH_REWRITES[rel] || []), ...(KNOWLEDGE_SEARCH_PIN_REWRITES[rel] || [])]) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !KNOWLEDGE_SEARCH_MARKER_RE.test(line)).join('\n')
}
