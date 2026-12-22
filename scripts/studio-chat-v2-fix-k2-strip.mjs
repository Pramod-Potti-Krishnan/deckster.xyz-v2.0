// PK-2012-P slice K2 (DECK-1, 21 Dec 2026): a small follow-up to slice K (F10). PK saw "Felix PRIMARY" in Settings > Profile > Companions and "with Maya" in the new chat: the companions GET answers Felix both for "chose
// Felix" and for "chose nothing" (its fallback), and Settings drew that answer as it came. PK's ruling: the companion is chosen only in Settings, default Maya, locked per chat. With the Studio chat on, Settings' Companions section
// now asks the SAME question the chat asks (GET /api/avatar/companion-choice, read by slice K's readCompanionChoice through ONE shared reader, fetchCompanionChoice) and draws MAYA as the PRIMARY card until the account has
// chosen one; a choice (the "Make primary" press, the existing PATCH, unchanged) is drawn as it is. /studio/companions (the list of the owner's own companions) marks no primary, so it needs nothing.
// Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No new flag. Off, every file draws and does exactly what it did.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-K2 (matched as a whole token: slice K's CHAT-V2-FIX-K matcher, the PK-2012-L slices' and the other PK-2012-P slices' do not match it,
// and this one matches none of theirs). They are pure insertions except the lines in CHAT_V2_FIX_K2_REWRITES (each holds its text now and the text it had): putting those back and taking out the marked lines gives
// the base file byte for byte. The one reader of the choice route replaces slice K's three inline lines in the account store (same request, same strict reading; a failed request is "not answered", as it was).
// The older strips and proofs that read the registry and package.json (or the files slice K proved untouched) are taught with marked lines of their own (CHAT_V2_FIX_K2_PIN_FILES), each put back by REWRITES or removed here.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

import { stripChatV2FixW } from './studio-chat-v2-fix-w-strip.mjs' // CHAT-V2-FIX-W (PK-2012-P slice W): slice W's lines come out of every file the older proofs read through this strip (they all read through it; slice W's strip is plain node too)
export const CHAT_V2_FIX_K2_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_K2_MARKER = 'CHAT-V2-FIX-K2'
/** The marker as a WHOLE token: CHAT-V2-FIX-K2 is this change's; CHAT-V2-FIX-K, CHAT-V2-FIX-M, CHAT-V2-MID-C and CHAT-V2-FIX-K2X are not. */
export const CHAT_V2_FIX_K2_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-K2(?![\w-])/
/** In the older proofs this change teaches, a line of this change carries the marker as a COMMENT. */
export const CHAT_V2_FIX_K2_PIN_LINE_RE = /\/\/ CHAT-V2-FIX-K2(?![\w-])/

const LIB = 'lib/studio-companion.ts'
const SECTION = 'components/settings/profile-companions-section.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing files that get marked lines. */
export const CHAT_V2_FIX_K2_FILES = [LIB, SECTION]

/** The older strips this change widens, a marked line each (the registry line and the package.json line of slice K2 come out in them too: their rules take a one-character slice name only). */
const CHAT_V2_FIX_K2_STRIPS = [
  'scripts/studio-chat-v2-strip.mjs',
  'scripts/studio-chat-v2-mid-c-strip.mjs',
]
/** The older proofs this change teaches: each reads its files through one rewritten line (`read`) and one import, so slice K2's registry, package.json and strip lines are not "added lines" to them. */
const CHAT_V2_FIX_K2_PROOFS = [
  'scripts/test-studio-chat-v2-mid-c.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
  'scripts/test-studio-chat-v2-fix-m.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
  'scripts/test-studio-chat-v2-fix-k.mjs',
  'scripts/test-studio-chat-v2-mid-b.mjs',
  'scripts/test-studio-chat-v2-fix-r.mjs',
]
export const CHAT_V2_FIX_K2_PIN_FILES = [...CHAT_V2_FIX_K2_STRIPS, ...CHAT_V2_FIX_K2_PROOFS]

const READ_NOW = "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"
const READ_WAS = "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"

/** [the text the line has now, the text it had before] for the marked lines that are not pure insertions (put back before the marked lines come out). */
export const CHAT_V2_FIX_K2_REWRITES = {
  [LIB]: [
    ["            choice = await fetchCompanionChoice(fetchFn) // CHAT-V2-FIX-K2: the one reader of the choice route (Settings' Companions section asks the same way)",
      "            const asked = await fetchFn(COMPANION_CHOICE_ROUTE, init) // CHAT-V2-FIX-K\n            const askedStatus = asked && typeof asked.status === 'number' ? asked.status : 0 // CHAT-V2-FIX-K\n            choice = readCompanionChoice(askedStatus, askedStatus === 200 ? await asked.json() : null) // CHAT-V2-FIX-K"],
  ],
  ...Object.fromEntries(CHAT_V2_FIX_K2_PROOFS.map(rel => [rel, [[READ_NOW, READ_WAS]]])),
  'scripts/test-studio-chat-v2-fix-r.mjs': [ // slice R's test also reads its identity block through slice K's strip (its own `read`, one line): slice K2's lines come out first there too
    [READ_NOW, READ_WAS],
    ["  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first",
      "  const read = rel => stripChatV2FixK(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines"],
  ],
  [SECTION]: [
    ["    void withCompanionChoice(fetchProfileCompanions(fetchImpl), fetchImpl).then((result) => { // CHAT-V2-FIX-K2: the same read; with the Studio chat on, the primary is what the chat will use (Maya until chosen)",
      "    void fetchProfileCompanions(fetchImpl).then((result) => {"],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_K2_NEW_FILES = [
  'scripts/studio-chat-v2-fix-k2-strip.mjs',
  'scripts/test-studio-chat-v2-fix-k2.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_K2_SCOPE_FILES = new Set([...CHAT_V2_FIX_K2_FILES, ...CHAT_V2_FIX_K2_PIN_FILES, ...CHAT_V2_FIX_K2_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a rewritten line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixK2(rel, text) {
  if (typeof text !== 'string') return text
  text = stripChatV2FixW(rel, text) // CHAT-V2-FIX-W (PK-2012-P slice W): slice W's registry, package.json and box lines come out first, so every proof that reads through this strip sees the files without them
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-k2-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K2\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-k2": "node scripts\/test-studio-chat-v2-fix-k2\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_K2_FILES.includes(rel) && !CHAT_V2_FIX_K2_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_K2_REWRITES[rel] || []) out = out.replace(has, () => was)
  const marked = CHAT_V2_FIX_K2_PIN_FILES.includes(rel) ? CHAT_V2_FIX_K2_PIN_LINE_RE : CHAT_V2_FIX_K2_MARKER_RE
  return out.split('\n').filter(line => !marked.test(line)).join('\n')
}
