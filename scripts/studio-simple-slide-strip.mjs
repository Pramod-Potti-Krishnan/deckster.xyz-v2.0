// DECK-1 (26 Dec 2026; CHIEF CA2-1309.6, CA2-1312.4, CA2-1314.3): Studio tells the person that a slide came out simpler than planned and lets them rebuild it once. This change adds its OWN build flag:
// NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED (exact "true", default off, build-time). With it off nothing changes: every added line is flag-gated, and the lines that are not (the thread's store hook, the imports)
// return null at once, subscribe to nothing and send nothing.
// Every line this change adds to an EXISTING app file carries the marker STUDIO-SIMPLE-SLIDE (matched as a whole token) and is a pure insertion: no line of the socket hook, the chat thread or the slide strip is
// rewritten. Taking the marked lines out gives the base's file byte for byte; scripts/test-studio-simple-slide.mjs proves it against SIMPLE_SLIDE_BASE_COMMIT. The only rewritten lines are the `read` lines of
// the older proofs this change teaches (SIMPLE_SLIDE_PIN_FILES), put back by exact text from SIMPLE_SLIDE_REWRITES.
// How the older pins reach it: this change REGISTERS its files, its strip and its .env.example block (scripts/studio-later-changes.mjs, three lines). Plain node, no imports, nothing read from disk or git here.

export const SIMPLE_SLIDE_FLAG = 'NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED'
export const SIMPLE_SLIDE_MARKER = 'STUDIO-SIMPLE-SLIDE'
/** The marker as a WHOLE token. */
export const SIMPLE_SLIDE_MARKER_RE = /(?<![\w-])STUDIO-SIMPLE-SLIDE(?![\w-])/
/** uat when this change was made (origin/uat 9b1380b5). */
export const SIMPLE_SLIDE_BASE_COMMIT = '9b1380b534370c4ddb2264d62869edb4e6ec08bd'

export const SIMPLE_SLIDE_ENV_BLOCK = `# STUDIO SIMPLE SLIDE (DECK-1, CHIEF CA2-1309.6 / CA2-1312.4 / CA2-1314.3, 26 Dec 2026). On for the exact value "true"; default off, and then nothing is
# sent, drawn or stored. Build-time value: change it on Vercel and redeploy. On: Director's list simple_slides [{n, slide_id, tried}] (in the build's
# closing presentation_url and in sync_response) gives one chat card where the deck is reported ready ("Slide 6 is simpler than planned." with "Rebuild
# this slide"; several slides: one card, one button each) and a "Simpler" mark on those slides in the slide strip until rebuilt. The button sends
# rebuild_simple_slide {presentation_id, slide_id}; Director's rebuild_simple_slide_result {outcome, slide_id, n} says rebuilt, kept, edited (asked
# first, then sent again with person_said_yes) or gone. One free try per slide, counted by Director. Needs Director's DIRECTOR_EXCHANGE_SLIDE_ENABLED.
NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED="false"
`

const HOOK = 'hooks/use-deckster-websocket-v2.ts'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const STRIP = 'components/slide-thumbnail-strip.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

/** Existing files that get marked lines (pure insertions). */
export const SIMPLE_SLIDE_FILES = [HOOK, THREAD, STRIP]

/** [the text a line has now, the text it had before] for each line of an older proof this change rewrites (put back before the marked lines come out). */
export const SIMPLE_SLIDE_REWRITES = {
  'scripts/test-studio-chat-v2-fix-k.mjs': [
    ["const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first",
      "const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  'scripts/test-studio-chat-v2-fix-f.mjs': [
    ["const read = rel => stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first",
      "const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  'scripts/test-studio-rail-add-slide.mjs': [
    ["    assert.equal(changed(STRIP).filter(line => line.startsWith('+') && !/(?<![\\w-])STUDIO-TEMPLATE-MATCH(?![\\w-])/.test(line) && !/(?<![\\w-])STUDIO-SIMPLE-SLIDE(?![\\w-])/.test(line)).length, 2 + 3 + 1 + 1, 'the strip gains two imports, the prop, its destructuring and the footer') // LATER-CHANGES: registry read (STUDIO-TEMPLATE-MATCH): the template match's three marked strip lines are pinned by scripts/test-studio-template-match.mjs, so they are not counted here // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its two marked strip lines (the import and the mark) are its own; scripts/test-studio-simple-slide.mjs pins them",
      "    assert.equal(changed(STRIP).filter(line => line.startsWith('+') && !/(?<![\\w-])STUDIO-TEMPLATE-MATCH(?![\\w-])/.test(line)).length, 2 + 3 + 1 + 1, 'the strip gains two imports, the prop, its destructuring and the footer') // LATER-CHANGES: registry read (STUDIO-TEMPLATE-MATCH): the template match's three marked strip lines are pinned by scripts/test-studio-template-match.mjs, so they are not counted here"],
  ],
  'scripts/test-studio-chat-v2-mid-a.mjs': [
    ["const read = rel => stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first",
      "const read = rel => stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  'scripts/test-studio-chat-v2-fix-s.mjs': [
    ["const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first",
      "const read = rel => stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above"],
  ],
  'scripts/test-studio-app-text.mjs': [
    ["  overlay[rel] = edit(stripSimpleSlide(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): the mutants start from the files without its lines",
      "  overlay[rel] = edit(fs.readFileSync(path.join(root, rel), 'utf8'))"],
    ["const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripSimpleSlide(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first",
      "const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))"],
    ["    const changed = git('diff', '--name-only', `${strip.APP_TEXT_BASE_COMMIT}`, 'HEAD').split('\\n').filter(Boolean).filter(file => !SIMPLE_SLIDE_SCOPE_FILES.has(file) || strip.APP_TEXT_SCOPE_FILES.has(file)) // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its own files are a later change's, not this one's",
      "    const changed = git('diff', '--name-only', `${strip.APP_TEXT_BASE_COMMIT}`, 'HEAD').split('\\n').filter(Boolean)"],
  ],
}

/** The older proofs this change teaches: one marked import, and their `read` line (and, where they read git, their committed-diff line) rewritten so that files are read without this change's lines first. Each
 *  rewritten line is in SIMPLE_SLIDE_REWRITES with the text it had, put back before the marked lines come out. Composed INNERMOST: this change is the newest, its strip runs first, the older strips see the files as
 *  they were. */
export const SIMPLE_SLIDE_PIN_FILES = ['scripts/test-studio-app-text.mjs', 'scripts/test-studio-chat-v2-fix-f.mjs', 'scripts/test-studio-chat-v2-fix-k.mjs', 'scripts/test-studio-chat-v2-fix-s.mjs', 'scripts/test-studio-chat-v2-mid-a.mjs', 'scripts/test-studio-rail-add-slide.mjs']

/** New files (no base text to put back). */
export const SIMPLE_SLIDE_NEW_FILES = [
  'lib/studio-simple-slide.ts',
  'components/builder/chat-v2/studio-simple-slide-card.tsx',
  'components/studio-simple-slide-mark.tsx',
  'components/studio-simple-slide.css',
  'scripts/studio-simple-slide-strip.mjs',
  'scripts/test-studio-simple-slide.mjs',
]

/** Every file this change's commit touches: what the older scope checks skip once the registry names it (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const SIMPLE_SLIDE_SCOPE_FILES = new Set([...SIMPLE_SLIDE_FILES, ...SIMPLE_SLIDE_PIN_FILES, ...SIMPLE_SLIDE_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines: the put-backs of the taught proofs' read lines, then every marked line (and this change's registry lines, package.json line and .env.example block). Any other file is returned as it is. */
export function stripSimpleSlide(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-simple-slide-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio simple slide\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-simple-slide": "node scripts\/test-studio-simple-slide\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(SIMPLE_SLIDE_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + SIMPLE_SLIDE_ENV_BLOCK.length)
    return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after
  }
  if (!SIMPLE_SLIDE_FILES.includes(rel) && !SIMPLE_SLIDE_PIN_FILES.includes(rel)) return text
  let out = text
  for (const [has, was] of SIMPLE_SLIDE_REWRITES[rel] || []) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !SIMPLE_SLIDE_MARKER_RE.test(line)).join('\n')
}
