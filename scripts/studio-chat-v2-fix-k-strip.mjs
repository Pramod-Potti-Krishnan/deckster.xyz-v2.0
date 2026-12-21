// PK-2012-P slice K (DECK-1, 21 Dec 2026): F10 of "Studio Chat · Fix Plan", the frontend half. ONE companion for the Studio chat: chosen in Settings (default Maya, PK Q1), locked per conversation, and the same
// in the header, the thread, the welcome, the notes, the message box and the call; its id and name go to Director on the socket handshake (companion_id, companion_name; Director's half is H's).
// Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with NEXT_PUBLIC_STUDIO_V4_SHELL). No flag of its own. Off, every file draws and does exactly what it did.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-FIX-K (matched as a whole token: K's CHAT-V2 matcher, the PK-2012-L slices' CHAT-V2-MID-A to -D and the other PK-2012-P
// slices' CHAT-V2-FIX-<letter> matchers do not match it, and this one matches none of theirs). They are pure insertions except the lines in CHAT_V2_FIX_K_REWRITES (each holds its text now and the text
// it had): putting those back and taking out the marked lines gives the base file byte for byte. The welcome's companion is read in parts of its own (memo), so slice D's hook-free expander still expands the
// welcome's parts unchanged; the call menu's title says "Call background" with the switch on (its file is new in the call menu's own change, whose strip has no hunk there; the stage's pill label
// lies inside that strip's hunk and is NOT changed); the Builder page is not touched (a marked page line fails slices B's and C's page identity checks, which do not strip PK-2012-P lines). Three older proofs are taught
// (slice R's, slice V's and the pack-route proof: CHAT_V2_FIX_K_PIN_FILES); slice V's "Back to Maya" pill names the conversation's companion (two lines in lib/studio-chat-v2-fix-v.ts); slices M and R already taught the others that read these files. One new route, GET /api/avatar/companion-choice (whether the account CHOSE its companion:
// the companions GET answers Felix also when nothing was chosen), is a new file.
// How the older pins reach it: this change REGISTERS its files and this strip (scripts/studio-later-changes.mjs, two lines). Plain node, no imports, nothing read from disk or git here.

export const CHAT_V2_FIX_K_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'
export const CHAT_V2_FIX_K_MARKER = 'CHAT-V2-FIX-K'
/** The marker as a WHOLE token: CHAT-V2-FIX-K is this change's; CHAT-V2, CHAT-V2-MID-A to -D, CHAT-V2-FIX-<another letter> and CHAT-V2-FIX-KX are not. */
export const CHAT_V2_FIX_K_MARKER_RE = /(?<![\w-])CHAT-V2-FIX-K(?![\w-])/
/** In the older proofs this change teaches, a line of this change carries the marker as a COMMENT (slice V's proof names CHAT-V2-FIX-K in a quoted list of other slices' markers: that line is its own). */
export const CHAT_V2_FIX_K_PIN_LINE_RE = /\/\/ CHAT-V2-FIX-K(?![\w-])/

/** Existing files that get marked lines. */
export const CHAT_V2_FIX_K_FILES = [
  'components/builder/chat-v2/studio-chat-v2-header.tsx',
  'components/builder/chat-v2/studio-chat-v2-thread.tsx',
  'components/builder/chat-v2/studio-chat-v2-welcome.tsx',
  'components/builder/chat-v2/studio-chat-v2-mid-c.tsx',
  'components/builder/chat-v2/studio-chat-v2-box.tsx',
  'hooks/use-deckster-websocket-v2.ts',
  'hooks/use-studio-voice-call.ts',
  'lib/studio-profile-companions.ts',
  'components/builder/voice-call/companion-call-menu.tsx',
  'lib/studio-chat-v2-fix-v.ts',
]

/** The older proofs this change teaches: three. Slice R's proof holds the socket hook, the registry and package.json to its own base and takes out only its own lines, so its identity block
 *  reads files through this strip (two lines added). The My companions pack-route proof holds that no file but its own imports lib/server/avatar-pack-access.ts; the choice route does, on
 *  purpose, so that proof leaves it out (one line added). Slice V's proof puts other slices' header lines aside by dropping them, which would lose the base text of
 *  K's rewritten header line, and holds slice R's test to its base: it reads both through this strip first (two lines added). The other proofs that read these files were already taught by slices M and R (K's strip takes out every PK-2012-P slice's registry
 *  lines and the socket hook's CHAT-V2-FIX-<letter> lines; slice C's added-line check counts the PK-2012-P registry and package.json lines; the Researcher owner proof filters them from the hook). */
export const CHAT_V2_FIX_K_PIN_FILES = [
  'scripts/test-studio-chat-v2-fix-r.mjs',
  'scripts/test-studio-avatar-pack-route.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
]

/** [the text the line has now, the text it had before] for the marked lines that are not pure insertions (put back before the marked lines come out): six, all in the app. */
export const CHAT_V2_FIX_K_REWRITES = {
  "components/builder/chat-v2/studio-chat-v2-header.tsx": [
    ["      <span data-studio-chat-v2-avatar=\"header\" data-online={link.dot} title={CHAT_V2_WORDS.tip}>{/* CHAT-V2-FIX-K: the one-line tooltip, \"Change your companion in Settings\" */}",
      "      <span data-studio-chat-v2-avatar=\"header\" data-online={link.dot}>"],
  ],
  "components/builder/chat-v2/studio-chat-v2-mid-c.tsx": [
    ["            <p data-cv2m-who=\"\"><span>{companion.name}</span><time dateTime={new Date(view.templateSavedAt).toISOString()}>{clock(view.templateSavedAt)}</time></p>{/* CHAT-V2-FIX-K: the companion's name */}",
      "            <p data-cv2m-who=\"\"><span>Maya</span><time dateTime={new Date(view.templateSavedAt).toISOString()}>{clock(view.templateSavedAt)}</time></p>"],
  ],
  "components/builder/chat-v2/studio-chat-v2-welcome.tsx": [
    ["      <ChatV2CompanionPhoto />{/* CHAT-V2-FIX-K: the conversation's companion (was Maya, fixed) */}",
      "      <img src={CHAT_V2_MAYA_PHOTO} alt=\"\" width={44} height={44} decoding=\"async\" />"],
  ],
  "lib/studio-profile-companions.ts": [
    ["export const DEFAULT_PRIMARY_COMPANION_ID = (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya' : 'felix') // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2 with the shell, default off): Settings' default companion is Maya with the Studio chat on (PK Q1); off, Felix as before",
      "export const DEFAULT_PRIMARY_COMPANION_ID = 'felix' as const"],
  ],
  "components/builder/voice-call/companion-call-menu.tsx": [
    ["        aria-label={CHAT_V2_FIX_K_CALL_TITLE /* CHAT-V2-FIX-K */}",
      "        aria-label=\"Change companion\""],
    ["          <h2 className=\"studio-voice-cc-sheet-title\">{CHAT_V2_FIX_K_CALL_TITLE /* CHAT-V2-FIX-K */}</h2>",
      "          <h2 className=\"studio-voice-cc-sheet-title\">Change companion</h2>"],
  ],
}

/** New files (no base text to put back). */
export const CHAT_V2_FIX_K_NEW_FILES = [
  'lib/studio-companion.ts',
  'hooks/use-studio-companion.ts',
  'components/builder/chat-v2/studio-chat-v2-companion.css',
  'app/api/avatar/companion-choice/route.ts',
  'scripts/studio-chat-v2-fix-k-strip.mjs',
  'scripts/test-studio-chat-v2-fix-k.mjs',
]

const REGISTRY = 'scripts/studio-later-changes.mjs'
/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const CHAT_V2_FIX_K_SCOPE_FILES = new Set([...CHAT_V2_FIX_K_FILES, ...CHAT_V2_FIX_K_PIN_FILES, ...CHAT_V2_FIX_K_NEW_FILES, REGISTRY, 'package.json'])

/** The file without this change's lines: a rewritten line put back, then every marked line taken out (and this change's two registry lines and one package.json line). Any other file is returned as it is. */
export function stripChatV2FixK(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-k-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-chat-v2-fix-k": "node scripts\/test-studio-chat-v2-fix-k\.mjs",\n/gm, '')
  if (!CHAT_V2_FIX_K_FILES.includes(rel) && !CHAT_V2_FIX_K_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of CHAT_V2_FIX_K_REWRITES[rel] || []) out = out.replace(has, () => was)
  const marked = CHAT_V2_FIX_K_PIN_FILES.includes(rel) ? CHAT_V2_FIX_K_PIN_LINE_RE : CHAT_V2_FIX_K_MARKER_RE
  return out.split('\n').filter(line => !marked.test(line)).join('\n')
}
