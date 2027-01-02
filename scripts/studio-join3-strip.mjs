// BUILD-LEAD (Studio Join 3, CA2-2426 §A.5 + CA2-2432 §B + CA2-2438/2445/2446/2456 + CA2-2514 §C):
// exact-once, idempotent, order-independent reverse-dependency composition of pre/join-studio-3 and
// Studio 1b base strip helpers:
//   135 -> 053 -> 055 -> 060 -> 054 -> 028,
//   052 -> 020, 075 (app/layout.tsx & app/api/account/route.ts), 074 (lib/auth-options.ts),
//   074+139 (app/admin/coupons/page.tsx), 105 (studio-format-inspector & arrange-tab),
//   081 (companions/page.tsx), 111 -> 070 (hooks/use-textlabs-generation.ts).
// Plain node, zero disk or git I/O.
//
// Rules enforced:
//   1. Each piece's own exact-once hunk table is reused verbatim without weakening any check.
//   2. Every active hunk must match EXACTLY once; duplicate (>1) or drifted matches throw RED.
//   3. Order-independent: stripping 054, 060, 055, 046, 047, 118, and Join 3 works before OR after
//      earlier registered strips in LATER_STRIPS, while preserving strict signature checks.
//   4. Already-peeled or pre-piece baseline files (0 matches AND 0 distinctive signatures) pass through
//      untouched so stripLaterChanges / stripPeers stay idempotent and safe on historical base commits.
//   5. Unrelated edits in any pinned product file survive every strip and turn byte-pin tests RED.

import { VERSION_CHECK_060_PAIRS, stripVersionCheck060, stripVersionCheck060D2Idempotent } from './studio-060-version-check-strip.mjs'
import { stripTemplateSurfaces091Later } from './studio-091-template-surfaces-strip.mjs'
import { stripSafeSlideErrorToastLater } from './studio-popups-safe-slide-error-toast-strip.mjs'
import { stripAccountGuards167Later } from './studio-167-account-guards-strip.mjs'
import { stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'
import { stripNotesSaveV2055Idempotent } from './studio-055-notes-save-v2-strip.mjs'
import { stripFinishedDecks053Later } from './studio-053-finished-decks-strip.mjs'
import { stripThemeActions135 } from './studio-135-theme-actions-strip.mjs'
import { BUILD_GUARD_054_PAIRS, stripBuildGuard054, stripBuildGuard054Later } from './studio-054-build-guard-strip.mjs'
import { STOP_ONLY_028_PAIRS, stripStopOnly028 } from './studio-028-stop-only-strip.mjs'
import { strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs'
import { stripPrivacyCut075AccountRoute } from './studio-075-privacy-cut-strip.mjs'
import { MANUAL_GEOMETRY_111_HOOK_HUNKS } from './studio-111-geometry-hook-strip.mjs'
import { ELEMENT_WAIT_070_HOOK_HUNKS } from './studio-070-hook-strip.mjs'
import { stripReplacePicture } from './studio-replace-picture-strip.mjs'
import { stripAuditConsole } from './studio-audit-console-strip.mjs'
import { stripStudioCard4FirmLogo } from './studio-card4-firm-logo-strip.mjs'
import { strip088SilentPublishLater } from './studio-088-silent-publish-strip.mjs'
import { stripCostOwner048 } from './studio-048-cost-owner-strip.mjs'

const REGISTRY = 'scripts/studio-later-changes.mjs'
const APP_TEXT_STRIP = 'scripts/studio-app-text-strip.mjs'
const APP_TEXT_TEST = 'scripts/test-studio-app-text.mjs'
const TOOLBAR_CLEANUP_TEST = 'scripts/test-studio-toolbar-cleanup.mjs'
const TEMPLATE_WORKSPACE_TEST = 'scripts/test-studio-template-workspace.mjs'
const SESSION_HYGIENE_TEST = 'scripts/test-studio-session-hygiene.mjs'
const CHAT_ELEMENT_REFINE_TEST = 'scripts/test-studio-chat-element-refine.mjs'
const JOB_LEDGER_TEST = 'scripts/test-studio-job-ledger.mjs'
const ARRANGE_TEST = 'scripts/test-studio-arrange.mjs'
const RAIL_ADD_SLIDE_TEST = 'scripts/test-studio-rail-add-slide.mjs'
const COMPANION_LIB = 'lib/studio-companion.ts'
const ROOT_LAYOUT = 'app/layout.tsx'
const ACCOUNT_ROUTE = 'app/api/account/route.ts'
const AUTH_OPTIONS = 'lib/auth-options.ts'
const ADMIN_COUPONS = 'app/admin/coupons/page.tsx'
const FORMAT_INSPECTOR = 'components/builder/studio-format-inspector.tsx'
const ARRANGE_TAB = 'components/element-format-panel/tabs/arrange-tab.tsx'
const COMPANIONS_PAGE = 'app/(app)/studio/companions/page.tsx'
const TEXTLABS_HOOK = 'hooks/use-textlabs-generation.ts'
const PASS2B_CHAT_TEST = 'scripts/test-studio-pass2b-chat.mjs'

export const JOIN3_SCOPE_FILES = new Set([
  '.env.example',
  'app/(app)/settings/privacy/page.tsx',
  'app/(app)/settings/security/page.tsx',
  'app/(app)/studio/companions/create/page.tsx',
  'app/(app)/studio/companions/page.tsx',
  'app/(auth)/redeem/page.tsx',
  'app/admin/coupons/page.tsx',
  'app/api/account/route.ts',
  'app/api/narration/manifest/route.ts',
  'app/api/narration/render/route.ts',
  'app/api/narration/script/route.ts',
  'app/api/narration/voice/route.ts',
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
  'components/builder/studio-format-inspector.tsx',
  'components/element-format-panel/slide-format-panel.tsx',
  'components/element-format-panel/tabs/arrange-tab.tsx',
  'components/generation-panel/forms/chart-form.tsx',
  'components/generation-panel/forms/icon-label-form.tsx',
  'components/generation-panel/forms/image-form.tsx',
  'components/generation-panel/forms/infographic-form.tsx',
  'components/generation-panel/forms/shape-form.tsx',
  'components/generation-panel/forms/table-form.tsx',
  'components/generation-panel/forms/text-box-form.tsx',
  'components/marketing/v3-uat/ZoomBuild.tsx',
  'components/marketing/v3/ZoomBuild.tsx',
  'components/narration-voice-picker.tsx',
  'components/onboarding-modal.tsx',
  'components/presentation-viewer.tsx',
  'components/publish-dialog.tsx',
  'components/publish-p2.tsx',
  'components/publish-session-controls.tsx',
  'components/published-qa-panel.tsx',
  'components/published-viewer.tsx',
  'components/settings/profile-companions-section.tsx',
  'components/slide-generation-panel/index.tsx',
  'components/slide-script-preview.tsx',
  'components/studio-add-slide-v2.tsx',
  'components/studio-redeem.tsx',
  'components/studio-sections-v2/frame/primitives.tsx',
  'components/studio-sections-v2/intelligence/intelligence-v2.tsx',
  'components/studio-sections-v2/knowledge/screen.tsx',
  'components/studio-sections-v2/themes/app.tsx',
  'components/studio-sections-v2/themes/create.tsx',
  'components/studio-sections-v2/themes/dialogs.tsx',
  'components/studio-sections-v2/themes/model.ts',
  'components/studio-sections-v2/themes/screen.tsx',
  'components/studio-sections-v2/themes/views.tsx',
  'components/studio-thumbnails.css',
  'components/version-history-panel-v2.tsx',
  'hooks/use-build-narration.ts',
  'hooks/use-deckster-websocket-v2.ts',
  'hooks/use-studio-voice-call.ts',
  'hooks/use-textlabs-generation.ts',
  'lib/analytics.ts',
  'lib/auth-options.ts',
  'lib/build-narration-heuristics.ts',
  'lib/element-generation-timeout.ts',
  'lib/file-validation.ts',
  'lib/layout-service-client.ts',
  'lib/publish/layout.ts',
  'lib/studio-companion.ts',
  'lib/studio-replace-picture.ts',
  'lib/studio-upload-formats.ts',
  'lib/studio-version-history-v2.ts',
  'lib/text-labs-signed-fetch.ts',
  'lib/textlabs-client.ts',
  'scripts/studio-020-owner-chain-strip.mjs',
  'scripts/studio-028-stop-only-strip.mjs',
  'scripts/studio-048-cost-owner-strip.mjs',
  'scripts/studio-052-frozen-link-strip.mjs',
  'scripts/studio-053-finished-decks-strip.mjs',
  'scripts/studio-054-build-guard-strip.mjs',
  'scripts/studio-055-notes-save-strip.mjs',
  'scripts/studio-056-submit-once-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/studio-070-hook-strip.mjs',
  'scripts/studio-075-privacy-cut-strip.mjs',
  'scripts/studio-086-call-lifetime-strip.mjs',
  'scripts/studio-088-silent-publish-strip.mjs',
  'scripts/studio-111-geometry-hook-strip.mjs',
  'scripts/studio-114-dialog-focus-strip.mjs',
  'scripts/studio-116-manual-elements-strip.mjs',
  'scripts/studio-118-upload-formats-strip.mjs',
  'scripts/studio-135-theme-actions-strip.mjs',
  'scripts/studio-add-slide-status-harness.mjs',
  'scripts/studio-app-text-strip.mjs',
  'scripts/studio-block-a-strip.mjs',
  'scripts/studio-chat-add-targeted-world.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-pl62-ticket-ready-strip.mjs',
  'scripts/studio-registry-tolerance.mjs',
  'scripts/studio-replace-picture-strip.mjs',
  'scripts/test-atlas-security-lifecycle.mjs',
  'scripts/test-copy-status.mjs',
  'scripts/test-edit-exit-009.mjs',
  'scripts/test-join-pv-1a.mjs',
  'scripts/test-order-blank-reload.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-call-lifetime-086.mjs',
  'scripts/test-order-caption-row-112.mjs',
  'scripts/test-order-citation-101.mjs',
  'scripts/test-order-common-themes.mjs',
  'scripts/test-order-cost-owner-048.mjs',
  'scripts/test-order-dialog-focus-114.mjs',
  'scripts/test-order-element-wait.mjs',
  'scripts/test-order-finished-decks-053.mjs',
  'scripts/test-order-format-scope-105.mjs',
  'scripts/test-order-frozen-link-052.mjs',
  'scripts/test-order-manual-elements-116.mjs',
  'scripts/test-order-manual-geometry.mjs',
  'scripts/test-order-notes-save-055.mjs',
  'scripts/test-order-owner-chain-020.mjs',
  'scripts/test-order-privacy-cut.mjs',
  'scripts/test-order-private-stock-081.mjs',
  'scripts/test-order-silent-publish-088.mjs',
  'scripts/test-order-stop-only-028.mjs',
  'scripts/test-order-submit-once.mjs',
  'scripts/test-order-upload-formats-118.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-researcher-ingest-status-auth.mjs',
  'scripts/test-studio-add-slide-status.mjs',
  'scripts/test-studio-add-slide-v2.mjs',
  'scripts/test-studio-agent-mode-shell.mjs',
  'scripts/test-studio-api-hardening.mjs',
  'scripts/test-studio-app-text.mjs',
  'scripts/test-studio-arrange.mjs',
  'scripts/test-studio-avatar-spawn.mjs',
  'scripts/test-studio-billing-l5.mjs',
  'scripts/test-studio-build-failure-end.mjs',
  'scripts/test-studio-build-resume.mjs',
  'scripts/test-studio-card4-firm-logo.mjs',
  'scripts/test-studio-chat-add-stacking.mjs',
  'scripts/test-studio-chat-add-targeted.mjs',
  'scripts/test-studio-chat-clean-held-all-built.mjs',
  'scripts/test-studio-chat-column-wide.mjs',
  'scripts/test-studio-chat-element-refine.mjs',
  'scripts/test-studio-chat-element-text-set.mjs',
  'scripts/test-studio-chat-text-set-keep-look.mjs',
  'scripts/test-studio-chat-v2-fix-m.mjs',
  'scripts/test-studio-chat-v2.mjs',
  'scripts/test-studio-element-free-spot.mjs',
  'scripts/test-studio-element-gallery.mjs',
  'scripts/test-studio-element-placeholder-fix.mjs',
  'scripts/test-studio-first-paint-viewer.mjs',
  'scripts/test-studio-headings-v2.mjs',
  'scripts/test-studio-image-pending-write.mjs',
  'scripts/test-studio-insert-persist.mjs',
  'scripts/test-studio-job-ledger.mjs',
  'scripts/test-studio-knowledge-wp7b.mjs',
  'scripts/test-studio-launch-wording.mjs',
  'scripts/test-studio-mdc-element-fields.mjs',
  'scripts/test-studio-model-choice-deck-save.mjs',
  'scripts/test-studio-model-choice-prefs-version.mjs',
  'scripts/test-studio-model-picker-simple.mjs',
  'scripts/test-studio-narration-extra.mjs',
  'scripts/test-studio-narration-router.mjs',
  'scripts/test-studio-one-live-tab.mjs',
  'scripts/test-studio-p2-account.mjs',
  'scripts/test-studio-p2-publish.mjs',
  'scripts/test-studio-panel-eyebrow.mjs',
  'scripts/test-studio-pass2b-chat.mjs',
  'scripts/test-studio-paused-label.mjs',
  'scripts/test-studio-rail-add-slide.mjs',
  'scripts/test-studio-redeem-v4.mjs',
  'scripts/test-studio-replace-picture-hero-only.mjs',
  'scripts/test-studio-replace-picture.mjs',
  'scripts/test-studio-row5-browser-ticket.mjs',
  'scripts/test-studio-row5-server-auth.mjs',
  'scripts/test-studio-session-hygiene.mjs',
  'scripts/test-studio-stage-open-gate.mjs',
  'scripts/test-studio-sv2-themes.mjs',
  'scripts/test-studio-template-match.mjs',
  'scripts/test-studio-template-workspace.mjs',
  'scripts/test-studio-theme-blank-note.mjs',
  'scripts/test-studio-theme-dark-toggle.mjs',
  'scripts/test-studio-tl-signed-requests.mjs',
  'scripts/test-studio-toolbar-cleanup.mjs',
  'scripts/test-studio-toolbar-template-list.mjs',
  'scripts/test-studio-upload-formats.mjs',
  'scripts/test-studio-upload-session-token.mjs',
  'scripts/test-studio-welcome-trim.mjs',
  'scripts/test-theme-panel-lifecycle.mjs',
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

/** Exact reverse hunks for Piece 074 in lib/auth-options.ts. */
const AUTH_OPTIONS_074_PAIRS = {
  [AUTH_OPTIONS]: [
    [
      '  pages: {\n    signIn: "/", // Direct to landing page for sign in\n    error: "/auth/signin",\n  },\n',
      '  pages: {\n    signIn: "/", // Direct to landing page for sign in\n    error: "/auth/error",\n  },\n',
      'auth-options:074-error-page',
    ],
  ],
}

/** Exact reverse hunks for Pieces 074 + 139 in app/admin/coupons/page.tsx (e4938f6b..HEAD). */
const ADMIN_COUPONS_074_139_PAIRS = {
  [ADMIN_COUPONS]: [
    [
      "import { useCallback, useEffect, useRef, useState } from 'react'\nimport { useSession } from 'next-auth/react'\nimport { useRouter } from 'next/navigation'\nimport { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'\n",
      "import { useEffect, useState } from 'react'\nimport { useSession } from 'next-auth/react'\nimport { useRouter } from 'next/navigation'\n",
      'admin-coupons:imports',
    ],
    [
      "  const [togglingId, setTogglingId] = useState<string | null>(null)\n  const { copy } = useCopyToClipboard()\n  const [copiedId, setCopiedId] = useState<string | null>(null)\n  const [manualCopy, setManualCopy] = useState<{ id: string; code: string; attempt: number } | null>(null)\n  const manualCopyInputRef = useRef<HTMLInputElement>(null)\n  const copiedResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)\n  const copyRequestSeqRef = useRef(0)\n  const [createError, setCreateError] = useState<string | null>(null)\n\n  const [newCode, setNewCode] = useState('')\n  const [newValueDollars, setNewValueDollars] = useState('')\n  const [newMaxRedemptions, setNewMaxRedemptions] = useState('')\n",
      "  const [togglingId, setTogglingId] = useState<string | null>(null)\n  const [copiedId, setCopiedId] = useState<string | null>(null)\n  const [createError, setCreateError] = useState<string | null>(null)\n\n  const [newCode, setNewCode] = useState('')\n  const [newValueDollars, setNewValueDollars] = useState('')\n  const [newTier, setNewTier] = useState('starter')\n  const [newMaxRedemptions, setNewMaxRedemptions] = useState('')\n",
      'admin-coupons:state',
    ],
    [
      "          code: newCode,\n          valueCents: Math.round(parseFloat(newValueDollars) * 100),\n          maxRedemptions: newMaxRedemptions ? parseInt(newMaxRedemptions) : null,\n",
      "          code: newCode,\n          valueCents: Math.round(parseFloat(newValueDollars) * 100),\n          tier: newTier,\n          maxRedemptions: newMaxRedemptions ? parseInt(newMaxRedemptions) : null,\n",
      'admin-coupons:create-body',
    ],
    [
      "      setNewCode('')\n      setNewValueDollars('')\n      setNewMaxRedemptions('')\n",
      "      setNewCode('')\n      setNewValueDollars('')\n      setNewTier('starter')\n      setNewMaxRedemptions('')\n",
      'admin-coupons:reset-form',
    ],
    [
      "  const clearCopiedResetTimer = useCallback(() => {\n    if (copiedResetTimerRef.current) {\n      clearTimeout(copiedResetTimerRef.current)\n      copiedResetTimerRef.current = null\n    }\n  }, [])\n\n  useEffect(() => {\n    return () => {\n      copyRequestSeqRef.current += 1\n      clearCopiedResetTimer()\n    }\n  }, [clearCopiedResetTimer])\n\n  useEffect(() => {\n    if (!manualCopy) return\n    if (!coupons.some((c) => c.id === manualCopy.id)) {\n      setManualCopy(null)\n      return\n    }\n    const input = manualCopyInputRef.current\n    if (!input) return\n    input.focus?.()\n    input.select?.()\n  }, [manualCopy, coupons])\n\n  const copyCode = async (code: string, id: string) => {\n    const seq = ++copyRequestSeqRef.current\n    clearCopiedResetTimer()\n    setCopiedId(null)\n    setManualCopy((prev) => (prev && prev.id === id ? prev : null))\n\n    const ok = await copy(code)\n    if (seq !== copyRequestSeqRef.current) return\n\n    if (ok) {\n      setManualCopy(null)\n      setCopiedId(id)\n      copiedResetTimerRef.current = setTimeout(() => {\n        copiedResetTimerRef.current = null\n        setCopiedId(null)\n      }, 2000)\n    } else {\n      setCopiedId(null)\n      setManualCopy({ id, code, attempt: seq })\n    }\n  }\n",
      "  const copyCode = (code: string, id: string) => {\n    navigator.clipboard.writeText(code)\n    setCopiedId(id)\n    setTimeout(() => setCopiedId(null), 2000)\n  }\n",
      'admin-coupons:copy-code',
    ],
    [
      "              <h1 className=\"text-3xl font-bold mb-2\">Access Codes</h1>\n              <p className=\"text-muted-foreground\">Create and manage credit access codes (grants approval and credits only)</p>\n",
      "              <h1 className=\"text-3xl font-bold mb-2\">Coupon Management</h1>\n              <p className=\"text-muted-foreground\">Create and manage access coupons</p>\n",
      'admin-coupons:heading',
    ],
    [
      "                <Plus className=\"h-4 w-4 mr-2\" />\n                New Access Code\n              </Button>\n",
      "                <Plus className=\"h-4 w-4 mr-2\" />\n                New Coupon\n              </Button>\n",
      'admin-coupons:new-btn',
    ],
    [
      "                <div className=\"text-2xl font-bold\">{coupons.length}</div>\n                <p className=\"text-sm text-muted-foreground\">Total Access Codes</p>\n",
      "                <div className=\"text-2xl font-bold\">{coupons.length}</div>\n                <p className=\"text-sm text-muted-foreground\">Total Coupons</p>\n",
      'admin-coupons:total-label',
    ],
    [
      "              <CardHeader>\n                <CardTitle>Create New Access Code</CardTitle>\n                <p className=\"text-sm text-muted-foreground\">\n                  Codes grant account approval and wallet credits only.\n                </p>\n              </CardHeader>\n",
      "              <CardHeader>\n                <CardTitle>Create New Coupon</CardTitle>\n              </CardHeader>\n",
      'admin-coupons:create-title',
    ],
    [
      "                  <div className=\"space-y-2\">\n                    <Label htmlFor=\"value\">Credits (USD)</Label>\n",
      "                  <div className=\"space-y-2\">\n                    <Label htmlFor=\"value\">Value (USD)</Label>\n",
      'admin-coupons:value-label',
    ],
    [
      "                      required\n                    />\n                  </div>\n                  <div className=\"space-y-2\">\n                    <Label htmlFor=\"maxRedemptions\">Max Redemptions (blank = unlimited)</Label>\n",
      "                      required\n                    />\n                  </div>\n                  <div className=\"space-y-2\">\n                    <Label htmlFor=\"tier\">Plan tier</Label>\n                    <select\n                      id=\"tier\"\n                      value={newTier}\n                      onChange={(e) => setNewTier(e.target.value)}\n                      className=\"flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2\"\n                    >\n                      <option value=\"starter\">Starter</option>\n                      <option value=\"pro\">Pro</option>\n                      <option value=\"premium\">Max</option>\n                    </select>\n                  </div>\n                  <div className=\"space-y-2\">\n                    <Label htmlFor=\"maxRedemptions\">Max Redemptions (blank = unlimited)</Label>\n",
      'admin-coupons:tier-select',
    ],
    [
      "                      {isCreating ? <RefreshCw className=\"h-4 w-4 animate-spin mr-2\" /> : <Ticket className=\"h-4 w-4 mr-2\" />}\n                      Create Access Code\n                    </Button>\n",
      "                      {isCreating ? <RefreshCw className=\"h-4 w-4 animate-spin mr-2\" /> : <Ticket className=\"h-4 w-4 mr-2\" />}\n                      Create Coupon\n                    </Button>\n",
      'admin-coupons:create-btn',
    ],
    [
      "                          <button\n                            type=\"button\"\n                            className=\"font-mono text-lg font-bold tracking-wider flex items-center gap-1 hover:text-purple-600 transition-colors\"\n                            onClick={() => { void copyCode(coupon.code, coupon.id) }}\n                            title={copiedId === coupon.id ? 'Copied' : 'Click to copy'}\n                          >\n                            {coupon.code}\n                            {copiedId === coupon.id ? (\n                              <>\n                                <Check className=\"h-4 w-4 text-green-600\" />\n                                <span className=\"text-xs font-sans font-medium tracking-normal text-green-600\">\n                                  Copied\n                                </span>\n                              </>\n                            ) : (\n                              <Copy className=\"h-3 w-3 text-muted-foreground\" />\n                            )}\n",
      "                          <button\n                            className=\"font-mono text-lg font-bold tracking-wider flex items-center gap-1 hover:text-purple-600 transition-colors\"\n                            onClick={() => copyCode(coupon.code, coupon.id)}\n                            title=\"Click to copy\"\n                          >\n                            {coupon.code}\n                            {copiedId === coupon.id ? (\n                              <Check className=\"h-4 w-4 text-green-600\" />\n                            ) : (\n                              <Copy className=\"h-3 w-3 text-muted-foreground\" />\n                            )}\n",
      'admin-coupons:copy-btn',
    ],
    [
      "                          <Badge variant=\"outline\">\n                            ${(coupon.valueCents / 100).toFixed(2)} credits\n                          </Badge>\n",
      "                          <Badge variant=\"outline\">\n                            ${(coupon.valueCents / 100).toFixed(2)}\n                          </Badge>\n                          <Badge variant=\"secondary\">\n                            {coupon.tier === \"premium\" ? \"Max\" : coupon.tier.charAt(0).toUpperCase() + coupon.tier.slice(1)}\n                          </Badge>\n",
      'admin-coupons:value-badge',
    ],
    [
      "                        {coupon.note && (\n                          <p className=\"text-xs text-muted-foreground italic\">{coupon.note}</p>\n                        )}\n                        {manualCopy?.id === coupon.id && (\n                          <div className=\"mt-2 flex flex-col gap-1 max-w-xs\">\n                            <label\n                              htmlFor={`coupon-manual-copy-${coupon.id}`}\n                              className=\"text-xs font-medium text-amber-700\"\n                            >\n                              Copy this code manually\n                            </label>\n                            <input\n                              id={`coupon-manual-copy-${coupon.id}`}\n                              ref={manualCopyInputRef}\n                              type=\"text\"\n                              readOnly\n                              value={manualCopy.code}\n                              aria-label=\"Copy this code manually\"\n                              onFocus={(e) => e.currentTarget.select?.()}\n                              onClick={(e) => e.currentTarget.select?.()}\n                              className=\"w-full rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-sm text-slate-900 select-all focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500\"\n                            />\n                          </div>\n                        )}\n",
      "                        {coupon.note && (\n                          <p className=\"text-xs text-muted-foreground italic\">{coupon.note}</p>\n                        )}\n",
      'admin-coupons:manual-copy',
    ],
  ],
}

/** Exact reverse hunks for Piece 105 (NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED) in studio-format-inspector.tsx & arrange-tab.tsx. */
const FORMAT_SCOPE_105_PAIRS = {
  [FORMAT_INSPECTOR]: [
    [
      "/** Piece 105: NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED (exact 'true', default off). Omits ThemeColors, range-only inline text controls (including Highlight), and unavailable Lock controls/notes in Format while retaining direct colour inputs, positioning, alignment, Unlock, and floating-toolbar guidance. */\nexport const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED === 'true'\n",
      '',
      'format-inspector:105-flag',
    ],
    [
      "    if (STUDIO_SIMPLE_FORMAT && action === 'lockElement' && params.locked !== false) {\n      return refuse('Locking elements is unavailable in Format.')\n    }\n    if (STUDIO_SIMPLE_FORMAT && (action === 'applyTextFormatCommand' || action === 'setTextHighlightColor')) {\n      return refuse('Select text on the slide and use the floating text toolbar for inline formatting.')\n    }\n",
      '',
      'format-inspector:105-send-guards',
    ],
    [
      "\n          {!STUDIO_SIMPLE_FORMAT && <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>}\n",
      "\n          <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>\n",
      'format-inspector:105-theme-colors-text',
    ],
    [
      "\n        {!STUDIO_SIMPLE_FORMAT && <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>}\n",
      "\n        <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>\n",
      'format-inspector:105-theme-colors-shell',
    ],
    [
      "    {STUDIO_SIMPLE_FORMAT\n      ? <p className=\"text-xs\" data-studio-simple-format-hint=\"floating-toolbar\">Select text on the slide and use the floating text toolbar for inline formatting.</p>\n      : <div className=\"flex flex-wrap gap-1\">{[['bold','Bold'],['italic','Italic'],['underline','Underline'],['strikeThrough','Strike'],['insertUnorderedList','Bullets'],['insertOrderedList','Numbered']].map(([command,label])=><button type=\"button\" key={command} className=\"rounded-md border px-2 py-1.5 text-xs\" disabled={!allowed('applyTextFormatCommand')} onClick={()=>void call('applyTextFormatCommand',{command})}>{label}</button>)}</div>}\n",
      "    <div className=\"flex flex-wrap gap-1\">{[['bold','Bold'],['italic','Italic'],['underline','Underline'],['strikeThrough','Strike'],['insertUnorderedList','Bullets'],['insertOrderedList','Numbered']].map(([command,label])=><button type=\"button\" key={command} className=\"rounded-md border px-2 py-1.5 text-xs\" disabled={!allowed('applyTextFormatCommand')} onClick={()=>void call('applyTextFormatCommand',{command})}>{label}</button>)}</div>\n",
      'format-inspector:105-inline-toolbar',
    ],
    [
      "    <div className=\"space-y-2\">{(STUDIO_SIMPLE_FORMAT ? [['color','Text color','setTextBoxColor'],['lineHeight','Line height','setTextBoxLineHeight']] : [['color','Text color','setTextBoxColor'],['backgroundColor','Highlight','setTextHighlightColor'],['lineHeight','Line height','setTextBoxLineHeight']]).map(",
      "    <div className=\"space-y-2\">{[['color','Text color','setTextBoxColor'],['backgroundColor','Highlight','setTextHighlightColor'],['lineHeight','Line height','setTextBoxLineHeight']].map(",
      'format-inspector:105-highlight-filter',
    ],
    [
      "    {!STUDIO_SIMPLE_FORMAT && <>\n      <h3 className=\"text-xs font-semibold\">Lock</h3>{/* STUDIO-ARRANGE */}\n      <button type=\"button\" className={tap} aria-label={STUDIO_ARRANGE_LOCK_ENABLED ? undefined : 'Lock unavailable'} disabled={!STUDIO_ARRANGE_LOCK_ENABLED || !allowed('lockElement')} onClick={() => { if (STUDIO_ARRANGE_LOCK_ENABLED) call('lockElement', { locked: true }) }}>Lock</button>{/* STUDIO-ARRANGE */}\n      {!STUDIO_ARRANGE_LOCK_ENABLED && <p className=\"text-xs\" role=\"status\">Not available yet: a locked element cannot be selected again to unlock it.</p>}{/* STUDIO-ARRANGE */}\n    </>}\n",
      "    <h3 className=\"text-xs font-semibold\">Lock</h3>{/* STUDIO-ARRANGE */}\n    <button type=\"button\" className={tap} aria-label={STUDIO_ARRANGE_LOCK_ENABLED ? undefined : 'Lock unavailable'} disabled={!STUDIO_ARRANGE_LOCK_ENABLED || !allowed('lockElement')} onClick={() => { if (STUDIO_ARRANGE_LOCK_ENABLED) call('lockElement', { locked: true }) }}>Lock</button>{/* STUDIO-ARRANGE */}\n    {!STUDIO_ARRANGE_LOCK_ENABLED && <p className=\"text-xs\" role=\"status\">Not available yet: a locked element cannot be selected again to unlock it.</p>}{/* STUDIO-ARRANGE */}\n",
      'format-inspector:105-arrange-lock',
    ],
  ],
  [ARRANGE_TAB]: [
    [
      "export const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED === 'true'\n\n",
      '',
      'arrange-tab:105-flag',
    ],
    [
      "    if (STUDIO_SIMPLE_FORMAT && !isLocked) return\n    const newLocked = STUDIO_SIMPLE_FORMAT ? false : !isLocked\n",
      "    const newLocked = !isLocked\n",
      'arrange-tab:105-lock-handler',
    ],
    [
      "      {(!STUDIO_SIMPLE_FORMAT || isLocked) && <Divider />}\n\n      {/* Lock Section */}\n      {(!STUDIO_SIMPLE_FORMAT || isLocked) && (\n        <PanelSection title=\"Lock\">\n          <button\n            data-studio-arrange-control={studio ? 'handleLockToggle' : undefined}\n            aria-label={studio ? (STUDIO_SIMPLE_FORMAT ? 'Unlock element' : 'Lock element') : undefined}\n            aria-pressed={studio && !STUDIO_SIMPLE_FORMAT ? isLocked : undefined}\n            onClick={handleLockToggle}\n            disabled={isApplying}\n            className={cn(\n              \"w-full flex items-center justify-center gap-2 h-9\",\n              \"rounded-lg transition-all\",\n              isLocked\n                ? \"bg-amber-500/20 text-amber-400 border border-amber-500/30\"\n                : \"bg-gray-800 dark:bg-slate-700/60 text-gray-300 hover:text-white hover:bg-gray-700/50\"\n            )}\n          >\n            {STUDIO_SIMPLE_FORMAT ? (\n              <>\n                <Unlock className=\"h-3.5 w-3.5\" />\n                <span className=\"text-[11px] font-medium\">Unlock</span>\n              </>\n            ) : isLocked ? (\n              <>\n                <Lock className=\"h-3.5 w-3.5\" />\n                <span className=\"text-[11px] font-medium\">Locked</span>\n              </>\n            ) : (\n              <>\n                <Unlock className=\"h-3.5 w-3.5\" />\n                <span className=\"text-[11px] font-medium\">Click to Lock</span>\n              </>\n            )}\n          </button>\n        </PanelSection>\n      )}\n",
      "      <Divider />\n\n      {/* Lock Section */}\n      <PanelSection title=\"Lock\">\n        <button\n          data-studio-arrange-control={studio ? 'handleLockToggle' : undefined}\n          aria-label={studio ? 'Lock element' : undefined}\n          aria-pressed={studio ? isLocked : undefined}\n          onClick={handleLockToggle}\n          disabled={isApplying}\n          className={cn(\n            \"w-full flex items-center justify-center gap-2 h-9\",\n            \"rounded-lg transition-all\",\n            isLocked\n              ? \"bg-amber-500/20 text-amber-400 border border-amber-500/30\"\n              : \"bg-gray-800 dark:bg-slate-700/60 text-gray-300 hover:text-white hover:bg-gray-700/50\"\n          )}\n        >\n          {isLocked ? (\n            <>\n              <Lock className=\"h-3.5 w-3.5\" />\n              <span className=\"text-[11px] font-medium\">Locked</span>\n            </>\n          ) : (\n            <>\n              <Unlock className=\"h-3.5 w-3.5\" />\n              <span className=\"text-[11px] font-medium\">Click to Lock</span>\n            </>\n          )}\n        </button>\n      </PanelSection>\n",
      'arrange-tab:105-lock-jsx',
    ],
  ],
}

/** Exact reverse hunks for Piece 081 in app/(app)/studio/companions/page.tsx and lib/studio-companion.ts. */
const PRIVATE_STOCK_081_PAIRS = {
  [COMPANIONS_PAGE]: [
    [
      'const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === "true"\n',
      '',
      'companions-page:081-flag',
    ],
    [
      '  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()\n',
      '',
      'companions-page:081-guard',
    ],
  ],
  [COMPANION_LIB]: [
    [
      "export const STUDIO_STOCK_ONLY_FLAG = 'NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED'\n/** Stock-only first-release switch (exact \"true\", default off, build-time literal read). */\nexport const studioStockOnlyOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n",
      '',
      'companion-lib:081-flag',
    ],
    [
      "  if (studioStockOnlyOn() && isOwnCompanion(id)) return `/companions/${DEFAULT_COMPANION_ID}/icon-${small ? 64 : 96}.webp`\n",
      '',
      'companion-lib:081-photo',
    ],
    [
      "const MAYA_LOCK: CompanionLock = Object.freeze({ id: DEFAULT_COMPANION_ID, name: CAST[DEFAULT_COMPANION_ID]! })\nexport const MAYA: StudioCompanion = view(MAYA_LOCK, 'default')\n",
      "export const MAYA: StudioCompanion = view({ id: DEFAULT_COMPANION_ID, name: CAST[DEFAULT_COMPANION_ID]! }, 'default')\n",
      'companion-lib:081-maya-lock',
    ],
    [
      "  const ownAllowed = !studioStockOnlyOn() && isOwnCompanion(id)\n  return { answered: true, id: json.chosen === true && (isCastCompanion(id) || ownAllowed || humanAllowed) ? id : null }\n",
      "  return { answered: true, id: json.chosen === true && (isCastCompanion(id) || isOwnCompanion(id) || humanAllowed) ? id : null }\n",
      'companion-lib:081-read-choice',
    ],
    [
      "  if (!studioCompanionOn() || !choice || !choice.answered) {\n    return studioCompanionOn() && studioStockOnlyOn() && isOwnCompanion(serverPrimaryId) ? DEFAULT_COMPANION_ID : serverPrimaryId\n  }\n  const chosenId = studioStockOnlyOn() && isOwnCompanion(choice.id) ? null : choice.id\n  return chosenId ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2\n",
      "  if (!studioCompanionOn() || !choice || !choice.answered) return serverPrimaryId // CHAT-V2-FIX-K2\n  return choice.id ?? DEFAULT_COMPANION_ID // CHAT-V2-FIX-K2\n",
      'companion-lib:081-settings-primary',
    ],
    [
      "  const stockOnly = studioStockOnlyOn()\n  const listed = new Map<string, { name: string; voiceId: string | null }>()\n  if (!stockOnly) {\n    for (const item of json.companions) {\n      if (!isRecord(item) || !isOwnCompanion(item.id) || listed.has(item.id)) continue\n      const name = cleanCompanionName(item.displayName)\n      if (!name) continue\n      const profile = isRecord(item.presenter_profile) ? item.presenter_profile : null\n      const voiceId = profile && typeof profile.voice_id === 'string' && VOICES.includes(profile.voice_id) ? profile.voice_id : null\n      listed.set(item.id, { name, voiceId })\n    }\n  }\n",
      "  const listed = new Map<string, { name: string; voiceId: string | null }>()\n  for (const item of json.companions) {\n    if (!isRecord(item) || !isOwnCompanion(item.id) || listed.has(item.id)) continue\n    const name = cleanCompanionName(item.displayName)\n    if (!name) continue\n    const profile = isRecord(item.presenter_profile) ? item.presenter_profile : null\n    const voiceId = profile && typeof profile.voice_id === 'string' && VOICES.includes(profile.voice_id) ? profile.voice_id : null\n    listed.set(item.id, { name, voiceId })\n  }\n",
      'companion-lib:081-read-account-loop',
    ],
    [
      "  const mine = !stockOnly && isOwnCompanion(primary) ? listed.get(primary) : undefined\n",
      "  const mine = isOwnCompanion(primary) ? listed.get(primary) : undefined\n",
      'companion-lib:081-read-account-mine',
    ],
    [
      "  const stockOnly = studioStockOnlyOn()\n  const drawable = (lock: CompanionLock): boolean =>\n    (!stockOnly || !isOwnCompanion(lock.id)) &&\n    canUseHumanCompanion(lock.id, input.account) &&\n",
      "  const drawable = (lock: CompanionLock): boolean => canUseHumanCompanion(lock.id, input.account) &&\n",
      'companion-lib:081-resolve-drawable',
    ],
    [
      "  if (locked) {\n    if (stockOnly && isOwnCompanion(locked.lock.id)) return view(MAYA_LOCK, locked.from, null)\n    return drawable(locked.lock) ? view(locked.lock, locked.from, voiceOf(locked.lock.id)) : MAYA\n  }\n",
      "  if (locked) return drawable(locked.lock) ? view(locked.lock, locked.from, voiceOf(locked.lock.id)) : MAYA\n",
      'companion-lib:081-resolve-locked',
    ],
    [
      "  if (studioStockOnlyOn() && isOwnCompanion(clean.id)) return { companion_id: MAYA_LOCK.id, companion_name: MAYA_LOCK.name }\n",
      '',
      'companion-lib:081-handshake',
    ],
    [
      "  const stockLock = (lock: CompanionLock): CompanionLock =>\n    studioStockOnlyOn() && isOwnCompanion(lock.id) ? MAYA_LOCK : lock\n  /** A conversation is locked the first time its companion is settled: Director's echo, an existing lock, or the account's answer (its choice, else Maya). Returns the lock, or null while unsettled. */\n  const settle = (id: string | null): CompanionLock | null => {\n    if (!isLockableSession(id)) return null\n    const echo = echoes.get(id)\n    if (echo) return canUseHumanCompanion(echo.id, account) ? stockLock(echo) : null\n    const lock = lockFor(id)\n    if (lock) return canUseHumanCompanion(lock.id, account) ? stockLock(lock) : null\n    if (!account.settled) return null\n    const pick = account.choice ? stockLock({ id: account.choice.id, name: account.choice.name }) : MAYA_LOCK\n",
      "  /** A conversation is locked the first time its companion is settled: Director's echo, an existing lock, or the account's answer (its choice, else Maya). Returns the lock, or null while unsettled. */\n  const settle = (id: string | null): CompanionLock | null => {\n    if (!isLockableSession(id)) return null\n    const echo = echoes.get(id)\n    if (echo) return canUseHumanCompanion(echo.id, account) ? echo : null\n    const lock = lockFor(id)\n    if (lock) return canUseHumanCompanion(lock.id, account) ? lock : null\n    if (!account.settled) return null\n    const pick = account.choice ? { id: account.choice.id, name: account.choice.name } : { id: MAYA.id, name: MAYA.name }\n",
      'companion-lib:081-store-settle',
    ],
    [
      "      if (!(studioStockOnlyOn() && isOwnCompanion(lock.id))) writeCompanionLock(storageOf(), id, lock, true)\n",
      "      writeCompanionLock(storageOf(), id, lock, true)\n",
      'companion-lib:081-store-echo',
    ],
  ],
  'components/publish-dialog.tsx': [
    [
      "const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n",
      '',
      'publish-dialog:081-flag',
    ],
    [
      '{!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
      '{STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
      'publish-dialog:081-comp3-guard',
    ],
  ],
}

/** Exact reverse hunks for Piece 028 in scripts/test-studio-pass2b-chat.mjs (e4938f6b..HEAD). */
const PASS2B_CHAT_028_PAIRS = {
  [PASS2B_CHAT_TEST]: [
    [
      "const { stripStopOnly028 } = await import('./studio-028-stop-only-strip.mjs') // Piece 028 (Stop stays, Pause goes): exact-once inverse for historical pre-028 PauseStopControl golden hashes only\n",
      '',
      'pass2b-chat:028-import',
    ],
    [
      "async function world(root, processEnv, { peel028 = false } = {}) {\n  const env = createEnvironment({ processEnv: { ...BASE_ENV, ...processEnv } })\n  const loader = createModuleLoader({\n    root, globals: env.globals,\n    stubs: { ...(await esmPackages(root)), react: React, 'lucide-react': lucideStub(React), 'framer-motion': FRAMER },\n  })\n  return {\n    env,\n    load: relative => {\n      if (!peel028) return loader.load(relative)\n      const fsReal = fs.readFileSync\n      fs.readFileSync = function patchedRead(file, ...rest) {\n        const text = fsReal.call(fs, file, ...rest)\n        return typeof file === 'string' && path.relative(root, file) === 'components/build-narration/pause-stop-control.tsx'\n          ? stripStopOnly028('components/build-narration/pause-stop-control.tsx', text)\n          : text\n      }\n      try { return loader.load(relative) } finally { fs.readFileSync = fsReal }\n    },\n  }\n}\n",
      "async function world(root, processEnv) {\n  const env = createEnvironment({ processEnv: { ...BASE_ENV, ...processEnv } })\n  const loader = createModuleLoader({\n    root, globals: env.globals,\n    stubs: { ...(await esmPackages(root)), react: React, 'lucide-react': lucideStub(React), 'framer-motion': FRAMER },\n  })\n  return { env, load: relative => loader.load(relative) }\n}\n",
      'pass2b-chat:028-world',
    ],
    [
      "const ribbonMarkup = async (root, env, phase, withControl, shellOn = true, variant = 'event', { peel028 = false } = {}) => {\n  const w = await world(root, { [SHELL]: shellOn ? 'true' : 'false', ...env }, { peel028 })\n",
      "const ribbonMarkup = async (root, env, phase, withControl, shellOn = true, variant = 'event') => {\n  const w = await world(root, { [SHELL]: shellOn ? 'true' : 'false', ...env })\n",
      'pass2b-chat:028-ribbon-sig',
    ],
    [
      "    const goldenOff = withControl && phase !== 'paused' && phase !== 'stopped' ? await ribbonMarkup(root, {}, phase, withControl, shell, 'event', { peel028: true }) : off\n    if (sha(goldenOff) !== GOLDEN.ribbon[goldenKey]) fail(`ribbon ${goldenKey}: flag off differs from the base sources' markup`)\n",
      "    if (sha(off) !== GOLDEN.ribbon[goldenKey]) fail(`ribbon ${goldenKey}: flag off differs from the base sources' markup`)\n",
      'pass2b-chat:028-ribbon-check',
    ],
    [
      "    const goldenOff = await ribbonMarkup(root, {}, 'error', true, true, 'none', { peel028: true })\n    if (sha(goldenOff) !== GOLDEN.ribbon['error/no-event/control=true/shell=true']) fail('ribbon error/no-event: flag off differs from the base sources')\n",
      "    if (sha(off) !== GOLDEN.ribbon['error/no-event/control=true/shell=true']) fail('ribbon error/no-event: flag off differs from the base sources')\n",
      'pass2b-chat:028-ribbon-error-check',
    ],
  ],
}

/** Exact reverse hunks for Join-3 edits in scripts/test-studio-app-text.mjs (9b1380b5..HEAD). */
const APP_TEXT_TEST_JOIN3_PAIRS = {
  [APP_TEXT_TEST]: [
    [
      "import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // JOIN3-STRIP: peel Piece 118 lines from taught chat-v2/knowledge proofs before APP-TEXT-MARK checks\nimport { stripJoinStudio3 } from './studio-join3-strip.mjs' // JOIN3-STRIP: peel Join-3 hunks (054/028/etc.) from page/hook/registry before APP-TEXT-MARK checks\nimport { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs' // JOIN3-STRIP: peel Piece 046 lines from app/builder/page.tsx before APP-TEXT-MARK checks\nimport { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs' // JOIN3-STRIP\nimport { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs' // JOIN3-STRIP\nimport { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs' // JOIN3-STRIP\nimport { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs' // JOIN3-STRIP\nimport { stripStopCapability057Later } from './studio-057-stop-capability-strip.mjs' // JOIN3-STRIP\n",
      '',
      'app-text-test:join3-imports',
    ],
    [
      "const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripMaiVoice21(rel, stripJoinStudio3(rel, undo046BrandOwner(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripSpendableCredits076Later(rel, stripManualGeometry111R2Later(rel, stripCloseDeck058Later(rel, undo118UploadFormats(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))))))))) // MAI-VOICE-21\n",
      "const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripMaiVoice21(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // MAI-VOICE-21\n",
      'app-text-test:join3-read',
    ],
    [
      "  // no line of an app file is rewritten: against uat (with Join-3 exact hunks peeled) the diff holds only added lines\n  if (hasBase) for (const rel of strip.APP_TEXT_FILES) {\n    const baseLines = baseFile(rel).split('\\n')\n    const curCounts = new Map()\n    for (const line of read(rel).split('\\n')) curCounts.set(line, (curCounts.get(line) ?? 0) + 1)\n    const removed = []\n    for (const line of baseLines) {\n      const n = curCounts.get(line) ?? 0\n      if (n > 0) curCounts.set(line, n - 1)\n      else removed.push(`-${line}`)\n    }\n    eq(removed, [], `${rel}: no line of uat's file is changed or removed (pure insertions)`)\n  }\n",
      "  // no line of an app file is rewritten: against uat the diff holds only added lines (the older proofs read diffs too)\n  if (hasBase) for (const rel of strip.APP_TEXT_FILES) {\n    const removed = git('diff', '--unified=0', strip.APP_TEXT_BASE_COMMIT, '--', rel).split('\\n').filter(line => line.startsWith('-') && !line.startsWith('---'))\n    eq(removed, [], `${rel}: no line of uat's file is changed or removed (pure insertions)`)\n  }\n",
      'app-text-test:join3-removed-check',
    ],
  ],
}

/** Exact reverse hunks for Join-3 / Studio 1b test-fix edits in REPLACE_PICTURE_PIN_FILES. */
const PIN_TEST_JOIN3_PAIRS = {
  [TOOLBAR_CLEANUP_TEST]: [
    ["import { stripJoinStudio3 } from './studio-join3-strip.mjs'\n", '', 'toolbar-cleanup:join3-import'],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && rel === 'components/presentation-viewer.tsx' ? stripJoinStudio3(rel, out) : out } }\n",
      '',
      'toolbar-cleanup:join3-read-hook',
    ],
    [
      "    buildMutating: false, isBuildMutatingRef: { current: false }, isFullscreenRef: { current: isFullscreen }, BUILD_MUTATING_REASON: 'Available when the build ends.',\n",
      '',
      'toolbar-cleanup:join3-scope',
    ],
  ],
  [TEMPLATE_WORKSPACE_TEST]: [
    ["import { stripJoinStudio3 } from './studio-join3-strip.mjs'\n", '', 'template-workspace:join3-import'],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(repoRoot, file) : ''; return typeof out === 'string' && rel === 'components/presentation-viewer.tsx' ? stripJoinStudio3(rel, out) : out } }\n",
      '',
      'template-workspace:join3-read-hook',
    ],
    [
      "      buildMutating: false, isBuildMutatingRef: { current: false }, isFullscreenRef: { current: isFullscreen }, BUILD_MUTATING_REASON: 'Available when the build ends.',\n",
      '',
      'template-workspace:join3-scope',
    ],
  ],
  [SESSION_HYGIENE_TEST]: [
    [
      "      common: { toast: () => log.push('toast'), saveSessionOnFirstAction: () => log.push('save'), templateSelectionLockedRef: { current: locked }, isBuildMutatingRef: { current: false }, BUILD_MUTATING_REASON: 'Available when the build ends.' } }\n",
      "      common: { toast: () => log.push('toast'), saveSessionOnFirstAction: () => log.push('save'), templateSelectionLockedRef: { current: locked } } }\n",
      'session-hygiene:join3-common',
    ],
    [
      "    const fn = pageHandler(page, 'handleActiveBuildThemeProfileChange', { ...t.common, setActiveBuildThemeProfile: () => t.log.push('profile'), restoredThemeProfileSeqRef: { current: 0 }, standardReloadGuardSeqRef: { current: 0 }, pendingRestoredThemeProfileRef: { current: null } })\n",
      "    const fn = pageHandler(page, 'handleActiveBuildThemeProfileChange', { ...t.common, setActiveBuildThemeProfile: () => t.log.push('profile') })\n",
      'session-hygiene:join3-profile-refs',
    ],
    [
      "  mutate('locked theme pick saves', PG, \"const handleBuildThemeChange = useCallback((next: BuildThemeSelection) => {\\n    if (isBuildMutatingRef.current) {\\n      toast({\\n        title: 'Build in progress',\\n        description: BUILD_MUTATING_REASON,\\n      })\\n      return\\n    }\\n    if (templateSelectionLockedRef.current) {\", \"const handleBuildThemeChange = useCallback((next: BuildThemeSelection) => {\\n    if (isBuildMutatingRef.current) {\\n      toast({\\n        title: 'Build in progress',\\n        description: BUILD_MUTATING_REASON,\\n      })\\n      return\\n    }\\n    saveSessionOnFirstAction()\\n    if (templateSelectionLockedRef.current) {\", ['handlers'])\n  mutate('locked template pick saves', PG, \"const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\\n    if (isBuildMutatingRef.current) {\\n      toast({\\n        title: 'Build in progress',\\n        description: BUILD_MUTATING_REASON,\\n      })\\n      return\\n    }\\n    if (templateSelectionLockedRef.current) {\", \"const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\\n    if (isBuildMutatingRef.current) {\\n      toast({\\n        title: 'Build in progress',\\n        description: BUILD_MUTATING_REASON,\\n      })\\n      return\\n    }\\n    saveSessionOnFirstAction()\\n    if (templateSelectionLockedRef.current) {\", ['handlers'])\n",
      "  mutate('locked theme pick saves', PG, \"const handleBuildThemeChange = useCallback((next: BuildThemeSelection) => {\\n    if (templateSelectionLockedRef.current) {\", \"const handleBuildThemeChange = useCallback((next: BuildThemeSelection) => {\\n    saveSessionOnFirstAction()\\n    if (templateSelectionLockedRef.current) {\", ['handlers'])\n  mutate('locked template pick saves', PG, \"const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\\n    if (templateSelectionLockedRef.current) {\", \"const handleSelectTemplate = useCallback((template: BuilderTemplateSelection) => {\\n    saveSessionOnFirstAction()\\n    if (templateSelectionLockedRef.current) {\", ['handlers'])\n",
      'session-hygiene:join3-mutants',
    ],
  ],
  [CHAT_ELEMENT_REFINE_TEST]: [
    [
      "const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs'), { stripJoinStudio3 } = await import('./studio-join3-strip.mjs')\n{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' ? undo046BrandOwner(rel, stripJoinStudio3(rel, out)) : out } }\n",
      '',
      'chat-element-refine:join3-read-hook',
    ],
    [
      "    chatElementRefineInFlightRef: { current: false }, isBuildMutatingRef: { current: false },\n",
      "    chatElementRefineInFlightRef: { current: false },\n",
      'chat-element-refine:join3-scope',
    ],
    [
      "    added.splice(0, added.length, ...added.filter(line => !/LATER-CHANGES: registry read \\(CHAT-ADD-TARGETED\\)|stripJoinStudio3|undo070ElementWaitHook|undo111ManualGeometryHook|currentHookSource|name === 'handleGenerate'/.test(line)))\n",
      '',
      'chat-element-refine:join3-filter',
    ],
  ],
  [JOB_LEDGER_TEST]: [
    ["import { stripJoinStudio3 } from './studio-join3-strip.mjs'\nimport { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'\n", '', 'job-ledger:join3-import'],
    [
      "const read = rel => stripLaunchWording(rel, undo046BrandOwner(rel, stripJoinStudio3(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))\n",
      "const read = rel => stripLaunchWording(rel, fs.readFileSync(path.join(root, rel), 'utf8'))\n",
      'job-ledger:join3-read',
    ],
  ],
  [ARRANGE_TEST]: [
    ["import { stripJoinStudio3 } from './studio-join3-strip.mjs'\n", '', 'arrange:join3-import'],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && (rel === 'components/presentation-viewer.tsx' || rel === 'components/builder/studio-format-inspector.tsx' || rel === 'scripts/test-studio-rail-add-slide.mjs') ? stripJoinStudio3(rel, out) : out } }\n",
      '',
      'arrange:join3-read-hook',
    ],
  ],
  [RAIL_ADD_SLIDE_TEST]: [
    ["import { stripSubmitOnce056 } from './studio-056-submit-once-strip.mjs'\n", '', 'rail-add-slide:056-import'],
    [
      "    for (const rel of [PAGE, ENTRY]) assert.equal(stripDarkPersist(rel, stripAddSlideStatus(rel, stripOpenReadOnly(rel, stripSubmitOnce056(rel, read(rel))))), baseSource(rel), `${rel}: the page and the Add Slide entry are untouched`)\n",
      "    for (const rel of [PAGE, ENTRY]) assert.equal(stripDarkPersist(rel, stripAddSlideStatus(rel, stripOpenReadOnly(rel, read(rel)))), baseSource(rel), `${rel}: the page and the Add Slide entry are untouched`)\n",
      'rail-add-slide:056-call',
    ],
    [
      "import { stripBlockAViewerDiff } from './studio-block-a-strip.mjs' // LATER-CHANGES: registry read (BLOCK-A-JOIN): exact Piece 009 viewer hunks come out of the historical diff\n",
      '',
      'rail-add-slide:blocka-import',
    ],
    [
      "import { stripDialogFocus114Diff, stripDialogFocus114Later } from './studio-114-dialog-focus-strip.mjs' // LATER-CHANGES: registry read (PIECE-114-DIALOG-FOCUS): exact Piece 114 strip & CSS hunks come out of the historical diff\n",
      '',
      'rail-add-slide:114-import',
    ],
    [
      "import { stripSafeSlideMenu063Diff, stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs' // LATER-CHANGES: registry read (PIECE-063-SAFE-SLIDE-MENU): exact Piece 063 viewer & strip hunks come out of the historical diff\n",
      '',
      'rail-add-slide:063-import',
    ],
    [
      "import { stripTemplateGuard090Diff, stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs' // LATER-CHANGES: registry read (PIECE-090-TEMPLATE-GUARD): exact Piece 090 viewer hunks come out of the historical diff\n",
      '',
      'rail-add-slide:090-import',
    ],
    [
      "import { stripTemplateSurfaces091Diff, stripTemplateSurfaces091Later } from './studio-091-template-surfaces-strip.mjs' // LATER-CHANGES: registry read (PIECE-091-TEMPLATE-SURFACES): exact Piece 091 viewer hunks come out of the historical diff\n",
      '',
      'rail-add-slide:091-import',
    ],
    [
      "const gitBeforeRailBlockA = git // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n",
      '',
      'rail-add-slide:blocka-git-alias',
    ],
    [
      "  const git = args => { // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n    const output = gitBeforeRailBlockA(args) // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n    if (args[0] === 'diff' && args.includes('-U0') && args.at(-1) === STRIP) { const raw = fs.readFileSync(path.join(repoRoot, STRIP), 'utf8'); return stripDialogFocus114Diff(STRIP, stripSafeSlideMenu063Later(STRIP, raw), stripSafeSlideMenu063Diff(STRIP, raw, output.split('\\n'))).join('\\n') } // LATER-CHANGES: registry read (PIECE-114-DIALOG-FOCUS): project Piece 063 & 114 strip hunks out of historical diff\n    if (args[0] === 'diff' && !args.includes('-U0') && args.at(-1) === THUMB_CSS) { const raw = fs.readFileSync(path.join(repoRoot, THUMB_CSS), 'utf8'); return stripDialogFocus114Later(THUMB_CSS, raw) === baseSource(THUMB_CSS) ? '' : output } // LATER-CHANGES: registry read (PIECE-114-DIALOG-FOCUS): project Piece 114 studio-thumbnails.css hunks out of historical diff\n    if (args[0] !== 'diff' || !args.includes('-U0') || args.at(-1) !== VIEWER) return output // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n    const raw = fs.readFileSync(path.join(repoRoot, VIEWER), 'utf8') // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n    const rawNo091 = stripTemplateSurfaces091Later(VIEWER, raw) // LATER-CHANGES: registry read (PIECE-091-TEMPLATE-SURFACES): project Piece 091 viewer hunks first\n    const linesNo091 = stripTemplateSurfaces091Diff(VIEWER, raw, output.split('\\n')) // LATER-CHANGES: registry read (PIECE-091-TEMPLATE-SURFACES): project Piece 091 viewer hunks first\n    const rawNo090 = stripTemplateGuard090Later(VIEWER, rawNo091) // LATER-CHANGES: registry read (PIECE-090-TEMPLATE-GUARD): project Piece 090 viewer hunks next\n    const linesNo090 = stripTemplateGuard090Diff(VIEWER, rawNo091, linesNo091) // LATER-CHANGES: registry read (PIECE-090-TEMPLATE-GUARD): project Piece 090 viewer hunks next\n    return stripBlockAViewerDiff(VIEWER, stripSafeSlideMenu063Later(VIEWER, rawNo090), stripSafeSlideMenu063Diff(VIEWER, rawNo090, linesNo090)).join('\\n') // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Piece 091, Piece 090, Piece 063 & Block A Piece 009 viewer hunks out of historical diff\n  } // LATER-CHANGES: registry read (BLOCK-A-JOIN): project Block A Piece 009 viewer hunks out of historical diff\n",
      '',
      'rail-add-slide:blocka-git-wrapper',
    ],
    [
      "    { const rawStrip = fs.readFileSync(path.join(repoRoot, STRIP), 'utf8'), rawThumbCss = fs.readFileSync(path.join(repoRoot, THUMB_CSS), 'utf8'), baseThumbCss = baseSource(THUMB_CSS); assert.throws(() => stripDialogFocus114Later(STRIP, rawStrip.replace(\"role={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? 'region' : undefined}\", \"role={STUDIO_THUMBNAILS || STUDIO_DIALOG_FOCUS_ENABLED ? 'navigation' : undefined}\")), { code: 'ERR_ASSERTION' }, '114 negative control: changed role must fail'); assert.notEqual(stripDialogFocus114Later(THUMB_CSS, `${rawThumbCss}\\n.unrelated-rail-rule { color: red; }\\n`), baseThumbCss, '114 negative control: unrelated CSS line must fail'); assert.throws(() => stripDialogFocus114Later(THUMB_CSS, `${rawThumbCss}\\n[data-studio-thumbnail-strip][data-studio-dialog-focus=\"true\"]:focus-visible { outline: 2px solid var(--st-accent, #6a4fc0); outline-offset: -2px; }\\n`), { code: 'ERR_ASSERTION' }, '114 negative control: duplicate focus rule must fail') } // LATER-CHANGES: registry read (PIECE-114-DIALOG-FOCUS): 3 negative controls (changed role, unrelated CSS line, duplicate focus rule)\n",
      '',
      'rail-add-slide:114-neg-controls',
    ],
  ],
  'scripts/test-studio-element-free-spot.mjs': [
    ["import { stripJoinStudio3 } from './studio-join3-strip.mjs'\n", '', 'element-free-spot:join3-import'],
    ['    source = stripJoinStudio3(HOOK, source)\n', '', 'element-free-spot:join3-call'],
  ],
  'scripts/test-studio-element-placeholder-fix.mjs': [
    ["import { undo070ElementWaitHook } from './studio-070-hook-strip.mjs'\nimport { undo111ManualGeometryHook } from './studio-111-geometry-hook-strip.mjs'\n", '', 'placeholder-fix:070-111-imports'],
    [
      "      const currentHookSource = name === 'handleGenerate'\n        ? undo070ElementWaitHook(undo111ManualGeometryHook(read('hooks/use-textlabs-generation.ts')))\n        : read('hooks/use-textlabs-generation.ts')\n      assert.equal(decl(currentHookSource, name).replace(freeSpotLines, 'const startCol = 2;\\n    const startRow = 4;'), decl(read('hooks/use-textlabs-generation.ts', BASE), name), `${name} is unchanged`)\n",
      "      assert.equal(decl(read('hooks/use-textlabs-generation.ts'), name).replace(freeSpotLines, 'const startCol = 2;\\n    const startRow = 4;'), decl(read('hooks/use-textlabs-generation.ts', BASE), name), `${name} is unchanged`)\n",
      'placeholder-fix:070-111-call',
    ],
  ],
  'scripts/test-studio-image-pending-write.mjs': [
    ["import { undo070ElementWaitHook } from './studio-070-hook-strip.mjs'\nimport { undo111ManualGeometryHook } from './studio-111-geometry-hook-strip.mjs'\n", '', 'image-pending-write:070-111-imports'],
    [
      "  check(assert.equal, sha256(stripMarked(undo070ElementWaitHook(undo111ManualGeometryHook(hook)))), BASE_HOOK_SHA256, 'with the marked lines removed the hook is the base file')\n",
      "  check(assert.equal, sha256(stripMarked(hook)), BASE_HOOK_SHA256, 'with the marked lines removed the hook is the base file')\n",
      'image-pending-write:070-111-call',
    ],
  ],
  'scripts/studio-chat-add-targeted-world.mjs': [
    [
      "    LAYOUT_ELEMENT_COMMAND_TIMEOUTS: timeouts, DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS: 5000, presentationId: PRESENTATION, currentSlide: slideIndex + 1, reportLayoutCommandAck() {},\n    isBuildMutatingRef: { current: false }, BUILD_MUTATING_REASON: 'Available when the build ends.', isDeckChangedError: () => false, surfaceDeckCommandConflict() {},\n",
      "    LAYOUT_ELEMENT_COMMAND_TIMEOUTS: timeouts, DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS: 5000, presentationId: PRESENTATION, currentSlide: slideIndex + 1, reportLayoutCommandAck() {},\n",
      'targeted-world:handleSendElementCommand',
    ],
    [
      "    iframeRef, studioShell: true, viewerInteractionIntentRef: { current: 0 }, sendCommand,\n    isBuildMutatingRef: { current: false }, BUILD_MUTATING_REASON: 'Available when the build ends.',\n",
      "    iframeRef, studioShell: true, viewerInteractionIntentRef: { current: 0 }, sendCommand,\n",
      'targeted-world:handleSendTextBoxCommand',
    ],
    [
      "    studioPartialLocalWorkRef: { current: new Set() }, studioPartialMountedRef: { current: true }, setStudioPartialRevision() {}, handleTextLabsGenerate: driver.handleGenerate,\n    isBuildMutatingRef: { current: false }, BUILD_MUTATING_REASON: 'Available when the build ends.',\n",
      "    studioPartialLocalWorkRef: { current: new Set() }, studioPartialMountedRef: { current: true }, setStudioPartialRevision() {}, handleTextLabsGenerate: driver.handleGenerate,\n",
      'targeted-world:handleApprovedTextLabsGenerate',
    ],
    [
      "    handleApprovedTextLabsGenerate, toast: value => toasts.push(plain(value)), setTimeout: clock.setTimeout, Promise,\n    isBuildMutatingRef: { current: false }, BUILD_MUTATING_REASON: 'Available when the build ends.',\n",
      "    handleApprovedTextLabsGenerate, toast: value => toasts.push(plain(value)), setTimeout: clock.setTimeout, Promise,\n",
      'targeted-world:runner',
    ],
  ],
  'scripts/test-studio-chat-v2-fix-m.mjs': [
    ["import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs'\n", '', 'chat-v2-fix-m:118-import'],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(repoRoot, file) : ''; return typeof out === 'string' && rel === 'components/builder/chat-input.tsx' ? undo118UploadFormats(rel, out) : out } }\n",
      '',
      'chat-v2-fix-m:118-read-hook',
    ],
  ],
}

const SUBJECT_CACHE_BASE_COMMIT_AFTER = "const subjectOf = (() => { const cache = new Map(git('log', '--no-merges', '--format=%H%x00%s', `${BASE_COMMIT}..HEAD`).split('\\n').filter(Boolean).map(l => { const i = l.indexOf('\\0'); return [l.slice(0, i), l.slice(i + 1).trim()] })); return c => { if (!cache.has(c)) cache.set(c, git('log', '-1', '--format=%s', c).trim()); return cache.get(c) } })()\n"
const SUBJECT_CACHE_BASE_COMMIT_BEFORE = "const subjectOf = c => git('log', '-1', '--format=%s', c).trim()\n"
const SUBJECT_CACHE_BASE_AFTER = "const subjectOf = (() => { const cache = new Map(git('log', '--no-merges', '--format=%H%x00%s', `${BASE}..HEAD`).split('\\n').filter(Boolean).map(l => { const i = l.indexOf('\\0'); return [l.slice(0, i), l.slice(i + 1).trim()] })); return commit => { if (!cache.has(commit)) cache.set(commit, git('log', '-1', '--format=%s', commit).trim()); return cache.get(commit) } })()\n"
const SUBJECT_CACHE_BASE_BEFORE = "const subjectOf = commit => git('log', '-1', '--format=%s', commit).trim()\n"

for (const rel of [
  'scripts/test-studio-chat-add-stacking.mjs',
  'scripts/test-studio-chat-add-targeted.mjs',
  'scripts/test-studio-chat-element-text-set.mjs',
  'scripts/test-studio-chat-text-set-keep-look.mjs',
  'scripts/test-studio-chat-clean-held-all-built.mjs',
  'scripts/test-studio-chat-column-wide.mjs',
  'scripts/test-studio-mdc-element-fields.mjs',
  'scripts/test-studio-stage-open-gate.mjs',
  'scripts/test-studio-agent-mode-shell.mjs',
  'scripts/test-studio-avatar-spawn.mjs',
  'scripts/test-studio-model-picker-simple.mjs',
  'scripts/test-studio-template-match.mjs',
  'scripts/test-studio-welcome-trim.mjs',
  'scripts/test-studio-billing-l5.mjs',
]) {
  PIN_TEST_JOIN3_PAIRS[rel] = PIN_TEST_JOIN3_PAIRS[rel] || []
  PIN_TEST_JOIN3_PAIRS[rel].push([SUBJECT_CACHE_BASE_COMMIT_AFTER, SUBJECT_CACHE_BASE_COMMIT_BEFORE, `${rel}:subject-cache`])
}
for (const rel of [
  'scripts/test-studio-model-choice-deck-save.mjs',
  'scripts/test-studio-model-choice-prefs-version.mjs',
]) {
  PIN_TEST_JOIN3_PAIRS[rel] = PIN_TEST_JOIN3_PAIRS[rel] || []
  PIN_TEST_JOIN3_PAIRS[rel].push([SUBJECT_CACHE_BASE_AFTER, SUBJECT_CACHE_BASE_BEFORE, `${rel}:subject-cache`])
}
for (const rel of ['scripts/test-studio-chat-element-text-set.mjs', 'scripts/test-studio-chat-text-set-keep-look.mjs']) {
  PIN_TEST_JOIN3_PAIRS[rel].push(
    [
      '    publishViewerSaveEvent: libs.save.publishViewerSaveEvent, console, clearTimeout: clock.clearTimeout, isBuildMutatingRef: { current: false },\n',
      '    publishViewerSaveEvent: libs.save.publishViewerSaveEvent, console, clearTimeout: clock.clearTimeout,\n',
      `${rel}:saveEffect-mutating`,
    ],
    [
      '    setIsEditMode() {}, onEditModeChange() {}, debugLog() {}, console, isBuildMutatingRef: { current: false },\n',
      '    setIsEditMode() {}, onEditModeChange() {}, debugLog() {}, console,\n',
      `${rel}:ensureEditMode-mutating`,
    ],
    ['    isBuildMutatingRef: { current: false },\n', '', `${rel}:runner-mutating`],
  )
}

const SIGS_PIN_TESTS = {
  [TOOLBAR_CLEANUP_TEST]: ["from './studio-join3-strip.mjs'"],
  [TEMPLATE_WORKSPACE_TEST]: ["from './studio-join3-strip.mjs'"],
  [SESSION_HYGIENE_TEST]: ['restoredThemeProfileSeqRef'],
  [CHAT_ELEMENT_REFINE_TEST]: ["import('./studio-join3-strip.mjs')"],
  [JOB_LEDGER_TEST]: ["from './studio-join3-strip.mjs'"],
  [ARRANGE_TEST]: ["from './studio-join3-strip.mjs'"],
  [RAIL_ADD_SLIDE_TEST]: ["from './studio-056-submit-once-strip.mjs'", 'stripBlockAViewerDiff', 'stripDialogFocus114Diff', 'stripSafeSlideMenu063Diff'],
  'scripts/test-studio-element-free-spot.mjs': ["from './studio-join3-strip.mjs'"],
  'scripts/test-studio-element-placeholder-fix.mjs': ['undo070ElementWaitHook'],
  'scripts/test-studio-image-pending-write.mjs': ['undo070ElementWaitHook'],
  'scripts/studio-chat-add-targeted-world.mjs': ['surfaceDeckCommandConflict'],
  'scripts/test-studio-chat-v2-fix-m.mjs': ["from './studio-118-upload-formats-strip.mjs'"],
  'scripts/test-studio-chat-add-stacking.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-chat-add-targeted.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-chat-element-text-set.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-chat-text-set-keep-look.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-chat-clean-held-all-built.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-chat-column-wide.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-mdc-element-fields.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-stage-open-gate.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-agent-mode-shell.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-avatar-spawn.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-model-choice-deck-save.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-model-choice-prefs-version.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-model-picker-simple.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-template-match.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-welcome-trim.mjs': ['--format=%H%x00%s'],
  'scripts/test-studio-billing-l5.mjs': ['--format=%H%x00%s'],
}

const SIGS_060 = {
  'components/presentation-viewer.tsx': ['STRUCTURAL_DECK_CONFLICT_ACTIONS'],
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

const SIGS_105 = {
  [FORMAT_INSPECTOR]: ['STUDIO_SIMPLE_FORMAT'],
  [ARRANGE_TAB]: ['STUDIO_SIMPLE_FORMAT'],
}

const SIGS_081 = {
  [COMPANIONS_PAGE]: ['STUDIO_STOCK_ONLY_ENABLED'],
  [COMPANION_LIB]: ['STUDIO_STOCK_ONLY_FLAG'],
  'components/publish-dialog.tsx': ['STUDIO_STOCK_ONLY_ENABLED'],
}

const SIGS_074_AUTH = {
  [AUTH_OPTIONS]: ['error: "/auth/signin"'],
}

const SIGS_ADMIN_COUPONS = {
  [ADMIN_COUPONS]: ['copyRequestSeqRef', 'manualCopyInputRef'],
}

const SIGS_PASS2B_028 = {
  [PASS2B_CHAT_TEST]: ['stripStopOnly028'],
}

const SIGS_APP_TEXT_TEST = {
  [APP_TEXT_TEST]: ['// JOIN3-STRIP:'],
}

/** Earlier-strip markers whose lines can already be absent when a caller strips earlier changes before Join 3. */
const EARLIER_STRIP_MARKERS = [
  'CHAT-ELEMENT-EDIT-2',
  'CHAT-ELEMENT-EDIT',
  'CHAT-PARITY-WORKSPACE',
  'CHAT-PARITY-VIEWER',
  'CHAT-PARITY',
  'DECK-SYNC-TRUTH',
  'REPLACE-PICTURE',
  'VERSION-HISTORY-V2',
  'SLIDE-OPS-VIA-VIEWER',
  'STUDIO-ARRANGE',
  'CHAT-ADD-TARGETED',
  'CHAT-STALE-VIEWER-GUARD',
  'MAI-VOICE-21',
  'CHAT-V2-FIX-K2',
]

/** Sub-hunk decomposition for 054 viewer:hunk-67-L5339 when VERSION-HISTORY-V2 was already stripped. */
const VIEWER_054_HUNK67_PARTS = [
  [
    "        <TemplateIngestDialog\n          open={showTemplateIngest && !buildMutating}\n          onOpenChange={(open) => { if (open && isBuildMutatingRef.current) return; setShowTemplateIngest(open) }}\n        />\n",
    "        <TemplateIngestDialog\n          open={showTemplateIngest}\n          onOpenChange={setShowTemplateIngest}\n        />\n",
  ],
  [
    "      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanel\n        isOpen={showVersionHistory && !buildMutating}\n        onClose={() => setShowVersionHistory(false)}\n",
    "      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanel\n        isOpen={showVersionHistory}\n        onClose={() => setShowVersionHistory(false)}\n",
  ],
  [
    "      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <PresentationSettingsPanel\n        isOpen={showPresentationSettings && !buildMutating}\n        onClose={() => setShowPresentationSettings(false)}\n",
    "      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <PresentationSettingsPanel\n        isOpen={showPresentationSettings}\n        onClose={() => setShowPresentationSettings(false)}\n",
  ],
]

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function splitCommonAffixes(after, before) {
  const aLines = after.split('\n')
  const bLines = before.split('\n')
  let p = 0
  while (p < aLines.length && p < bLines.length && aLines[p] === bLines[p]) p += 1
  let s = 0
  while (
    s < aLines.length - p
    && s < bLines.length - p
    && aLines[aLines.length - 1 - s] === bLines[bLines.length - 1 - s]
  ) s += 1
  return {
    prefix: aLines.slice(0, p),
    aCore: aLines.slice(p, aLines.length - s),
    bCore: bLines.slice(p, bLines.length - s),
    suffix: aLines.slice(aLines.length - s),
  }
}

/**
 * Try trimming leading/trailing unchanged context lines that were removed or altered by an earlier strip.
 * Only activates when at least one unchanged context line is absent from `text`, and requires an exact-once match.
 */
function matchTrimmedContext(text, after, before) {
  const { prefix, aCore, bCore, suffix } = splitCommonAffixes(after, before)
  if (aCore.length === 0) return null
  const contextAltered = prefix.some(l => l && !text.includes(l)) || suffix.some(l => l && !text.includes(l))
  if (!contextAltered) return null
  for (let keepP = prefix.length; keepP >= 0; keepP -= 1) {
    for (let keepS = suffix.length; keepS >= 0; keepS -= 1) {
      const candAfter = [...prefix.slice(prefix.length - keepP), ...aCore, ...suffix.slice(0, keepS)].join('\n')
      if (!candAfter.trim()) continue
      if (countOccurrences(text, candAfter) === 1) {
        const candBefore = [...prefix.slice(prefix.length - keepP), ...bCore, ...suffix.slice(0, keepS)].join('\n')
        return [candAfter, candBefore]
      }
    }
  }
  return null
}

/**
 * True iff every changed line in `aCore` carries an earlier-strip marker that has already been stripped from `text`.
 */
function coreAlreadyStrippedByEarlierMarker(text, after, before) {
  const { aCore, bCore } = splitCommonAffixes(after, before)
  const bSet = new Set(bCore)
  const changed = aCore.filter(line => line.trim() !== '' && !bSet.has(line))
  if (changed.length === 0) return false
  const markers = new Set()
  for (const line of changed) {
    const found = EARLIER_STRIP_MARKERS.find(m => line.includes(m))
    if (!found) return false
    markers.add(found)
  }
  // Confirm every marker referenced by the changed lines is gone from `text` (proving that earlier strip already ran).
  for (const m of markers) {
    const re = new RegExp(`(?<![\\w-])${m}(?![\\w-])`)
    if (re.test(text)) return false
  }
  return true
}

function applyPairsIdempotent(pieceName, rel, text, pairsMap, applyFn, sigMap) {
  if (!Object.hasOwn(pairsMap, rel)) return text
  const pairs = pairsMap[rel]
  let exactMatched = 0
  for (let i = 0; i < pairs.length; i += 1) {
    const [after, , label] = pairs[i]
    const n = countOccurrences(text, after)
    if (n > 1) {
      throw new Error(`stripJoinStudio3/${pieceName}(${rel} :: ${label ?? i}): appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) exactMatched += 1
  }
  if (exactMatched === pairs.length && typeof applyFn === 'function') {
    return applyFn(rel, text)
  }
  if (exactMatched === 0) {
    const sigPresent = (sigMap[rel] ?? []).some(sig => text.includes(sig))
    if (!sigPresent) return text
  }

  // Order-independent resolution: handle context/marked lines altered by earlier strips while refusing real drift.
  let out = text
  let appliedAny = false
  let skippedMarked = 0
  const unresolved = []

  for (let i = 0; i < pairs.length; i += 1) {
    const [after, before, label] = pairs[i]
    const n = countOccurrences(out, after)
    if (n > 1) {
      throw new Error(`stripJoinStudio3/${pieceName}(${rel} :: ${label ?? i}): appeared ${n} times (expected exact 1)`)
    }
    if (n === 1) {
      out = out.replace(after, () => before)
      appliedAny = true
      continue
    }
    // 1. Trimmed context match (when an earlier strip removed/changed surrounding context lines).
    const trimmed = matchTrimmedContext(out, after, before)
    if (trimmed) {
      out = out.replace(trimmed[0], () => trimmed[1])
      appliedAny = true
      continue
    }
    // 2. Multi-region decomposition for 054 viewer:hunk-67 when VERSION-HISTORY-V2 was already stripped.
    if (
      pieceName === '054'
      && rel === 'components/presentation-viewer.tsx'
      && label === 'presentation-viewer:hunk-67-L5339'
      && !out.includes('VERSION-HISTORY-V2')
      && VIEWER_054_HUNK67_PARTS.every(([a]) => countOccurrences(out, a) === 1)
    ) {
      for (const [a, b] of VIEWER_054_HUNK67_PARTS) out = out.replace(a, () => b)
      appliedAny = true
      continue
    }
    // 3. Special case for 054 page:hunk-49 when stripAddSlideStatus already removed includeJobId / status lines.
    if (
      pieceName === '054'
      && rel === 'app/builder/page.tsx'
      && label === 'page:hunk-49-L8682'
      && !out.includes('STUDIO_ADD_SLIDE_STATUS_ENABLED')
    ) {
      const stripStatusLines = s => s
        .replace(/ {16,18}\/\/ PASS2B J2-04 \(flag NEXT_PUBLIC_STUDIO_ADD_SLIDE_STATUS\): answer with the accepted job's id so the panel can follow it\.\n {16,18}includeJobId: STUDIO_ADD_SLIDE_STATUS_ENABLED,\n/g, '')
        .replace(/ {14}\/\/ PASS2B J2-04 \(flag NEXT_PUBLIC_STUDIO_ADD_SLIDE_STATUS\): one status line under "Queued", read from the compose-job records the rail\n {14}\/\/ already draws \(state of this render\)\. "Go to slide" is the go-to a rail thumbnail uses; "Try again" is the rail card's own retry\.\n {14}status: STUDIO_ADD_SLIDE_STATUS_ENABLED \? createAddSlideV2StatusSettings\(\{\n/g, '')
      const altA = stripStatusLines(after)
      const altB = stripStatusLines(before)
      if (countOccurrences(out, altA) === 1) {
        out = out.replace(altA, () => altB)
        appliedAny = true
        continue
      }
    }
    // 4. Changed core lines all carried an earlier-strip marker that is now absent from `out`.
    if (coreAlreadyStrippedByEarlierMarker(out, after, before)) {
      skippedMarked += 1
      continue
    }
    // 5. Special case for 105 studio-format-inspector Lock hunk when stripStudioArrange already removed `STUDIO-ARRANGE`.
    if (
      pieceName === '105'
      && rel === FORMAT_INSPECTOR
      && label === 'format-inspector:105-arrange-lock'
      && !out.includes('STUDIO-ARRANGE')
    ) {
      const emptyLockWrapper = '    {!STUDIO_SIMPLE_FORMAT && <>\n    </>}\n'
      if (countOccurrences(out, emptyLockWrapper) === 1) {
        out = out.replace(emptyLockWrapper, '')
        appliedAny = true
        continue
      }
    }
    // 6. Special case for 081 lib/studio-companion.ts when stripChatV2FixK2 already stripped `// CHAT-V2-FIX-K2` lines.
    if (
      pieceName === '081'
      && rel === COMPANION_LIB
      && label === 'companion-lib:081-settings-primary'
      && !out.includes('// CHAT-V2-FIX-K2')
    ) {
      const leftover = "  if (!studioCompanionOn() || !choice || !choice.answered) {\n    return studioCompanionOn() && studioStockOnlyOn() && isOwnCompanion(serverPrimaryId) ? DEFAULT_COMPANION_ID : serverPrimaryId\n  }\n  const chosenId = studioStockOnlyOn() && isOwnCompanion(choice.id) ? null : choice.id\n"
      if (countOccurrences(out, leftover) === 1) {
        out = out.replace(leftover, '')
        appliedAny = true
        continue
      }
    }
    unresolved.push(label ?? String(i))
  }

  if (!appliedAny && skippedMarked === 0) {
    for (const sig of sigMap[rel] ?? []) {
      if (text.includes(sig)) {
        throw new Error(`stripJoinStudio3/${pieceName}(${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`)
      }
    }
    return text
  }
  if (unresolved.length > 0) {
    throw new Error(`stripJoinStudio3/${pieceName}(${rel}): partial match (${pairs.length - unresolved.length}/${pairs.length} hunks resolved; missing ${unresolved.join(', ')}) — refusing to skip`)
  }
  for (const sig of sigMap[rel] ?? []) {
    if (out.includes(sig)) {
      throw new Error(`stripJoinStudio3/${pieceName}(${rel}): signature ${JSON.stringify(sig)} remained after strip`)
    }
  }
  return out
}

export function stripPrivacyCut075Layout(rel, text) {
  if (typeof text !== 'string' || rel !== ROOT_LAYOUT) return text
  const hasAnalytics = text.includes('<Analytics />')
  const hasImport = text.includes("from '@vercel/analytics/next'")
  if (hasAnalytics && hasImport) return text
  if (hasAnalytics !== hasImport) {
    throw new Error(`stripPrivacyCut075Layout(${rel}): partial Analytics state (jsx=${hasAnalytics}, import=${hasImport})`)
  }
  const localFontsStripped = !text.includes("import './fonts/root-subsets.css'")
  if (localFontsStripped) {
    // When stripStudioLocalFonts already stripped root-subsets.css and unicode-range, restore the exact 075 lines and
    // run stripAuditConsole so order (localFonts + auditConsole vs 075) commutes byte-for-byte.
    const a1 = "import './globals.css'\n"
    const b1 = "import { Analytics as VercelAnalytics } from '@vercel/analytics/next' // AUDIT-CONSOLE\nimport { STUDIO_ANALYTICS_MOUNTS } from '@/lib/studio-analytics-gate' // AUDIT-CONSOLE\nimport './globals.css'\n"
    const a2 = "const connectedLocal = process.env.STUDIO_V4_CONNECTED_LOCAL === 'true'\n"
    const b2 = "const Analytics = STUDIO_ANALYTICS_MOUNTS ? VercelAnalytics : () => null // AUDIT-CONSOLE: the gate (lib/studio-analytics-gate.ts); the flag off is the real component, so the Analytics element below is as before\nconst connectedLocal = process.env.STUDIO_V4_CONNECTED_LOCAL === 'true'\n"
    const [a3, b3] = PRIVACY_CUT_075_LAYOUT_PAIRS[2]
    if (countOccurrences(text, a1) === 1 && countOccurrences(text, a2) === 1 && countOccurrences(text, a3) === 1) {
      let out = text.replace(a1, () => b1).replace(a2, () => b2).replace(a3, () => b3)
      // Since stripStudioLocalFonts runs after stripAuditConsole in LATER_STRIPS, stripAuditConsole already ran earlier.
      out = stripAuditConsole(rel, out)
      return out
    }
    return text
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

function apply075AccountIdempotent(rel, text) {
  if (rel !== ACCOUNT_ROUTE || !text.includes('ACCOUNT_DELETION_REQUEST_REQUIRED')) return text
  let out = stripPrivacyCut075AccountRoute(rel, text)
  // Older callers (e.g. billing-l5) ran stripStudioCard4FirmLogo BEFORE stripJoinStudio3; peel restored CARD4-FIRM-LOGO lines.
  out = stripStudioCard4FirmLogo(rel, out)
  return out
}

function apply111And070HookIdempotent(rel, text) {
  if (rel !== TEXTLABS_HOOK) return text
  let out = text
  if (out.includes('NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED')) {
    const pairs111 = { [TEXTLABS_HOOK]: MANUAL_GEOMETRY_111_HOOK_HUNKS.map(([label, after, before]) => [after, before, label]) }
    out = applyPairsIdempotent('111', rel, out, pairs111, null, { [TEXTLABS_HOOK]: ['NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED'] })
  }
  if (out.includes('ELEMENT_GENERATION_TIMEOUT_MESSAGE') || out.includes('activeElementWaitEntriesRef')) {
    const pairs070 = {
      [TEXTLABS_HOOK]: ELEMENT_WAIT_070_HOOK_HUNKS.map(([label, after, before]) => {
        if (label !== 'catchAbortClassification') return [after, before, label]
        // Handle earlier strips having already removed CHAT-ADD-TARGETED / CHAT-STALE-VIEWER-GUARD lines inside catchAbortClassification.
        let a = after
        let b = before
        if (!out.includes('// CHAT-ADD-TARGETED')) {
          a = a.split('\n').filter(l => !l.includes('// CHAT-ADD-TARGETED')).join('\n')
          b = b.split('\n').filter(l => !l.includes('// CHAT-ADD-TARGETED')).join('\n')
        }
        if (!out.includes('// CHAT-STALE-VIEWER-GUARD')) {
          a = a.split('\n').filter(l => !l.includes('// CHAT-STALE-VIEWER-GUARD')).join('\n')
          b = b.split('\n').filter(l => !l.includes('// CHAT-STALE-VIEWER-GUARD')).join('\n')
        }
        return [a, b, label]
      }),
    }
    out = applyPairsIdempotent('070', rel, out, pairs070, null, { [TEXTLABS_HOOK]: ['ELEMENT_GENERATION_TIMEOUT_MESSAGE', 'activeElementWaitEntriesRef'] })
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
 * Strip ONLY exact pre/join-studio-3 and Studio 1b base hunks in reverse dependency order.
 * Idempotent on already-peeled and pre-piece baseline files; order-independent with earlier strips;
 * throws on partial, drifted, or duplicated hunks.
 */
export function stripJoinStudio3(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text
      .replace(/^.*import\('\.\/studio-join3-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Studio join-3\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-054-build-guard-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 054\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-118-upload-formats-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 118\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-046-brand-owner-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 046\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-047-director-locks-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 047\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-060-version-check-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 060\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-055-notes-save-v2-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 055\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-062-safe-refine-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 062\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-063-safe-slide-menu-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 063\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-058-delete-deck-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 058\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-165-unpublish-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 165\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-090-template-guard-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 090\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-167-account-guards-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 167\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-popups-safe-slide-error-toast-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Two Pop-ups\b.*\n/gm, '')
      .replace(/^.*import\('\.\/studio-091-template-surfaces-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 091\b.*\n/gm, '')
      .replace(/^  const pre = LATER_STRIPS\.filter\(s => typeof s === 'function' && s\.stripFirst === true\)\n  for \(const strip of pre\) \{ const p = strip\(rel, text\); if \(typeof p === 'string'\) text = p \}\n/m, '')
      .replace(/^    if \(pre\.includes\(strip\)\) continue\n/m, '')
  }
  if (rel === APP_TEXT_STRIP) {
    const hadTopImports = /^import .* \/\/ (?:JOIN3-STRIP|PIECE-046-BRAND-OWNER|PIECE-047-DIRECTOR-LOCKS|PIECE-118-UPLOAD-FORMATS)\n/m.test(text)
    let out = text
      .replace(/^.* \/\/ (?:JOIN3-STRIP|PIECE-046-BRAND-OWNER|PIECE-047-DIRECTOR-LOCKS|PIECE-118-UPLOAD-FORMATS|PIECE-055-NOTES-SAVE-V2)\n/gm, '')
    if (hadTopImports) {
      out = out.replace(/\n\nexport const APP_TEXT_FLAG =/, '\nexport const APP_TEXT_FLAG =')
    }
    return out
  }
  let out = text
  out = stripTemplateSurfaces091Later(rel, out)
  out = stripSafeSlideErrorToastLater(rel, out)
  out = stripAccountGuards167Later(rel, out)
  out = stripTemplateGuard090Later(rel, out)
  out = stripSafeSlideMenu063Later(rel, out)
  out = stripSafeRefine062Later(rel, out)
  out = stripThemeActions135(rel, out)
  out = stripFinishedDecks053Later(rel, out)
  out = stripVersionCheck060D2Idempotent(rel, out)
  out = stripNotesSaveV2055Idempotent(rel, out)
  out = applyPairsIdempotent('060', rel, out, VERSION_CHECK_060_PAIRS, stripVersionCheck060, SIGS_060)
  if (rel === '.env.example') {
    out = stripBuildGuard054Later(rel, out)
  } else {
    out = applyPairsIdempotent('054', rel, out, BUILD_GUARD_054_PAIRS, stripBuildGuard054, SIGS_054)
    // If stripReplacePicture ran BEFORE 054 in LATER_STRIPS, it skipped the 2 REPLACE-PICTURE lines 054 had modified.
    if (
      rel === 'components/presentation-viewer.tsx'
      && !out.includes("import { STUDIO_REPLACE_SLIDE_PICTURE_ENABLED }")
      && out.includes('REPLACE-PICTURE')
    ) {
      out = stripReplacePicture(rel, out)
    }
  }
  out = applyPairsIdempotent('028', rel, out, STOP_ONLY_028_PAIRS, stripStopOnly028, SIGS_028)
  out = strip088SilentPublishLater(rel, out)
  out = stripCostOwner048(rel, out)
  out = applyPairsIdempotent('081', rel, out, PRIVATE_STOCK_081_PAIRS, null, SIGS_081)
  out = apply052Idempotent(rel, out)
  out = apply020Idempotent(rel, out)
  out = stripPrivacyCut075Layout(rel, out)
  out = apply075AccountIdempotent(rel, out)
  out = applyPairsIdempotent('074-auth', rel, out, AUTH_OPTIONS_074_PAIRS, null, SIGS_074_AUTH)
  out = applyPairsIdempotent('074-139-coupons', rel, out, ADMIN_COUPONS_074_139_PAIRS, null, SIGS_ADMIN_COUPONS)
  out = applyPairsIdempotent('105', rel, out, FORMAT_SCOPE_105_PAIRS, null, SIGS_105)
  out = apply111And070HookIdempotent(rel, out)
  out = applyPairsIdempotent('028-pass2b', rel, out, PASS2B_CHAT_028_PAIRS, null, SIGS_PASS2B_028)
  out = applyPairsIdempotent('join3-app-text-test', rel, out, APP_TEXT_TEST_JOIN3_PAIRS, null, SIGS_APP_TEXT_TEST)
  out = applyPairsIdempotent('join3-pin-tests', rel, out, PIN_TEST_JOIN3_PAIRS, null, SIGS_PIN_TESTS)
  // If stripMaiVoice21 ran BEFORE stripJoinStudio3 on test-studio-app-text.mjs, its marker filter deleted Join-3's modified `const read =` line; restore pre-MAI-VOICE-21 `const read =` cleanly for byte-for-byte commutativity.
  if (
    rel === APP_TEXT_TEST
    && !out.includes('// MAI-VOICE-21')
    && !out.includes('const read = rel =>')
    && out.includes('const overlay = {} // the mutants of the sources suite put a changed text here\n')
  ) {
    out = out.replace(
      'const overlay = {} // the mutants of the sources suite put a changed text here\n',
      "const overlay = {} // the mutants of the sources suite put a changed text here\nconst read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))\n",
    )
  }
  return out
}
stripJoinStudio3.stripFirst = true

/**
 * Strip ONLY the two exact Piece 081 lines from components/publish-dialog.tsx.
 * Exact-once and idempotent on pre-081 text; throws on missing, duplicated, or drifted hunks.
 */
export function strip081PublishDialog(text) {
  if (typeof text !== 'string') return text
  return applyPairsIdempotent('081', 'components/publish-dialog.tsx', text, PRIVATE_STOCK_081_PAIRS, null, SIGS_081)
}
