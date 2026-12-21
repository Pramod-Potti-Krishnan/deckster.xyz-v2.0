// PK-2012-K (DECK-1, 21 Dec 2026): the Studio chat panel's new top bar and bottom box. Flag NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL).
// Off, the Builder page and the composer are byte for byte what they were. Every line this change adds to an EXISTING app file carries the marker CHAT-V2 (matched as a whole token) and is a pure insertion,
// so taking out the marked lines gives the base file byte for byte. Three older proofs are taught (a marked import or stub line each, and in two of them one call wrapped): CHAT_V2_PIN_REWRITES holds the wrapped
// text and the original, so putting it back and taking out the marked lines gives their base text too. The new files have no base text.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_MARKER = 'CHAT-V2'
/** The marker as a WHOLE token: CHAT-V2 is this change's; STUDIO-CHAT-V2 and CHAT-V2X are not. */
export const CHAT_V2_MARKER_RE = /(?<![\w-])CHAT-V2(?![\w-])/

/** Existing files that get marked lines (pure insertions). */
export const CHAT_V2_FILES = [
  'app/builder/page.tsx',
  'components/builder/chat-input.tsx',
]

/** The older proofs this change teaches: they read the composer or the Builder page against an earlier commit, or load the composer with a fixed list of imports. */
export const CHAT_V2_PIN_FILES = [
  'scripts/test-studio-connectors-gdrive-composer.mjs',
  'scripts/test-studio-call-painted-boxes.mjs',
  'scripts/test-studio-knowledge-wp7b.mjs',
]
/** [the text the file has now, the text it had before] for the taught lines that are not pure insertions. */
export const CHAT_V2_PIN_REWRITES = {
  'scripts/test-studio-call-painted-boxes.mjs': [
    ['const issued = stripStudioCallTile(relative, stripChatV2(relative, stripKnowledgeSearch(relative, current)) + suffix)', 'const issued = stripStudioCallTile(relative, stripKnowledgeSearch(relative, current) + suffix)'],
  ],
  'scripts/test-studio-knowledge-wp7b.mjs': [
    ['eq(undoKnowledgeTitle(rel, stripChatV2(rel, read(rel))), baseSource(rel), rel +', 'eq(undoKnowledgeTitle(rel, read(rel)), baseSource(rel), rel +'],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_NEW_FILES = [
  'lib/studio-chat-v2.ts',
  'components/builder/chat-v2/studio-chat-v2-header.tsx',
  'components/builder/chat-v2/studio-chat-v2-box.tsx',
  'components/builder/chat-v2/studio-chat-v2-template.tsx',
  'components/builder/chat-v2/studio-chat-v2.css',
  'scripts/studio-chat-v2-strip.mjs',
  'scripts/test-studio-chat-v2.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_SCOPE_FILES = new Set([...CHAT_V2_FILES, ...CHAT_V2_NEW_FILES, ...CHAT_V2_PIN_FILES, 'scripts/studio-later-changes.mjs', 'package.json'])

/** The file without this change's lines: a taught call put back, then every marked line taken out (and this change's two registry lines). Any other file is returned as it is. */
export function stripChatV2(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') text = text.replace(/^.*import\('\.\/studio-chat-v2-fix-[a-z]-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice [A-Z]\b.*\n/gm, '') // CHAT-V2-FIX-M (PK-2012-P): the registry lines of the PK-2012-P slices (fix-a to fix-z) come out here too, in the shape the page rule below already takes, so K's test and every older proof that reads the registry through this strip need no change per slice
  if (rel === 'scripts/studio-later-changes.mjs') text = text.replace(/^.*import\('\.\/studio-chat-v2-fix-k2-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K2\b.*\n/gm, '') // CHAT-V2-FIX-K2 (PK-2012-P slice K2): its registry lines (the name has two characters, so the fix-[a-z] rule above does not take them) come out here too
  if (rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\('\.\/studio-chat-v2-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-K.*\n/gm, '').replace(/^.*import\('\.\/studio-chat-v2-mid-[a-d]-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-L slice [A-D]\b.*\n/gm, '') // PK-2012-L: the later slices of this switch (A-D) register in the same list after K; the older proofs that read the registry through this strip (the call tile's) see the change as it was before them too
  if (rel === 'app/builder/page.tsx' || rel === 'hooks/use-deckster-websocket-v2.ts') text = text.split('\n').filter(line => !/(?<![\w-])CHAT-V2-(?:MID-[A-D]|FIX-[A-Z])(?![\w-])/.test(line)).join('\n') // CHAT-V2-MID-B (PK-2012-L, widened for PK-2012-P): the page lines of the later slices (marked CHAT-V2-MID-A to -D, CHAT-V2-FIX-A to -Z) come out too, so K's page proof reads the page as K left it; CHAT-V2-FIX-R (PK-2012-P slice R): the Director hook's marked lines of the PK-2012-P slices come out too
  if (!CHAT_V2_FILES.includes(rel) && !CHAT_V2_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_MARKER_RE.test(line)).join('\n')
}
