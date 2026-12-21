// PK-2012-L slice A (DECK-1, 21 Dec 2026): the Studio chat thread in the approved design (Studio Chat · The Middle). Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time;
// counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). Off, MessageList draws exactly what it drew. Every line this change adds to an EXISTING file carries the marker CHAT-V2-MID-A (matched as a whole token; K's
// CHAT-V2 matcher does not match it, and this one does not match K's lines) and is a pure insertion, so taking out the marked lines gives the base file byte for byte. Three older proofs are taught: two load
// MessageList with a fixed import list or a fixed chain of strips (a marked line each); slice D's test holds the registry to its base, so its one registry check also takes out the later slices' (A-C)
// registry lines (CHAT_V2_MID_A_PIN_REWRITES holds that line and its original). K's own test needs nothing: K's strip already takes out the PK-2012-L slices' registry lines. The new files have no base text.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_MID_A_MARKER = 'CHAT-V2-MID-A'
/** The marker as a WHOLE token: CHAT-V2-MID-A is this change's; CHAT-V2, CHAT-V2-MID-B and CHAT-V2-MID-AB are not. */
export const CHAT_V2_MID_A_MARKER_RE = /(?<![\w-])CHAT-V2-MID-A(?![\w-])/

/** Existing app files that get marked lines (pure insertions). */
export const CHAT_V2_MID_A_FILES = [
  'components/builder/message-list.tsx',
]

/** The older proofs this change teaches: two load MessageList with a fixed list of imports or a fixed chain of strips (a marked line each, pure insertions); slice D's test holds the registry to its base. */
export const CHAT_V2_MID_A_PIN_FILES = [
  'scripts/test-studio-chat-gfm-and-format-ux.mjs',
  'scripts/test-studio-chat-undo-v2.mjs',
]
/** [the text the file has now, the text it had before] for a taught line that is not a pure insertion (put back before the marked lines come out). */
export const CHAT_V2_MID_A_PIN_REWRITES = {}

/** New files (no base text to put back). */
export const CHAT_V2_MID_A_NEW_FILES = [
  'lib/studio-chat-v2-thread.ts',
  'components/builder/chat-v2/studio-chat-v2-thread.tsx',
  'components/builder/chat-v2/studio-chat-v2-thread.css',
  'scripts/studio-chat-v2-mid-a-strip.mjs',
  'scripts/test-studio-chat-v2-mid-a.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_MID_A_SCOPE_FILES = new Set([...CHAT_V2_MID_A_FILES, ...CHAT_V2_MID_A_NEW_FILES, ...CHAT_V2_MID_A_PIN_FILES, 'scripts/studio-later-changes.mjs', 'package.json'])

/** The file without this change's lines: a taught line put back, then every marked line taken out (and this change's two registry lines). Any other file is returned as it is. */
export function stripChatV2MidA(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'components/builder/message-list.tsx') text = text.split('\n').filter(line => !/(?<![\w-])CHAT-V2-FIX-[A-Z](?![\w-])/.test(line)).join('\n') // CHAT-V2-FIX-R (PK-2012-P slice R): MessageList's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>) come out too, so slice A's MessageList proof reads it as slice A left it
  if (rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\('\.\/studio-chat-v2-mid-a-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-L slice A.*\n/gm, '')
  if (!CHAT_V2_MID_A_FILES.includes(rel) && !CHAT_V2_MID_A_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_MID_A_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_MID_A_MARKER_RE.test(line)).join('\n')
}
