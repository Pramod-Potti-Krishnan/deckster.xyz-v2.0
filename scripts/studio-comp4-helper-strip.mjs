// OWNER-G (CA2-231 / COMP-4 / AV-G7):
// CF-S8 reversible strip for COMP-4 Companion as Published-Deck Q&A Helper.
// Default-OFF flag: NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED.

export const STUDIO_COMP4_HELPER_BASE_COMMIT = '2b521513053b5d6fd48d151b982f30fd80934f8c'

export const STUDIO_COMP4_HELPER_SCOPE_FILES = [
  '.env.example',
  'components/publish/companion-qa-helper.css',
  'components/publish/companion-qa-helper.tsx',
  'components/published-qa-panel.tsx',
  'components/published-viewer.tsx',
  'lib/studio-comp4-helper-qa.test.mjs',
  'lib/studio-comp4-helper-qa.ts',
  'scripts/studio-comp4-helper-strip.mjs',
  'scripts/test-studio-deck-sync-truth.mjs',
  'scripts/studio-later-changes.mjs',
]

export const STUDIO_COMP4_HELPER_ENV_BLOCK = [
  '# STUDIO COMP-4 PUBLISHED-DECK Q&A HELPER (OWNER-G, CA2-231 / AV-G7). Exact "true" enables it; default OFF.',
  '# Off: PublishedViewer Q&A panel renders and behaves identically to baseline with zero companion helper elements or requests.',
  '# On: mounts CompanionQaHelper beside the published-deck Q&A panel when per-deck helperEnabled opt-in and grounded Q&A are both ON, reusing existing /api/publish/[slug]/ask and lib/avatar-helper-player.ts (live-voice allowlist, no auto-play, refusal copy, slide citation links, presenter narration arbitration).',
  'NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED="false"',
  '',
].join('\n')

const PANEL_EDIT_COMMIT = '15df13da187bca39992b79ad66c54a4f9088b93b'
const FIXTURE_ID_COMMIT = '8c9155109419e27bee4219e19ef6794c844f868b'
const PANEL_PROOF_SUBJECT = 'Studio COMP-4 proof: preserve older gates'
const DECK_SYNC_PROOF = 'scripts/test-studio-deck-sync-truth.mjs'
const DECK_SYNC_MARKER = ' // LATER-CHANGES: registry read (STUDIO-COMP4-EXISTING-PANEL): the published Q&A panel has its own commit scope.'
const PANEL_PROOF_FILES = new Set(['.env.example', 'scripts/studio-comp4-helper-strip.mjs', DECK_SYNC_PROOF])

const REGISTRY_LINES = [
  "  ...(await import('./studio-comp4-helper-strip.mjs')).STUDIO_COMP4_HELPER_SCOPE_FILES, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
  "  (await import('./studio-comp4-helper-strip.mjs')).STUDIO_COMP4_HELPER_ENV_BLOCK, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
  "  (await import('./studio-comp4-helper-strip.mjs')).stripStudioComp4Helper, // LATER-CHANGE: OWNER-G, CA2-231 COMP-4 companion as published-deck Q&A helper (NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED)\n",
]

const PUBLISHED_VIEWER_IMPORT_ADD =
  "import { STUDIO_COMP4_HELPER_QA_ENABLED, shouldUseCompanionQaHelper } from '@/lib/studio-comp4-helper-qa'\n"
const PUBLISHED_VIEWER_QA_PROP = "            showStockCompanion={qaOpen && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug)}\n"

const PANEL_CHANGES = [
  [
    "\n" +
    "import { CompanionQaHelper, STOCK_HELPER_PROMPT } from '@/components/publish/companion-qa-helper'\n" +
    "import { HELPER_DISCLOSURE_COPY } from '@/lib/studio-comp4-helper-qa'\n" +
    "\n" +
    "import './studio-published-viewer.css'",
    "\n" +
    "import './studio-published-viewer.css'",
  ],
  [
    "  onCiteSlide: (slideNumber: number) => void\n" +
    "  showStockCompanion?: boolean\n" +
    "}\n" +
    "\n" +
    "const MAX_QUESTION_LENGTH",
    "  onCiteSlide: (slideNumber: number) => void\n" +
    "}\n" +
    "\n" +
    "const MAX_QUESTION_LENGTH",
  ],
  [
    "  onCiteSlide,\n" +
    "  showStockCompanion = false,\n" +
    "}: PublishedQaPanelProps)",
    "  onCiteSlide,\n" +
    "}: PublishedQaPanelProps)",
  ],
  [
    "      data-studio-published-qa={STUDIO_PUBLISHED}\n" +
    "      data-studio-comp4-helper={showStockCompanion ? 'header' : undefined}\n",
    "      data-studio-published-qa={STUDIO_PUBLISHED}\n",
  ],
  [
    "        {showStockCompanion ? (\n" +
    "          <CompanionQaHelper />\n" +
    "        ) : (\n" +
    "          <div className=\"flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100\">\n" +
    "            <MessageCircleQuestion className=\"h-4 w-4\" />\n" +
    "            <span>Questions</span>\n" +
    "          </div>\n" +
    "        )}",
    "        <div className=\"flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100\">\n" +
    "          <MessageCircleQuestion className=\"h-4 w-4\" />\n" +
    "          <span>Questions</span>\n" +
    "        </div>",
  ],
  [
    "      </header>\n" +
    "      {showStockCompanion && (\n" +
    "        <p className=\"studio-comp4-disclosure\">{HELPER_DISCLOSURE_COPY}</p>\n" +
    "      )}\n" +
    "\n" +
    "      <div className=\"studio-published-qa-body",
    "      </header>\n" +
    "\n" +
    "      <div className=\"studio-published-qa-body",
  ],
  [
    "aria-label={showStockCompanion ? STOCK_HELPER_PROMPT : STUDIO_PUBLISHED ? 'Question about this deck' : undefined}",
    "aria-label={STUDIO_PUBLISHED ? 'Question about this deck' : undefined}",
  ],
  [
    "placeholder={showStockCompanion ? STOCK_HELPER_PROMPT : `Ask about this deck…`}",
    "placeholder={`Ask about this deck…`}",
  ],
]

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
      .replace(PUBLISHED_VIEWER_QA_PROP, '')
  }
  if (rel === 'components/published-qa-panel.tsx') {
    return PANEL_CHANGES.reduce((out, [change, baseline]) => out.replace(change, baseline), text)
  }
  if (rel === '.env.example') {
    return stripEnvBlock(text)
  }
  if (rel === DECK_SYNC_PROOF) {
    return text.split('\n').filter(line => !line.endsWith(DECK_SYNC_MARKER)).join('\n')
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

stripStudioComp4Helper.ownsCommit = function ownsPublishedQaPanelCommit(git, sha) {
  const isPanelEdit = sha === PANEL_EDIT_COMMIT
  const isFixtureIdEdit = sha === FIXTURE_ID_COMMIT
  if (!isPanelEdit && !isFixtureIdEdit && git('log', '-1', '--format=%s', sha).trim() !== PANEL_PROOF_SUBJECT) return false

  const files = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).trim().split('\n')
  if (isPanelEdit) return files.length > 0 && files.every(file => STUDIO_COMP4_HELPER_SCOPE_FILES.includes(file))
  if (isFixtureIdEdit) return files.length === 1 && files[0] === 'lib/studio-comp4-helper-qa.test.mjs'
  return files.length === PANEL_PROOF_FILES.size && files.every(file => PANEL_PROOF_FILES.has(file))
}
