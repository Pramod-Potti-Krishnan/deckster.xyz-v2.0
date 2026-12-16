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
  'scripts/studio-later-changes.mjs',
  'app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts',
  'app/api/publish/[slug]/companion/route.ts',
  'app/api/publish/[slug]/route.ts',
  'app/api/publish/route.ts',
  'app/p/[slug]/page.tsx',
  'components/publish-dialog.tsx',
  'components/publish/companion-qa-settings.tsx',
  'components/publish/floating-presenter-tile.tsx',
  'lib/avatar-tile-playback.ts',
  'lib/server/avatar-playback-access.ts',
  'lib/server/published-companion.ts',
  'prisma/schema.prisma',
  'prisma/sql/20261216_published_deck_companions.sql',
  'scripts/test-studio-avatar-comp34.mjs',
  'scripts/test-studio-comp4-published-companion-pg.mjs',
]

export const STUDIO_COMP4_HELPER_ENV_BLOCK = [
  '# STUDIO COMP-4 PUBLISHED-DECK Q&A HELPER (OWNER-G, CA2-231 / AV-G7). Exact "true" enables it; default OFF.',
  '# Off: PublishedViewer Q&A panel renders and behaves identically to baseline with zero companion helper elements or requests.',
  '# On: shows the stock companion in the existing Q&A panel for a saved deck opt-in and valid viewer access.',
  'NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED="false"',
  '',
].join('\n')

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

// Restore the #709 surface before peeling the original COMP-4 change.
const COMPACT_QA_IDENTITY =
  "          <div className=\"studio-comp4-identity\">\n" +
  "            <CompanionQaHelper portrait={portrait} />\n" +
  "            <p className=\"studio-comp4-disclosure\">{HELPER_DISCLOSURE_COPY}</p>\n" +
  "          </div>\n"

const STOCK_OPT_IN_CHANGES = {
  "app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts": [
    [
      "      env: process.env,\n" +
      "      resolveDeckGrant: async (slug) => {\n" +
      "        if (process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED !== 'true') {\n" +
      "          return resolvePlaybackGrantFromEnv(process.env, slug)\n" +
      "        }\n" +
      "        const { cookies } = await import('next/headers')\n" +
      "        const { resolvePublishedPortraitGrant } = await import('@/lib/server/published-companion')\n" +
      "        return resolvePublishedPortraitGrant(slug, await cookies())\n" +
      "      },\n" +
      "    },\n",
      "      env: process.env,\n" +
      "      resolveDeckGrant: (slug) => resolvePlaybackGrantFromEnv(process.env, slug),\n" +
      "    },\n",
    ],
  ],
  "app/api/publish/[slug]/route.ts": [
    [
      "import { ServiceUrlConfigError } from '@/lib/service-url'\n" +
      "import { clearPublishedCompanion } from '@/lib/server/published-companion';\n" +
      "import { NextRequest, NextResponse } from 'next/server';\n",
      "import { ServiceUrlConfigError } from '@/lib/service-url'\n" +
      "import { NextRequest, NextResponse } from 'next/server';\n",
    ],
    [
      "\n" +
      "    await clearPublishedCompanion(prisma, existing.id, true).catch(() => {});\n" +
      "\n" +
      "    // Snapshot cleanup on the Layout Service — never fail the request. The\n",
      "\n" +
      "    // Snapshot cleanup on the Layout Service — never fail the request. The\n",
    ],
  ],
  "app/api/publish/route.ts": [
    [
      "import { refreshQaCorpus } from '@/lib/publish/qa-corpus';\n" +
      "import { clearPublishedCompanion } from '@/lib/server/published-companion';\n" +
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
      "import { refreshQaCorpus } from '@/lib/publish/qa-corpus';\n" +
      "import { resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a\n",
    ],
    [
      "      // failed-delete id) or leave our brand-new snapshot untracked-but-live.\n" +
      "      const swapArgs = {\n" +
      "        where: { id: existing.id, version: existing.version },\n",
      "      // failed-delete id) or leave our brand-new snapshot untracked-but-live.\n" +
      "      const swap = await prisma.publishedDeck.updateMany({\n" +
      "        where: { id: existing.id, version: existing.version },\n",
    ],
    [
      "        },\n" +
      "      };\n" +
      "      const swap = existing.revokedAt\n" +
      "        ? await prisma.$transaction(async (tx) => {\n" +
      "            const result = await tx.publishedDeck.updateMany(swapArgs);\n" +
      "            if (result.count > 0) await clearPublishedCompanion(tx, existing.id, false);\n" +
      "            return result;\n" +
      "          })\n" +
      "        : await prisma.publishedDeck.updateMany(swapArgs);\n" +
      "      if (swap.count === 0) {\n",
      "        },\n" +
      "      });\n" +
      "      if (swap.count === 0) {\n",
    ],
  ],
  "app/p/[slug]/page.tsx": [
    [
      "import { prisma } from '@/lib/prisma'\n" +
      "import { publishedStockCompanionEnabled, resolvePublishedCompanion } from '@/lib/server/published-companion'\n" +
      "import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'\n",
      "import { prisma } from '@/lib/prisma'\n" +
      "import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode'\n",
    ],
    [
      "\n" +
      "  const companion = publishedStockCompanionEnabled()\n" +
      "    ? await resolvePublishedCompanion(slug, await cookies(), 'answer')\n" +
      "    : null\n" +
      "\n" +
      "  return (\n",
      "\n" +
      "  return (\n",
    ],
    [
      "      initialFaq={initialFaq}\n" +
      "      {...(companion ? { companion } : {})}\n" +
      "    />\n",
      "      initialFaq={initialFaq}\n" +
      "    />\n",
    ],
  ],
  "components/publish-dialog.tsx": [
    [
      "import { PublishQaSettings } from '@/components/publish-qa-settings'\n" +
      "import { CompanionQaSettings } from '@/components/publish/companion-qa-settings'\n" +
      "import { AVATAR_TILE_PLAYBACK_ENABLED } from '@/lib/avatar-tile-playback'\n" +
      "import { STUDIO_COMP4_HELPER_QA_ENABLED } from '@/lib/studio-comp4-helper-qa'\n" +
      "import { PublishSessionControls } from '@/components/publish-session-controls'\n",
      "import { PublishQaSettings } from '@/components/publish-qa-settings'\n" +
      "import { PublishSessionControls } from '@/components/publish-session-controls'\n",
    ],
    [
      "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n" +
      "const PERSISTED_COMPANION_QA = STUDIO_COMP4_HELPER_QA_ENABLED && AVATAR_TILE_PLAYBACK_ENABLED\n" +
      "// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
      "const STUDIO_PUBLISH = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n" +
      "// PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the Publish trigger carries the mockup's globe icon. Off: as before.\n",
    ],
    [
      "        <PublishQaSettings record={record} onRecordChange={setRecord} disabled={busy} />\n" +
      "        {PERSISTED_COMPANION_QA && open && record.qaEnabled && !record.revokedAt && (\n" +
      "          <CompanionQaSettings key={record.slug} slug={record.slug} disabled={busy} />\n" +
      "        )}\n" +
      "      </TabsContent>\n",
      "        <PublishQaSettings record={record} onRecordChange={setRecord} disabled={busy} />\n" +
      "      </TabsContent>\n",
    ],
  ],
  "components/publish/floating-presenter-tile.tsx": [
    [
      "} from '@/lib/studio-comp3-floating-tile'\n" +
      "import { AVATAR_TILE_PLAYBACK_ENABLED } from '@/lib/avatar-tile-playback'\n" +
      "import { STUDIO_COMP4_HELPER_QA_ENABLED } from '@/lib/studio-comp4-helper-qa'\n" +
      "import '@/components/publish/floating-presenter-tile.css'\n",
      "} from '@/lib/studio-comp3-floating-tile'\n" +
      "import '@/components/publish/floating-presenter-tile.css'\n",
    ],
    [
      "\n" +
      "  const showLegacyAnswer = !(STUDIO_COMP4_HELPER_QA_ENABLED && AVATAR_TILE_PLAYBACK_ENABLED)\n" +
      "  const toggle = (field: keyof DeckCompanionOptIn) => {\n",
      "\n" +
      "  const toggle = (field: keyof DeckCompanionOptIn) => {\n",
    ],
    [
      "\n" +
      "      {showLegacyAnswer && (\n" +
      "        <div className=\"comp3-opt-in-row\">\n" +
      "          <div className=\"comp3-opt-in-copy\">\n" +
      "            <span className=\"comp3-opt-in-label\">Answer questions as my companion</span>\n" +
      "            <span className=\"comp3-opt-in-help\">\n" +
      "              Let your companion reply to viewer questions grounded in this deck. Off by default.\n" +
      "            </span>\n" +
      "          </div>\n" +
      "          <button\n" +
      "            type=\"button\"\n" +
      "            role=\"switch\"\n" +
      "            aria-checked={optIn.helperEnabled}\n" +
      "            aria-label=\"Answer questions as my companion\"\n" +
      "            disabled={disabled}\n" +
      "            className=\"comp3-opt-in-switch\"\n" +
      "            data-comp3-opt-in=\"helper\"\n" +
      "            onClick={() => toggle('helperEnabled')}\n" +
      "          >\n" +
      "            <span className=\"comp3-opt-in-thumb\" />\n" +
      "          </button>\n" +
      "        </div>\n" +
      "      )}\n" +
      "    </section>\n",
      "\n" +
      "      <div className=\"comp3-opt-in-row\">\n" +
      "        <div className=\"comp3-opt-in-copy\">\n" +
      "          <span className=\"comp3-opt-in-label\">Answer questions as my companion</span>\n" +
      "          <span className=\"comp3-opt-in-help\">\n" +
      "            Let your companion reply to viewer questions grounded in this deck. Off by default.\n" +
      "          </span>\n" +
      "        </div>\n" +
      "        <button\n" +
      "          type=\"button\"\n" +
      "          role=\"switch\"\n" +
      "          aria-checked={optIn.helperEnabled}\n" +
      "          aria-label=\"Answer questions as my companion\"\n" +
      "          disabled={disabled}\n" +
      "          className=\"comp3-opt-in-switch\"\n" +
      "          data-comp3-opt-in=\"helper\"\n" +
      "          onClick={() => toggle('helperEnabled')}\n" +
      "        >\n" +
      "          <span className=\"comp3-opt-in-thumb\" />\n" +
      "        </button>\n" +
      "      </div>\n" +
      "    </section>\n",
    ],
  ],
  "components/published-qa-panel.tsx": [
    [
      "\n" +
      "import { CompanionQaHelper, useCompanionPortrait } from '@/components/publish/companion-qa-helper'\n" +
      "import { HELPER_DISCLOSURE_COPY, type PublishedCompanion } from '@/lib/studio-comp4-helper-qa'\n" +
      "\n",
      "\n" +
      "import { CompanionQaHelper, STOCK_HELPER_PROMPT } from '@/components/publish/companion-qa-helper'\n" +
      "import { HELPER_DISCLOSURE_COPY } from '@/lib/studio-comp4-helper-qa'\n" +
      "\n",
    ],
    [
      "  onCiteSlide: (slideNumber: number) => void\n" +
      "  companion?: PublishedCompanion\n" +
      "}\n",
      "  onCiteSlide: (slideNumber: number) => void\n" +
      "  showStockCompanion?: boolean\n" +
      "}\n",
    ],
    [
      "  onCiteSlide,\n" +
      "  companion,\n" +
      "}: PublishedQaPanelProps) {\n",
      "  onCiteSlide,\n" +
      "  showStockCompanion = false,\n" +
      "}: PublishedQaPanelProps) {\n",
    ],
    [
      "\n" +
      "  const portrait = useCompanionPortrait(slug, open && qaEnabled ? companion : undefined)\n" +
      "  const helperPrompt = portrait ? `Ask ${portrait.name}` : null\n" +
      "  const faq = initialFaq\n",
      "\n" +
      "  const faq = initialFaq\n",
    ],
    [
      "      data-studio-published-qa={STUDIO_PUBLISHED}\n" +
      "      data-studio-comp4-helper={portrait ? 'header' : undefined}\n" +
      "    >\n" +
      "      <header className=\"studio-published-qa-header flex h-12 flex-shrink-0 items-center justify-between border-b border-gray-200 px-4 dark:border-slate-700\">\n" +
      "        {portrait ? (\n" +
      "          <CompanionQaHelper portrait={portrait} />\n" +
      "        ) : (\n",
      "      data-studio-published-qa={STUDIO_PUBLISHED}\n" +
      "      data-studio-comp4-helper={showStockCompanion ? 'header' : undefined}\n" +
      "    >\n" +
      "      <header className=\"studio-published-qa-header flex h-12 flex-shrink-0 items-center justify-between border-b border-gray-200 px-4 dark:border-slate-700\">\n" +
      "        {showStockCompanion ? (\n" +
      "          <CompanionQaHelper />\n" +
      "        ) : (\n",
    ],
    [
      "      </header>\n" +
      "      {portrait && (\n" +
      "        <p className=\"studio-comp4-disclosure\">{HELPER_DISCLOSURE_COPY}</p>\n",
      "      </header>\n" +
      "      {showStockCompanion && (\n" +
      "        <p className=\"studio-comp4-disclosure\">{HELPER_DISCLOSURE_COPY}</p>\n",
    ],
    [
      "            }}\n" +
      "            aria-label={helperPrompt ?? (STUDIO_PUBLISHED ? 'Question about this deck' : undefined)}\n" +
      "            rows={2}\n" +
      "            placeholder={helperPrompt ?? 'Ask about this deck…'}\n" +
      "            disabled={asking}\n",
      "            }}\n" +
      "            aria-label={showStockCompanion ? STOCK_HELPER_PROMPT : STUDIO_PUBLISHED ? 'Question about this deck' : undefined}\n" +
      "            rows={2}\n" +
      "            placeholder={showStockCompanion ? STOCK_HELPER_PROMPT : `Ask about this deck…`}\n" +
      "            disabled={asking}\n",
    ],
  ],
  "components/published-viewer.tsx": [
    [
      "import { AVATAR_TILE_PLAYBACK_ENABLED } from '@/lib/avatar-tile-playback'\n",
      '',
    ],
    [
      "import { STUDIO_COMP4_HELPER_QA_ENABLED, type PublishedCompanion } from '@/lib/studio-comp4-helper-qa'\n",
      PUBLISHED_VIEWER_IMPORT_ADD,
    ],
    [
      "  initialFaq: FaqItemView[]\n" +
      "  companion?: PublishedCompanion\n" +
      "}\n",
      "  initialFaq: FaqItemView[]\n" +
      "}\n",
    ],
    [
      "  initialFaq,\n" +
      "  companion,\n" +
      "}: PublishedViewerProps) {\n",
      "  initialFaq,\n" +
      "}: PublishedViewerProps) {\n",
    ],
    [
      "            onCiteSlide={handleCiteSlide}\n" +
      "            companion={STUDIO_COMP4_HELPER_QA_ENABLED && AVATAR_TILE_PLAYBACK_ENABLED ? companion : undefined}\n" +
      "          />\n",
      "            onCiteSlide={handleCiteSlide}\n" +
      "            showStockCompanion={qaOpen && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug)}\n" +
      "          />\n",
    ],
  ],
  "lib/avatar-tile-playback.ts": [
    [
      "\n" +
      "const DECK_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/\n" +
      "const ASSET_KEY_RE = /^[a-z0-9][a-z0-9._/-]{0,120}$/\n",
      "\n" +
      "const DECK_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,80}$/\n" +
      "const ASSET_KEY_RE = /^[a-z0-9][a-z0-9._/-]{0,120}$/\n",
    ],
  ],
  "lib/server/avatar-playback-access.ts": [
    [
      "\n" +
      "const DECK_SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,80}$/\n" +
      "const MAX_KEY_SEGMENTS = 6\n",
      "\n" +
      "const DECK_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,80}$/\n" +
      "const MAX_KEY_SEGMENTS = 6\n",
    ],
  ],
  "prisma/schema.prisma": [
    [
      "  qaSources PublishedDeckSource[]\n" +
      "  companion PublishedDeckCompanion?\n" +
      "\n",
      "  qaSources PublishedDeckSource[]\n" +
      "\n",
    ],
    [
      "  @@map(\"fe_published_decks\")\n" +
      "}\n" +
      "\n" +
      "model PublishedDeckCompanion {\n" +
      "  publishedDeckId String   @id @map(\"published_deck_id\")\n" +
      "  answerEnabled   Boolean  @default(false) @map(\"answer_enabled\")\n" +
      "  presentEnabled  Boolean  @default(false) @map(\"present_enabled\")\n" +
      "  companionId     String   @default(\"felix\") @map(\"companion_id\")\n" +
      "  updatedAt       DateTime @default(now()) @map(\"updated_at\") @db.Timestamp(3)\n" +
      "\n" +
      "  publishedDeck PublishedDeck @relation(fields: [publishedDeckId], references: [id], onDelete: Cascade)\n" +
      "\n" +
      "  @@map(\"fe_published_deck_companions\")\n" +
      "}\n",
      "  @@map(\"fe_published_decks\")\n" +
      "}\n",
    ],
  ],
}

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
  if (rel === 'components/published-qa-panel.tsx' && text.includes(COMPACT_QA_IDENTITY)) {
    text = text
      .replace(COMPACT_QA_IDENTITY, "          <CompanionQaHelper portrait={portrait} />\n")
      .replace(
        '      </header>\n',
        '      </header>\n' +
          '      {portrait && (\n' +
          '        <p className="studio-comp4-disclosure">{HELPER_DISCLOSURE_COPY}</p>\n' +
          '      )}\n',
      )
  }
  if (Object.hasOwn(STOCK_OPT_IN_CHANGES, rel)) {
    text = STOCK_OPT_IN_CHANGES[rel].reduce(
      (out, [change, baseline]) => out.replace(change, baseline),
      text,
    )
  }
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
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of REGISTRY_LINES) {
      out = out.replace(line, '')
    }
    return out
  }
  return text
}
