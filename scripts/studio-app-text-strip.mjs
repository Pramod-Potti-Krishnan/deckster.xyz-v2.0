// DECK-1 (23 Dec 2026; web-guard contract addition A, CHIEF CA2-651): when Studio itself put ready-made words in the message box, the message it sends says so (data.app_text), so that Director does not count those words as typed by
// the person. This change adds its OWN build flag: NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (exact "true", default off, build-time). With it off nothing changes: every added line is flag-gated and the lines that are not (the module's own
// calls in the page, the composer and the composer draft hook) return at once, hold nothing and touch no storage.
// Every line this change adds to an EXISTING app file carries the marker APP-TEXT-MARK (matched as a whole token) and is a pure insertion: no line of the Builder page, the socket hook, the composer, the hand-over hook or the composer draft hook is rewritten
// (the Builder page's hand-over line is a second, marked line above the base's). Taking the marked lines out gives the base's file byte for byte; scripts/test-studio-app-text.mjs proves it against BASE_COMMIT. The only rewritten lines
// are the `read` lines of the older proofs this change teaches (APP_TEXT_PIN_FILES), put back by exact text from APP_TEXT_REWRITES.
// How the older pins reach it: this change REGISTERS its files, its strip and its .env.example block (scripts/studio-later-changes.mjs, three lines). Plain node, no imports, nothing read from disk or git here.

import { stripJoinStudio3 } from './studio-join3-strip.mjs' // JOIN3-STRIP
import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs' // PIECE-046-BRAND-OWNER
import { undo047DirectorLocks } from './studio-047-director-locks-strip.mjs' // PIECE-047-DIRECTOR-LOCKS
import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // PIECE-118-UPLOAD-FORMATS
import { stripStopCapability057Later } from './studio-057-stop-capability-strip.mjs' // PIECE-057-STOP-CAPABILITY
import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs' // PIECE-051-REAL-LIMIT
import { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs' // PIECE-076-SPENDABLE-CREDITS
import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs' // PIECE-111-GEOMETRY-R2

export const APP_TEXT_FLAG = 'NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED'
export const APP_TEXT_MARKER = 'APP-TEXT-MARK'
/** The marker as a WHOLE token. */
export const APP_TEXT_MARKER_RE = /(?<![\w-])APP-TEXT-MARK(?![\w-])/
/** uat when this change was made (origin/uat 17d0ad5f). */
export const APP_TEXT_BASE_COMMIT = '17d0ad5fc0ad4f133d86e51bf093adeeb005f8ea'

export const APP_TEXT_ENV_BLOCK = `# STUDIO APP TEXT MARK (DECK-1, web-guard contract addition A, 23 Dec 2026). On for the exact value "true"; default off, and then every message on the
# wire and every screen is what it was. Build-time value: change it on Vercel and redeploy. On: when Studio itself put ready-made words in the message box
# (Director's new-deck prefill, a brief staged from a saved template or workflow starter, a starter from the welcome, a "/" command's pre-filled words) or
# sent a message it wrote whole (an auto-sent prefill, the template ingest line), the user_message carries data.app_text: the exact strings Studio placed,
# so that Director does not count them as typed by the person. Only when something was placed; the person's own words are never listed. The memory of what
# was placed is kept per session and in sessionStorage, so a hop to another session, a reload or an undo does not make placed words look typed. Off: no
# field and no storage access.
NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED="false"
`

const PAGE = 'app/builder/page.tsx'
const HOOK = 'hooks/use-deckster-websocket-v2.ts'
const HANDOFF_HOOK = 'hooks/use-studio-new-deck-handoff-send.ts'
const DRAFT_HOOK = 'hooks/use-studio-composer-draft.ts'
const COMMANDS = 'components/builder/chat/studio-chat-commands.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing files that get marked lines (pure insertions). */
export const APP_TEXT_FILES = [PAGE, HOOK, COMMANDS, HANDOFF_HOOK, DRAFT_HOOK]

/** [the text a line has now, the text it had before] for the read line of each older proof this change teaches (put back before the marked lines come out). */
export const APP_TEXT_REWRITES = {
  'scripts/test-studio-chat-v2-fix-f.mjs': [
    ["const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
  'scripts/test-studio-chat-v2-fix-k.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those"],
  ],
  'scripts/test-studio-chat-v2-fix-r.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out first // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out first"],
    ["  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those"],
  ],
  'scripts/test-studio-chat-v2-fix-s.mjs': [
    ["const read = rel => stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught)"],
  ],
  'scripts/test-studio-chat-v2-fix-w.mjs': [
    ["const read = rel => stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them)"],
  ],
  'scripts/test-studio-chat-v2-mid-a.mjs': [
    ["const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
  'scripts/test-studio-chat-v2-mid-c.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"],
  ],
  'scripts/test-studio-chat-v2-mid-d.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"],
  ],
  'scripts/test-studio-knowledge-wp7b.mjs': [
    ["const read = rel => stripAppText(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')"],
  ],
  'scripts/test-studio-new-deck-handoff-send.mjs': [
    ["const read = rel => stripLaunchWording(rel, stripAppText(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripLaunchWording(rel, fs.readFileSync(path.join(root, rel), 'utf8'))"],
    ["    const read = rel => stripComposeEntitlement(rel, rel === ENV ? stripVersionHistoryDeckOnly(rel, stripPublishReviewFit(rel, stripPaymentsOpenSoon(rel, stripDuplicateCopyTitle(rel, stripThumbnailLastGood(rel, stripAppText(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))))) : stripAppText(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // stacked after #475: the later .env.example blocks (NEXT_PUBLIC_STUDIO_PUBLISH_REVIEW_FIT, NEXT_PUBLIC_STUDIO_VERSION_HISTORY_DECK_ONLY, STUDIO_COMPOSE_ENTITLEMENT_ENABLED) come out first, so this block is still right before # PASS2 ADMIN // stacked after #475: so does the payments open soon block (NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "    const read = rel => stripComposeEntitlement(rel, rel === ENV ? stripVersionHistoryDeckOnly(rel, stripPublishReviewFit(rel, stripPaymentsOpenSoon(rel, stripDuplicateCopyTitle(rel, stripThumbnailLastGood(rel, fs.readFileSync(path.join(root, rel), 'utf8')))))) : fs.readFileSync(path.join(root, rel), 'utf8')) // stacked after #475: the later .env.example blocks (NEXT_PUBLIC_STUDIO_PUBLISH_REVIEW_FIT, NEXT_PUBLIC_STUDIO_VERSION_HISTORY_DECK_ONLY, STUDIO_COMPOSE_ENTITLEMENT_ENABLED) come out first, so this block is still right before # PASS2 ADMIN // stacked after #475: so does the payments open soon block (NEXT_PUBLIC_STUDIO_PAYMENTS_OPEN_SOON)"],
  ],
  'scripts/test-studio-researcher-owner-proof.mjs': [
    ["    const source = stripAppText(file, readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)).join('\\n') // CHAT-V2-FIX-R (PK-2012-P slice R): the hook's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>, pure insertions) come out first // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split('\\n').filter(line => !/(?<![\\w-])CHAT-V2-FIX-[A-Z](?![\\w-])/.test(line)).join('\\n') // CHAT-V2-FIX-R (PK-2012-P slice R): the hook's lines of the PK-2012-P slices (marked CHAT-V2-FIX-<letter>, pure insertions) come out first"],
  ],
  'scripts/test-studio-chat-v2-fix-v.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those"],
  ],
  'scripts/test-studio-chat-v2.mjs': [
    ["const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')"],
  ],
  'scripts/test-studio-chat-v2-fix-m.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"],
  ],
  'scripts/test-studio-chat-v2-mid-b.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above",
      "const read = rel => stripChatV2FixK2(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened)"],
  ],
}

/** The older proofs this change teaches: one import and their `read` line rewritten so that files are read without this change's lines first (each rewritten line is in APP_TEXT_REWRITES with the text it had, and is put back before the
 *  marked lines come out). The line this change adds to each carries the marker, and the import is a marked pure insertion. Composed INNERMOST in every chain: this change is the newest, its strip runs first, the older strips see the files as they were. */
export const APP_TEXT_PIN_FILES = [
  'scripts/test-studio-chat-v2-fix-f.mjs',
  'scripts/test-studio-chat-v2-fix-k.mjs',
  'scripts/test-studio-chat-v2-fix-r.mjs',
  'scripts/test-studio-chat-v2-fix-s.mjs',
  'scripts/test-studio-chat-v2-fix-w.mjs',
  'scripts/test-studio-chat-v2-mid-a.mjs',
  'scripts/test-studio-chat-v2-mid-c.mjs',
  'scripts/test-studio-chat-v2-mid-d.mjs',
  'scripts/test-studio-knowledge-wp7b.mjs',
  'scripts/test-studio-new-deck-handoff-send.mjs',
  'scripts/test-studio-researcher-owner-proof.mjs',
  'scripts/test-studio-chat-v2-fix-v.mjs',
  'scripts/test-studio-chat-v2.mjs',
  'scripts/test-studio-chat-v2-fix-m.mjs',
  'scripts/test-studio-chat-v2-mid-b.mjs',
]

/** New files (no base text to put back). */
export const APP_TEXT_NEW_FILES = [
  'lib/studio-app-text.ts',
  'hooks/use-studio-app-text.ts',
  'scripts/studio-app-text-strip.mjs',
  'scripts/test-studio-app-text.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const APP_TEXT_SCOPE_FILES = new Set([...APP_TEXT_FILES, ...APP_TEXT_PIN_FILES, ...APP_TEXT_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines: the put-backs of the taught proofs' read lines, then every marked line (and this change's registry lines, package.json line and .env.example block). Any other file is returned as it is. */
export function stripAppText(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-mai-voice-21-strip\.mjs'\).*\n/gm, '') // MAI-VOICE-21: a change stacked after this one; the older proofs that read these two files through this strip need no line of their own
  if (rel === 'package.json') text = text.replace(/^ {4}"test:studio-mai-voice-21": .*\n/gm, '') // MAI-VOICE-21
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-narration-extra-strip\.mjs'\).*\n/gm, '') // NARRATION-EXTRA: a change stacked after this one; the older proofs that read these three files through this strip need no line of their own
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-block-a-strip\.mjs'\).*\n/gm, '') // BLOCK-A-JOIN
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-join3-strip\.mjs'\).*\n/gm, '') // JOIN3-STRIP
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-054-build-guard-strip\.mjs'\).*\n/gm, '') // JOIN3-STRIP
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-118-upload-formats-strip\.mjs'\).*\n/gm, '') // JOIN3-STRIP
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-046-brand-owner-strip\.mjs'\).*\n/gm, '') // PIECE-046-BRAND-OWNER
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-047-director-locks-strip\.mjs'\).*\n/gm, '') // PIECE-047-DIRECTOR-LOCKS
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-055-notes-save-v2-strip\.mjs'\).*\n/gm, '') // PIECE-055-NOTES-SAVE-V2
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-053-finished-decks-strip\.mjs'\).*\n/gm, '') // PIECE-057-STOP-CAPABILITY
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-057-stop-capability-strip\.mjs'\).*\n/gm, '') // PIECE-057-STOP-CAPABILITY
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-051-real-limit-strip\.mjs'\).*\n/gm, '') // PIECE-051-REAL-LIMIT
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-076-spendable-credits-strip\.mjs'\).*\n/gm, '') // PIECE-076-SPENDABLE-CREDITS
  if (rel === REGISTRY) text = text.replace(/^.*import\('\.\/studio-111-geometry-r2-strip\.mjs'\).*\n/gm, '') // PIECE-111-GEOMETRY-R2
  if (rel === REGISTRY) text = stripJoinStudio3(rel, text) // JOIN3-STRIP
  if (rel === 'scripts/test-studio-chat-v2.mjs') text = undo118UploadFormats(rel, text) // PIECE-118-UPLOAD-FORMATS
  text = stripManualGeometry111R2Later(rel, text) // PIECE-111-GEOMETRY-R2
  text = stripSpendableCredits076Later(rel, text) // PIECE-076-SPENDABLE-CREDITS
  text = stripRealLimit051Later(rel, text) // PIECE-051-REAL-LIMIT
  text = stripStopCapability057Later(rel, text) // PIECE-057-STOP-CAPABILITY
  if (rel === 'app/api/director/ws-token/route.ts') text = undo047DirectorLocks(rel, text) // PIECE-047-DIRECTOR-LOCKS
  if (rel === PAGE) text = undo046BrandOwner(rel, text) // PIECE-046-BRAND-OWNER
  if (rel === PAGE || rel === HOOK || rel === COMMANDS || rel === 'components/builder/chat-input.tsx' || rel === '.env.example' || rel === 'lib/studio-companion.ts') text = stripJoinStudio3(rel, text) // JOIN3-STRIP
  if (rel === 'package.json') text = text.replace(/^ {4}"test:studio-narration-extra": .*\n/gm, '') // NARRATION-EXTRA
  if (rel === '.env.example') text = text.replace(/\n# NARRATION: FACTS THAT ARE NOT ON THE SLIDE, AND NOTES ONCE \(OWNER-ROUTER[\s\S]*?\nNARRATION_NOTES_ONCE_ENABLED="false"\n/, '') // NARRATION-EXTRA
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-app-text-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio app text mark\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-app-text": "node scripts\/test-studio-app-text\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(APP_TEXT_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + APP_TEXT_ENV_BLOCK.length)
    return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after
  }
  if (!APP_TEXT_FILES.includes(rel) && !APP_TEXT_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of APP_TEXT_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !APP_TEXT_MARKER_RE.test(line)).join('\n')
}
