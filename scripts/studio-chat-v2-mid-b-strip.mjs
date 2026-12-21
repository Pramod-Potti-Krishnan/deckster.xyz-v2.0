// PK-2012-L slice B (DECK-1, 21 Dec 2026): the cards in the Studio chat thread, behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with
// NEXT_PUBLIC_STUDIO_V4_SHELL). Off, every existing card, the Builder page and the voice call are byte for byte what they were. Every line this change adds to an EXISTING app file carries the marker
// CHAT-V2-MID-B (matched as a whole token) and is a pure insertion, so taking out the marked lines gives the file as it was before this change. Older proofs that read those files as plain text are
// taught: a marked line each, or one call wrapped (CHAT_V2_MID_B_PIN_REWRITES holds the wrapped text and the original), so putting it back and taking out the marked lines gives their text too.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_MID_B_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_MID_B_MARKER = 'CHAT-V2-MID-B'
/** The marker as a WHOLE token: CHAT-V2-MID-B is this change's; CHAT-V2 (PK-2012-K) and CHAT-V2-MID-BX are not. */
export const CHAT_V2_MID_B_MARKER_RE = /(?<![\w-])CHAT-V2-MID-B(?![\w-])/

/** Existing app files that get marked lines (pure insertions). */
export const CHAT_V2_MID_B_FILES = [
  'app/builder/page.tsx',
  'components/builder/chat/question-card.tsx',
  'components/builder/agent-mode/agent-run-cards.tsx',
  'components/builder/chat/studio-undo-chip.tsx',
  'components/builder/chat/studio-bulk-edit-card.tsx',
  'components/builder/chat/studio-job-ledger-card.tsx',
  'components/builder/chat/studio-recovery-card.tsx',
  'components/builder/studio-blocked-send-notice.tsx',
  'lib/studio-voice-call-controller.ts',
]

/** The older proofs this change teaches: they read one of those files as plain text (or against an earlier commit) or load it with a fixed list of imports. */
export const CHAT_V2_MID_B_PIN_FILES = [
  'scripts/test-studio-job-ledger.mjs',
  'scripts/test-studio-chat-composer-recovery-answered.mjs',
  'scripts/test-studio-blocked-send-feedback.mjs',
  'scripts/test-studio-bulk-edit-prompt-text.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
  'scripts/studio-chat-v2-strip.mjs',
]
/** [the text the file has now, the text it had before] for the taught lines that are not pure insertions. */
export const CHAT_V2_MID_B_PIN_REWRITES = {
  'scripts/test-studio-chat-composer-recovery-answered.mjs': [
    ["const cardSource = stripChatV2MidB('components/builder/chat/studio-recovery-card.tsx', fs.readFileSync(path.join(root, 'components/builder/chat/studio-recovery-card.tsx'), 'utf8')) // CHAT-V2-MID-B (PK-2012-L slice B): this change's two import lines and one switch line come out first",
      "const cardSource = fs.readFileSync(path.join(root, 'components/builder/chat/studio-recovery-card.tsx'), 'utf8')"],
  ],
  'scripts/test-studio-blocked-send-feedback.mjs': [
    ["vm.runInNewContext(transpile(stripChatV2MidB('components/builder/studio-blocked-send-notice.tsx', read('components/builder/studio-blocked-send-notice.tsx'))), { // CHAT-V2-MID-B (PK-2012-L slice B): this change's two import lines and one switch line come out first",
      "vm.runInNewContext(transpile(read('components/builder/studio-blocked-send-notice.tsx')), {"],
  ],
  'scripts/test-studio-chat-v2-mid-d.mjs': [
    ["  const kStrip = CHAT_V2_MID_D_K_STRIP in o ? o[CHAT_V2_MID_D_K_STRIP] : stripChatV2MidB(CHAT_V2_MID_D_K_STRIP, read(CHAT_V2_MID_D_K_STRIP)), kBase = baseSource(CHAT_V2_MID_D_K_STRIP) // CHAT-V2-MID-B (PK-2012-L slice B): K's strip read past slice B's one marked line",
      "  const kStrip = CHAT_V2_MID_D_K_STRIP in o ? o[CHAT_V2_MID_D_K_STRIP] : read(CHAT_V2_MID_D_K_STRIP), kBase = baseSource(CHAT_V2_MID_D_K_STRIP)"],
    ["  if (haveBase) eq(stripChatV2MidD(REGISTRY, stripChatV2MidB(REGISTRY, text)), baseSource(REGISTRY), 'the registry is the base (uat with PK-2012-K) once this slice\\'s two lines come out') // CHAT-V2-MID-B (PK-2012-L slice B): slice B's two registry lines come out first",
      "  if (haveBase) eq(stripChatV2MidD(REGISTRY, text), baseSource(REGISTRY), 'the registry is the base (uat with PK-2012-K) once this slice\\'s two lines come out')"],
  ],
}

/** New files (no earlier text to put back). */
export const CHAT_V2_MID_B_NEW_FILES = [
  'lib/studio-chat-v2-cards.ts',
  'components/builder/chat-v2/studio-chat-v2-card-parts.tsx',
  'components/builder/chat-v2/studio-chat-v2-card-facts.tsx',
  'components/builder/chat-v2/studio-chat-v2-card-host.tsx',
  'components/builder/chat-v2/studio-chat-v2-question-card.tsx',
  'components/builder/chat-v2/studio-chat-v2-agent-cards.tsx',
  'components/builder/chat-v2/studio-chat-v2-cards.tsx',
  'components/builder/chat-v2/studio-chat-v2-cards.css',
  'scripts/studio-chat-v2-mid-b-strip.mjs',
  'scripts/test-studio-chat-v2-mid-b.mjs',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_MID_B_SCOPE_FILES = new Set([...CHAT_V2_MID_B_FILES, ...CHAT_V2_MID_B_NEW_FILES, ...CHAT_V2_MID_B_PIN_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a taught call put back, then every marked line taken out (and this change's registry and package.json lines). Any other file is returned as it is. */
export function stripChatV2MidB(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-mid-[ab]-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-L slice [AB]\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-mid-[ab]": "node scripts\/test-studio-chat-v2-mid-[ab]\.mjs",\n/gm, '')
  if (!CHAT_V2_MID_B_FILES.includes(rel) && !CHAT_V2_MID_B_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_MID_B_PIN_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !CHAT_V2_MID_B_MARKER_RE.test(line)).join('\n')
}
