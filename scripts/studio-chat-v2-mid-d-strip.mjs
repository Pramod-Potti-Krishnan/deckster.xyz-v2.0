// PK-2012-L slice D (DECK-1, 21 Dec 2026): the Studio chat thread's welcome states (U2 first visit, U3 an open deck with no history) and calls that default to Maya (U16).
// Behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No flag of its own.
// Off, the two app files are byte for byte what they were. Every line this change adds to an EXISTING file carries the marker CHAT-V2-MID-D (a whole token; K's CHAT-V2 matcher does not match it, and this one does
// not match K's) and is a pure insertion, so taking out the marked lines gives the base file byte for byte. The older proofs that compose K's strip with other changes' (the call tile's, which reads the registry) are
// taught through ONE changed line in K's own strip (scripts/studio-chat-v2-strip.mjs: it also takes out the PK-2012-L slices' registry lines); no older test file is edited.
// the registry now also holds the PK-2012-L slices' lines, which K's strip takes out too). The new files have no base text.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_MID_D_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_MID_D_MARKER = 'CHAT-V2-MID-D'
/** The marker as a WHOLE token: CHAT-V2-MID-D is this slice's; CHAT-V2 (K), CHAT-V2-MID-A / B / C and CHAT-V2-MID-DX are not. */
export const CHAT_V2_MID_D_MARKER_RE = /(?<![\w-])CHAT-V2-MID-D(?![\w-])/

/** Existing app files that get marked lines (pure insertions). */
export const CHAT_V2_MID_D_FILES = [
  'components/builder/chat/studio-welcome.tsx',
  'lib/studio-voice-call-ui.ts',
]

/** New files (no base text to put back). */
export const CHAT_V2_MID_D_NEW_FILES = [
  'lib/studio-chat-v2-mid-d.ts',
  'components/builder/chat-v2/studio-chat-v2-welcome.tsx',
  'components/builder/chat-v2/studio-chat-v2-welcome.css',
  'scripts/studio-chat-v2-mid-d-strip.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
]

/** K's strip: one line changed (it also takes out the PK-2012-L slices' registry lines). */
export const CHAT_V2_MID_D_K_STRIP = 'scripts/studio-chat-v2-strip.mjs'

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_MID_D_SCOPE_FILES = new Set([...CHAT_V2_MID_D_FILES, ...CHAT_V2_MID_D_NEW_FILES, CHAT_V2_MID_D_K_STRIP, 'scripts/studio-later-changes.mjs', 'package.json'])

/** The file without this change's lines: every marked line taken out (and this change's two registry lines). Any other file is returned as it is. */
export function stripChatV2MidD(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\('\.\/studio-chat-v2-mid-d-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-L slice D.*\n/gm, '')
  if (!CHAT_V2_MID_D_FILES.includes(rel)) return text
  return text.split('\n').filter(line => !CHAT_V2_MID_D_MARKER_RE.test(line)).join('\n')
}
