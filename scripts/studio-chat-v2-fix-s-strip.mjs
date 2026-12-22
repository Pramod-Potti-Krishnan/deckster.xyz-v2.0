// PK-2012-P slice S (DECK-1, 21 Dec 2026): the scroll regression PK found on UAT. A chat opened from Past chats (an in-app switch) was drawn in a thin strip under the header, white below, and did not scroll:
// the thread's end anchor was scrolled with the NATIVE scrollIntoView, which scrolls every scroll container up the chain, the overflow-hidden ScrollArea root too (it has a scroll range of its own: the
// thread's sr-only "You:" spans are laid out against it). Now the thread scrolls its viewport only (components/builder/chat-v2/studio-chat-v2-fix-s.ts, new) and keeps the root at 0.
// Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No new flag: the thread is drawn only with the switch on.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-S (matched as a whole token: the older strips' matchers and the other PK-2012-P slices' do not match it, and this one matches
// none of theirs). In the app they are pure insertions; four older proofs are taught by one rewritten `read` line each (CHAT_V2_FIX_S_REWRITES holds its old text) and one marked import: putting those back and
// taking out the marked lines gives the base file byte for byte.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_S_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_S_MARKER = 'CHAT-V2-FIX-S'
/** The marker as a WHOLE token: CHAT-V2-FIX-S is this change's; CHAT-V2-FIX-K, CHAT-V2-MID-C and CHAT-V2-FIX-SX are not. */
export const CHAT_V2_FIX_S_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-S(?![\w-])/
/** In the older proofs this change teaches, a line of this change carries the marker as a COMMENT. */
export const CHAT_V2_FIX_S_PIN_LINE_RE = /\/\/ CHAT-V2-FIX-S(?![\w-])/

const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing app files that get marked lines (pure insertions). */
export const CHAT_V2_FIX_S_FILES = [THREAD]

/** The older proofs this change teaches: four, as slice K2 taught them. Slice K's proof holds the thread to its base, slices R's and K2's proofs hold the registry and package.json to theirs, and slice V's proof
 *  holds slice R's proof to its base; each now reads its files past this change's lines first (one import added, one `read` line rewritten: CHAT_V2_FIX_S_REWRITES puts it back). */
export const CHAT_V2_FIX_S_PIN_FILES = [
  'scripts/test-studio-chat-v2-fix-k.mjs',
  'scripts/test-studio-chat-v2-fix-k2.mjs',
  'scripts/test-studio-chat-v2-fix-r.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
]

const K2_READ_NOW = "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them"
const K2_READ_WAS = "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"

/** [the text the line has now, the text it had before] for a taught line that is not a pure insertion (put back before the marked lines come out). The app lines are all pure insertions. */
export const CHAT_V2_FIX_S_REWRITES = {
  'scripts/test-studio-chat-v2-fix-k.mjs': [[K2_READ_NOW, K2_READ_WAS]],
  'scripts/test-studio-chat-v2-fix-v.mjs': [[K2_READ_NOW, K2_READ_WAS]],
  'scripts/test-studio-chat-v2-fix-k2.mjs': [["const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's lines (registry, package.json, thread, and its lines in the older proofs it teaches)",
    "const read = rel => stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines (its registry, package.json and message box lines)"]],
  'scripts/test-studio-chat-v2-fix-r.mjs': [["  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them",
    "  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first"]],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_S_NEW_FILES = [
  'components/builder/chat-v2/studio-chat-v2-fix-s.ts',
  'scripts/studio-chat-v2-fix-s-strip.mjs',
  'scripts/test-studio-chat-v2-fix-s.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_S_SCOPE_FILES = new Set([...CHAT_V2_FIX_S_FILES, ...CHAT_V2_FIX_S_PIN_FILES, ...CHAT_V2_FIX_S_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a rewritten line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixS(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-s-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice S\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-s": "node scripts\/test-studio-chat-v2-fix-s\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_S_FILES.includes(rel) && !CHAT_V2_FIX_S_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_S_REWRITES[rel] || []) out = out.replace(has, () => was)
  const marked = CHAT_V2_FIX_S_PIN_FILES.includes(rel) ? CHAT_V2_FIX_S_PIN_LINE_RE : CHAT_V2_FIX_S_MARKER_RE
  return out.split('\n').filter(line => !marked.test(line)).join('\n')
}
