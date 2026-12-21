// PK-2012-L slice C (DECK-1, 21 Dec 2026): the held build, the live lines and the page's own lines of the Studio chat, in the approved design (Studio Chat · The Middle: U4, U5, U8, U9,
// U17, U22, U23). Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). Off, every file draws and does
// exactly what it did. Every line this change adds to an EXISTING file carries the marker CHAT-V2-MID-C (matched as a whole token; K's CHAT-V2 matcher and the other slices' matchers do not
// match it, and this one matches none of theirs) and is a pure insertion, so taking out the marked lines gives the base file byte for byte. The older proofs this change teaches are listed in
// CHAT_V2_MID_C_PIN_FILES: a marked line each, or one line wrapped (CHAT_V2_MID_C_PIN_REWRITES holds the wrapped text and its original), so putting it back and taking out the marked lines gives
// their text too. K's own test needs nothing: K's strip already takes out the PK-2012-L slices' registry lines and the Builder page's CHAT-V2-MID-A to -D lines.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_MID_C_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_MID_C_MARKER = 'CHAT-V2-MID-C'
/** The marker as a WHOLE token: CHAT-V2-MID-C is this change's; CHAT-V2, CHAT-V2-MID-A, -B, -D and CHAT-V2-MID-CX are not. */
export const CHAT_V2_MID_C_MARKER_RE = /(?<![\w-])CHAT-V2-MID-C(?![\w-])/

/** Existing app files that get marked lines (pure insertions). */
export const CHAT_V2_MID_C_FILES = [
  'app/builder/page.tsx',
  'lib/studio-chat-clean.ts',
  'components/builder/chat/studio-chat-clean.tsx',
  'components/builder/chat/studio-chat-clean-order.tsx',
  'components/template-ingest-review-cards.tsx',
]

/** The older proofs this change teaches: slices A, B and D hold the registry, package.json or the Builder page to their base, so each reads them past this change's lines first. */
export const CHAT_V2_MID_C_PIN_FILES = [
  'scripts/test-studio-chat-v2-mid-a.mjs',
  'scripts/test-studio-chat-v2-mid-b.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
]
/** [the text the file has now, the text it had before] for the taught lines that are not pure insertions (put back before the marked lines come out). */
export const CHAT_V2_MID_C_PIN_REWRITES = {
  'scripts/test-studio-chat-v2-mid-a.mjs': [
    ["    const text = stripChatV2MidC(rel, rel in o ? o[rel] : read(rel)) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's registry and package.json lines come out first",
      '    const text = rel in o ? o[rel] : read(rel)'],
  ],
  'scripts/test-studio-chat-v2-mid-b.mjs': [
    ["    const now = stripChatV2MidC(rel, text(rel)), base = baseSource(rel) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's page, registry and package.json lines come out first",
      '    const now = text(rel), base = baseSource(rel)'],
  ],
  'scripts/test-studio-chat-v2-mid-d.mjs': [
    ["  const text = stripChatV2MidC(REGISTRY, read(REGISTRY)) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's two registry lines come out first",
      '  const text = read(REGISTRY)'],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_MID_C_NEW_FILES = [
  'lib/studio-chat-v2-mid-c.ts',
  'components/builder/chat-v2/studio-chat-v2-mid-c.tsx',
  'components/builder/chat-v2/studio-chat-v2-mid-c.css',
  'scripts/studio-chat-v2-mid-c-strip.mjs',
  'scripts/test-studio-chat-v2-mid-c.mjs',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_MID_C_SCOPE_FILES = new Set([...CHAT_V2_MID_C_FILES, ...CHAT_V2_MID_C_NEW_FILES, ...CHAT_V2_MID_C_PIN_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a taught line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2MidC(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-chat-v2-fix-k2-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K2\b.*\n/gm, '') // CHAT-V2-FIX-K2 (PK-2012-P slice K2): its registry line (the name has two characters, so the fix-[a-z] rule below does not take it) comes out here too
  if (rel === 'package.json') text = text.replace(/^ {4}"test:studio-chat-v2-fix-k2": "node scripts\/test-studio-chat-v2-fix-k2\.mjs",\n/gm, '') // CHAT-V2-FIX-K2 (PK-2012-P slice K2): and its package.json script line
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-(?:mid-c|fix-[a-z])-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-(?:L slice C|P slice [A-Z])\b.*\n/gm, '') // PK-2012-P: the registry lines of the PK-2012-P slices (fix-a to fix-z) come out here too, so the older identity checks that call this strip first need no change
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-(?:mid-c|fix-[a-z])": "node scripts\/test-studio-chat-v2-(?:mid-c|fix-[a-z])\.mjs",\n/gm, '') // PK-2012-P: and the package.json script lines of the PK-2012-P slices
  if (rel === 'app/builder/page.tsx') text = text.split('\n').filter(line => !/(?<![\w-])CHAT-V2-FIX-[A-Z](?![\w-])/.test(line)).join('\n') // PK-2012-P: the page lines of the PK-2012-P slices (marked CHAT-V2-FIX-A to -Z) come out here too, as in K's strip, so slice B's and slice C's identity checks (which read the page through this strip) need no change
  if (!CHAT_V2_MID_C_FILES.includes(rel) && !CHAT_V2_MID_C_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_MID_C_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_MID_C_MARKER_RE.test(line)).join('\n')
}
