// PK-2012-P slice R (DECK-1, 21 Dec 2026): F4 of "Studio Chat · Fix Plan", a reopened chat in order, your lines once, Maya's lines at the time she said them. Director's history replays (ids msg_hist_…)
// get Director's own time, are paired one to one with the live or saved row they repeat (same speaker and words, within 2 minutes, nearest first) and are then neither drawn nor saved again; a replay
// with no twin is kept at its own time and saved once, as before. Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL).
// Off, every file does exactly what it did. Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-R (matched as a whole token; K's CHAT-V2 matcher, the PK-2012-L slices'
// CHAT-V2-MID-A to -D and the other PK-2012-P slices' CHAT-V2-FIX-<X> do not match it, and this one matches none of theirs) and is a pure insertion, so taking out the marked lines gives the base
// file byte for byte. The older proofs this change teaches are listed in CHAT_V2_FIX_R_PIN_FILES (CHAT_V2_FIX_R_PIN_REWRITES holds each rewritten line and its original), so putting them back and
// taking out the marked lines gives their text too. Registered in scripts/studio-later-changes.mjs (two lines) and package.json (one line); slice C's strip takes those three lines out (PK-2012-P prep,
// PR 736). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_R_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_R_MARKER = 'CHAT-V2-FIX-R'
/** The marker as a WHOLE token: CHAT-V2-FIX-R is this change's; CHAT-V2, CHAT-V2-MID-A to -D, CHAT-V2-FIX-M, -V, -K and CHAT-V2-FIX-RX are not. */
export const CHAT_V2_FIX_R_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-R(?![\w-])/

/** Existing app files that get marked lines (pure insertions): the shared reload path, each line behind studioChatV2On(). */
export const CHAT_V2_FIX_R_FILES = [
  'lib/director-chat-history.ts',
  'hooks/use-deckster-websocket-v2.ts',
  'components/builder/message-list.tsx',
  'hooks/use-builder-session.ts',
]

/**
 * The older proofs this change teaches: each reads a file this change touches against an earlier commit, through a fixed chain of strips. The lines are written for every PK-2012-P slice (any CHAT-V2-FIX-<letter>
 * line comes out), so the later slices that touch the same files need not teach them again.
 *   - slice A's strip: slice A holds MessageList to its base through it (one marked line, a pure insertion);
 *   - K's strip, one line rewritten and moved up one: slice B's page filter, now above K's registry line, also takes out the Director hook's PK-2012-P lines (knowledge WP-7b reads the hook
 *     through this strip) and the PK-2012-P slices' registry lines (K's own registry check and the call tile's proof read the registry through it). It keeps slice B's marker, so slice B's and
 *     D's pins, which read K's strip past slice B's lines, see K's strip exactly as before; K's registry line is untouched;
 *   - slice C's proof: its added-line check counts the PK-2012-P slices' registry and package.json lines as registered (its strip already takes them out, PR 736; the check did not);
 *   - the researcher owner proof: it reads the Director hook through two named strips (one line rewritten).
 */
export const CHAT_V2_FIX_R_PIN_FILES = [
  'scripts/studio-chat-v2-mid-a-strip.mjs',
  'scripts/studio-chat-v2-strip.mjs',
  'scripts/test-studio-chat-v2-mid-c.mjs',
  'scripts/test-studio-researcher-owner-proof.mjs',
]
/** [the text the file has now, the text it had before] for the taught lines that are not pure insertions (put back before the marked lines come out; a pair may span lines). */
export const CHAT_V2_FIX_R_PIN_REWRITES = {
  'scripts/studio-chat-v2-strip.mjs': [ // two lines: slice B's filter (moved up one line and widened) and K's registry line, back to their order
    ["  if (rel === 'app/builder/page.tsx' || rel === 'hooks/use-deckster-websocket-v2.ts') text = text.split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-(?:MID-[A-D]|FIX-[A-Z])(?![\\w-])/.test(line)).join('\\n'); else if (rel === 'scripts/studio-later-changes.mjs') text = text.replace(/^.*import\\('\\.\\/studio-chat-v2-fix-[a-z]-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-P slice [A-Z]\\b.*\\n/gm, '') // CHAT-V2-MID-B (PK-2012-L, widened for PK-2012-P): the page lines of the later slices (marked CHAT-V2-MID-A to -D, CHAT-V2-FIX-A to -Z) come out too, so K's page proof reads the page as K left it; CHAT-V2-FIX-R (PK-2012-P slice R): moved above the registry line and widened, so it also takes the Director hook's PK-2012-P lines out (knowledge WP-7b reads the hook through this strip) and the PK-2012-P slices' registry lines (K's own registry check and the call tile's proof read the registry through it)\n  if (rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\\('\\.\\/studio-chat-v2-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-K.*\\n/gm, '').replace(/^.*import\\('\\.\\/studio-chat-v2-mid-[a-d]-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-L slice [A-D]\\b.*\\n/gm, '') // PK-2012-L: the later slices of this switch (A-D) register in the same list after K; the older proofs that read the registry through this strip (the call tile's) see the change as it was before them too\n",
      "  if (rel === 'scripts/studio-later-changes.mjs') return text.replace(/^.*import\\('\\.\\/studio-chat-v2-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-K.*\\n/gm, '').replace(/^.*import\\('\\.\\/studio-chat-v2-mid-[a-d]-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-L slice [A-D]\\b.*\\n/gm, '') // PK-2012-L: the later slices of this switch (A-D) register in the same list after K; the older proofs that read the registry through this strip (the call tile's) see the change as it was before them too\n  if (rel === 'app/builder/page.tsx') text = text.split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-(?:MID-[A-D]|FIX-[A-Z])(?![\\w-])/.test(line)).join('\\n') // CHAT-V2-MID-B (PK-2012-L, widened for PK-2012-P): the page lines of the later slices (marked CHAT-V2-MID-A to -D, CHAT-V2-FIX-A to -Z) come out too, so K's page proof reads the page as K left it\n"],
  ],
  'scripts/test-studio-chat-v2-mid-c.mjs': [
    ["    for (const line of added) ok(CHAT_V2_MID_C_MARKER_RE.test(line) || /PK-2012-L slice C\\b|test-studio-chat-v2-mid-c\\.mjs|PK-2012-P slice [A-Z]\\b|test-studio-chat-v2-fix-[a-z]\\.mjs/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`) // CHAT-V2-FIX-R (PK-2012-P slice R): the PK-2012-P slices' registry and package.json lines (slice C's strip already takes them out) count as registered, not as unmarked",
      "    for (const line of added) ok(CHAT_V2_MID_C_MARKER_RE.test(line) || /PK-2012-L slice C\\b|test-studio-chat-v2-mid-c\\.mjs/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)"],
  ],
  'scripts/test-studio-researcher-owner-proof.mjs': [
    ["    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)).join('\\n') // CHAT-V2-FIX-R (PK-2012-P slice R): the hook's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>, pure insertions) come out first",
      "    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')"],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_R_NEW_FILES = [
  'scripts/studio-chat-v2-fix-r-strip.mjs',
  'scripts/test-studio-chat-v2-fix-r.mjs',
  'scripts/test-director-history-replay-merge.mjs',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_R_SCOPE_FILES = new Set([...CHAT_V2_FIX_R_FILES, ...CHAT_V2_FIX_R_NEW_FILES, ...CHAT_V2_FIX_R_PIN_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a taught line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixR(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-r-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice R\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-r": "node scripts\/test-studio-chat-v2-fix-r\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_R_FILES.includes(rel) && !CHAT_V2_FIX_R_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_R_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_FIX_R_MARKER_RE.test(line)).join('\n')
}
