// OWNER-G (CA2-231 / COMP-4 / AV-G7):
// CF-S8 reversible strip for COMP-4 Companion as Published-Deck Q&A Helper.
// Default-OFF flag: NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED.

export const STUDIO_COMP4_HELPER_BASE_COMMIT = '2b521513053b5d6fd48d151b982f30fd80934f8c'

export const STUDIO_COMP4_HELPER_SCOPE_FILES = [
  '.env.example',
  'components/publish/companion-qa-helper.css',
  'components/publish/companion-qa-helper.tsx',
  'components/published-viewer.tsx',
  'lib/studio-comp4-helper-qa.test.mjs',
  'lib/studio-comp4-helper-qa.ts',
  'scripts/studio-comp4-helper-strip.mjs',
  'scripts/studio-later-changes.mjs',
]

export const STUDIO_COMP4_HELPER_ENV_BLOCK = [
  '# STUDIO COMP-4 PUBLISHED-DECK Q&A HELPER (OWNER-G, CA2-231 / AV-G7). Exact "true" enables it; default OFF.',
  '# Off: PublishedViewer Q&A panel renders and behaves identically to baseline with zero companion helper elements or requests.',
  '# On: mounts CompanionQaHelper beside the published-deck Q&A panel when per-deck helperEnabled opt-in and grounded Q&A are both ON, reusing existing /api/publish/[slug]/ask and lib/avatar-helper-player.ts (live-voice allowlist, no auto-play, refusal copy, slide citation links, presenter narration arbitration).',
  'NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED="false"',
  '',
].join('\n')

const REGISTRY_LINES = [
  "  ...(await import('./studio-comp4-helper-strip.mjs')).STUDIO_COMP4_HELPER_SCOPE_FILES, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
  "  (await import('./studio-comp4-helper-strip.mjs')).STUDIO_COMP4_HELPER_ENV_BLOCK, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
  "  (await import('./studio-comp4-helper-strip.mjs')).stripStudioComp4Helper, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
]

const PUBLISHED_VIEWER_IMPORT_ADD =
  "import { STUDIO_COMP4_HELPER_QA_ENABLED, shouldUseCompanionQaHelper } from '@/lib/studio-comp4-helper-qa'\n" +
  "import { CompanionQaHelper } from '@/components/publish/companion-qa-helper'\n"

const PUBLISHED_VIEWER_QA_WITH_COMP4 =
  '        {qaAvailable && !isFullscreen && (STUDIO_COMP4_HELPER_QA_ENABLED && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug) ? (\n' +
  '          <CompanionQaHelper\n' +
  '            slug={slug}\n' +
  '            groundedQaEnabled={qaEnabled}\n' +
  '            open={qaOpen}\n' +
  '            onClose={() => setQaOpen(false)}\n' +
  '            onCiteSlide={handleCiteSlide}\n' +
  '            presenterPlaying={presenting}\n' +
  '            onPausePresenter={() => setPresentingOwner(null)}\n' +
  '          />\n' +
  '        ) : (\n' +
  '          <PublishedQaPanel\n' +
  '            slug={slug}\n' +
  '            ownerName={ownerName}\n' +
  '            initialFaq={initialFaq}\n' +
  '            qaEnabled={qaEnabled}\n' +
  '            open={qaOpen}\n' +
  '            onClose={() => setQaOpen(false)}\n' +
  '            onCiteSlide={handleCiteSlide}\n' +
  '          />\n' +
  '        ))}\n'

const PUBLISHED_VIEWER_QA_BASE =
  '        {qaAvailable && !isFullscreen && (\n' +
  '          <PublishedQaPanel\n' +
  '            slug={slug}\n' +
  '            ownerName={ownerName}\n' +
  '            initialFaq={initialFaq}\n' +
  '            qaEnabled={qaEnabled}\n' +
  '            open={qaOpen}\n' +
  '            onClose={() => setQaOpen(false)}\n' +
  '            onCiteSlide={handleCiteSlide}\n' +
  '          />\n' +
  '        )}\n'

function stripEnvBlock(text) {
  const block = STUDIO_COMP4_HELPER_ENV_BLOCK.replace(/^\n+/, '').replace(/\n+$/, '')
  const at = text.indexOf(block)
  if (at === -1) return text
  const before = text.slice(0, at)
  const after = text.slice(at + block.length)
  if (/^\n*$/.test(after)) {
    return before.endsWith('\n\n') ? before.slice(0, -1) : before
  }
  if (after.startsWith('\n\n')) return before + after.slice(2)
  if (after.startsWith('\n')) return before + after.slice(1)
  return before + after
}

export function stripStudioComp4Helper(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'components/published-viewer.tsx') {
    return text
      .replace(PUBLISHED_VIEWER_IMPORT_ADD, '')
      .replace(PUBLISHED_VIEWER_QA_WITH_COMP4, PUBLISHED_VIEWER_QA_BASE)
  }
  if (rel === '.env.example') {
    return stripEnvBlock(text)
  }
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of REGISTRY_LINES) {
      out = out.replace(line, '')
    }
    return out
  }
  return text
}
