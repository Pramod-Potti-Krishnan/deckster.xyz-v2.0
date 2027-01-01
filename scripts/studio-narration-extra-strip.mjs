// OWNER-ROUTER (28 Dec 2026), the narration's end of PK's "content for two slides". Two switches, exact "true", default off, read on the server at run time:
//   NARRATION_EXTRA_FACTS_ENABLED  the script writer also gets the facts Layout keeps beside a slide (slide.narration_extra_facts), under PK's own line, and the figure check counts them as source.
//   NARRATION_NOTES_ONCE_ENABLED   the presenter's notes and the delivery hints reach the writer as such only, not a second time as text on the slide.
// Every line this change adds or rewrites carries the marker NARRATION-EXTRA; the rewritten ones are put back from NARRATION_EXTRA_REWRITES before the marked lines come out. What is left is the
// base's file byte for byte (scripts/test-studio-narration-extra.mjs proves it). Plain node, no imports, nothing read from disk or git here.

export const NARRATION_EXTRA_FLAGS = ['NARRATION_EXTRA_FACTS_ENABLED', 'NARRATION_NOTES_ONCE_ENABLED']
import { stripBlockA } from './studio-block-a-strip.mjs' // BLOCK-A-JOIN: peel Block A on app/api/narration/speak/route.ts for narration-router pin without touching test-studio-narration-router.mjs
/** uat when this change was made (origin/uat f1117be7). */
export const NARRATION_EXTRA_BASE_COMMIT = 'f1117be77673ae882514a4d47887488d090bbcf7'
const MARKER_RE = /(?<![\w-])NARRATION-EXTRA(?![\w-])/
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const NARRATION_EXTRA_ENV_BLOCK = `# NARRATION: FACTS THAT ARE NOT ON THE SLIDE, AND NOTES ONCE (OWNER-ROUTER, 28 Dec 2026). Each is on for the exact value "true"; default off, and then the
# order to the script writer is what it was, letter for letter. Read on the server at run time. The first gives the writer the facts Layout keeps beside a
# slide, best first (LAYOUT_NARRATION_EXTRA_FACTS_ENABLED); a slide without any gives the same order as before. The second gives the presenter's notes
# and the delivery hints to the writer as such only: today those that also stand in the slide's content reach it twice, the second time as if they were
# text on the slide.
NARRATION_EXTRA_FACTS_ENABLED="false"
NARRATION_NOTES_ONCE_ENABLED="false"
`

/** Existing files with marked lines -> [the text now, the text before] for each line that was rewritten rather than added. */
const SOURCE_NOW = "[slide.title, slide.bodyText, slide.speakerNotes, ...(slide.extraFacts ?? []), ...(slide.hintsAreSource ? slide.pacingHints ?? [] : [])].filter(Boolean).join('\\n') // NARRATION-EXTRA"
const SOURCE_BEFORE = "[slide.title, slide.bodyText, slide.speakerNotes].filter(Boolean).join('\\n')"
export const NARRATION_EXTRA_REWRITES = {
  'lib/narration/draft.ts': [[SOURCE_NOW, SOURCE_BEFORE], [SOURCE_NOW, SOURCE_BEFORE]],
  'app/api/narration/script/route.ts': [
    ['function slideText(slide: Record<string, any>, leftOut: string[] = []): string { // NARRATION-EXTRA', 'function slideText(slide: Record<string, any>): string {'],
    ['                ...writerInput(slide), // NARRATION-EXTRA', '                bodyText: slideText(slide),\n                speakerNotes: slide.speaker_notes ?? null,\n                pacingHints: slide.narration_pacing_hints ?? null,'],
  ],
  // the strip the older chat proofs read the registry, package.json and .env.example through: three added lines take this change's lines out of all three
  'scripts/studio-app-text-strip.mjs': [],
  // two older proofs that hold files above to their own commit: they now take this change's lines out first
  "scripts/test-studio-narration-router.mjs": [
    ["const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, stripNarrationExtra(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change // NARRATION-EXTRA",
      "const tryRead = rel => { try { return stripApiHardening(rel, stripVoiceCore(rel, stripPl70StepBB3a(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) } catch { return null } } // LATER-CHANGE: PROGRAM-1 API hardening reads through its strip // LATER-CHANGES: registry read (PL-70-STEPB-B3A): innermost, so the older strips see the file as it was before this change"],
  ],
  "scripts/test-studio-pl70-b3a-consumer-cutover.mjs": [
    ["const read = (rel) => stripStudioCard4FirmLogo(rel, stripNarrationExtra(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO) // NARRATION-EXTRA",
      "const read = (rel) => stripStudioCard4FirmLogo(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO)"],
  ],
}
export const NARRATION_EXTRA_NEW_FILES = ['scripts/studio-narration-extra-strip.mjs', 'scripts/test-studio-narration-extra.mjs']
/** Every file this change's commit touches (scripts/studio-later-changes.mjs, LATER_CHANGE_FILES). */
export const NARRATION_EXTRA_SCOPE_FILES = new Set([...Object.keys(NARRATION_EXTRA_REWRITES), ...NARRATION_EXTRA_NEW_FILES, REGISTRY, 'package.json', '.env.example'])

/** The file without this change's lines; any other file is returned as it is. */
export function stripNarrationExtra(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-narration-extra-strip\.mjs'\).*\/\/ LATER-CHANGE: OWNER-ROUTER, narration extra facts\b.*\n/gm, '')
  if (rel === 'package.json') return text.replace(/^ {4}"test:studio-narration-extra": "node scripts\/test-studio-narration-extra\.mjs",\n/gm, '')
  if (rel === '.env.example') {
    const at = text.indexOf(NARRATION_EXTRA_ENV_BLOCK)
    if (at === -1) return text
    const before = text.slice(0, at), after = text.slice(at + NARRATION_EXTRA_ENV_BLOCK.length)
    return (before.endsWith('\n\n') ? before.slice(0, -1) : before) + after
  }
  if (rel === 'app/api/narration/speak/route.ts') return stripBlockA(rel, text) // BLOCK-A-JOIN
  if (!Object.hasOwn(NARRATION_EXTRA_REWRITES, rel)) return text
  let out = text
  for (const [has, was] of NARRATION_EXTRA_REWRITES[rel]) out = out.replace(has, () => was)
  return out.split('\n').filter(line => !MARKER_RE.test(line)).join('\n')
}
