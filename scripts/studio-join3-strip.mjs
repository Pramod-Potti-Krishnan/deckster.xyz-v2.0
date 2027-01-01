// BUILD-LEAD (Studio Join 3, CA2-2426 §A.5 + CA2-2432 §B + CA2-2438/2445/2446): exact-once, idempotent reverse-dependency
// composition of pre/join-studio-3 (and pre/join-studio-2 app/layout.tsx) strip helpers:
//   060 (version-check) -> 055 (notes-save) -> 054 (build-guard) -> 028 (stop-only),
//   052 (frozen-link) -> 020 (owner-chain incl. lib/textlabs-client.ts, lib/layout-service-client.ts, withdrawal & narration),
//   075 (layout.tsx). (Piece 118 is registered separately via undo118UploadFormats in studio-later-changes.mjs.)
// Plain node, zero disk or git I/O.
//
// Rules enforced:
//   1. Each piece's own exact-once hunk table is reused verbatim without weakening any check.
//   2. Every active hunk must match EXACTLY once; duplicate (>1) or partial/drifted matches throw RED.
//   3. Already-peeled or pre-piece baseline files (0 matches AND 0 distinctive signatures) pass through
//      untouched so stripLaterChanges / stripPeers stay idempotent and safe on historical base commits.
//   4. Unrelated edits in any pinned product file survive every strip and turn byte-pin tests RED.

import { VERSION_CHECK_060_PAIRS, stripVersionCheck060 } from './studio-060-version-check-strip.mjs'
import { NOTES_SAVE_055_PAIRS, stripNotesSave055 } from './studio-055-notes-save-strip.mjs'
import { BUILD_GUARD_054_PAIRS, stripBuildGuard054, stripBuildGuard054Later } from './studio-054-build-guard-strip.mjs'
import { STOP_ONLY_028_PAIRS, stripStopOnly028 } from './studio-028-stop-only-strip.mjs'
import { strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs'

const REGISTRY = 'scripts/studio-later-changes.mjs'
const APP_TEXT_STRIP = 'scripts/studio-app-text-strip.mjs'
const ROOT_LAYOUT = 'app/layout.tsx'

export const JOIN3_SCOPE_FILES = new Set([
  '.env.example',
  'app/(app)/settings/privacy/page.tsx',
  'app/(app)/settings/security/page.tsx',
  'app/(auth)/redeem/page.tsx',
  'app/admin/coupons/page.tsx',
  'app/api/account/route.ts',
  'app/api/narration/manifest/route.ts',
  'app/api/narration/render/route.ts',
  'app/api/narration/script/route.ts',
  'app/api/publish/[slug]/rotate/route.ts',
  'app/api/publish/[slug]/route.ts',
  'app/api/publish/by-session/[sessionId]/route.ts',
  'app/api/publish/route.ts',
  'app/api/researcher/upload/[step]/route.ts',
  'app/auth/pending/page.tsx',
  'app/auth/signup/page.tsx',
  'app/builder/page.tsx',
  'app/layout.tsx',
  'components/build-narration/pause-stop-control.tsx',
  'components/builder/chat-input.tsx',
  'components/builder/presentation-area.tsx',
  'components/builder/replace-picture/replace-picture-control.tsx',
  'components/generation-panel/forms/chart-form.tsx',
  'components/generation-panel/forms/icon-label-form.tsx',
  'components/generation-panel/forms/image-form.tsx',
  'components/generation-panel/forms/infographic-form.tsx',
  'components/generation-panel/forms/shape-form.tsx',
  'components/generation-panel/forms/table-form.tsx',
  'components/generation-panel/forms/text-box-form.tsx',
  'components/marketing/v3-uat/ZoomBuild.tsx',
  'components/marketing/v3/ZoomBuild.tsx',
  'components/presentation-viewer.tsx',
  'components/publish-dialog.tsx',
  'components/published-qa-panel.tsx',
  'components/slide-generation-panel/index.tsx',
  'components/slide-notes-panel.tsx',
  'components/studio-add-slide-v2.tsx',
  'components/studio-redeem.tsx',
  'components/studio-sections-v2/knowledge/screen.tsx',
  'components/studio-sections-v2/themes/create.tsx',
  'components/studio-sections-v2/themes/model.ts',
  'components/studio-sections-v2/themes/views.tsx',
  'components/version-history-panel-v2.tsx',
  'hooks/use-build-narration.ts',
  'hooks/use-deckster-websocket-v2.ts',
  'hooks/use-textlabs-generation.ts',
  'lib/analytics.ts',
  'lib/auth-options.ts',
  'lib/build-narration-heuristics.ts',
  'lib/element-generation-timeout.ts',
  'lib/file-validation.ts',
  'lib/layout-service-client.ts',
  'lib/publish/layout.ts',
  'lib/studio-replace-picture.ts',
  'lib/studio-upload-formats.ts',
  'lib/text-labs-signed-fetch.ts',
  'lib/textlabs-client.ts',
  'scripts/studio-020-owner-chain-strip.mjs',
  'scripts/studio-028-stop-only-strip.mjs',
  'scripts/studio-052-frozen-link-strip.mjs',
  'scripts/studio-054-build-guard-strip.mjs',
  'scripts/studio-055-notes-save-strip.mjs',
  'scripts/studio-056-submit-once-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/studio-070-hook-strip.mjs',
  'scripts/studio-075-privacy-cut-strip.mjs',
  'scripts/studio-111-geometry-hook-strip.mjs',
  'scripts/studio-116-manual-elements-strip.mjs',
  'scripts/studio-118-upload-formats-strip.mjs',
  'scripts/studio-app-text-strip.mjs',
  'scripts/studio-block-a-strip.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-registry-tolerance.mjs',
  'scripts/test-atlas-security-lifecycle.mjs',
  'scripts/test-copy-status.mjs',
  'scripts/test-edit-exit-009.mjs',
  'scripts/test-order-blank-reload.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-caption-row-112.mjs',
  'scripts/test-order-common-themes.mjs',
  'scripts/test-order-element-wait.mjs',
  'scripts/test-order-frozen-link-052.mjs',
  'scripts/test-order-manual-elements-116.mjs',
  'scripts/test-order-manual-geometry.mjs',
  'scripts/test-order-notes-save-055.mjs',
  'scripts/test-order-owner-chain-020.mjs',
  'scripts/test-order-privacy-cut.mjs',
  'scripts/test-order-stop-only-028.mjs',
  'scripts/test-order-submit-once.mjs',
  'scripts/test-order-upload-formats-118.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-researcher-ingest-status-auth.mjs',
  'scripts/test-studio-add-slide-status.mjs',
  'scripts/test-studio-add-slide-v2.mjs',
  'scripts/test-studio-api-hardening.mjs',
  'scripts/test-studio-app-text.mjs',
  'scripts/test-studio-build-failure-end.mjs',
  'scripts/test-studio-build-resume.mjs',
  'scripts/test-studio-card4-firm-logo.mjs',
  'scripts/test-studio-chat-v2.mjs',
  'scripts/test-studio-element-placeholder-fix.mjs',
  'scripts/test-studio-first-paint-viewer.mjs',
  'scripts/test-studio-image-pending-write.mjs',
  'scripts/test-studio-knowledge-wp7b.mjs',
  'scripts/test-studio-launch-wording.mjs',
  'scripts/test-studio-narration-extra.mjs',
  'scripts/test-studio-narration-router.mjs',
  'scripts/test-studio-p2-account.mjs',
  'scripts/test-studio-p2-publish.mjs',
  'scripts/test-studio-panel-eyebrow.mjs',
  'scripts/test-studio-pass2b-chat.mjs',
  'scripts/test-studio-paused-label.mjs',
  'scripts/test-studio-rail-add-slide.mjs',
  'scripts/test-studio-redeem-v4.mjs',
  'scripts/test-studio-replace-picture-hero-only.mjs',
  'scripts/test-studio-replace-picture.mjs',
  'scripts/test-studio-row5-server-auth.mjs',
  'scripts/test-studio-tl-signed-requests.mjs',
  'scripts/test-studio-upload-formats.mjs',
  'scripts/test-studio-upload-session-token.mjs',
  'types/textlabs.ts',
])

/** Exact reverse hunks for Piece 075's 4 removed Vercel Analytics lines in app/layout.tsx (7da6eba3..e4938f6b). */
export const PRIVACY_CUT_075_LAYOUT_PAIRS = [
  [
    "import './fonts/root-subsets.css'\nimport './globals.css'\n",
    "import './fonts/root-subsets.css'\nimport { Analytics as VercelAnalytics } from '@vercel/analytics/next' // AUDIT-CONSOLE\nimport { STUDIO_ANALYTICS_MOUNTS } from '@/lib/studio-analytics-gate' // AUDIT-CONSOLE\nimport './globals.css'\n",
    'layout:analytics-imports',
  ],
  [
    "    { prop: \"unicode-range\", value: \"U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD\" },\n  ],\n})\nconst connectedLocal = process.env.STUDIO_V4_CONNECTED_LOCAL === 'true'\n",
    "    { prop: \"unicode-range\", value: \"U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD\" },\n  ],\n})\nconst Analytics = STUDIO_ANALYTICS_MOUNTS ? VercelAnalytics : () => null // AUDIT-CONSOLE: the gate (lib/studio-analytics-gate.ts); the flag off is the real component, so the Analytics element below is as before\nconst connectedLocal = process.env.STUDIO_V4_CONNECTED_LOCAL === 'true'\n",
    'layout:analytics-const',
  ],
  [
    "          </AppThemeProvider>\n        </SessionProvider>\n      </body>\n",
    "          </AppThemeProvider>\n        </SessionProvider>\n        <Analytics />\n      </body>\n",
    'layout:analytics-jsx',
  ],
]

const SIGS_060 = {
  'components/presentation-viewer.tsx': ['STRUCTURAL_DECK_CONFLICT_ACTIONS'],
}

const SIGS_055 = {
  'lib/layout-service-client.ts': ['NARRATION_KEEPALIVE_MAX_BYTES'],
  'components/slide-notes-panel.tsx': ['SlideNotesDeckVersionStep'],
  'components/presentation-viewer.tsx': ['handleNotesDeckVersionStep'],
}

const SIGS_054 = {
  'app/builder/page.tsx': ['isBuildMutatingRef'],
  'components/builder/presentation-area.tsx': ['isBuildMutating'],
  'components/presentation-viewer.tsx': ['data-studio-build-write-guard'],
  'components/version-history-panel-v2.tsx': ['displayBlockedReason'],
  'hooks/use-deckster-websocket-v2.ts': ["source: 'slide_progress'"],
  'hooks/use-build-narration.ts': ['buildGuardEnabled'],
  'lib/build-narration-heuristics.ts': ['guardReleasedByStopTimeout'],
  '.env.example': ['NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED'],
}

const SIGS_028 = {
  'components/build-narration/pause-stop-control.tsx': ['* Resume / Stop for a running build'],
  'app/builder/page.tsx': ['// Stop/Resume (Phase 5, Piece 028)'],
}

const SIGS_052 = {
  'lib/publish/layout.ts': ['STUDIO_FROZEN_ROTATION_FLAG'],
  'app/api/publish/route.ts': ['passcodeLengthPlausible'],
  'app/api/publish/[slug]/route.ts': ['retryCleanupRequested'],
  'app/api/publish/[slug]/rotate/route.ts': ['isStudioFrozenRotationEnabled'],
  'app/api/publish/by-session/[sessionId]/route.ts': ['staleSnapshotIds'],
  'components/publish-dialog.tsx': ['cleanupNotice'],
}

const SIGS_020 = {
  'lib/publish/layout.ts': ['cleanPublishOwnerUserId'],
  'app/api/publish/route.ts': ['snapshotPresentation(finalPresentationId, user.id)'],
  'app/api/publish/by-session/[sessionId]/route.ts': ['getPresentationMeta(currentSourceId, user.id)'],
  'app/api/publish/[slug]/rotate/route.ts': ['snapshotPresentation(sourcePresentationId, user.id)'],
  'app/api/publish/[slug]/route.ts': ['deletePresentationSnapshot(revokedSnapshotId, user.id)'],
  'lib/textlabs-client.ts': ["canvas session creation carries Studio's short-lived identity token"],
  'lib/layout-service-client.ts': ['cleanLayoutOwnerUserId'],
  'app/api/narration/script/route.ts': ['getPresentation(presentationId, undefined, user.id)'],
  'app/api/narration/render/route.ts': ['getPresentation(presentationId, undefined, user.id)'],
  'app/api/narration/manifest/route.ts': ['privatePreviewOwnerId'],
  'scripts/test-studio-narration-router.mjs': ['strip020OwnerChain'],
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function applyPairsIdempotent(pieceName, rel, text, pairsMap, applyFn, sigMap) {
  if (!Object.hasOwn(pairsMap, rel)) return text
  const pairs = pairsMap[rel]
  let matched = 0
  for (let i = 0; i < pairs.length; i += 1) {
    const [after, , label] = pairs[i]
    const n = countOccurrences(text, after)
    if (n > 1) {
      throw new Error(`stripJoinStudio3/${pieceName}(${rel} :: ${label ?? i}): appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return applyFn(rel, text)
  }
  if (matched === 0) {
    for (const sig of sigMap[rel] ?? []) {
      if (text.includes(sig)) {
        throw new Error(`stripJoinStudio3/${pieceName}(${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`)
      }
    }
    return text
  }
  throw new Error(`stripJoinStudio3/${pieceName}(${rel}): partial match (${matched}/${pairs.length} hunks present) — refusing to skip`)
}

export function stripPrivacyCut075Layout(rel, text) {
  if (typeof text !== 'string' || rel !== ROOT_LAYOUT) return text
  const hasAnalytics = text.includes('<Analytics />')
  const hasImport = text.includes("from '@vercel/analytics/next'")
  if (hasAnalytics && hasImport) return text
  if (hasAnalytics !== hasImport) {
    throw new Error(`stripPrivacyCut075Layout(${rel}): partial Analytics state (jsx=${hasAnalytics}, import=${hasImport})`)
  }
  let matched = 0
  for (const [after, , label] of PRIVACY_CUT_075_LAYOUT_PAIRS) {
    const n = countOccurrences(text, after)
    if (n > 1) throw new Error(`stripPrivacyCut075Layout(${rel} :: ${label}): appeared ${n} times`)
    if (n === 1) matched += 1
  }
  if (matched === 0) return text
  if (matched !== PRIVACY_CUT_075_LAYOUT_PAIRS.length) {
    throw new Error(`stripPrivacyCut075Layout(${rel}): partial match (${matched}/${PRIVACY_CUT_075_LAYOUT_PAIRS.length}) — refusing to skip`)
  }
  let out = text
  for (const [after, before, label] of PRIVACY_CUT_075_LAYOUT_PAIRS) {
    const n = countOccurrences(out, after)
    if (n !== 1) throw new Error(`stripPrivacyCut075Layout(${rel} :: ${label}): count=${n} during replace`)
    out = out.replace(after, () => before)
  }
  return out
}

function apply052Idempotent(rel, text) {
  if (!Object.hasOwn(SIGS_052, rel)) return text
  const out = strip052FrozenLink(rel, text)
  if (out === text) {
    for (const sig of SIGS_052[rel]) {
      if (text.includes(sig)) {
        throw new Error(`stripJoinStudio3/052(${rel}): drifted (signature ${JSON.stringify(sig)} present after strip052FrozenLink)`)
      }
    }
  }
  return out
}

function apply020Idempotent(rel, text) {
  if (!Object.hasOwn(SIGS_020, rel)) return text
  const out = strip020OwnerChain(rel, text)
  if (out === text) {
    for (const sig of SIGS_020[rel]) {
      if (text.includes(sig)) {
        throw new Error(`stripJoinStudio3/020(${rel}): drifted (signature ${JSON.stringify(sig)} present after strip020OwnerChain)`)
      }
    }
  }
  return out
}

/**
 * Strip ONLY exact pre/join-studio-3 (and 075 app/layout.tsx) hunks in reverse dependency order:
 *   060 -> 055 -> 054 -> 028, 052 -> 020, 075 (app/layout.tsx).
 * Idempotent on already-peeled and pre-piece baseline files; throws on partial, drifted, or duplicated hunks.
 */
export function stripJoinStudio3(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text
      .replace(/^.*import\('\.\/studio-join3-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Studio join-3\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-054-build-guard-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 054\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-118-upload-formats-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 118\b.*\n/gm, '')
      .replace(/^  const pre = LATER_STRIPS\.filter\(s => typeof s === 'function' && s\.stripFirst === true\)\n  for \(const strip of pre\) \{ const p = strip\(rel, text\); if \(typeof p === 'string'\) text = p \}\n/gm, '')
      .replace(/^    if \(pre\.includes\(strip\)\) continue\n/gm, '')
  }
  if (rel === APP_TEXT_STRIP) {
    return text
      .replace(/^import \{ stripJoinStudio3 \} from '\.\/studio-join3-strip\.mjs' \/\/ JOIN3-STRIP\n\n/gm, '')
      .replace(/^  if \(rel === REGISTRY\) text = text\.replace\(\/\^\.\*import\\\('\\\.\\\/studio-join3-strip\\\.mjs'\\\)\.\*\\n\/gm, ''\) \/\/ JOIN3-STRIP\n/gm, '')
      .replace(/^  if \(rel === REGISTRY\) text = text\.replace\(\/\^\.\*import\\\('\\\.\\\/studio-054-build-guard-strip\\\.mjs'\\\)\.\*\\n\/gm, ''\) \/\/ JOIN3-STRIP\n/gm, '')
      .replace(/^  if \(rel === REGISTRY\) text = text\.replace\(\/\^\.\*import\\\('\\\.\\\/studio-118-upload-formats-strip\\\.mjs'\\\)\.\*\\n\/gm, ''\) \/\/ JOIN3-STRIP\n/gm, '')
      .replace(/^  if \(rel === REGISTRY\) text = text\.replace\(\/\^  const pre = LATER_STRIPS\\\.filter.*\/\/ JOIN3-STRIP\n/gm, '')
      .replace(/^  if \(rel === PAGE \|\| rel === HOOK \|\| rel === '\.env\.example'\) text = stripJoinStudio3\(rel, text\) \/\/ JOIN3-STRIP\n/gm, '')
  }
  let out = text
  out = applyPairsIdempotent('060', rel, out, VERSION_CHECK_060_PAIRS, stripVersionCheck060, SIGS_060)
  out = applyPairsIdempotent('055', rel, out, NOTES_SAVE_055_PAIRS, stripNotesSave055, SIGS_055)
  if (rel === '.env.example') {
    out = stripBuildGuard054Later(rel, out)
  } else {
    let callTileContextRestored = false
    const CALL_TILE_STRIPPED_LINE = "    }\n  }, [studioShell, captureStudioNativeSlideFrame])\n  const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {\n    if (isBuildMutatingRef.current) return null\n"
    const CALL_TILE_ORIG_LINE = "    }\n  }, [studioShell, captureStudioNativeSlideFrame, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: navigation deps\n  const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {\n    if (isBuildMutatingRef.current) return null\n"
    if (
      rel === 'components/presentation-viewer.tsx'
      && !out.includes('// STUDIO-COMP3-CALL-TILE: navigation deps')
      && countOccurrences(out, CALL_TILE_STRIPPED_LINE) === 1
    ) {
      out = out.replace(CALL_TILE_STRIPPED_LINE, () => CALL_TILE_ORIG_LINE)
      callTileContextRestored = true
    }
    out = applyPairsIdempotent('054', rel, out, BUILD_GUARD_054_PAIRS, stripBuildGuard054, SIGS_054)
    if (callTileContextRestored) {
      const RESTORED_PREFIX = "    }\n  }, [studioShell, captureStudioNativeSlideFrame, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: navigation deps\n  const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {\n"
      const STRIPPED_PREFIX = "    }\n  }, [studioShell, captureStudioNativeSlideFrame])\n  const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {\n"
      if (countOccurrences(out, RESTORED_PREFIX) !== 1) {
        throw new Error('stripJoinStudio3/054(components/presentation-viewer.tsx): failed to restore stripped call-tile context')
      }
      out = out.replace(RESTORED_PREFIX, () => STRIPPED_PREFIX)
    }
  }
  out = applyPairsIdempotent('028', rel, out, STOP_ONLY_028_PAIRS, stripStopOnly028, SIGS_028)
  out = apply052Idempotent(rel, out)
  out = apply020Idempotent(rel, out)
  out = stripPrivacyCut075Layout(rel, out)
  return out
}
stripJoinStudio3.stripFirst = true
