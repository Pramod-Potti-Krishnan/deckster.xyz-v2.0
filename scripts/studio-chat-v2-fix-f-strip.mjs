// PK-2012-P slice F (DECK-1, 21 Dec 2026): F3 of "Studio Chat · Fix Plan", an old deck reopened keeps its earlier conversation. A reopened deck whose saved rows hold none of Maya's lines asks Director
// for its history (skip_history=false, computed from the restored rows, not only the tab's cache); Director's replays that repeat nothing saved are saved once (slice R's pairing keeps the rest single); when
// neither store has a trail, one quiet line at the top of the thread says so; a saved outline or deck-ready frame the thread would draw as nothing is one quiet line. lib/studio-chat-v2-trail.ts holds the rules.
// Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No new flag. Off, every file does exactly what it did.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-F (matched as a whole token: K's CHAT-V2 matcher, the PK-2012-L slices' CHAT-V2-MID-A to -D and the other PK-2012-P
// slices' CHAT-V2-FIX-<X> do not match it, and this one matches none of theirs) and is a pure insertion, so taking out the marked lines gives the base file byte for byte. Registered in
// scripts/studio-later-changes.mjs (two lines) and package.json (one line); the older strips' rules for the PK-2012-P slices (a one-letter slice name) already take those three lines out.
// Six older proofs are taught as slice K2 taught them: one import and their `read` line rewritten so files are read without this change's lines first (CHAT_V2_FIX_F_PIN_FILES; each rewritten line is in
// CHAT_V2_FIX_F_REWRITES with the text it had, and is put back before the marked lines come out). Slices R, V, K and K2's proofs compare files with their own base and already read through the later
// slices' strips (W, S): this change's strip is composed innermost, so it runs first and the later strips see the files exactly as they are without this change. Slices S's and W's proofs read the files
// as they are: they now read through this strip, so they see uat as it was before this change.
// Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_F_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_F_MARKER = 'CHAT-V2-FIX-F'
/** The marker as a WHOLE token: CHAT-V2-FIX-F is this change's; CHAT-V2, CHAT-V2-MID-A to -D, CHAT-V2-FIX-M, -R, -V, -K, -K2, -W, -S and CHAT-V2-FIX-FX are not. */
export const CHAT_V2_FIX_F_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-F(?![\w-])/

/** Existing app files that get marked lines (pure insertions), each line behind studioChatV2On() (or inside the v2 thread, which is drawn only with the switch on). */
export const CHAT_V2_FIX_F_FILES = [
  'hooks/use-builder-session.ts',
  'hooks/use-session-persistence.ts',
  'hooks/use-deckster-websocket-v2.ts',
  'components/builder/chat-v2/studio-chat-v2-thread.tsx',
]

/** The older proofs this change teaches: one import and one rewritten `read` line each (slice R's test has a second, its identity block's own `read`). */
export const CHAT_V2_FIX_F_PIN_FILES = [
  'scripts/test-studio-chat-v2-fix-r.mjs',
  'scripts/test-studio-chat-v2-fix-k.mjs',
  'scripts/test-studio-chat-v2-fix-k2.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs', // slice V's proof reads slice R's (which this change teaches)
  'scripts/test-studio-chat-v2-fix-s.mjs', // slice S's proof holds the thread and slices K, K2, R and V's proofs to its base
  'scripts/test-studio-chat-v2-fix-w.mjs', // slice W's proof holds slice K2's proof, the registry and package.json to its base
]
/** In the proofs this change teaches, a line of this change carries the marker as a COMMENT. */
export const CHAT_V2_FIX_F_PIN_LINE_RE = /\/\/ CHAT-V2-FIX-F(?![\w-])/

/** [the text the line has now, the text it had before] for the rewritten lines in the taught proofs (put back before the marked lines come out). */
export const CHAT_V2_FIX_F_REWRITES = {
  'scripts/test-studio-chat-v2-fix-r.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out first",
      "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"],
    ["  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those",
      "  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them"],
  ],
  'scripts/test-studio-chat-v2-fix-k.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them"],
  ],
  'scripts/test-studio-chat-v2-fix-k2.mjs': [
    ["const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's lines (registry, package.json, thread, and its lines in the older proofs it teaches) // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those",
      "const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's lines (registry, package.json, thread, and its lines in the older proofs it teaches)"],
  ],
  'scripts/test-studio-chat-v2-fix-v.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them"],
  ],
  'scripts/test-studio-chat-v2-fix-s.mjs': [
    ["const read = rel => stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught)",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
  'scripts/test-studio-chat-v2-fix-w.mjs': [
    ["const read = rel => stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them)",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_F_NEW_FILES = [
  'lib/studio-chat-v2-trail.ts',
  'scripts/studio-chat-v2-fix-f-strip.mjs',
  'scripts/test-studio-chat-v2-fix-f.mjs',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_F_SCOPE_FILES = new Set([...CHAT_V2_FIX_F_FILES, ...CHAT_V2_FIX_F_PIN_FILES, ...CHAT_V2_FIX_F_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a rewritten line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixF(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-f-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice F\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-f": "node scripts\/test-studio-chat-v2-fix-f\.mjs",\n/gm, '')
  if (CHAT_V2_FIX_F_PIN_FILES.includes(rel)) {
    let out = text
    for (const [has, was] of CHAT_V2_FIX_F_REWRITES[rel]) out = out.replace(has, () => was)
    return out.split('\n').filter(line => !CHAT_V2_FIX_F_PIN_LINE_RE.test(line)).join('\n')
  }
  if (!CHAT_V2_FIX_F_FILES.includes(rel)) return text
  return text.split('\n').filter(line => !CHAT_V2_FIX_F_MARKER_RE.test(line)).join('\n')
}
