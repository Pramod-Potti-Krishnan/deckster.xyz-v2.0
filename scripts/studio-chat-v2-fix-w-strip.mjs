// PK-2012-P slice W (DECK-1, 22 Dec 2026; PK-2012-R truth trace, CHIEF CA2-574): Web search is OFF by default in the new Studio chat's Advanced options. The truth trace found that the new chat sends data.web_search = true on every new
// chat (PK-2012-L2's default, applied by the box's first-load effect) where the old chat sent false, and with Web on the Director researches even for Light and Medium, so a brief's own figures competed with web research.
// This change adds its OWN build flag: NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF (exact "true", default off, build-time; it counts only where PK-2012-K's switch counts: NEXT_PUBLIC_STUDIO_CHAT_V2 and NEXT_PUBLIC_STUDIO_V4_SHELL).
// With it on: Web search starts off, the remembered choices move to a new storage key (prefs.v2: the old record that holds web:true is ignored), and the Advanced footnote says Web search is off by default. With it off: nothing changes.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-W (matched as a whole token: PK-2012-K's CHAT-V2, the L slices' CHAT-V2-MID-A to -D and the other PK-2012-P slices' CHAT-V2-FIX-R, -M, -V, -K, -K2 do not match it, and
// it matches none of theirs). In the message box (slice K's file) every marked line is a pure insertion, so taking the marked lines out gives the box byte for byte. The older proofs that hold the box to its earlier text (slice K's and slice M's)
// read it through this strip first (CHAT_V2_FIX_W_PIN_FILES: a marked import and one rewritten `read` line each, put back by CHAT_V2_FIX_W_REWRITES).
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_W_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF'
export const CHAT_V2_FIX_W_MARKER = 'CHAT-V2-FIX-W'
/** The marker as a WHOLE token: CHAT-V2-FIX-W is this change's; CHAT-V2-FIX-V, CHAT-V2-FIX-M, CHAT-V2-MID-C and CHAT-V2-FIX-WX are not. */
export const CHAT_V2_FIX_W_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-W(?![\w-])/
/** In the older proofs this change teaches, a line of this change carries the marker as a COMMENT. */
export const CHAT_V2_FIX_W_PIN_LINE_RE = /\/\/ CHAT-V2-FIX-W(?![\w-])/

const BOX = 'components/builder/chat-v2/studio-chat-v2-box.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing files that get marked lines (pure insertions). */
export const CHAT_V2_FIX_W_FILES = [BOX]

/** The older strip and proof this change teaches (the lines it adds there are marked as comments): every older proof reads its files through slice K2's strip, so slice W's lines come out there, once, and no older proof is edited;
 * slice K2's own proof holds the registry and package.json to its base, so it reads them through this strip. */
export const CHAT_V2_FIX_W_PIN_FILES = ['scripts/studio-chat-v2-fix-k2-strip.mjs', 'scripts/test-studio-chat-v2-fix-k2.mjs']

/** [the text a line has now, the text it had before] for the taught lines that are not pure insertions (put back before the marked lines come out). */
export const CHAT_V2_FIX_W_REWRITES = {
  'scripts/test-studio-chat-v2-fix-k2.mjs': [
    ["const read = rel => stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines (its registry, package.json and message box lines)",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_W_NEW_FILES = [
  'lib/studio-chat-v2-fix-w.ts',
  'scripts/studio-chat-v2-fix-w-strip.mjs',
  'scripts/test-studio-chat-v2-fix-w.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_W_SCOPE_FILES = new Set([...CHAT_V2_FIX_W_FILES, ...CHAT_V2_FIX_W_PIN_FILES, ...CHAT_V2_FIX_W_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a taught line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixW(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-w-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice W\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-w": "node scripts\/test-studio-chat-v2-fix-w\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_W_FILES.includes(rel) && !CHAT_V2_FIX_W_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_W_REWRITES[rel] || []) out = out.replace(has, () => was)
  const marked = CHAT_V2_FIX_W_PIN_FILES.includes(rel) ? CHAT_V2_FIX_W_PIN_LINE_RE : CHAT_V2_FIX_W_MARKER_RE
  return out.split('\n').filter(line => !marked.test(line)).join('\n')
}
