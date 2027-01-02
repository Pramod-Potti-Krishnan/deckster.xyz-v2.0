// Piece 051 First Half ("Stop new paid work at the actual limit") exact-once reverse-hunk strip helper.
// Reverses ONLY the exact Piece 051 Studio hunks back to verified base ea77bf898c061427e976b52a723fca67541447d2 in memory, so historical
// base-commit and strip-chain proofs stay 100% green without altering saved fixtures.
// Plain node, zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.
import assert from "node:assert/strict"

export const REAL_LIMIT_051_BASE_COMMIT = "ea77bf898c061427e976b52a723fca67541447d2"
export const REAL_LIMIT_051_PRODUCT_FILES = [
  "app/api/studio-deck-import/route.ts",
  "app/api/wallet/debit/route.ts",
  "app/api/wallet/precheck/route.ts",
  "app/builder/page.tsx",
  "components/builder/agent-mode/agent-card-parts.tsx",
  "components/builder/agent-mode/agent-run-card.tsx",
  "components/builder/agent-mode/agent-run-cards.tsx",
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx",
  "hooks/use-deckster-websocket-v2.ts",
  "hooks/use-quota.ts",
  "hooks/use-studio-flow-control.ts",
  "lib/quota/build-quota.ts",
  "lib/quota/quota.ts",
  "lib/studio-billing-usage.ts",
  "lib/studio-billing.ts",
  "lib/studio-director-rest-sign.ts",
  "lib/studio-profile-menu.ts",
  "lib/wallet.ts"
]
export const REAL_LIMIT_051_FILES = [
  "app/api/studio-deck-import/route.ts",
  "app/api/wallet/debit/route.ts",
  "app/api/wallet/precheck/route.ts",
  "app/builder/page.tsx",
  "components/builder/agent-mode/agent-card-parts.tsx",
  "components/builder/agent-mode/agent-run-card.tsx",
  "components/builder/agent-mode/agent-run-cards.tsx",
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx",
  "hooks/use-deckster-websocket-v2.ts",
  "hooks/use-quota.ts",
  "hooks/use-studio-flow-control.ts",
  "lib/quota/build-quota.ts",
  "lib/quota/quota.ts",
  "lib/studio-billing-usage.ts",
  "lib/studio-billing.ts",
  "lib/studio-director-rest-sign.ts",
  "lib/studio-profile-menu.ts",
  "lib/wallet.ts",
  "scripts/studio-app-text-strip.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-order-brand-owner-046.mjs",
  "scripts/test-order-build-guard-054.mjs",
  "scripts/test-order-director-locks-047.mjs",
  "scripts/test-order-stop-capability-057.mjs",
  "scripts/test-order-stop-only-028.mjs",
  "scripts/test-studio-agent-mode-wire.mjs",
  "scripts/test-studio-billing-l5.mjs"
]

export const REAL_LIMIT_051_SCOPE_FILES = new Set([
  ...REAL_LIMIT_051_FILES,
  "scripts/studio-051-real-limit-strip.mjs",
  "scripts/test-order-real-limit-051-studio.mjs",
])

export const REAL_LIMIT_051_PAIRS = {
  "app/api/studio-deck-import/route.ts": [
    [
      "import { isDirectorRestBqClaimEnabled, isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'\n",
      "import { isStudioDirectorRestSignAllEnabled, signDirectorEntitlementForVerifiedUser } from '@/lib/studio-director-rest-sign'\n",
      "route.ts:051-hunk-1"
    ],
    [
      "    if (isDirectorRestBqClaimEnabled() && typeof sessionUserId === 'string' && sessionUserId && user.id !== sessionUserId) {\n      return NextResponse.json({ error: 'Sign in to import a deck.' }, { status: 401 })\n    }\n",
      "",
      "route.ts:051-hunk-2"
    ],
    [
      "    if (isStudioDirectorRestSignAllEnabled() || isDirectorRestBqClaimEnabled()) {\n      const bq = isDirectorRestBqClaimEnabled()\n        ? await (await import('@/lib/quota/build-quota-claim')).mintBuildQuotaClaim(userId)\n        : undefined\n      const signed = signDirectorEntitlementForVerifiedUser(userId, 'POST', '/api/template-ingest/stage/import-reference', bq)\n",
      "    if (isStudioDirectorRestSignAllEnabled()) {\n      const signed = signDirectorEntitlementForVerifiedUser(userId, 'POST', '/api/template-ingest/stage/import-reference')\n",
      "route.ts:051-hunk-3"
    ]
  ],
  "app/api/wallet/debit/route.ts": [
    [
      "import { createHmac, timingSafeEqual } from \"node:crypto\"\n",
      "",
      "route.ts:051-hunk-1"
    ],
    [
      "import { prisma } from \"@/lib/prisma\"\n",
      "",
      "route.ts:051-hunk-2"
    ],
    [
      "import {\n  debitWallet,\n  recordPlanUsage,\n  InsufficientFundsError,\n  applyPlanFirstTokenUsageDebit,\n  ReceiptOwnerConflictError,\n} from \"@/lib/wallet\"\n",
      "import { debitWallet, recordPlanUsage, InsufficientFundsError } from \"@/lib/wallet\"\n",
      "route.ts:051-hunk-3"
    ],
    [
      "import {\n  getQuotaStatus,\n  getQuotaCaps,\n  resolveUatMonthlyCapCents,\n  fitsWithinCaps,\n  isStudioBuildQuotaStrictEnabled,\n  type Tier,\n} from \"@/lib/quota/quota\"\nimport { isBuildBlockedByQuota } from \"@/lib/quota/build-quota\"\nimport { startOfDayEastUtc, startOfWeekEastUtc, startOfMonthEastUtc } from \"@/lib/quota/est-time\"\nimport { flatDebitEnabled, monthlyOnlyCaps, preBuildCapCheck, startOfMonthUtc } from \"@/lib/billing/wallet-debit-source\" // BILLING-F4F6\n\nconst SERVER_TURN_RECEIPTS_MAX_BODY_BYTES = 16384\nconst SERVER_TURN_RECEIPTS_MAX_SKEW_SECONDS = 300\nconst SERVER_TURN_RECEIPTS_MAX_TOKENS = 100_000_000\nconst RECEIPT_TIMESTAMP_RE = /^[0-9]{1,12}$/\nconst RECEIPT_SIGNATURE_RE = /^sha256=[0-9a-f]{64}$/\nconst RECEIPT_SECRET_SHAPE_RE = /^[\\x21-\\x7e]{8,512}$/\nconst RECEIPT_USER_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,254}$/\nconst WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\nconst RECEIPT_NO_STORE = { \"Cache-Control\": \"no-store\" }\nconst RECEIPT_TIERS: readonly Tier[] = [\"free\", \"starter\", \"pro\", \"premium\"]\n\nfunction isServerTurnReceiptsEnabled(): boolean {\n  try {\n    return process.env.SERVER_TURN_RECEIPTS_ENABLED === \"true\"\n  } catch {\n    return false\n  }\n}\n\nfunction receiptRespond(status: number, body: Record<string, unknown>) {\n  return NextResponse.json(body, { status, headers: RECEIPT_NO_STORE })\n}\n\nfunction readReceiptSignaturePair(request: NextRequest):\n  | { kind: \"none\" }\n  | { kind: \"invalid\" }\n  | { kind: \"present\"; timestamp: string; signature: string } {\n  const trTs = request.headers.get(\"x-turn-receipt-timestamp\")\n  const trSig = request.headers.get(\"x-turn-receipt-signature\")\n  const mrTs = request.headers.get(\"x-mr-timestamp\")\n  const mrSig = request.headers.get(\"x-mr-signature\")\n  const hasTr = trTs !== null || trSig !== null\n  const hasMr = mrTs !== null || mrSig !== null\n  if (!hasTr && !hasMr) return { kind: \"none\" }\n  if (hasTr && hasMr) return { kind: \"invalid\" }\n  const timestamp = hasTr ? trTs : mrTs\n  const signature = hasTr ? trSig : mrSig\n  if (!timestamp || !signature) return { kind: \"invalid\" }\n  return { kind: \"present\", timestamp, signature }\n}\n\nfunction verifyTurnReceiptSignature(\n  secret: string,\n  timestamp: string,\n  signature: string,\n  raw: Buffer,\n  nowSeconds: number,\n): boolean {\n  if (!RECEIPT_TIMESTAMP_RE.test(timestamp) || !RECEIPT_SIGNATURE_RE.test(signature)) return false\n  if (Math.abs(nowSeconds - Number(timestamp)) > SERVER_TURN_RECEIPTS_MAX_SKEW_SECONDS) return false\n  const expected = createHmac(\"sha256\", secret).update(`${timestamp}.`).update(raw).digest()\n  const given = Buffer.from(signature.slice(\"sha256=\".length), \"hex\")\n  return given.length === expected.length && timingSafeEqual(given, expected)\n}\n\nfunction readPairedStringField(\n  obj: Record<string, unknown>,\n  camelKey: string,\n  snakeKey: string,\n): { ok: true; value: string | null } | { ok: false } {\n  const a = obj[camelKey]\n  const b = obj[snakeKey]\n  if (a !== undefined && typeof a !== \"string\") return { ok: false }\n  if (b !== undefined && typeof b !== \"string\") return { ok: false }\n  if (typeof a === \"string\" && typeof b === \"string\" && a !== b) return { ok: false }\n  const chosen = (typeof a === \"string\" ? a : typeof b === \"string\" ? b : \"\").trim()\n  return { ok: true, value: chosen || null }\n}\n\nasync function handleServerTurnReceiptPost(request: NextRequest, sigPair: { timestamp: string; signature: string }) {\n  const secret = process.env.SERVER_TURN_RECEIPTS_SECRET ?? \"\"\n  if (!RECEIPT_SECRET_SHAPE_RE.test(secret)) {\n    return receiptRespond(503, { error: \"server_turn_receipts_unconfigured\" })\n  }\n  const declared = Number(request.headers.get(\"content-length\") ?? \"0\")\n  if (Number.isFinite(declared) && declared > SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {\n    return receiptRespond(413, { error: \"request_too_large\" })\n  }\n  const raw = Buffer.from(await request.arrayBuffer())\n  if (raw.length > SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {\n    return receiptRespond(413, { error: \"request_too_large\" })\n  }\n  if (!verifyTurnReceiptSignature(secret, sigPair.timestamp, sigPair.signature, raw, Math.floor(Date.now() / 1000))) {\n    return receiptRespond(401, { error: \"invalid_signature\" })\n  }\n\n  let parsed: unknown\n  try {\n    parsed = JSON.parse(raw.toString(\"utf8\"))\n  } catch {\n    return receiptRespond(400, { error: \"Invalid JSON body\" })\n  }\n  if (!parsed || typeof parsed !== \"object\" || Array.isArray(parsed)) {\n    return receiptRespond(400, { error: \"Invalid JSON body\" })\n  }\n  const body = parsed as Record<string, unknown>\n\n  const userField = readPairedStringField(body, \"userId\", \"user_id\")\n  if (!userField.ok || !userField.value || !RECEIPT_USER_ID_RE.test(userField.value)) {\n    return receiptRespond(400, { error: \"userId is required\" })\n  }\n  const sessionField = readPairedStringField(body, \"sessionId\", \"session_id\")\n  if (!sessionField.ok || !sessionField.value || sessionField.value.length > 255) {\n    return receiptRespond(400, { error: \"sessionId is required\" })\n  }\n  const msgField = readPairedStringField(body, \"messageId\", \"message_id\")\n  if (!msgField.ok || !msgField.value || !WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(msgField.value)) {\n    return receiptRespond(400, { error: \"wide token_usage messageId is required\" })\n  }\n  const tokens = body.tokens\n  if (typeof tokens !== \"number\" || !Number.isFinite(tokens) || tokens <= 0 || tokens > SERVER_TURN_RECEIPTS_MAX_TOKENS) {\n    return receiptRespond(400, { error: \"tokens must be a positive number\" })\n  }\n  const actionRaw = body.actionType ?? body.action_type ?? null\n  const actionType = typeof actionRaw === \"string\" ? actionRaw : null\n  const detached = body.detached === true\n\n  const userId = userField.value\n  const sessionId = sessionField.value\n  const messageId = msgField.value\n\n  // Match owner and session in the database (covers detached turns too).\n  const chatSession = await prisma.chatSession.findUnique({\n    where: { id: sessionId },\n    select: { id: true, userId: true, status: true },\n  })\n  if (!chatSession) {\n    return receiptRespond(404, { error: \"Session not found\" })\n  }\n  if (chatSession.userId !== userId) {\n    return receiptRespond(403, { error: \"Session owner mismatch\" })\n  }\n\n  if (!flatDebitEnabled()) {\n    return receiptRespond(200, {\n      costCents: 0,\n      deducted: false,\n      source: \"router\",\n      capped: false,\n      duplicate: false,\n      receipt: \"server\",\n      ignoredClientAmount: true,\n    })\n  }\n\n  const now = new Date()\n  const monthlyOnly = monthlyOnlyCaps()\n  const costCents = tokensToUsdCents(tokens)\n\n  try {\n    const applied = await applyPlanFirstTokenUsageDebit({\n      userId,\n      sessionId,\n      messageId,\n      tokens,\n      costCents,\n      actionType,\n      detached,\n      monthlyOnly,\n      windowStarts: {\n        dayStart: startOfDayEastUtc(now),\n        weekStart: startOfWeekEastUtc(now),\n        monthStart: monthlyOnly ? startOfMonthUtc(now) : startOfMonthEastUtc(now),\n      },\n      resolveCaps: (uid, storedTier) => {\n        const tier: Tier =\n          typeof storedTier === \"string\" && (RECEIPT_TIERS as readonly string[]).includes(storedTier)\n            ? (storedTier as Tier)\n            : \"free\"\n        const baseCaps = getQuotaCaps(tier)\n        const uatMonthly = resolveUatMonthlyCapCents(uid, tier)\n        return {\n          tier,\n          caps: uatMonthly !== null ? { ...baseCaps, monthlyCents: uatMonthly } : baseCaps,\n        }\n      },\n      fitsWithinCaps,\n      onOverCap: ({ userId: uid, costCents: cents }) => {\n        if (preBuildCapCheck()) {\n          console.warn(\n            `[api/wallet/debit] over cap, server turn receipt recorded as capped (WALLET_DEBIT_SOURCE=flat_strict) user=${uid} costCents=${cents}`,\n          )\n        }\n      },\n    })\n\n    const after = await getQuotaStatus(userId, applied.tier)\n    return receiptRespond(200, {\n      costCents: applied.costCents,\n      deducted: applied.deducted,\n      source: applied.source,\n      capped: applied.capped,\n      duplicate: applied.duplicate,\n      receipt: \"server\",\n      messageId,\n      sessionId,\n      balanceCents: after.walletBalanceCents,\n      quota: after,\n    })\n  } catch (error) {\n    if (error instanceof ReceiptOwnerConflictError) {\n      return receiptRespond(409, { error: \"Turn receipt belongs to a different account\", code: \"receipt_owner_conflict\" })\n    }\n    throw error\n  }\n}\n\nasync function handleBrowserRefreshOnlyPost(request: NextRequest, userId: string) {\n  let messageId: string | null = null\n  try {\n    const raw = Buffer.from(await request.arrayBuffer())\n    if (raw.length > 0 && raw.length <= SERVER_TURN_RECEIPTS_MAX_BODY_BYTES) {\n      const parsed = JSON.parse(raw.toString(\"utf8\")) as Record<string, unknown>\n      if (parsed && typeof parsed === \"object\" && !Array.isArray(parsed)) {\n        const msgField = readPairedStringField(parsed, \"messageId\", \"message_id\")\n        if (msgField.ok) messageId = msgField.value\n      }\n    }\n  } catch {\n    messageId = null\n  }\n\n  const tier = await getServerTier(userId)\n  const quota = await getQuotaStatus(userId, tier)\n\n  if (!messageId || !WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(messageId)) {\n    const capped = isBuildBlockedByQuota(quota, { strict: isStudioBuildQuotaStrictEnabled() })\n    return receiptRespond(200, {\n      costCents: 0,\n      deducted: false,\n      source: \"plan\",\n      capped,\n      refreshOnly: true,\n      receiptRequired: false,\n      receiptFound: false,\n      blocked: false,\n      balanceCents: quota.walletBalanceCents,\n      quota,\n    })\n  }\n\n  const existing = await prisma.walletTransaction.findUnique({\n    where: { sourceRef: `token_usage:${messageId}` },\n    select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },\n  })\n  if (!existing || existing.userId !== userId) {\n    return receiptRespond(409, {\n      error: \"Server turn receipt missing\",\n      code: \"missing_turn_receipt\",\n      refreshOnly: true,\n      receiptFound: false,\n      blocked: true,\n      balanceCents: quota.walletBalanceCents,\n      quota,\n    })\n  }\n\n  const meta =\n    existing.metadata && typeof existing.metadata === \"object\" && !Array.isArray(existing.metadata)\n      ? (existing.metadata as Record<string, unknown>)\n      : null\n  const isTopup = meta?.source === \"topup\"\n  return receiptRespond(200, {\n    costCents: existing.amountCents,\n    deducted: isTopup,\n    source: isTopup ? \"topup\" : \"plan\",\n    capped: Boolean(meta?.capped),\n    refreshOnly: true,\n    receiptFound: true,\n    blocked: false,\n    balanceCents: quota.walletBalanceCents,\n    quota,\n  })\n}\n",
      "import { getQuotaStatus, fitsWithinCaps, type Tier } from \"@/lib/quota/quota\"\nimport { flatDebitEnabled, preBuildCapCheck } from \"@/lib/billing/wallet-debit-source\" // BILLING-F4F6\n",
      "route.ts:051-hunk-4"
    ],
    [
      "    if (isServerTurnReceiptsEnabled()) {\n      const sigPair = readReceiptSignaturePair(request)\n      if (sigPair.kind === \"invalid\") {\n        return receiptRespond(401, { error: \"invalid_signature\" })\n      }\n      if (sigPair.kind === \"present\") {\n        return await handleServerTurnReceiptPost(request, sigPair)\n      }\n      const session = await getServerSession(authOptions)\n      if (!session?.user?.id) {\n        return receiptRespond(401, { error: \"Unauthorized\" })\n      }\n      return await handleBrowserRefreshOnlyPost(request, session.user.id)\n    }\n\n",
      "",
      "route.ts:051-hunk-5"
    ]
  ],
  "app/api/wallet/precheck/route.ts": [
    [
      "import { NextRequest, NextResponse } from \"next/server\"\n",
      "import { NextResponse } from \"next/server\"\n",
      "route.ts:051-hunk-1"
    ],
    [
      "import { prisma } from \"@/lib/prisma\"\n",
      "",
      "route.ts:051-hunk-2"
    ],
    [
      "import { getQuotaStatus, fitsWithinCaps, isStudioBuildQuotaStrictEnabled } from \"@/lib/quota/quota\"\nimport { isBuildBlockedByQuota } from \"@/lib/quota/build-quota\"\n",
      "import { getQuotaStatus, fitsWithinCaps } from \"@/lib/quota/quota\"\n",
      "route.ts:051-hunk-3"
    ],
    [
      "const NO_STORE_HEADERS = { \"Cache-Control\": \"no-store\" }\nconst WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\n\nfunction isServerTurnReceiptsEnabled(): boolean {\n  try {\n    return process.env.SERVER_TURN_RECEIPTS_ENABLED === \"true\"\n  } catch {\n    return false\n  }\n}\n\nfunction readPrecheckSearchParams(request?: NextRequest): URLSearchParams | null {\n  if (!request) return null\n  if (request.nextUrl?.searchParams) return request.nextUrl.searchParams\n  if (typeof request.url === \"string\" && request.url) {\n    try {\n      return new URL(request.url, \"http://localhost\").searchParams\n    } catch {\n      return null\n    }\n  }\n  return null\n}\n\nexport async function GET(request?: NextRequest) {\n  const strict = isStudioBuildQuotaStrictEnabled()\n",
      "export async function GET() {\n",
      "route.ts:051-hunk-4"
    ],
    [
      "  if (!session?.user?.id) {\n    return strict\n      ? NextResponse.json({ error: \"Unauthorized\" }, { status: 401, headers: NO_STORE_HEADERS })\n      : NextResponse.json({ error: \"Unauthorized\" }, { status: 401 })\n  }\n  if (isServerTurnReceiptsEnabled()) {\n    const sp = readPrecheckSearchParams(request)\n    const receiptMessageId = (sp?.get(\"messageId\") ?? \"\").trim()\n    if (WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(receiptMessageId)) {\n      try {\n        const receiptRow = await prisma.walletTransaction.findUnique({\n          where: { sourceRef: `token_usage:${receiptMessageId}` },\n          select: { userId: true },\n        })\n        if (!receiptRow || receiptRow.userId !== session.user.id) {\n          return NextResponse.json(\n            {\n              error: \"Server turn receipt missing\",\n              code: \"missing_turn_receipt\",\n              ok: false,\n              checked: true,\n              blocked: true,\n            },\n            { status: 409, headers: NO_STORE_HEADERS },\n          )\n        }\n      } catch (error) {\n        console.error(\"[api/wallet/precheck] Error:\", error)\n        return NextResponse.json({ error: \"Internal server error\" }, { status: 500, headers: NO_STORE_HEADERS })\n      }\n    }\n  }\n",
      "  if (!session?.user?.id) return NextResponse.json({ error: \"Unauthorized\" }, { status: 401 })\n",
      "route.ts:051-hunk-5"
    ],
    [
      "    if (strict) {\n      if (isBuildBlockedByQuota(quota, { strict: true })) {\n        return NextResponse.json(\n          {\n            error: \"Plan credits and top-up balance are used up\",\n            code: CAPPED_CODE,\n            capped: true,\n            ok: false,\n            checked: true,\n            quota,\n          },\n          { status: CAPPED_STATUS, headers: NO_STORE_HEADERS },\n        )\n      }\n      return NextResponse.json({ ok: true, checked: true }, { headers: NO_STORE_HEADERS })\n    }\n",
      "",
      "route.ts:051-hunk-6"
    ],
    [
      "    return strict\n      ? NextResponse.json({ error: \"Internal server error\" }, { status: 500, headers: NO_STORE_HEADERS })\n      : NextResponse.json({ error: \"Internal server error\" }, { status: 500 })\n",
      "    return NextResponse.json({ error: \"Internal server error\" }, { status: 500 })\n",
      "route.ts:051-hunk-7"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "import { useTextLabsGeneration, type TextLabsGenerationResult } from '@/hooks/use-textlabs-generation'\nimport { useKnowledgeGraph } from '@/hooks/use-knowledge-graph'\nimport { useQuota } from '@/hooks/use-quota'\nimport { isBuildBlockedByQuota } from '@/lib/quota/build-quota'\nimport { announceQuotaRefusal, isStudioQuotaScreensOn, QUOTA_REFUSAL_EVENT, refusalCopy, refusalKind } from '@/lib/studio-billing-usage'\nimport { useThemeProfiles } from '@/hooks/use-theme-profiles'\nimport {\n  isTemplateGenerationReady,\n",
      "import { useTextLabsGeneration, type TextLabsGenerationResult } from '@/hooks/use-textlabs-generation'\nimport { useKnowledgeGraph } from '@/hooks/use-knowledge-graph'\nimport { useQuota } from '@/hooks/use-quota'\nimport { useThemeProfiles } from '@/hooks/use-theme-profiles'\nimport {\n  isTemplateGenerationReady,\n",
      "page.tsx:051-hunk-1"
    ],
    [
      "    onBuildEvent?: (payload: any) => void\n    onSlideBuilt?: (payload: any) => void\n    onBuildStateSync?: (buildState: unknown) => void\n    onBuildControlResumeDispatched?: (buildId: string | null, requestId: string) => void\n  }>({})\n  const [resumeCheckPending, setResumeCheckPending] = useState(false)\n  const pendingResumeMetaRef = useRef<{ requestId: string; sessionId: string; buildId: string | null } | null>(null)\n  const pendingResumeDraftRef = useRef<{ requestId: string; sessionId: string; buildId: string | null; capturedDraft: string; instructions: string } | null>(null)\n  const flowControlPendingRef = useRef<{ onResumeDispatched?: (buildId: string | null, requestId: string) => void; clearPendingResume?: () => void }>({})\n  const chatCleanAddDirectionsRef = useRef<((text: string) => void) | null>(null)\n  // Persist isUnsavedSession in sessionStorage so it survives page refresh.\n  // Without this, refreshing after immediateConnection generates a UUID loses\n  // the \"unsaved\" flag, causing persistence and uploads to hit 404.\n",
      "    onBuildEvent?: (payload: any) => void\n    onSlideBuilt?: (payload: any) => void\n    onBuildStateSync?: (buildState: unknown) => void\n  }>({})\n  // Persist isUnsavedSession in sessionStorage so it survives page refresh.\n  // Without this, refreshing after immediateConnection generates a UUID loses\n  // the \"unsaved\" flag, causing persistence and uploads to hit 404.\n",
      "page.tsx:051-hunk-2"
    ],
    [
      "    onBuildPhase: (payload, ownerSessionId) => buildNarrationHandlersRef.current.onBuildPhase?.(payload, ownerSessionId),\n    onBuildEvent: (payload) => buildNarrationHandlersRef.current.onBuildEvent?.(payload),\n    onBuildStateSync: (buildState) => buildNarrationHandlersRef.current.onBuildStateSync?.(buildState),\n    ...((() => { try { return process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' || process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true' } catch { return false } })() ? {\n      onBuildControlResumeCheckingChange: (checking: boolean, pending?: { requestId: string; sessionId: string; buildId: string | null } | null) => {\n        setResumeCheckPending(checking)\n        pendingResumeMetaRef.current = checking ? (pending ?? null) : null\n        if (!checking) {\n          pendingResumeDraftRef.current = null\n          flowControlPendingRef.current.clearPendingResume?.()\n        }\n      },\n      onBuildControlResumeDispatched: (buildId: string | null, requestId: string) => {\n        buildNarrationHandlersRef.current.onBuildControlResumeDispatched?.(buildId, requestId)\n        const pendingCC = pendingResumeDraftRef.current\n        const liveSession = currentSessionId || wsSessionId\n        if (pendingCC && pendingCC.requestId === requestId && pendingCC.sessionId === liveSession && pendingCC.buildId === (buildId ?? null)) {\n          pendingResumeDraftRef.current = null\n          chatCleanAddDirectionsRef.current?.(pendingCC.instructions)\n          setInputMessage(cur => (cur === pendingCC.capturedDraft ? '' : cur))\n        }\n        flowControlPendingRef.current.onResumeDispatched?.(buildId, requestId)\n      },\n      onBuildControlResumeRefused: (code: string) => {\n        pendingResumeDraftRef.current = null\n        flowControlPendingRef.current.clearPendingResume?.()\n        if (isStudioQuotaScreensOn()) return\n        const kind = refusalKind(code) ?? 'usage_unavailable'\n        const copy = refusalCopy(kind)\n        toast({ title: copy.title, description: copy.body, variant: 'destructive' })\n      },\n    } : {}),\n    onSlideComposeReady: (message: SlideComposeReady) => {\n      const payload = message.payload\n      const readyJob = slideComposeJobsRef.current[payload.job_id]\n",
      "    onBuildPhase: (payload, ownerSessionId) => buildNarrationHandlersRef.current.onBuildPhase?.(payload, ownerSessionId),\n    onBuildEvent: (payload) => buildNarrationHandlersRef.current.onBuildEvent?.(payload),\n    onBuildStateSync: (buildState) => buildNarrationHandlersRef.current.onBuildStateSync?.(buildState),\n    onSlideComposeReady: (message: SlideComposeReady) => {\n      const payload = message.payload\n      const readyJob = slideComposeJobsRef.current[payload.job_id]\n",
      "page.tsx:051-hunk-3"
    ],
    [
      "          onBuildEvent: narrationOnBuildEvent,\n          onSlideBuilt: narrationOnSlideBuilt,\n          onBuildStateSync: narrationSyncBuildState,\n          onBuildControlResumeDispatched: (buildId, requestId) => markNarrationControl('resume_requested', buildId, requestId),\n      }\n      : {}\n  }, [effectiveBuildNarrationEnabled, narrationOnBuildPhase, onNativeBuildPhase, narrationOnBuildEvent, narrationOnSlideBuilt, narrationSyncBuildState, markNarrationControl])\n\n  const directorOwnedPresentation = useMemo(\n    () => resolveEffectivePresentation({\n",
      "          onBuildEvent: narrationOnBuildEvent,\n          onSlideBuilt: narrationOnSlideBuilt,\n          onBuildStateSync: narrationSyncBuildState,\n      }\n      : {}\n  }, [effectiveBuildNarrationEnabled, narrationOnBuildPhase, onNativeBuildPhase, narrationOnBuildEvent, narrationOnSlideBuilt, narrationSyncBuildState])\n\n  const directorOwnedPresentation = useMemo(\n    () => resolveEffectivePresentation({\n",
      "page.tsx:051-hunk-4"
    ],
    [
      "\n  // Typed messages and structured answers share synchronous readiness gates.\n  // Reconnection itself remains the transport's job; disconnected is not a blocker.\n  const preflightDirectorTurn = useCallback((source: BlockedSendSource = 'typed', options?: { receiptVerified?: boolean }) => {\n    if (!user) {\n      console.warn('Cannot send message: user not authenticated')\n      return false\n",
      "\n  // Typed messages and structured answers share synchronous readiness gates.\n  // Reconnection itself remains the transport's job; disconnected is not a blocker.\n  const preflightDirectorTurn = useCallback((source: BlockedSendSource = 'typed') => {\n    if (!user) {\n      console.warn('Cannot send message: user not authenticated')\n      return false\n",
      "page.tsx:051-hunk-5"
    ],
    [
      "\n    // Pre-flight quota gate: block a new turn only when a plan cap is fully\n    // exhausted AND there is no prepaid reserve to cover the overflow.\n    const studioBuildQuotaStrictOn = (() => {\n      try { return process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' } catch { return false }\n    })()\n    const studioServerTurnReceiptsOn = (() => {\n      try { return process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true' } catch { return false }\n    })()\n    if (studioServerTurnReceiptsOn && quota.missingReceipt && !options?.receiptVerified) {\n      toast({\n        title: 'Usage unavailable',\n        description: 'We could not read your usage just now.',\n        variant: 'destructive',\n      })\n      return false\n    }\n    const q = quota.status\n    const quotaBlocked = q && !(options?.receiptVerified && studioBuildQuotaStrictOn)\n      ? (studioBuildQuotaStrictOn\n          ? isBuildBlockedByQuota(q, { strict: true })\n          : (q.flags.dailyAt || q.flags.weeklyAt) && q.walletBalanceCents <= 0)\n      : false\n    if (q && quotaBlocked) {\n      const isMonthly =\n        studioBuildQuotaStrictOn &&\n        (Boolean(q.flags.monthlyAt) || (typeof q.resetAt.monthly === 'string' && !q.flags.dailyAt && !q.flags.weeklyAt))\n      const isDaily = !isMonthly && q.flags.dailyAt\n      const which = isMonthly ? 'monthly' : isDaily ? 'daily' : 'weekly'\n      const resetIso = isMonthly ? (q.resetAt.monthly ?? q.resetAt.weekly) : isDaily ? q.resetAt.daily : q.resetAt.weekly\n      const resetLabel = isMonthly\n        ? `${new Date(resetIso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })} (UTC)`\n        : new Date(resetIso).toLocaleString(undefined, {\n            weekday: 'short',\n            hour: 'numeric',\n            minute: '2-digit',\n          })\n      setTopUpReason(`You've reached your ${which} limit.`)\n      setTopUpOpen(true)\n      toast({\n        title: `${isMonthly ? 'Monthly' : isDaily ? 'Daily' : 'Weekly'} limit reached`,\n        description: `Your ${which} budget resets ${resetLabel}. Top up reserve credits to keep generating now.`,\n        variant: 'destructive',\n      })\n      if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) {\n        setBlockedSendNotice(previous => nextBlockedSendNotice(previous, quotaBlockedSendNotice(\n          { which: which as 'daily' | 'weekly', resetLabel, caps: q.caps }, source)))\n      }\n      return false\n    }\n",
      "\n    // Pre-flight quota gate: block a new turn only when a plan cap is fully\n    // exhausted AND there is no prepaid reserve to cover the overflow.\n    const q = quota.status\n    if (q && (q.flags.dailyAt || q.flags.weeklyAt) && q.walletBalanceCents <= 0) {\n      const isDaily = q.flags.dailyAt\n      const which = isDaily ? 'daily' : 'weekly'\n      const resetIso = isDaily ? q.resetAt.daily : q.resetAt.weekly\n      const resetLabel = new Date(resetIso).toLocaleString(undefined, {\n        weekday: 'short',\n        hour: 'numeric',\n        minute: '2-digit',\n      })\n      setTopUpReason(`You've reached your ${which} limit.`)\n      setTopUpOpen(true)\n      toast({\n        title: `${isDaily ? 'Daily' : 'Weekly'} limit reached`,\n        description: `Your ${which} budget resets ${resetLabel}. Top up reserve credits to keep generating now.`,\n        variant: 'destructive',\n      })\n      if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) {\n        setBlockedSendNotice(previous => nextBlockedSendNotice(previous, quotaBlockedSendNotice(\n          { which, resetLabel, caps: q.caps }, source)))\n      }\n      return false\n    }\n",
      "page.tsx:051-hunk-6"
    ],
    [
      "    if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) setBlockedSendNotice(null)\n    return true\n  }, [user, oneLiveTabSuperseded, session.isLoadingSession, awaitingDirectorReply, activeTemplate,\n    isGeneratingFinal, uploadedFiles, quota.status, quota.missingReceipt, toast])\n\n  const chatV2MidC = useChatV2MidC({ scopeKey: currentSessionId || wsSessionId, draft: inputMessage, ready: isReady, socketSessionId: wsSessionId, readSessionId: () => session.currentSessionIdRef.current }) // CHAT-V2-MID-C: state only; its three handlers are reached only with the switch on\n  const handleSendMessage = useCallback(async (\n",
      "    if (STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED) setBlockedSendNotice(null)\n    return true\n  }, [user, oneLiveTabSuperseded, session.isLoadingSession, awaitingDirectorReply, activeTemplate,\n    isGeneratingFinal, uploadedFiles, quota.status, toast])\n\n  const chatV2MidC = useChatV2MidC({ scopeKey: currentSessionId || wsSessionId, draft: inputMessage, ready: isReady, socketSessionId: wsSessionId, readSessionId: () => session.currentSessionIdRef.current }) // CHAT-V2-MID-C: state only; its three handlers are reached only with the switch on\n  const handleSendMessage = useCallback(async (\n",
      "page.tsx:051-hunk-7"
    ],
    [
      "    const mayDispatchSubmission = () => isCurrentSubmission() && isCurrentActionIntent()\n    if (!origin.active || origin.sessionId !== (currentSessionId || wsSessionId)) return\n    if (!isCurrentActionIntent()) return\n    const studioBuildQuotaStrictOn = (() => {\n      try { return process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' } catch { return false }\n    })()\n    const studioServerTurnReceiptsOn = (() => {\n      try { return process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true' } catch { return false }\n    })()\n    let receiptVerified = false\n    if (\n      studioServerTurnReceiptsOn &&\n      quota.missingReceipt &&\n      quota.recheckMissingReceipt &&\n      user &&\n      !oneLiveTabSuperseded &&\n      !session.isLoadingSession &&\n      !awaitingDirectorReply &&\n      !isExecutingSendRef.current &&\n      !questionSubmissionPendingRef.current\n    ) {\n      const rechecked = await quota.recheckMissingReceipt()\n      if (!mayDispatchSubmission()) return\n      if (!rechecked.ok) {\n        if (rechecked.code === 'wallet_capped') {\n          announceQuotaRefusal('wallet_capped')\n        } else {\n          toast({\n            title: 'Usage unavailable',\n            description: 'We could not read your usage just now.',\n            variant: 'destructive',\n          })\n          announceQuotaRefusal(rechecked.code ?? 'usage_unavailable')\n        }\n        return\n      }\n      receiptVerified = true\n    }\n    if (!preflightDirectorTurn('typed', receiptVerified ? { receiptVerified: true } : undefined)) return\n    session.markStudioUserIntent()\n\n    // A blank Layout presentation may already contain user-authored slides or\n",
      "    const mayDispatchSubmission = () => isCurrentSubmission() && isCurrentActionIntent()\n    if (!origin.active || origin.sessionId !== (currentSessionId || wsSessionId)) return\n    if (!isCurrentActionIntent()) return\n    if (!preflightDirectorTurn()) return\n    session.markStudioUserIntent()\n\n    // A blank Layout presentation may already contain user-authored slides or\n",
      "page.tsx:051-hunk-8"
    ],
    [
      "        if (gdriveLinkedIdsRef.current) options = { ...options, linkedItemIds: gdriveLinkedIdsRef.current } // GDRIVE-COMPOSER: linked_item_ids on handleSendMessage's three typed build sends, added here so their option literals stay the base's (#608 hook; dropped there with the session-links flag off)\n        if (STUDIO_APP_TEXT_MARK_ENABLED) options = { ...options, appText: appTextForSend(messageText, submittedDraft.trim() === messageText) } // APP-TEXT-MARK: the box's own words carry everything Studio placed in the box; any message carries each string Studio placed that stands exactly in it (a voice turn, an undo, an amend restore)\n        let success = false\n        let quotaRefusalCode: string | null = null\n        const listenQuotaRefusal =\n          (studioBuildQuotaStrictOn || studioServerTurnReceiptsOn) && typeof window !== 'undefined'\n        const onQuotaRefusal = (ev: Event) => {\n          const code = (ev as CustomEvent<{ code?: unknown }>).detail?.code\n          if (typeof code === 'string' && code) quotaRefusalCode = code\n        }\n        if (listenQuotaRefusal) window.addEventListener(QUOTA_REFUSAL_EVENT, onQuotaRefusal)\n        try {\n          success = await sendMessageWhenConnected(messageText, undefined, fileCount,\n            options, undefined, mayDispatchSubmission)\n        } catch (error) {\n          console.warn('Could not send Director message:', error)\n        } finally {\n          if (listenQuotaRefusal) window.removeEventListener(QUOTA_REFUSAL_EVENT, onQuotaRefusal)\n        }\n        if (STUDIO_APP_TEXT_MARK_ENABLED && success === true && submittedDraft.trim() === messageText) appTextSent(options?.appText) // APP-TEXT-MARK: the box's own words went out, so the strings of the box are spent; a send that did not go keeps them (the words are still in the box), and a message that is not the box's (a spoken turn) spends none\n        if (!isCurrentSubmission()) return false\n        if (success !== true) {\n          if (!isCurrentActionIntent()) return false\n          if (quotaRefusalCode) {\n            if (quotaRefusalCode === 'missing_turn_receipt' || quotaRefusalCode === 'usage_unavailable') {\n              toast({\n                title: 'Usage unavailable',\n                description: 'We could not read your usage just now.',\n                variant: 'destructive',\n              })\n            }\n            return false\n          }\n          toast({\n            title: \"Couldn't reach the Director\",\n            description: 'Your message was not sent — the connection dropped and could not be reopened. It is still in the box; try again.',\n",
      "        if (gdriveLinkedIdsRef.current) options = { ...options, linkedItemIds: gdriveLinkedIdsRef.current } // GDRIVE-COMPOSER: linked_item_ids on handleSendMessage's three typed build sends, added here so their option literals stay the base's (#608 hook; dropped there with the session-links flag off)\n        if (STUDIO_APP_TEXT_MARK_ENABLED) options = { ...options, appText: appTextForSend(messageText, submittedDraft.trim() === messageText) } // APP-TEXT-MARK: the box's own words carry everything Studio placed in the box; any message carries each string Studio placed that stands exactly in it (a voice turn, an undo, an amend restore)\n        let success = false\n        try {\n          success = await sendMessageWhenConnected(messageText, undefined, fileCount,\n            options, undefined, mayDispatchSubmission)\n        } catch (error) {\n          console.warn('Could not send Director message:', error)\n        }\n        if (STUDIO_APP_TEXT_MARK_ENABLED && success === true && submittedDraft.trim() === messageText) appTextSent(options?.appText) // APP-TEXT-MARK: the box's own words went out, so the strings of the box are spent; a send that did not go keeps them (the words are still in the box), and a message that is not the box's (a spoken turn) spends none\n        if (!isCurrentSubmission()) return false\n        if (success !== true) {\n          if (!isCurrentActionIntent()) return false\n          toast({\n            title: \"Couldn't reach the Director\",\n            description: 'Your message was not sent — the connection dropped and could not be reopened. It is still in the box; try again.',\n",
      "page.tsx:051-hunk-9"
    ],
    [
      "    session.isResumedSession, connected, connecting, connect, isUnsavedSession,\n    createSession, router, uploadedFiles, removeFile, setPendingActionInput, researchEnabled,\n    webSearchEnabled, extendedGenerationEnabled, knowledgeGraphEnabled,\n    showKnowledgeGraphToggle, sessionStoreName, quota.status, quota.missingReceipt, quota.recheckMissingReceipt, toast,\n    buildSendOptions, activeTemplate, isGeneratingFinal, pendingActionInput,\n    blankPresentationId, presentationId, effectivePresentationId,\n    effectivePresentationUrl, isBlankPresentation, activeVersion,\n",
      "    session.isResumedSession, connected, connecting, connect, isUnsavedSession,\n    createSession, router, uploadedFiles, removeFile, setPendingActionInput, researchEnabled,\n    webSearchEnabled, extendedGenerationEnabled, knowledgeGraphEnabled,\n    showKnowledgeGraphToggle, sessionStoreName, quota.status, toast,\n    buildSendOptions, activeTemplate, isGeneratingFinal, pendingActionInput,\n    blankPresentationId, presentationId, effectivePresentationId,\n    effectivePresentationUrl, isBlankPresentation, activeVersion,\n",
      "page.tsx:051-hunk-10"
    ],
    [
      "    narrationEnabled: effectiveBuildNarrationEnabled && features.buildControlEnabled, narration: buildNarration, draft: inputMessage, setDraft: setInputMessage, // FLOW-CONTROL\n    sendBuildControl, markControl: markNarrationControl, sendDraft: text => handleSendMessage(undefined, text), awaitingReply: awaitingDirectorReply, stopAwaiting: stopAwaitingReply, // FLOW-CONTROL\n    sessionKey: currentSessionId || wsSessionId, onStopFailed: () => toast({ title: \"Couldn't stop the build\", description: 'Your changes are still in the box.' }), // FLOW-CONTROL\n    resumeChecking: resumeCheckPending, getPendingResume: () => pendingResumeMetaRef.current, // FLOW-CONTROL\n  }) // FLOW-CONTROL\n  flowControlPendingRef.current = { onResumeDispatched: flowControl.onResumeDispatched, clearPendingResume: flowControl.clearPendingResume }\n  // CHAT-CLEAN (NEXT_PUBLIC_STUDIO_CHAT_CLEAN, Studio shell only, default off): PK's v3 Director chat (lib/studio-chat-clean.ts decides everything). The sends are the existing build controls (stop / resume), with the draft as the resume's instructions through the flow bus; off, the hook below is inert and nothing else here is read.\n  const chatCleanShell = STUDIO_CHAT_CLEAN_ENABLED && studioShell // CHAT-CLEAN: the thread and the composer in the v3 design\n  const chatCleanOn = chatCleanShell && effectiveBuildNarrationEnabled // CHAT-CLEAN: the job card, Send <-> Stop and the Continue bar need the narration canvas\n  const chatCleanNotes = useStudioChatCleanNotes({ enabled: chatCleanOn, sessionKey: currentSessionId || wsSessionId, narration: buildNarration, handlers: buildNarrationHandlersRef }) // CHAT-CLEAN: the thread's record of stops, resumes and directions, and Director's acknowledgement of the directions (applied_to), read from the page's build_phase handler\n  chatCleanAddDirectionsRef.current = chatCleanNotes.addDirections\n  useEffect(() => { pendingResumeDraftRef.current = null }, [currentSessionId, wsSessionId, buildNarration.buildId])\n  const studioStopCapabilityOn = process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'\n  const stopAgentPendingCard = studioStopCapabilityOn && agentHasUnresolvedCard(agentRun)\n  const stopAgentTerminal = studioStopCapabilityOn && agentTerminalStop(agentRun)\n",
      "    narrationEnabled: effectiveBuildNarrationEnabled && features.buildControlEnabled, narration: buildNarration, draft: inputMessage, setDraft: setInputMessage, // FLOW-CONTROL\n    sendBuildControl, markControl: markNarrationControl, sendDraft: text => handleSendMessage(undefined, text), awaitingReply: awaitingDirectorReply, stopAwaiting: stopAwaitingReply, // FLOW-CONTROL\n    sessionKey: currentSessionId || wsSessionId, onStopFailed: () => toast({ title: \"Couldn't stop the build\", description: 'Your changes are still in the box.' }), // FLOW-CONTROL\n  }) // FLOW-CONTROL\n  // CHAT-CLEAN (NEXT_PUBLIC_STUDIO_CHAT_CLEAN, Studio shell only, default off): PK's v3 Director chat (lib/studio-chat-clean.ts decides everything). The sends are the existing build controls (stop / resume), with the draft as the resume's instructions through the flow bus; off, the hook below is inert and nothing else here is read.\n  const chatCleanShell = STUDIO_CHAT_CLEAN_ENABLED && studioShell // CHAT-CLEAN: the thread and the composer in the v3 design\n  const chatCleanOn = chatCleanShell && effectiveBuildNarrationEnabled // CHAT-CLEAN: the job card, Send <-> Stop and the Continue bar need the narration canvas\n  const chatCleanNotes = useStudioChatCleanNotes({ enabled: chatCleanOn, sessionKey: currentSessionId || wsSessionId, narration: buildNarration, handlers: buildNarrationHandlersRef }) // CHAT-CLEAN: the thread's record of stops, resumes and directions, and Director's acknowledgement of the directions (applied_to), read from the page's build_phase handler\n  const studioStopCapabilityOn = process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'\n  const stopAgentPendingCard = studioStopCapabilityOn && agentHasUnresolvedCard(agentRun)\n  const stopAgentTerminal = studioStopCapabilityOn && agentTerminalStop(agentRun)\n",
      "page.tsx:051-hunk-11"
    ],
    [
      "    ...(studioStopCapabilityOn ? { canResume: stopCanResumeVerdict, stopSettledSync: stopSettledSyncMissing, hasSavedDeck: Boolean(terminalStopSavedDeckUrl), agentPendingCard: stopAgentPendingCard, agentStopped: stopAgentTerminal } : {}),\n  }) // CHAT-CLEAN\n  const chatCleanStop = () => { const requestId = sendBuildControl('stop', buildNarration.buildId ?? undefined); if (requestId) markNarrationControl('stop_requested', buildNarration.buildId, requestId); else toast({ title: \"Couldn't stop the build\", description: 'Director did not take the request. Your draft is still in the box.' }) } // CHAT-CLEAN: the composer's Stop (non-destructive, as the ribbon's: built slides are kept)\n  const chatCleanContinue = () => { if (studioStopCapabilityOn && (buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume) return; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); if (requestId && requestId !== 'checking') markNarrationControl('resume_requested', buildNarration.buildId, requestId) } // CHAT-CLEAN: Continue = resume as planned (the draft stays in the box)\n  const chatCleanSendDirections = () => { if (studioStopCapabilityOn) return; if (resumeCheckPending || pendingResumeDraftRef.current) return; const draft = inputMessage; const text = chatCleanInstructions(draft); if (!text || chatCleanComposer.sendMode !== 'instructions') return; flowBus.instructions = text; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); flowBus.instructions = undefined; if (requestId === 'checking') { const meta = pendingResumeMetaRef.current; if (meta && meta.requestId) pendingResumeDraftRef.current = { requestId: meta.requestId, sessionId: currentSessionId || wsSessionId || meta.sessionId, buildId: buildNarration.buildId ?? null, capturedDraft: draft, instructions: text }; return } if (!requestId) { toast({ title: \"Couldn't send your directions\", description: 'Director did not take the request. Your draft is still in the box.' }); return } markNarrationControl('resume_requested', buildNarration.buildId, requestId); chatCleanNotes.addDirections(text); setInputMessage('') } // CHAT-CLEAN: Send with a draft while held ALWAYS goes as build_control resume {instructions} (Director !564: a plain message after a stop never rebuilds); the bus hands the text to this one request, as the flow hook does\n  const studioTerminalStop = studioStopCapabilityOn && !stopAgentPendingCard && (\n    stopAgentTerminal\n    || chatCleanComposer.terminalStop === true\n",
      "    ...(studioStopCapabilityOn ? { canResume: stopCanResumeVerdict, stopSettledSync: stopSettledSyncMissing, hasSavedDeck: Boolean(terminalStopSavedDeckUrl), agentPendingCard: stopAgentPendingCard, agentStopped: stopAgentTerminal } : {}),\n  }) // CHAT-CLEAN\n  const chatCleanStop = () => { const requestId = sendBuildControl('stop', buildNarration.buildId ?? undefined); if (requestId) markNarrationControl('stop_requested', buildNarration.buildId, requestId); else toast({ title: \"Couldn't stop the build\", description: 'Director did not take the request. Your draft is still in the box.' }) } // CHAT-CLEAN: the composer's Stop (non-destructive, as the ribbon's: built slides are kept)\n  const chatCleanContinue = () => { if (studioStopCapabilityOn && (buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume) return; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); if (requestId) markNarrationControl('resume_requested', buildNarration.buildId, requestId) } // CHAT-CLEAN: Continue = resume as planned (the draft stays in the box)\n  const chatCleanSendDirections = () => { if (studioStopCapabilityOn) return; const text = chatCleanInstructions(inputMessage); if (!text || chatCleanComposer.sendMode !== 'instructions') return; flowBus.instructions = text; const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined); flowBus.instructions = undefined; if (!requestId) { toast({ title: \"Couldn't send your directions\", description: 'Director did not take the request. Your draft is still in the box.' }); return } markNarrationControl('resume_requested', buildNarration.buildId, requestId); chatCleanNotes.addDirections(text); setInputMessage('') } // CHAT-CLEAN: Send with a draft while held ALWAYS goes as build_control resume {instructions} (Director !564: a plain message after a stop never rebuilds); the bus hands the text to this one request, as the flow hook does\n  const studioTerminalStop = studioStopCapabilityOn && !stopAgentPendingCard && (\n    stopAgentTerminal\n    || chatCleanComposer.terminalStop === true\n",
      "page.tsx:051-hunk-12"
    ],
    [
      "                            questionSubmissionScopeRef.current.sessionId === origin.sessionId &&\n                            questionSubmissionScopeRef.current.userId === origin.userId\n                          )\n                          if (!origin.active || origin.sessionId !== (currentSessionId || wsSessionId) || !text.trim()) return\n                          let answersReceiptVerified = false\n                          if (\n                            (() => { try { return process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true' } catch { return false } })() &&\n                            quota.missingReceipt &&\n                            quota.recheckMissingReceipt &&\n                            user &&\n                            !oneLiveTabSuperseded &&\n                            !session.isLoadingSession &&\n                            !awaitingDirectorReply &&\n                            !isExecutingSendRef.current &&\n                            !questionSubmissionPendingRef.current\n                          ) {\n                            const rechecked = await quota.recheckMissingReceipt()\n                            if (!isCurrentSubmission()) return\n                            if (!rechecked.ok) {\n                              if (rechecked.code === 'wallet_capped') {\n                                announceQuotaRefusal('wallet_capped')\n                              } else {\n                                toast({\n                                  title: 'Usage unavailable',\n                                  description: 'We could not read your usage just now.',\n                                  variant: 'destructive',\n                                })\n                                announceQuotaRefusal(rechecked.code ?? 'usage_unavailable')\n                              }\n                              return\n                            }\n                            answersReceiptVerified = true\n                          }\n                          if (!preflightDirectorTurn('answers', answersReceiptVerified ? { receiptVerified: true } : undefined)) return\n                          session.markStudioUserIntent()\n                          questionSubmissionPendingRef.current = true\n                          try {\n",
      "                            questionSubmissionScopeRef.current.sessionId === origin.sessionId &&\n                            questionSubmissionScopeRef.current.userId === origin.userId\n                          )\n                          if (!origin.active || origin.sessionId !== (currentSessionId || wsSessionId) ||\n                              !text.trim() || !preflightDirectorTurn('answers')) return\n                          session.markStudioUserIntent()\n                          questionSubmissionPendingRef.current = true\n                          try {\n",
      "page.tsx:051-hunk-13"
    ],
    [
      "                        suppressEphemeral={effectiveBuildNarrationEnabled}\n                      />\n                      {process.env.NEXT_PUBLIC_STUDIO_SPEED_PERCEIVED === 'true' && speedPerceivedEcho.echo && <StudioSpeedEcho key={speedPerceivedEcho.echo.key} echo={speedPerceivedEcho.echo} studio={studioShell} rootProps={studioShell && process.env.NEXT_PUBLIC_STUDIO_CHAT_POLISH === 'true' ? { 'data-studio-chat-polish': 'message' } : undefined} />}{/* SPEED-PERCEIVED: the echo right after the transcript, where the real bubble appears; off, nothing */}\n                      {STUDIO_AGENT_MODE_ENABLED && agentRun.status !== 'idle' ? <div ref={agentCardsRef} className=\"space-y-4\"><AgentRunCards state={agentRun} {...(resumeCheckPending ? { resumeDisabled: true } : {})} onAnswer={answer => { answerAgentCard(agentRun, answer, sendAgentAnswer, dispatchAgentRun, () => toast(AGENT_WIRE_COPY.answerNotSent)) }} onControl={action => { if (studioStopCapabilityOn && action === 'resume' && (stopAgentTerminal || agentRun.status === 'stopped' || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume))) return; if (action === 'resume' && typeof resumeCheckPending !== 'undefined' && resumeCheckPending) return; const requestId = sendBuildControl(action, buildNarration.buildId ?? undefined); if (requestId === 'checking') return; if (requestId) markNarrationControl(AGENT_WIRE_CONTROL_MARK[action], buildNarration.buildId, requestId); else toast(AGENT_WIRE_COPY.controlNotSent(action)) }} /></div> : null}{/* AGENT-MODE-WIRE (NEXT_PUBLIC_AGENT_MODE and NEXT_PUBLIC_STUDIO_V4_SHELL): the estimate, run and A3 / A4 / A6 cards, in the chat after the messages; a card is answered only by a click, and the answer goes out only on the live socket; off, null */}\n                      {/* NEXT_PUBLIC_STUDIO_JOB_LEDGER (Studio shell): a card per failed or timed-out job of this session; Retry sends job_retry. */}\n                      {STUDIO_JOB_LEDGER_ENABLED && studioShell && (\n                        <StudioJobLedgerCards sessionId={currentSessionId || wsSessionId} sendJobRetry={jobId => sendControlMessage('job_retry', { job_id: jobId })} />\n",
      "                        suppressEphemeral={effectiveBuildNarrationEnabled}\n                      />\n                      {process.env.NEXT_PUBLIC_STUDIO_SPEED_PERCEIVED === 'true' && speedPerceivedEcho.echo && <StudioSpeedEcho key={speedPerceivedEcho.echo.key} echo={speedPerceivedEcho.echo} studio={studioShell} rootProps={studioShell && process.env.NEXT_PUBLIC_STUDIO_CHAT_POLISH === 'true' ? { 'data-studio-chat-polish': 'message' } : undefined} />}{/* SPEED-PERCEIVED: the echo right after the transcript, where the real bubble appears; off, nothing */}\n                      {STUDIO_AGENT_MODE_ENABLED && agentRun.status !== 'idle' ? <div ref={agentCardsRef} className=\"space-y-4\"><AgentRunCards state={agentRun} onAnswer={answer => { answerAgentCard(agentRun, answer, sendAgentAnswer, dispatchAgentRun, () => toast(AGENT_WIRE_COPY.answerNotSent)) }} onControl={action => { if (studioStopCapabilityOn && action === 'resume' && (stopAgentTerminal || agentRun.status === 'stopped' || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume))) return; const requestId = sendBuildControl(action, buildNarration.buildId ?? undefined); if (requestId) markNarrationControl(AGENT_WIRE_CONTROL_MARK[action], buildNarration.buildId, requestId); else toast(AGENT_WIRE_COPY.controlNotSent(action)) }} /></div> : null}{/* AGENT-MODE-WIRE (NEXT_PUBLIC_AGENT_MODE and NEXT_PUBLIC_STUDIO_V4_SHELL): the estimate, run and A3 / A4 / A6 cards, in the chat after the messages; a card is answered only by a click, and the answer goes out only on the live socket; off, null */}\n                      {/* NEXT_PUBLIC_STUDIO_JOB_LEDGER (Studio shell): a card per failed or timed-out job of this session; Retry sends job_retry. */}\n                      {STUDIO_JOB_LEDGER_ENABLED && studioShell && (\n                        <StudioJobLedgerCards sessionId={currentSessionId || wsSessionId} sendJobRetry={jobId => sendControlMessage('job_retry', { job_id: jobId })} />\n",
      "page.tsx:051-hunk-14"
    ],
    [
      "                      onResume: () => {\n                        if (studioStopCapabilityOn && (studioTerminalStop || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume))) return\n                        const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined)\n                        if (requestId && requestId !== 'checking') {\n                          markNarrationControl('resume_requested', buildNarration.buildId, requestId)\n                        }\n                      },\n",
      "                      onResume: () => {\n                        if (studioStopCapabilityOn && (studioTerminalStop || ((buildNarration.phase === 'stopped' || buildNarration.control === 'stopped' || buildNarration.control === 'stop_requested') && !effectiveStopCanResume))) return\n                        const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined)\n                        if (requestId) {\n                          markNarrationControl('resume_requested', buildNarration.buildId, requestId)\n                        }\n                      },\n",
      "page.tsx:051-hunk-15"
    ]
  ],
  "components/builder/agent-mode/agent-card-parts.tsx": [
    [
      "export function AgentControlButton({ control, primary = false, disabled = false, onClick, children }: { control: \"pause\" | \"resume\" | \"stop\"; primary?: boolean; disabled?: boolean; onClick?: () => void; children: React.ReactNode }) {\n  return (\n    <Button\n      size=\"sm\"\n      type=\"button\"\n      data-studio-director-option=\"action\"\n      data-agent-control={control}\n      data-primary={primary ? \"true\" : undefined}\n      variant={primary ? \"default\" : \"outline\"}\n      {...(disabled ? { disabled: true } : {})}\n      onClick={onClick}\n",
      "export function AgentControlButton({ control, primary = false, onClick, children }: { control: \"pause\" | \"resume\" | \"stop\"; primary?: boolean; onClick?: () => void; children: React.ReactNode }) {\n  return (\n    <Button\n      size=\"sm\"\n      type=\"button\"\n      data-studio-director-option=\"action\"\n      data-agent-control={control}\n      data-primary={primary ? \"true\" : undefined}\n      variant={primary ? \"default\" : \"outline\"}\n      onClick={onClick}\n",
      "agent-card-parts.tsx:051-hunk-1"
    ]
  ],
  "components/builder/agent-mode/agent-run-card.tsx": [
    [
      "export function AgentRunCard({ state, onControl, resumeDisabled }: { state: AgentRunState; onControl?: (action: AgentControl) => void; resumeDisabled?: boolean }) {\n",
      "export function AgentRunCard({ state, onControl }: { state: AgentRunState; onControl?: (action: AgentControl) => void }) {\n",
      "agent-run-card.tsx:051-hunk-1"
    ],
    [
      "          {state.status === \"running\" ? <AgentControlButton control=\"pause\" onClick={() => onControl?.(\"pause\")}>{AGENT_COPY.pause}</AgentControlButton> : <AgentControlButton control=\"resume\" primary {...(resumeDisabled ? { disabled: true } : {})} onClick={() => onControl?.(\"resume\")}>{AGENT_COPY.resume}</AgentControlButton>}\n",
      "          {state.status === \"running\" ? <AgentControlButton control=\"pause\" onClick={() => onControl?.(\"pause\")}>{AGENT_COPY.pause}</AgentControlButton> : <AgentControlButton control=\"resume\" primary onClick={() => onControl?.(\"resume\")}>{AGENT_COPY.resume}</AgentControlButton>}\n",
      "agent-run-card.tsx:051-hunk-2"
    ]
  ],
  "components/builder/agent-mode/agent-run-cards.tsx": [
    [
      "export function AgentRunCards({ state, onAnswer, onControl, resumeDisabled }: { state: AgentRunState; onAnswer?: (answer: AgentAnswer) => void; onControl?: (action: AgentControl) => void; resumeDisabled?: boolean }) { // AGENT-MODE-WIRE\n  if (!STUDIO_AGENT_MODE_ENABLED || state.status === \"idle\") return null\n  if (studioChatV2On() && resumeDisabled) return <ChatV2AgentRunCards state={state} onAnswer={onAnswer} onControl={onControl} resumeDisabled />\n  if (studioChatV2On()) return <ChatV2AgentRunCards state={state} onAnswer={onAnswer} onControl={onControl} /> // CHAT-V2-MID-B: with the switch on, the same state and callbacks in the v2 cards (U13, R1, R2); still no data-director-action-id (R10)\n  return (\n    <>\n      <AgentEstimateCard state={state} onAnswer={onAnswer} />{/* AGENT-MODE-WIRE */}\n      <AgentRunCard state={state} onControl={onControl} {...(resumeDisabled ? { resumeDisabled } : {})} />\n",
      "export function AgentRunCards({ state, onAnswer, onControl }: { state: AgentRunState; onAnswer?: (answer: AgentAnswer) => void; onControl?: (action: AgentControl) => void }) { // AGENT-MODE-WIRE\n  if (!STUDIO_AGENT_MODE_ENABLED || state.status === \"idle\") return null\n  if (studioChatV2On()) return <ChatV2AgentRunCards state={state} onAnswer={onAnswer} onControl={onControl} /> // CHAT-V2-MID-B: with the switch on, the same state and callbacks in the v2 cards (U13, R1, R2); still no data-director-action-id (R10)\n  return (\n    <>\n      <AgentEstimateCard state={state} onAnswer={onAnswer} />{/* AGENT-MODE-WIRE */}\n      <AgentRunCard state={state} onControl={onControl} />\n",
      "agent-run-cards.tsx:051-hunk-1"
    ]
  ],
  "components/builder/chat-v2/studio-chat-v2-agent-cards.tsx": [
    [
      "export function ChatV2AgentRunCards({ state, onAnswer, onControl, resumeDisabled }: { state: AgentRunState; onAnswer?: (answer: AgentAnswer) => void; onControl?: (action: AgentControl) => void; resumeDisabled?: boolean }) {\n",
      "export function ChatV2AgentRunCards({ state, onAnswer, onControl }: { state: AgentRunState; onAnswer?: (answer: AgentAnswer) => void; onControl?: (action: AgentControl) => void }) {\n",
      "studio-chat-v2-agent-cards.tsx:051-hunk-1"
    ],
    [
      "        : { key: \"resume\", label: AGENT_COPY.resume, main: true, icon: <Play {...CV2_SMALL_ICON} />, disabled: resumeDisabled ? true : undefined, attrs: { \"data-agent-control\": \"resume\" }, onSelect: () => onControl?.(\"resume\") },\n",
      "        : { key: \"resume\", label: AGENT_COPY.resume, main: true, icon: <Play {...CV2_SMALL_ICON} />, attrs: { \"data-agent-control\": \"resume\" }, onSelect: () => onControl?.(\"resume\") },\n",
      "studio-chat-v2-agent-cards.tsx:051-hunk-2"
    ]
  ],
  "hooks/use-deckster-websocket-v2.ts": [
    [
      "  onBuildEvent?: (payload: BuildEventSocketMessage['payload']) => void;\n  // sync_response.build_state (mid-flight/paused build re-hydration).\n  onBuildStateSync?: (buildState: unknown) => void;\n  /** Piece 051 (CA2-2563 §B.2): notifies whether strict Resume quota/auth_refreshed check is currently in flight. */\n  onBuildControlResumeCheckingChange?: (\n    checking: boolean,\n    pending?: { requestId: string; sessionId: string; buildId: string | null } | null,\n  ) => void;\n  /** Piece 051 (CA2-2529 §A.2): called once strict Resume finishes auth_refreshed and actually dispatches. */\n  onBuildControlResumeDispatched?: (buildId: string | null, requestId: string) => void;\n  /** Piece 051 (CA2-2529 §A.2): called when strict Resume is refused before dispatch. */\n  onBuildControlResumeRefused?: (code: string) => void;\n  onSessionStateChange?: (state: {\n    presentationUrl?: string;\n    presentationId?: string;\n",
      "  onBuildEvent?: (payload: BuildEventSocketMessage['payload']) => void;\n  // sync_response.build_state (mid-flight/paused build re-hydration).\n  onBuildStateSync?: (buildState: unknown) => void;\n  onSessionStateChange?: (state: {\n    presentationUrl?: string;\n    presentationId?: string;\n",
      "use-deckster-websocket-v2.ts:051-hunk-1"
    ],
    [
      "  };\n}\n\n/** Piece 051 (CA2-2563 §B.2): distinct return marker from sendBuildControl while strict Resume check is in flight. */\nexport const BUILD_CONTROL_CHECKING = 'checking' as const;\n\nfunction isStudioBuildQuotaStrictClientOn(): boolean {\n  try {\n    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\nconst WIDE_TOKEN_USAGE_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/;\n\nfunction isStudioServerTurnReceiptsClientOn(): boolean {\n  try {\n    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true';\n  } catch {\n    return false;\n  }\n}\n\nfunction trackedTurnReceiptMessageId(\n  messageId: unknown,\n  payload: { turn?: { total_tokens?: unknown } | null } | null | undefined,\n): string | null {\n  if (typeof messageId !== 'string' || !WIDE_TOKEN_USAGE_MESSAGE_ID_RE.test(messageId)) return null;\n  const turnTokens = payload?.turn?.total_tokens;\n  if (typeof turnTokens !== 'number' || !Number.isFinite(turnTokens) || turnTokens <= 0) return null;\n  return messageId;\n}\n\nconst FRESH_RESUME_BQ_MAX_AGE_SECONDS = 120;\nconst FRESH_RESUME_BQ_MAX_FUTURE_SKEW_SECONDS = 60;\n\nfunction decodeBase64UrlJsonSegment(segment: string): Record<string, unknown> | null {\n  try {\n    if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;\n    const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');\n    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');\n    let jsonStr: string | null = null;\n    if (typeof atob === 'function') {\n      const binary = atob(padded);\n      if (typeof TextDecoder === 'function') {\n        const bytes = new Uint8Array(binary.length);\n        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);\n        jsonStr = new TextDecoder().decode(bytes);\n      } else {\n        jsonStr = binary;\n      }\n    } else if (typeof Buffer !== 'undefined') {\n      jsonStr = Buffer.from(padded, 'base64').toString('utf8');\n    }\n    if (!jsonStr) return null;\n    const parsed = JSON.parse(jsonStr);\n    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)\n      ? (parsed as Record<string, unknown>)\n      : null;\n  } catch {\n    return null;\n  }\n}\n\nfunction validateFreshResumeBqToken(\n  tokenData: unknown,\n  expectedSessionId: string,\n  expectedUserId: string,\n  nowSeconds: number = Math.floor(Date.now() / 1000),\n): { ok: true; token: string } | { ok: false; code: string } {\n  if (!tokenData || typeof tokenData !== 'object' || Array.isArray(tokenData)) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  const body = tokenData as Record<string, unknown>;\n  if (body.auth_enabled === false || typeof body.auth_token !== 'string' || !body.auth_token) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  if (body.bq_claim !== true) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  const parts = body.auth_token.split('.');\n  if (parts.length !== 2 || !parts[0] || !parts[1]) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  const claims = decodeBase64UrlJsonSegment(parts[0]);\n  if (!claims) return { ok: false, code: 'usage_unavailable' };\n  if (claims.sid !== expectedSessionId || claims.sub !== expectedUserId) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  const exp = claims.exp;\n  const iat = claims.iat;\n  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= nowSeconds) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  if (\n    typeof iat !== 'number' ||\n    !Number.isFinite(iat) ||\n    nowSeconds - iat > FRESH_RESUME_BQ_MAX_AGE_SECONDS ||\n    iat > nowSeconds + FRESH_RESUME_BQ_MAX_FUTURE_SKEW_SECONDS\n  ) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  const bq = claims.bq as Record<string, unknown> | null | undefined;\n  if (!bq || typeof bq !== 'object' || Array.isArray(bq) || bq.v !== 1 || !('ok' in bq)) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  if (bq.ok === false) {\n    return { ok: false, code: bq.r === 'plan_required' ? 'PLAN_REQUIRED' : 'QUOTA_EXCEEDED' };\n  }\n  if (bq.ok !== true) {\n    return { ok: false, code: 'usage_unavailable' };\n  }\n  return { ok: true, token: body.auth_token };\n}\n\n// Resolve only at the transport/action boundary; absence never chooses a host.\nconst getDirectorWsUrl = () => requireServiceUrl('Director', [\n  { name: 'NEXT_PUBLIC_WS_URL', value: process.env.NEXT_PUBLIC_WS_URL },\n",
      "  };\n}\n\n// Resolve only at the transport/action boundary; absence never chooses a host.\nconst getDirectorWsUrl = () => requireServiceUrl('Director', [\n  { name: 'NEXT_PUBLIC_WS_URL', value: process.env.NEXT_PUBLIC_WS_URL },\n",
      "use-deckster-websocket-v2.ts:051-hunk-2"
    ],
    [
      "  const bqClaimActiveRef = useRef(false); // WS-BQ-CLAIM\n  const forceAuthRefreshRef = useRef<(() => void) | null>(null); // WS-BQ-CLAIM\n  const forcedAuthRefreshInFlightRef = useRef(false); // WS-BQ-CLAIM\n  const lastTokenUsageMessageIdRef = useRef<string | null>(null);\n  const authRefreshAckWaitersRef = useRef<Set<{\n    socket: WebSocket;\n    sessionId: string;\n    generation: number;\n    refreshId: string;\n    resolve: (result: { ok: boolean; code?: string }) => void;\n  }>>(new Set());\n  const resumeAuthRefreshNonceRef = useRef(0);\n  const resumeAuthRefreshInFlightNonceRef = useRef<number | null>(null);\n  const resumePrecheckAbortRef = useRef<(() => void) | null>(null);\n  const resumeCheckingStateRef = useRef(false);\n  const setResumeChecking = useCallback((\n    checking: boolean,\n    pending?: { requestId: string; sessionId: string; buildId: string | null } | null,\n  ) => {\n    if (resumeCheckingStateRef.current === checking) return;\n    resumeCheckingStateRef.current = checking;\n    if (isStudioBuildQuotaStrictClientOn() || isStudioServerTurnReceiptsClientOn()) {\n      transportCallbacksRef.current.onBuildControlResumeCheckingChange?.(checking, checking ? (pending ?? null) : null);\n    }\n  }, []);\n  const settleAuthRefreshAckWaiters = useCallback((\n    matcher: (w: { socket: WebSocket; sessionId: string; generation: number; refreshId: string }) => boolean,\n    result: { ok: boolean; code?: string },\n  ) => {\n    for (const waiter of Array.from(authRefreshAckWaitersRef.current)) {\n      if (matcher(waiter)) {\n        authRefreshAckWaitersRef.current.delete(waiter);\n        waiter.resolve(result);\n      }\n    }\n  }, []);\n  const pongDeadlineTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);\n  const awaitingPongRef = useRef(false);\n  const lastCloseDiagnosticAtRef = useRef(0);\n",
      "  const bqClaimActiveRef = useRef(false); // WS-BQ-CLAIM\n  const forceAuthRefreshRef = useRef<(() => void) | null>(null); // WS-BQ-CLAIM\n  const forcedAuthRefreshInFlightRef = useRef(false); // WS-BQ-CLAIM\n  const pongDeadlineTimeoutRef = useRef<NodeJS.Timeout | undefined>(undefined);\n  const awaitingPongRef = useRef(false);\n  const lastCloseDiagnosticAtRef = useRef(0);\n",
      "use-deckster-websocket-v2.ts:051-hunk-3"
    ],
    [
      "    // Retire any pending token continuation and loaded socket before cleanup.\n    // A separate action refusal cannot let an older transport publish later.\n    connectionAttemptGenerationRef.current += 1;\n    resumeAuthRefreshNonceRef.current += 1;\n    resumeAuthRefreshInFlightNonceRef.current = null;\n    setResumeChecking(false);\n    settleAuthRefreshAckWaiters(() => true, { ok: false, code: 'socket_closed' });\n    const retiredSocket = wsRef.current;\n    wsRef.current = null;\n    socketSessionRef.current = null;\n",
      "    // Retire any pending token continuation and loaded socket before cleanup.\n    // A separate action refusal cannot let an older transport publish later.\n    connectionAttemptGenerationRef.current += 1;\n    const retiredSocket = wsRef.current;\n    wsRef.current = null;\n    socketSessionRef.current = null;\n",
      "use-deckster-websocket-v2.ts:051-hunk-4"
    ],
    [
      "              const acknowledged = rawMessage.type === 'auth_refreshed';\n              if (acknowledged && (!Number.isInteger(payload.expires_at) || payload.expires_at <= 0)) return;\n              if (!acknowledged && (typeof payload.code !== 'string' || !payload.code || typeof payload.message !== 'string' || !payload.message)) return;\n              const frameRefreshId = typeof payload.refresh_id === 'string' && payload.refresh_id ? payload.refresh_id : null;\n              if (acknowledged && isCurrentSocket()) {\n                if (frameRefreshId) {\n                  settleAuthRefreshAckWaiters(\n                    w => w.socket === ws && w.sessionId === socketSessionId && w.generation === attemptGeneration && w.refreshId === frameRefreshId,\n                    { ok: true },\n                  );\n                }\n              } else if (rawMessage.type === 'auth_refresh_failed') {\n                if (frameRefreshId) {\n                  settleAuthRefreshAckWaiters(\n                    w => w.socket === ws && w.sessionId === socketSessionId && w.generation === attemptGeneration && w.refreshId === frameRefreshId,\n                    { ok: false, code: payload.code },\n                  );\n                }\n              } else if (rawMessage.type === 'auth_expired') {\n                settleAuthRefreshAckWaiters(\n                  w => w.socket === ws && w.sessionId === socketSessionId && w.generation === attemptGeneration,\n                  { ok: false, code: payload.code },\n                );\n              }\n              let notice: DirectorTransportNotice = {\n                type: rawMessage.type,\n                sessionId: socketSessionId,\n",
      "              const acknowledged = rawMessage.type === 'auth_refreshed';\n              if (acknowledged && (!Number.isInteger(payload.expires_at) || payload.expires_at <= 0)) return;\n              if (!acknowledged && (typeof payload.code !== 'string' || !payload.code || typeof payload.message !== 'string' || !payload.message)) return;\n              let notice: DirectorTransportNotice = {\n                type: rawMessage.type,\n                sessionId: socketSessionId,\n",
      "use-deckster-websocket-v2.ts:051-hunk-5"
    ],
    [
      "                case 'token_usage':\n                  newState.tokenUsage = message.payload;\n                  newState.tokenUsageMessageId = message.message_id;\n                  if (isStudioServerTurnReceiptsClientOn()) {\n                    const trackedId = trackedTurnReceiptMessageId(message.message_id, message.payload);\n                    if (trackedId) {\n                      lastTokenUsageMessageIdRef.current = trackedId;\n                    }\n                  }\n                  debugLog('🧮 token_usage received:', {\n                    action: message.payload.action_type,\n                    turnTotal: message.payload.turn?.total_tokens,\n",
      "                case 'token_usage':\n                  newState.tokenUsage = message.payload;\n                  newState.tokenUsageMessageId = message.message_id;\n                  debugLog('🧮 token_usage received:', {\n                    action: message.payload.action_type,\n                    turnTotal: message.payload.turn?.total_tokens,\n",
      "use-deckster-websocket-v2.ts:051-hunk-6"
    ],
    [
      "\n        ws.onclose = (event) => {\n          openOwnerProofFrame = undefined; // D16-OWNER-PROOF\n          if (wsRef.current === ws) {\n            resumePrecheckAbortRef.current?.();\n            resumePrecheckAbortRef.current = null;\n            resumeAuthRefreshInFlightNonceRef.current = null;\n            setResumeChecking(false, null);\n          }\n          settleAuthRefreshAckWaiters(w => w.socket === ws, { ok: false, code: 'socket_closed' });\n          if (!isCurrentSocket()) {\n            debugLog('⏭️ Ignoring close from stale WebSocket', {\n              code: event.code,\n",
      "\n        ws.onclose = (event) => {\n          openOwnerProofFrame = undefined; // D16-OWNER-PROOF\n          if (!isCurrentSocket()) {\n            debugLog('⏭️ Ignoring close from stale WebSocket', {\n              code: event.code,\n",
      "use-deckster-websocket-v2.ts:051-hunk-7"
    ],
    [
      "          socketSessionRef.current = null;\n          wsRef.current = null;\n          buildControlTokenRef.current = null;\n          resumeAuthRefreshInFlightNonceRef.current = null;\n          setResumeChecking(false);\n          clearAuthRefreshTimer();\n          // NEXT_PUBLIC_STUDIO_ONE_LIVE_TAB (default off): Director keeps one live socket per session and closed this one\n          // (4000 \"New connection opened\") because the session was opened in another tab. Reconnecting would only evict that\n",
      "          socketSessionRef.current = null;\n          wsRef.current = null;\n          buildControlTokenRef.current = null;\n          clearAuthRefreshTimer();\n          // NEXT_PUBLIC_STUDIO_ONE_LIVE_TAB (default off): Director keeps one live socket per session and closed this one\n          // (4000 \"New connection opened\") because the session was opened in another tab. Reconnecting would only evict that\n",
      "use-deckster-websocket-v2.ts:051-hunk-8"
    ],
    [
      "      // Detach before closing so a delayed close from the pre-offline socket\n      // cannot schedule a second reconnect alongside the immediate one.\n      wsRef.current = null;\n      resumeAuthRefreshNonceRef.current += 1;\n      resumeAuthRefreshInFlightNonceRef.current = null;\n      setResumeChecking(false);\n      settleAuthRefreshAckWaiters(() => true, { ok: false, code: 'socket_closed' });\n      if (socket) {\n        try {\n          socket.close(4001, 'Browser online reconnect');\n",
      "      // Detach before closing so a delayed close from the pre-offline socket\n      // cannot schedule a second reconnect alongside the immediate one.\n      wsRef.current = null;\n      if (socket) {\n        try {\n          socket.close(4001, 'Browser online reconnect');\n",
      "use-deckster-websocket-v2.ts:051-hunk-9"
    ],
    [
      "    // Detach before close so late events from the old socket are ignored and\n    // cannot schedule a second reconnect for the newly adopted session.\n    wsRef.current = null;\n    resumeAuthRefreshNonceRef.current += 1;\n    resumeAuthRefreshInFlightNonceRef.current = null;\n    setResumeChecking(false);\n    settleAuthRefreshAckWaiters(() => true, { ok: false, code: 'socket_closed' });\n    if (previousSocket) previousSocket.close();\n    isConnectingRef.current = false;\n    setState(prev => ({\n",
      "    // Detach before close so late events from the old socket are ignored and\n    // cannot schedule a second reconnect for the newly adopted session.\n    wsRef.current = null;\n    if (previousSocket) previousSocket.close();\n    isConnectingRef.current = false;\n    setState(prev => ({\n",
      "use-deckster-websocket-v2.ts:051-hunk-10"
    ],
    [
      "    const socket = wsRef.current;\n    // Detach before close so a manual shutdown can never schedule recovery.\n    wsRef.current = null;\n    resumeAuthRefreshNonceRef.current += 1;\n    resumeAuthRefreshInFlightNonceRef.current = null;\n    setResumeChecking(false);\n    settleAuthRefreshAckWaiters(() => true, { ok: false, code: 'socket_closed' });\n    if (socket) {\n      socket.close();\n    }\n",
      "    const socket = wsRef.current;\n    // Detach before close so a manual shutdown can never schedule recovery.\n    wsRef.current = null;\n    if (socket) {\n      socket.close();\n    }\n",
      "use-deckster-websocket-v2.ts:051-hunk-11"
    ],
    [
      "    timeoutMs: number = SEND_RECONNECT_TIMEOUT_MS,\n    isCurrentRequest?: () => boolean,\n  ): Promise<boolean> => {\n    const precheckedStrict051 = (typeof isStudioBuildQuotaStrictClientOn === 'function' && isStudioBuildQuotaStrictClientOn()) || (typeof isStudioServerTurnReceiptsClientOn === 'function' && isStudioServerTurnReceiptsClientOn());\n    if (precheckedStrict051) {\n      const receiptOpts = isStudioServerTurnReceiptsClientOn()\n        ? { receiptMessageId: lastTokenUsageMessageIdRef.current }\n        : undefined;\n      if (!(await walletPrecheckAllows(fetch, receiptOpts))) return false;\n    }\n    if (!precheckedStrict051) {\n      if (isStudioQuotaScreensOn() && !(await walletPrecheckAllows())) return false; // BILLING-F5-USAGE: F4 pre-build check (404 = allowed)\n    }\n    const origin = { ...turnSubmissionLifecycleRef.current };\n    const isCurrentTurn = () => (\n      turnSubmissionLifecycleRef.current.active &&\n",
      "    timeoutMs: number = SEND_RECONNECT_TIMEOUT_MS,\n    isCurrentRequest?: () => boolean,\n  ): Promise<boolean> => {\n    if (isStudioQuotaScreensOn() && !(await walletPrecheckAllows())) return false; // BILLING-F5-USAGE: F4 pre-build check (404 = allowed)\n    const origin = { ...turnSubmissionLifecycleRef.current };\n    const isCurrentTurn = () => (\n      turnSubmissionLifecycleRef.current.active &&\n",
      "use-deckster-websocket-v2.ts:051-hunk-12"
    ],
    [
      "    );\n    if (!origin.active || !origin.userId || !isCurrentTurn()) return false;\n    if (STUDIO_KNOWLEDGE_SEARCH_ON) options = await (await import('@/lib/knowledge-local')).withKnowledgeLocalDocs(text, options, origin.sessionId); // KNOWLEDGE-SEARCH: a typed message first reads the browser's folder (never longer than 4.5 s, any failure = as today). Off: nothing.\n    const sendTurnWithStrictBqRefresh = async (socket: WebSocket) => {\n      const isCurrentSocket = () => isCurrentTurn() && wsRef.current === socket &&\n        socket.readyState === WebSocket.OPEN && socketSessionRef.current === origin.sessionId;\n      const abort = new AbortController();\n      const timeout = setTimeout(() => abort.abort(), RESEARCHER_PROOF_TIMEOUT_MS);\n      try {\n        const response = await fetch(\n          `/api/director/ws-token?session_id=${encodeURIComponent(origin.sessionId)}`,\n          { cache: 'no-store', signal: abort.signal },\n        );\n        if (!response.ok || !isCurrentSocket()) {\n          if (isCurrentSocket()) announceQuotaRefusal('usage_unavailable');\n          return false;\n        }\n        const tokenData = await response.json();\n        if (!isCurrentSocket()) return false;\n        if (tokenData?.auth_enabled !== false) {\n          if (typeof tokenData?.auth_token !== 'string' || !tokenData.auth_token) {\n            announceQuotaRefusal('usage_unavailable');\n            return false;\n          }\n          const proofExtra = STUDIO_RESEARCHER_OWNER_PROOF ? researcherProofField(tokenData) : {};\n          socket.send(JSON.stringify({\n            type: 'auth_refresh',\n            payload: { token: tokenData.auth_token, ...proofExtra },\n          }));\n        }\n      } catch {\n        if (isCurrentSocket()) announceQuotaRefusal('usage_unavailable');\n        return false;\n      } finally {\n        clearTimeout(timeout);\n      }\n      return isCurrentSocket() && sendMessage(text, storeName, fileCount, options);\n    };\n    const sendTurnWithOwnerProof = async (socket: WebSocket) => { // D16-OWNER-PROOF\n      const isCurrentSocket = () => isCurrentTurn() && wsRef.current === socket && // D16-OWNER-PROOF\n        socket.readyState === WebSocket.OPEN && socketSessionRef.current === origin.sessionId; // D16-OWNER-PROOF\n",
      "    );\n    if (!origin.active || !origin.userId || !isCurrentTurn()) return false;\n    if (STUDIO_KNOWLEDGE_SEARCH_ON) options = await (await import('@/lib/knowledge-local')).withKnowledgeLocalDocs(text, options, origin.sessionId); // KNOWLEDGE-SEARCH: a typed message first reads the browser's folder (never longer than 4.5 s, any failure = as today). Off: nothing.\n    const sendTurnWithOwnerProof = async (socket: WebSocket) => { // D16-OWNER-PROOF\n      const isCurrentSocket = () => isCurrentTurn() && wsRef.current === socket && // D16-OWNER-PROOF\n        socket.readyState === WebSocket.OPEN && socketSessionRef.current === origin.sessionId; // D16-OWNER-PROOF\n",
      "use-deckster-websocket-v2.ts:051-hunk-13"
    ],
    [
      "    }; // D16-OWNER-PROOF\n    if (wsRef.current?.readyState === WebSocket.OPEN) {\n      if (socketSessionRef.current !== origin.sessionId) return false;\n      if (typeof isStudioBuildQuotaStrictClientOn === 'function' && isStudioBuildQuotaStrictClientOn()) return sendTurnWithStrictBqRefresh(wsRef.current);\n      if (STUDIO_RESEARCHER_OWNER_PROOF) return sendTurnWithOwnerProof(wsRef.current); // D16-OWNER-PROOF\n      return sendMessage(text, storeName, fileCount, options);\n    }\n",
      "    }; // D16-OWNER-PROOF\n    if (wsRef.current?.readyState === WebSocket.OPEN) {\n      if (socketSessionRef.current !== origin.sessionId) return false;\n      if (STUDIO_RESEARCHER_OWNER_PROOF) return sendTurnWithOwnerProof(wsRef.current); // D16-OWNER-PROOF\n      return sendMessage(text, storeName, fileCount, options);\n    }\n",
      "use-deckster-websocket-v2.ts:051-hunk-14"
    ],
    [
      "        await new Promise(resolve => setTimeout(resolve, 250));\n        if (!isCurrentTurn() || wsRef.current !== readySocket ||\n          readySocket.readyState !== WebSocket.OPEN || socketSessionRef.current !== origin.sessionId) return false;\n        if (typeof isStudioBuildQuotaStrictClientOn === 'function' && isStudioBuildQuotaStrictClientOn()) return sendTurnWithStrictBqRefresh(readySocket);\n        if (STUDIO_RESEARCHER_OWNER_PROOF) return sendTurnWithOwnerProof(readySocket); // D16-OWNER-PROOF\n        return sendMessage(text, storeName, fileCount, options);\n      }\n",
      "        await new Promise(resolve => setTimeout(resolve, 250));\n        if (!isCurrentTurn() || wsRef.current !== readySocket ||\n          readySocket.readyState !== WebSocket.OPEN || socketSessionRef.current !== origin.sessionId) return false;\n        if (STUDIO_RESEARCHER_OWNER_PROOF) return sendTurnWithOwnerProof(readySocket); // D16-OWNER-PROOF\n        return sendMessage(text, storeName, fileCount, options);\n      }\n",
      "use-deckster-websocket-v2.ts:051-hunk-15"
    ],
    [
      "      return false;\n    }\n\n    if (type === 'job_retry' && isStudioBuildQuotaStrictClientOn()) {\n      const socket = wsRef.current;\n      const retrySessionId = sessionIdRef.current;\n      const retryUserId = userIdRef.current;\n      const retryGen = connectionAttemptGenerationRef.current;\n      const isSameOpenSocket = () => Boolean(\n        socket && wsRef.current === socket && socket.readyState === WebSocket.OPEN &&\n        sessionIdRef.current === retrySessionId && userIdRef.current === retryUserId &&\n        connectionAttemptGenerationRef.current === retryGen,\n      );\n      void (async () => {\n        try {\n          const receiptOpts = isStudioServerTurnReceiptsClientOn()\n            ? { receiptMessageId: lastTokenUsageMessageIdRef.current }\n            : undefined;\n          if (!(await walletPrecheckAllows(fetch, receiptOpts))) return;\n          if (!isSameOpenSocket()) return;\n          const resp = await fetch(\n            `/api/director/ws-token?session_id=${encodeURIComponent(retrySessionId)}`,\n            { cache: 'no-store' },\n          );\n          if (!resp.ok || !isSameOpenSocket()) return;\n          const tokenData = await resp.json();\n          if (!isSameOpenSocket()) return;\n          if (tokenData?.auth_enabled !== false) {\n            if (typeof tokenData?.auth_token !== 'string' || !tokenData.auth_token) return;\n            socket.send(JSON.stringify({ type: 'auth_refresh', payload: { token: tokenData.auth_token } }));\n          }\n          if (!isSameOpenSocket()) return;\n          const message = (data ? { type, data } : { type }) as ControlMessage;\n          debugLog('📤 Sending control message:', type);\n          socket.send(JSON.stringify(message));\n        } catch (error) {\n          console.error('Failed to refresh quota before job_retry:', error);\n        }\n      })();\n      return true;\n    }\n\n    try {\n      const message = (data ? { type, data } : { type }) as ControlMessage;\n      debugLog('📤 Sending control message:', type);\n",
      "      return false;\n    }\n\n    try {\n      const message = (data ? { type, data } : { type }) as ControlMessage;\n      debugLog('📤 Sending control message:', type);\n",
      "use-deckster-websocket-v2.ts:051-hunk-16"
    ],
    [
      "      ...(requestControlToken ? { control_token: requestControlToken } : {}),\n    };\n    if (!data.session_id || !data.user_id) return null;\n    if (action === 'stop' || action === 'pause') {\n      if (typeof resumePrecheckAbortRef !== 'undefined' && resumePrecheckAbortRef.current) {\n        resumePrecheckAbortRef.current();\n        resumePrecheckAbortRef.current = null;\n      }\n      if (typeof resumeAuthRefreshNonceRef !== 'undefined') {\n        resumeAuthRefreshNonceRef.current += 1;\n      }\n      if (typeof resumeAuthRefreshInFlightNonceRef !== 'undefined') {\n        resumeAuthRefreshInFlightNonceRef.current = null;\n      }\n      if (typeof setResumeChecking === 'function') {\n        setResumeChecking(false, null);\n      }\n      if (typeof settleAuthRefreshAckWaiters === 'function') {\n        settleAuthRefreshAckWaiters(() => true, { ok: false, code: 'cancelled_by_control' });\n      }\n    }\n    const sendWsFallback = (): boolean => {\n      if (!requestSocket || !isCurrentBuildControlTransportSnapshot(transportSnapshot, {\n        sessionId: sessionIdRef.current,\n",
      "      ...(requestControlToken ? { control_token: requestControlToken } : {}),\n    };\n    if (!data.session_id || !data.user_id) return null;\n    const sendWsFallback = (): boolean => {\n      if (!requestSocket || !isCurrentBuildControlTransportSnapshot(transportSnapshot, {\n        sessionId: sessionIdRef.current,\n",
      "use-deckster-websocket-v2.ts:051-hunk-17"
    ],
    [
      "      return null;\n    }\n    const endpoint = buildControlEndpointFromWsUrl(configuredWsUrl)\n    const dispatchBuildControlNow = (): boolean => {\n      if (endpoint && typeof fetch === 'function') {\n        debugLog('📤 Sending build_control via HTTP:', {\n          session_id: data.session_id,\n          user_id: data.user_id,\n          action,\n          build_id: buildId,\n          request_id: requestId,\n          has_control_token: Boolean(requestControlToken),\n        });\n        const controller = typeof AbortController === 'function' ? new AbortController() : null\n        let fallbackAttempted = false\n        const sendWsFallbackOnce = () => {\n          if (fallbackAttempted) return false\n          fallbackAttempted = true\n          return sendWsFallback()\n        }\n        const timeoutId = setTimeout(() => {\n          debugLog('build_control HTTP timed out; falling back to WebSocket', { request_id: requestId })\n          controller?.abort()\n          sendWsFallbackOnce()\n        }, BUILD_CONTROL_HTTP_TIMEOUT_MS)\n        try {\n          fetch(endpoint, {\n            method: 'POST',\n            headers: { 'Content-Type': 'application/json' },\n            body: JSON.stringify(data),\n            ...(controller ? { signal: controller.signal } : {}),\n          })\n            .then((response) => {\n              if (!response.ok) throw new Error(`HTTP ${response.status}`)\n              clearTimeout(timeoutId)\n            })\n            .catch((error) => {\n              clearTimeout(timeoutId)\n              debugLog('build_control HTTP failed; falling back to WebSocket', error)\n              sendWsFallbackOnce()\n            })\n        } catch (error) {\n          clearTimeout(timeoutId)\n          debugLog('build_control HTTP threw; falling back to WebSocket', error)\n          sendWsFallbackOnce()\n        }\n        return true\n      }\n      try {\n        return sendWsFallback()\n      } catch (error) {\n        console.error('Failed to send build_control:', error);\n        return false;\n      }\n    }\n    const strictResumeRefreshOn =\n      action === 'resume' &&\n      ((typeof isStudioBuildQuotaStrictClientOn === 'function' && isStudioBuildQuotaStrictClientOn()) ||\n        (typeof isStudioServerTurnReceiptsClientOn === 'function' && isStudioServerTurnReceiptsClientOn()));\n    if (strictResumeRefreshOn) {\n      const notifyRefused = (code: string) => {\n        announceQuotaRefusal(code);\n        transportCallbacksRef.current.onBuildControlResumeRefused?.(code);\n      };\n      if (\n        !requestSocket ||\n        wsRef.current !== requestSocket ||\n        requestSocket.readyState !== WebSocket.OPEN ||\n        socketSessionRef.current !== requestSessionId ||\n        typeof fetch !== 'function'\n      ) {\n        notifyRefused('usage_unavailable');\n        return null;\n      }\n      if (resumeAuthRefreshInFlightNonceRef.current !== null) {\n        return BUILD_CONTROL_CHECKING;\n      }\n      const requestGen = connectionAttemptGenerationRef.current;\n      const myNonce = ++resumeAuthRefreshNonceRef.current;\n      resumeAuthRefreshInFlightNonceRef.current = myNonce;\n      setResumeChecking(true, { requestId, sessionId: requestSessionId, buildId: buildId ?? null });\n      const isSameLiveResumeSocket = () => Boolean(\n        requestSocket &&\n        wsRef.current === requestSocket &&\n        requestSocket.readyState === WebSocket.OPEN &&\n        socketSessionRef.current === requestSessionId &&\n        sessionIdRef.current === requestSessionId &&\n        userIdRef.current === requestUserId &&\n        connectionAttemptGenerationRef.current === requestGen &&\n        resumeAuthRefreshNonceRef.current === myNonce &&\n        isCurrentBuildControlTransportSnapshot(transportSnapshot, {\n          sessionId: sessionIdRef.current,\n          userId: userIdRef.current,\n          controlToken: buildControlTokenRef.current,\n          socket: wsRef.current,\n        }),\n      );\n      void (async () => {\n        const abort = typeof AbortController === 'function' ? new AbortController() : null;\n        let precheckListenerCleanup: (() => void) | null = null;\n        let fetchTimedOut = false;\n        let fetchTimeoutCleared = false;\n        const clearFetchTimeout = () => {\n          if (fetchTimeoutCleared) return;\n          fetchTimeoutCleared = true;\n          clearTimeout(fetchTimeout);\n        };\n        const abortInFlightPrecheck = () => {\n          clearFetchTimeout();\n          abort?.abort();\n          precheckListenerCleanup?.();\n        };\n        resumePrecheckAbortRef.current = abortInFlightPrecheck;\n        const fetchTimeout = setTimeout(() => {\n          fetchTimeoutCleared = true;\n          fetchTimedOut = true;\n          if (resumePrecheckAbortRef.current === abortInFlightPrecheck) {\n            resumePrecheckAbortRef.current = null;\n          }\n          abort?.abort();\n          precheckListenerCleanup?.();\n          const shouldNotify = isSameLiveResumeSocket();\n          if (resumeAuthRefreshNonceRef.current === myNonce) {\n            resumeAuthRefreshNonceRef.current += 1;\n          }\n          if (resumeAuthRefreshInFlightNonceRef.current === myNonce) {\n            resumeAuthRefreshInFlightNonceRef.current = null;\n            setResumeChecking(false, null);\n          }\n          if (shouldNotify) {\n            notifyRefused('usage_unavailable');\n          }\n        }, RESEARCHER_PROOF_TIMEOUT_MS);\n        try {\n          const receiptOpts = isStudioServerTurnReceiptsClientOn()\n            ? { receiptMessageId: lastTokenUsageMessageIdRef.current }\n            : undefined;\n          let precheckRefusalCode: string | null = null;\n          const listenPrecheckRefusal = typeof window !== 'undefined';\n          const onPrecheckRefusal = (ev: Event) => {\n            const c = (ev as CustomEvent<{ code?: unknown }>).detail?.code;\n            if (typeof c === 'string' && c) precheckRefusalCode = c;\n          };\n          if (listenPrecheckRefusal) {\n            window.addEventListener('studio-quota-refusal', onPrecheckRefusal);\n            let listenerRemoved = false;\n            precheckListenerCleanup = () => {\n              if (listenerRemoved) return;\n              listenerRemoved = true;\n              window.removeEventListener('studio-quota-refusal', onPrecheckRefusal);\n            };\n          }\n          let precheckOk = false;\n          try {\n            precheckOk = await walletPrecheckAllows(fetch, {\n              ...(receiptOpts ?? {}),\n              ...(abort ? { signal: abort.signal } : {}),\n            });\n          } finally {\n            precheckListenerCleanup?.();\n            precheckListenerCleanup = null;\n          }\n          if (fetchTimedOut || !isSameLiveResumeSocket()) return;\n          if (!precheckOk) {\n            if (isSameLiveResumeSocket()) {\n              transportCallbacksRef.current.onBuildControlResumeRefused?.(precheckRefusalCode ?? 'usage_unavailable');\n            }\n            return;\n          }\n\n          const resp = await fetch(\n            `/api/director/ws-token?session_id=${encodeURIComponent(requestSessionId)}`,\n            { cache: 'no-store', ...(abort ? { signal: abort.signal } : {}) },\n          );\n          if (fetchTimedOut || !isSameLiveResumeSocket()) return;\n          if (!resp.ok) {\n            notifyRefused('usage_unavailable');\n            return;\n          }\n          const tokenData = await resp.json().catch(() => null);\n          clearFetchTimeout();\n          if (resumePrecheckAbortRef.current === abortInFlightPrecheck) {\n            resumePrecheckAbortRef.current = null;\n          }\n          if (fetchTimedOut || !isSameLiveResumeSocket()) return;\n          const checked = validateFreshResumeBqToken(tokenData, requestSessionId, requestUserId);\n          if (!checked.ok) {\n            notifyRefused(checked.code);\n            return;\n          }\n          bqClaimActiveRef.current = true;\n          if (!isSameLiveResumeSocket()) return;\n\n          let settleAckWaiter: ((result: { ok: boolean; code?: string }) => void) = () => {};\n          let ackTimer: ReturnType<typeof setTimeout> | undefined;\n          const ackPromise = new Promise<{ ok: boolean; code?: string }>((resolve) => {\n            let settled = false;\n            const waiter = {\n              socket: requestSocket,\n              sessionId: requestSessionId,\n              generation: requestGen,\n              refreshId: requestId,\n              resolve: (result: { ok: boolean; code?: string }) => {\n                if (settled) return;\n                settled = true;\n                if (ackTimer !== undefined) clearTimeout(ackTimer);\n                authRefreshAckWaitersRef.current.delete(waiter);\n                resolve(result);\n              },\n            };\n            settleAckWaiter = waiter.resolve;\n            ackTimer = setTimeout(() => waiter.resolve({ ok: false, code: 'auth_refresh_timeout' }), RESEARCHER_PROOF_TIMEOUT_MS);\n            authRefreshAckWaitersRef.current.add(waiter);\n          });\n\n          const proofExtra = STUDIO_RESEARCHER_OWNER_PROOF ? researcherProofField(tokenData) : {};\n          try {\n            requestSocket.send(JSON.stringify({\n              type: 'auth_refresh',\n              payload: { token: checked.token, refresh_id: requestId, ...proofExtra },\n            }));\n          } catch {\n            settleAckWaiter({ ok: false, code: 'usage_unavailable' });\n            if (isSameLiveResumeSocket()) notifyRefused('usage_unavailable');\n            return;\n          }\n\n          const ack = await ackPromise;\n          if (!ack.ok || !isSameLiveResumeSocket()) {\n            if (\n              resumeAuthRefreshNonceRef.current === myNonce &&\n              sessionIdRef.current === requestSessionId &&\n              userIdRef.current === requestUserId\n            ) {\n              notifyRefused(\n                ack.code === 'QUOTA_EXCEEDED' || ack.code === 'PLAN_REQUIRED'\n                  ? ack.code\n                  : 'usage_unavailable',\n              );\n            }\n            return;\n          }\n\n          if (dispatchBuildControlNow()) {\n            transportCallbacksRef.current.onBuildControlResumeDispatched?.(buildId ?? null, requestId);\n          }\n        } catch {\n          if (!fetchTimedOut && isSameLiveResumeSocket()) {\n            notifyRefused('usage_unavailable');\n          }\n        } finally {\n          clearFetchTimeout();\n          precheckListenerCleanup?.();\n          if (resumePrecheckAbortRef.current === abortInFlightPrecheck) {\n            resumePrecheckAbortRef.current = null;\n          }\n          if (resumeAuthRefreshInFlightNonceRef.current === myNonce) {\n            resumeAuthRefreshInFlightNonceRef.current = null;\n            setResumeChecking(false, null);\n          }\n        }\n      })();\n      return BUILD_CONTROL_CHECKING;\n    }\n    return dispatchBuildControlNow() ? requestId : null\n  }, [reportConfigurationError, setResumeChecking, settleAuthRefreshAckWaiters]);\n\n  // Template Ingest (C-5): apply a completed ingest job fetched via the REST\n  // reconnect-polling path exactly as if the template_ingest_ready WS frame had\n",
      "      return null;\n    }\n    const endpoint = buildControlEndpointFromWsUrl(configuredWsUrl)\n    if (endpoint && typeof fetch === 'function') {\n      debugLog('📤 Sending build_control via HTTP:', {\n        session_id: data.session_id,\n        user_id: data.user_id,\n        action,\n        build_id: buildId,\n        request_id: requestId,\n        has_control_token: Boolean(requestControlToken),\n      });\n      const controller = typeof AbortController === 'function' ? new AbortController() : null\n      let fallbackAttempted = false\n      const sendWsFallbackOnce = () => {\n        if (fallbackAttempted) return false\n        fallbackAttempted = true\n        return sendWsFallback()\n      }\n      const timeoutId = setTimeout(() => {\n        debugLog('build_control HTTP timed out; falling back to WebSocket', { request_id: requestId })\n        controller?.abort()\n        sendWsFallbackOnce()\n      }, BUILD_CONTROL_HTTP_TIMEOUT_MS)\n      try {\n        fetch(endpoint, {\n          method: 'POST',\n          headers: { 'Content-Type': 'application/json' },\n          body: JSON.stringify(data),\n          ...(controller ? { signal: controller.signal } : {}),\n        })\n          .then((response) => {\n            if (!response.ok) throw new Error(`HTTP ${response.status}`)\n            clearTimeout(timeoutId)\n          })\n          .catch((error) => {\n            clearTimeout(timeoutId)\n            debugLog('build_control HTTP failed; falling back to WebSocket', error)\n            sendWsFallbackOnce()\n          })\n      } catch (error) {\n        clearTimeout(timeoutId)\n        debugLog('build_control HTTP threw; falling back to WebSocket', error)\n        sendWsFallbackOnce()\n      }\n      return requestId\n    }\n    try {\n      return sendWsFallback() ? requestId : null\n    } catch (error) {\n      console.error('Failed to send build_control:', error);\n      return null;\n    }\n  }, [reportConfigurationError]);\n\n  // Template Ingest (C-5): apply a completed ingest job fetched via the REST\n  // reconnect-polling path exactly as if the template_ingest_ready WS frame had\n",
      "use-deckster-websocket-v2.ts:051-hunk-18"
    ],
    [
      "      ephemeralFadeToken: 0,\n      tokenUsage: null,\n      tokenUsageMessageId: null,\n      ...(isStudioServerTurnReceiptsClientOn() ? ((lastTokenUsageMessageIdRef.current = null), {}) : {}),\n      templateIngestResult: null,\n      templateIngestError: null,\n      templateIngestJobId: null,\n",
      "      ephemeralFadeToken: 0,\n      tokenUsage: null,\n      tokenUsageMessageId: null,\n      templateIngestResult: null,\n      templateIngestError: null,\n      templateIngestJobId: null,\n",
      "use-deckster-websocket-v2.ts:051-hunk-19"
    ],
    [
      "        ephemeralFadeToken: 0,\n        tokenUsage: (sessionState as any).tokenUsage || null,\n        tokenUsageMessageId: (sessionState as any).tokenUsageMessageId || null,\n        ...(isStudioServerTurnReceiptsClientOn() ? ((lastTokenUsageMessageIdRef.current = trackedTurnReceiptMessageId((sessionState as any).tokenUsageMessageId, (sessionState as any).tokenUsage)), {}) : {}),\n        templateIngestResult: (sessionState as any).templateIngestResult || null,\n        templateIngestError: null,\n        templateIngestJobId: null,\n",
      "        ephemeralFadeToken: 0,\n        tokenUsage: (sessionState as any).tokenUsage || null,\n        tokenUsageMessageId: (sessionState as any).tokenUsageMessageId || null,\n        templateIngestResult: (sessionState as any).templateIngestResult || null,\n        templateIngestError: null,\n        templateIngestJobId: null,\n",
      "use-deckster-websocket-v2.ts:051-hunk-20"
    ]
  ],
  "hooks/use-quota.ts": [
    [
      "import { useCallback, useEffect, useRef, useState } from \"react\"\nimport { useSession } from \"next-auth/react\"\nimport type { TokenUsagePayload } from \"@/hooks/use-deckster-websocket-v2\"\nimport { isBuildBlockedByQuota } from \"@/lib/quota/build-quota\"\n\nfunction isStudioBuildQuotaStrictClientOn(): boolean {\n  try {\n    return typeof process !== \"undefined\" && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === \"true\"\n  } catch {\n    return false\n  }\n}\n\nfunction isStudioServerTurnReceiptsClientOn(): boolean {\n  try {\n    return typeof process !== \"undefined\" && process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === \"true\"\n  } catch {\n    return false\n  }\n}\n\nexport interface QuotaStatus {\n  tier: \"free\" | \"starter\" | \"pro\" | \"premium\"\n",
      "import { useCallback, useEffect, useRef, useState } from \"react\"\nimport { useSession } from \"next-auth/react\"\nimport type { TokenUsagePayload } from \"@/hooks/use-deckster-websocket-v2\"\n\nexport interface QuotaStatus {\n  tier: \"free\" | \"starter\" | \"pro\" | \"premium\"\n",
      "use-quota.ts:051-hunk-1"
    ],
    [
      "  caps: { monthlyCents: number; weeklyCents: number; dailyCents: number }\n  spent: { dailyCents: number; weeklyCents: number; monthlyCents: number }\n  remainingPct: { daily: number; weekly: number; monthly: number }\n  flags: {\n    dailyNear: boolean\n    dailyAt: boolean\n    weeklyNear: boolean\n    weeklyAt: boolean\n    monthlyNear?: boolean\n    monthlyAt?: boolean\n  }\n  walletBalanceCents: number\n  resetAt: { daily: string; weekly: string; monthly?: string }\n  totals: {\n    monthTokens: number\n    monthSpendCents: number\n",
      "  caps: { monthlyCents: number; weeklyCents: number; dailyCents: number }\n  spent: { dailyCents: number; weeklyCents: number; monthlyCents: number }\n  remainingPct: { daily: number; weekly: number; monthly: number }\n  flags: { dailyNear: boolean; dailyAt: boolean; weeklyNear: boolean; weeklyAt: boolean }\n  walletBalanceCents: number\n  resetAt: { daily: string; weekly: string }\n  totals: {\n    monthTokens: number\n    monthSpendCents: number\n",
      "use-quota.ts:051-hunk-2"
    ],
    [
      "  overflow: boolean\n  /** Hit a cap but the reserve couldn't cover it — block further sends. */\n  capped: boolean\n  /** Piece 051 (NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED): true when a turn receipt was missing on server refresh. */\n  missingReceipt?: boolean\n  refetch: () => Promise<void>\n}\n\n",
      "  overflow: boolean\n  /** Hit a cap but the reserve couldn't cover it — block further sends. */\n  capped: boolean\n  refetch: () => Promise<void>\n}\n\n",
      "use-quota.ts:051-hunk-3"
    ],
    [
      "  const [lastCostCents, setLastCostCents] = useState<number | null>(null)\n  const [overflow, setOverflow] = useState(false)\n  const [capped, setCapped] = useState(false)\n  const [missingReceipt, setMissingReceipt] = useState(false)\n\n  const processedRef = useRef<Set<string>>(new Set())\n  const lastPayloadRef = useRef<string | null>(null)\n  const missingReceiptRef = useRef(false)\n\n  const refetch = useCallback(async () => {\n    if (!userId) {\n      setIsLoading(false)\n      return\n    }\n    const strictOn = isStudioBuildQuotaStrictClientOn()\n    const receiptsOn = isStudioServerTurnReceiptsClientOn()\n    try {\n      const res = strictOn || receiptsOn\n        ? await fetch(\"/api/usage/quota\", { cache: \"no-store\" })\n        : await fetch(\"/api/usage/quota\")\n      if (res.ok) {\n        const data: QuotaStatus = await res.json()\n        setStatus(data)\n        setCapped(\n          (receiptsOn && missingReceiptRef.current) ||\n            (strictOn\n              ? isBuildBlockedByQuota(data, { strict: true })\n              : data.flags.dailyAt || data.flags.weeklyAt),\n        )\n      }\n    } catch {\n      // Non-fatal: keep the last known status.\n",
      "  const [lastCostCents, setLastCostCents] = useState<number | null>(null)\n  const [overflow, setOverflow] = useState(false)\n  const [capped, setCapped] = useState(false)\n\n  const processedRef = useRef<Set<string>>(new Set())\n  const lastPayloadRef = useRef<string | null>(null)\n\n  const refetch = useCallback(async () => {\n    if (!userId) {\n      setIsLoading(false)\n      return\n    }\n    try {\n      const res = await fetch(\"/api/usage/quota\")\n      if (res.ok) {\n        const data: QuotaStatus = await res.json()\n        setStatus(data)\n        setCapped(data.flags.dailyAt || data.flags.weeklyAt)\n      }\n    } catch {\n      // Non-fatal: keep the last known status.\n",
      "use-quota.ts:051-hunk-4"
    ],
    [
      "      if (processedRef.current.has(msgId)) return\n      processedRef.current.add(msgId)\n\n      const strictOn = isStudioBuildQuotaStrictClientOn()\n      const receiptsOn = isStudioServerTurnReceiptsClientOn()\n\n      if (receiptsOn) {\n        try {\n          const res = await fetch(\"/api/wallet/debit\", {\n            method: \"POST\",\n            headers: { \"Content-Type\": \"application/json\" },\n            cache: \"no-store\",\n            body: JSON.stringify({ messageId: msgId, refreshOnly: true }),\n          })\n          const data = await res.json().catch(() => null)\n          if (data?.quota) {\n            setStatus(data.quota as QuotaStatus)\n          }\n          if (!res.ok || data?.receiptFound !== true || data?.blocked === true) {\n            processedRef.current.delete(msgId)\n            missingReceiptRef.current = true\n            setMissingReceipt(true)\n            setCapped(true)\n            if (!data?.quota) void refetch()\n            return\n          }\n          missingReceiptRef.current = false\n          setMissingReceipt(false)\n          if (data.quota) {\n            setCapped(\n              Boolean(data.capped) ||\n                (strictOn\n                  ? isBuildBlockedByQuota(data.quota as QuotaStatus, { strict: true })\n                  : data.quota.flags.dailyAt || data.quota.flags.weeklyAt),\n            )\n          }\n          setLastCostCents(typeof data.costCents === \"number\" ? data.costCents : null)\n          setOverflow(Boolean(data.deducted))\n        } catch {\n          processedRef.current.delete(msgId)\n          missingReceiptRef.current = true\n          setMissingReceipt(true)\n          setCapped(true)\n        }\n        return\n      }\n\n      try {\n        const res = await fetch(\"/api/wallet/debit\", {\n          method: \"POST\",\n",
      "      if (processedRef.current.has(msgId)) return\n      processedRef.current.add(msgId)\n\n      try {\n        const res = await fetch(\"/api/wallet/debit\", {\n          method: \"POST\",\n",
      "use-quota.ts:051-hunk-5"
    ],
    [
      "          setStatus(data.quota as QuotaStatus)\n          setCapped(\n            Boolean(data.capped) ||\n              (strictOn\n                ? isBuildBlockedByQuota(data.quota as QuotaStatus, { strict: true })\n                : data.quota.flags.dailyAt || data.quota.flags.weeklyAt),\n          )\n        }\n        setLastCostCents(typeof data.costCents === \"number\" ? data.costCents : null)\n",
      "          setStatus(data.quota as QuotaStatus)\n          setCapped(\n            Boolean(data.capped) ||\n              data.quota.flags.dailyAt ||\n              data.quota.flags.weeklyAt,\n          )\n        }\n        setLastCostCents(typeof data.costCents === \"number\" ? data.costCents : null)\n",
      "use-quota.ts:051-hunk-6"
    ],
    [
      "        processedRef.current.delete(msgId)\n      }\n    },\n    [refetch],\n  )\n\n  useEffect(() => {\n",
      "        processedRef.current.delete(msgId)\n      }\n    },\n    [],\n  )\n\n  useEffect(() => {\n",
      "use-quota.ts:051-hunk-7"
    ],
    [
      "    debit(messageId, turnTokens, tokenUsage.action_type)\n  }, [tokenUsage, messageId, debit])\n\n  return {\n    status,\n    isLoading,\n    lastCostCents,\n    overflow,\n    capped: isStudioServerTurnReceiptsClientOn() ? capped || missingReceipt : capped,\n    ...(isStudioServerTurnReceiptsClientOn() ? { missingReceipt } : {}),\n    refetch,\n  }\n}\n",
      "    debit(messageId, turnTokens, tokenUsage.action_type)\n  }, [tokenUsage, messageId, debit])\n\n  return { status, isLoading, lastCostCents, overflow, capped, refetch }\n}\n",
      "use-quota.ts:051-hunk-8"
    ]
  ],
  "lib/quota/build-quota.ts": [
    [
      "export const STUDIO_BUILD_QUOTA_STRICT_FLAG = 'STUDIO_BUILD_QUOTA_STRICT_ENABLED'\nexport const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = 'NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED'\n\nexport function isBuildQuotaStrictEnabled(): boolean {\n  try {\n    return (\n      typeof process !== 'undefined' &&\n      (process.env.STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' ||\n        process.env.DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED === 'true')\n    )\n  } catch {\n    return false\n  }\n}\n\nexport function isBuildQuotaStrictClientEnabled(): boolean {\n  try {\n    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n\nexport type BuildQuotaReason = 'plan_required' | 'daily_limit' | 'weekly_limit' | 'monthly_limit' | 'unverified'\n",
      "export type BuildQuotaReason = 'plan_required' | 'daily_limit' | 'weekly_limit' | 'unverified'\n",
      "build-quota.ts:051-hunk-1"
    ],
    [
      "> & {\n  caps: Pick<QuotaStatus['caps'], 'monthlyCents'> &\n    Partial<Pick<QuotaStatus['caps'], 'dailyCents' | 'weeklyCents'>>\n  spent?: QuotaStatus['spent']\n}\n\n/** Pure cap check mirroring fitsWithinCaps (kept dependency-free for client & server callers). */\nexport function fitsWithinStrictCaps(\n  caps: { dailyCents?: number; weeklyCents?: number; monthlyCents: number },\n  spent: { dailyCents?: number; weeklyCents?: number; monthlyCents: number },\n  costCents: number,\n  monthlyOnly: boolean,\n): boolean {\n  if (!(caps.monthlyCents > 0)) return false\n  if (monthlyOnly) return spent.monthlyCents + costCents <= caps.monthlyCents\n  const dailyOk =\n    typeof caps.dailyCents === 'number' && typeof spent.dailyCents === 'number'\n      ? spent.dailyCents + costCents <= caps.dailyCents\n      : true\n  const weeklyOk =\n    typeof caps.weeklyCents === 'number' && typeof spent.weeklyCents === 'number'\n      ? spent.weeklyCents + costCents <= caps.weeklyCents\n      : true\n  return dailyOk && weeklyOk && spent.monthlyCents + costCents <= caps.monthlyCents\n}\n",
      "> & { caps: Pick<QuotaStatus['caps'], 'monthlyCents'> }\n",
      "build-quota.ts:051-hunk-2"
    ],
    [
      "  q: Pick<BuildQuotaInput, 'flags' | 'walletBalanceCents'> &\n    Partial<Pick<BuildQuotaInput, 'caps' | 'spent' | 'resetAt'>>,\n  options?: { strict?: boolean; monthlyOnly?: boolean },\n",
      "  q: Pick<BuildQuotaInput, 'flags' | 'walletBalanceCents'>,\n",
      "build-quota.ts:051-hunk-3"
    ],
    [
      "  const strict =\n    options?.strict ??\n    (isBuildQuotaStrictEnabled() || isBuildQuotaStrictClientEnabled())\n  if (!strict) {\n    return (q.flags.dailyAt || q.flags.weeklyAt) && q.walletBalanceCents <= 0\n  }\n  const hasPositiveReserve =\n    typeof q.walletBalanceCents === 'number' &&\n    Number.isFinite(q.walletBalanceCents) &&\n    q.walletBalanceCents > 0\n  if (hasPositiveReserve) return false\n\n  let envMonthlyOnly = false\n  try {\n    envMonthlyOnly = typeof process !== 'undefined' && process.env.WALLET_DEBIT_SOURCE === 'flat_strict'\n  } catch {\n    envMonthlyOnly = false\n  }\n  const monthlyOnly =\n    options?.monthlyOnly === true ||\n    envMonthlyOnly ||\n    ((typeof q.flags.monthlyAt === 'boolean' || typeof q.resetAt?.monthly === 'string') &&\n      !q.flags.dailyAt &&\n      !q.flags.weeklyAt)\n\n  if (monthlyOnly) {\n    if (q.caps && q.spent && typeof q.spent.monthlyCents === 'number') {\n      return !fitsWithinStrictCaps(q.caps, q.spent, 1, true)\n    }\n    return Boolean(q.flags.monthlyAt) || (q.caps ? q.caps.monthlyCents <= 0 : false)\n  }\n\n  if (q.flags.dailyAt || q.flags.weeklyAt || q.flags.monthlyAt) return true\n  if (q.caps && q.spent && typeof q.spent.monthlyCents === 'number') {\n    return !fitsWithinStrictCaps(q.caps, q.spent, 1, false)\n  }\n  return false\n",
      "  return (q.flags.dailyAt || q.flags.weeklyAt) && q.walletBalanceCents <= 0\n",
      "build-quota.ts:051-hunk-4"
    ],
    [
      " *  - blocked, monthly window used up  -> ok:false, monthly_limit (reset = next UTC month; flat_strict when strict flag ON)\n",
      "",
      "build-quota.ts:051-hunk-5"
    ],
    [
      "  const strict = isBuildQuotaStrictEnabled()\n  if (!strict) {\n    if (!isBuildBlockedByQuota(q, { strict: false })) {\n      return { v: BQ_CLAIM_VERSION, ok: true, r: null, tier, reset: null }\n    }\n    if (q.caps.monthlyCents <= 0) {\n      return { v: BQ_CLAIM_VERSION, ok: false, r: 'plan_required', tier, reset: null }\n    }\n    if (q.flags.dailyAt) {\n      return { v: BQ_CLAIM_VERSION, ok: false, r: 'daily_limit', tier, reset: q.resetAt.daily }\n    }\n    return { v: BQ_CLAIM_VERSION, ok: false, r: 'weekly_limit', tier, reset: q.resetAt.weekly }\n  }\n  if (!isBuildBlockedByQuota(q, { strict: true })) {\n",
      "  if (!isBuildBlockedByQuota(q)) {\n",
      "build-quota.ts:051-hunk-6"
    ],
    [
      "  if (q.flags.monthlyAt || (typeof q.resetAt?.monthly === 'string' && !q.flags.dailyAt && !q.flags.weeklyAt)) {\n    return { v: BQ_CLAIM_VERSION, ok: false, r: 'monthly_limit', tier, reset: q.resetAt.monthly ?? null }\n  }\n  if (\n    q.flags.dailyAt ||\n    (q.spent && typeof q.caps.dailyCents === 'number' && q.spent.dailyCents + 1 > q.caps.dailyCents)\n  ) {\n",
      "  if (q.flags.dailyAt) {\n",
      "build-quota.ts:051-hunk-7"
    ],
    [
      "  if (\n    q.flags.weeklyAt ||\n    (q.spent && typeof q.caps.weeklyCents === 'number' && q.spent.weeklyCents + 1 > q.caps.weeklyCents)\n  ) {\n    return { v: BQ_CLAIM_VERSION, ok: false, r: 'weekly_limit', tier, reset: q.resetAt.weekly }\n  }\n  return { v: BQ_CLAIM_VERSION, ok: false, r: 'monthly_limit', tier, reset: q.resetAt.monthly ?? null }\n",
      "  return { v: BQ_CLAIM_VERSION, ok: false, r: 'weekly_limit', tier, reset: q.resetAt.weekly }\n",
      "build-quota.ts:051-hunk-8"
    ]
  ],
  "lib/quota/quota.ts": [
    [
      "export function isStudioBuildQuotaStrictEnabled(env: Record<string, string | undefined> = process.env): boolean {\n  try {\n    return (\n      env.STUDIO_BUILD_QUOTA_STRICT_ENABLED === \"true\" ||\n      env.DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED === \"true\"\n    )\n  } catch {\n    return false\n  }\n}\n\nexport function nextMonthResetUtc(now: Date = new Date()): Date {\n  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))\n}\n\n",
      "",
      "quota.ts:051-hunk-1"
    ],
    [
      "    monthlyNear?: boolean\n    monthlyAt?: boolean\n",
      "",
      "quota.ts:051-hunk-2"
    ],
    [
      "  resetAt: { daily: string; weekly: string; monthly?: string }\n",
      "  resetAt: { daily: string; weekly: string }\n",
      "quota.ts:051-hunk-3"
    ],
    [
      "    ...(monthlyOnlyCaps() && isStudioBuildQuotaStrictEnabled()\n      ? (() => {\n          const monthlyAt = !fitsWithinCaps(caps, { dailyCents, weeklyCents, monthlyCents }, 1)\n          const monthlyNear =\n            !monthlyAt && caps.monthlyCents > 0 && monthlyCents >= caps.monthlyCents * NEAR_THRESHOLD\n          const monthlyPct = remaining(monthlyCents, caps.monthlyCents)\n          const monthlyReset = nextMonthResetUtc(now).toISOString()\n          return {\n            flags: {\n              dailyNear: false,\n              dailyAt: false,\n              weeklyNear: false,\n              weeklyAt: false,\n              monthlyNear,\n              monthlyAt,\n            },\n            remainingPct: { daily: monthlyPct, weekly: monthlyPct, monthly: monthlyPct },\n            resetAt: { daily: monthlyReset, weekly: monthlyReset, monthly: monthlyReset },\n          }\n        })()\n      : {}),\n",
      "",
      "quota.ts:051-hunk-4"
    ]
  ],
  "lib/studio-billing-usage.ts": [
    [
      "export const STUDIO_USAGE_PAGE_FLAG = \"NEXT_PUBLIC_STUDIO_USAGE_PAGE\"\n/** PK ruling 4 Nov: the quota/refusal screens (QuotaRefusal, the Builder overlay, the hook lines, the precheck) have their own flag. */\nexport const STUDIO_QUOTA_SCREENS_FLAG = \"NEXT_PUBLIC_STUDIO_QUOTA_SCREENS\"\nexport const STUDIO_BUILD_QUOTA_STRICT_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED\"\nexport const STUDIO_SERVER_TURN_RECEIPTS_CLIENT_FLAG = \"NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED\"\nexport const USAGE_UNAVAILABLE_SENTENCE = \"We could not read your usage just now.\"\nconst WIDE_RECEIPT_MESSAGE_ID_RE = /^msg_[0-9a-f]{32}$/\n\n/** On only for the exact string \"true\". */\nexport function isStudioUsagePageOn(value: unknown = (() => { try { return typeof process !== \"undefined\" ? process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE : undefined } catch { return undefined } })()): boolean {\n  return value === \"true\"\n}\n\n/** Quota/refusal screens: on only for the exact string \"true\". */\nexport function isStudioQuotaScreensOn(value: unknown = (() => { try { return typeof process !== \"undefined\" ? process.env.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS : undefined } catch { return undefined } })()): boolean {\n  return value === \"true\"\n}\n\n/** Piece 051 strict precheck & monthly quota enforcement (client): on only for the exact string \"true\". */\nexport function isStudioBuildQuotaStrictOn(value: unknown = (() => { try { return typeof process !== \"undefined\" ? process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED : undefined } catch { return undefined } })()): boolean {\n  return value === \"true\"\n}\n\n/** Piece 051 server turn receipts (client): on only for the exact string \"true\". */\nexport function isStudioServerTurnReceiptsOn(value: unknown = (() => { try { return typeof process !== \"undefined\" ? process.env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED : undefined } catch { return undefined } })()): boolean {\n  return value === \"true\"\n}\n\n",
      "export const STUDIO_USAGE_PAGE_FLAG = \"NEXT_PUBLIC_STUDIO_USAGE_PAGE\"\n/** PK ruling 4 Nov: the quota/refusal screens (QuotaRefusal, the Builder overlay, the hook lines, the precheck) have their own flag. */\nexport const STUDIO_QUOTA_SCREENS_FLAG = \"NEXT_PUBLIC_STUDIO_QUOTA_SCREENS\"\n\n/** On only for the exact string \"true\". */\nexport function isStudioUsagePageOn(value: unknown = process.env.NEXT_PUBLIC_STUDIO_USAGE_PAGE): boolean {\n  return value === \"true\"\n}\n\n/** Quota/refusal screens: on only for the exact string \"true\". */\nexport function isStudioQuotaScreensOn(value: unknown = process.env.NEXT_PUBLIC_STUDIO_QUOTA_SCREENS): boolean {\n  return value === \"true\"\n}\n\n",
      "studio-billing-usage.ts:051-hunk-1"
    ],
    [
      "  return { planLabel: quota?.tierLabel || \"Free\", planCredits, usedCredits, leftCredits, topUpCredits, usedFraction, state }\n}\n\nexport type RefusalKind = \"credits_exhausted\" | \"image_cap_reached\" | \"plan_required\" | \"wallet_capped\" | \"usage_unavailable\"\n\nexport interface RefusalCopy {\n  title: string\n",
      "  return { planLabel: quota?.tierLabel || \"Free\", planCredits, usedCredits, leftCredits, topUpCredits, usedFraction, state }\n}\n\nexport type RefusalKind = \"credits_exhausted\" | \"image_cap_reached\" | \"plan_required\" | \"wallet_capped\"\n\nexport interface RefusalCopy {\n  title: string\n",
      "studio-billing-usage.ts:051-hunk-2"
    ],
    [
      "    case \"image_cap_reached\": return \"image_cap_reached\"\n    case \"model_not_in_plan\": case \"feature_not_in_plan\": case \"PLAN_REQUIRED\": return \"plan_required\"\n    case \"wallet_capped\": return \"wallet_capped\"\n    case \"missing_turn_receipt\": case \"usage_unavailable\":\n      return isStudioBuildQuotaStrictOn() || isStudioServerTurnReceiptsOn() ? \"usage_unavailable\" : null\n    default: return null\n  }\n}\n",
      "    case \"image_cap_reached\": return \"image_cap_reached\"\n    case \"model_not_in_plan\": case \"feature_not_in_plan\": case \"PLAN_REQUIRED\": return \"plan_required\"\n    case \"wallet_capped\": return \"wallet_capped\"\n    default: return null\n  }\n}\n",
      "studio-billing-usage.ts:051-hunk-3"
    ],
    [
      "      return { title: \"This needs a higher plan\", body: \"This feature isn't included in your current plan. Upgrade to use it.\", primary: upgrade ?? { label: \"See plans\", href: \"/billing\" } }\n    case \"wallet_capped\":\n      return { title: \"Not enough credits to start\", body: \"You don't have enough credits left to start this. Top up to keep going now, or upgrade for more credits every month.\", primary: topUp, ...(upgrade ? { secondary: upgrade } : {}) }\n    case \"usage_unavailable\":\n      return { title: \"Usage unavailable\", body: USAGE_UNAVAILABLE_SENTENCE, primary: { label: \"See plans\", href: \"/billing\" } }\n  }\n}\n\n",
      "      return { title: \"This needs a higher plan\", body: \"This feature isn't included in your current plan. Upgrade to use it.\", primary: upgrade ?? { label: \"See plans\", href: \"/billing\" } }\n    case \"wallet_capped\":\n      return { title: \"Not enough credits to start\", body: \"You don't have enough credits left to start this. Top up to keep going now, or upgrade for more credits every month.\", primary: topUp, ...(upgrade ? { secondary: upgrade } : {}) }\n  }\n}\n\n",
      "studio-billing-usage.ts:051-hunk-4"
    ],
    [
      "\n/** Flag on and a billing refusal code: tell the Builder (a window event; nothing else). Returns whether it announced. */\nexport function announceQuotaRefusal(code: unknown): boolean {\n  if (!isStudioQuotaScreensOn()) {\n    if ((!isStudioBuildQuotaStrictOn() && !isStudioServerTurnReceiptsOn()) || !refusalKind(code) || typeof window === \"undefined\") return false\n    window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))\n    return true\n  }\n  if (!refusalKind(code) || typeof window === \"undefined\") return false\n  window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))\n  return true\n}\n",
      "\n/** Flag on and a billing refusal code: tell the Builder (a window event; nothing else). Returns whether it announced. */\nexport function announceQuotaRefusal(code: unknown): boolean {\n  if (!isStudioQuotaScreensOn() || !refusalKind(code) || typeof window === \"undefined\") return false\n  window.dispatchEvent(new CustomEvent(QUOTA_REFUSAL_EVENT, { detail: { code } }))\n  return true\n}\n",
      "studio-billing-usage.ts:051-hunk-5"
    ],
    [
      "  return { ok: true }\n}\n\n/** Pure (Piece 051 strict mode): requires HTTP 200 with checked === true and ok === true; fails closed otherwise. */\nexport function strictPrecheckAllows(status: number, body: unknown): { ok: boolean; code?: string } {\n  if (status === 200 && body && typeof body === \"object\") {\n    const rec = body as { checked?: unknown; ok?: unknown }\n    if (rec.checked === true && rec.ok === true) return { ok: true }\n  }\n  const code = body && typeof body === \"object\" ? (body as { code?: unknown }).code : undefined\n  return typeof code === \"string\" && code ? { ok: false, code } : { ok: false }\n}\n\n/** Before a send: POST /api/wallet/precheck (legacy) or uncached GET requiring 200 + checked + ok (Piece 051 strict/receipts). */\nexport async function walletPrecheckAllows(\n  fetcher: typeof fetch = fetch,\n  options?: { receiptMessageId?: string | null; signal?: AbortSignal | null },\n): Promise<boolean> {\n  if (isStudioBuildQuotaStrictOn() || isStudioServerTurnReceiptsOn()) {\n    const signal = options?.signal ?? null\n    if (signal?.aborted) return false\n    const abortCleanup: { run: (() => void) | null } = { run: null }\n    const raceWithAbort = <T,>(promise: Promise<T>): Promise<T> => {\n      if (!signal) return promise\n      if (signal.aborted) return Promise.reject(new Error(\"aborted\"))\n      return new Promise<T>((resolve, reject) => {\n        const onAbort = () => reject(new Error(\"aborted\"))\n        signal.addEventListener(\"abort\", onAbort, { once: true })\n        abortCleanup.run = () => {\n          signal.removeEventListener(\"abort\", onAbort)\n          abortCleanup.run = null\n        }\n        promise.then(\n          value => {\n            signal.removeEventListener(\"abort\", onAbort)\n            abortCleanup.run = null\n            resolve(value)\n          },\n          err => {\n            signal.removeEventListener(\"abort\", onAbort)\n            abortCleanup.run = null\n            reject(err)\n          },\n        )\n      })\n    }\n    try {\n      const rawId = typeof options?.receiptMessageId === \"string\" ? options.receiptMessageId.trim() : \"\"\n      const receiptId = WIDE_RECEIPT_MESSAGE_ID_RE.test(rawId) ? rawId : null\n      const url = receiptId\n        ? `/api/wallet/precheck?messageId=${encodeURIComponent(receiptId)}`\n        : \"/api/wallet/precheck\"\n      const res = await raceWithAbort(\n        fetcher(url, { method: \"GET\", cache: \"no-store\", ...(signal ? { signal } : {}) }),\n      )\n      if (signal?.aborted) return false\n      const body = await raceWithAbort(res.json()).catch(() => null)\n      if (signal?.aborted) return false\n      const verdict = strictPrecheckAllows(res.status, body)\n      if (!verdict.ok) {\n        const announceCode = verdict.code && refusalKind(verdict.code) ? verdict.code : \"usage_unavailable\"\n        announceQuotaRefusal(announceCode)\n        return false\n      }\n      return true\n    } catch {\n      if (!signal?.aborted) {\n        announceQuotaRefusal(\"usage_unavailable\")\n      }\n      return false\n    } finally {\n      abortCleanup.run?.()\n    }\n  }\n  if (!isStudioQuotaScreensOn()) return true\n  try {\n    const res = await fetcher(\"/api/wallet/precheck\", { method: \"POST\" })\n",
      "  return { ok: true }\n}\n\n/** Before a send: POST /api/wallet/precheck. Off: true without a call. A 404 or network failure is allowed. A refusal is announced and returns false. */\nexport async function walletPrecheckAllows(fetcher: typeof fetch = fetch): Promise<boolean> {\n  if (!isStudioQuotaScreensOn()) return true\n  try {\n    const res = await fetcher(\"/api/wallet/precheck\", { method: \"POST\" })\n",
      "studio-billing-usage.ts:051-hunk-6"
    ]
  ],
  "lib/studio-billing.ts": [
    [
      "export type StudioBillingMeterId = 'daily' | 'weekly' | 'monthly'\n",
      "export type StudioBillingMeterId = 'daily' | 'weekly'\n",
      "studio-billing.ts:051-hunk-1"
    ],
    [
      "  remainingPct?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null\n  resetAt?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null\n  flags?: { dailyNear?: unknown; dailyAt?: unknown; weeklyNear?: unknown; weeklyAt?: unknown; monthlyAt?: unknown; monthlyNear?: unknown } | null\n",
      "  remainingPct?: { daily?: unknown; weekly?: unknown } | null\n  resetAt?: { daily?: unknown; weekly?: unknown } | null\n",
      "studio-billing.ts:051-hunk-2"
    ],
    [
      "const shortDateUtc = (date: Date): string => date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })\n\nfunction isMonthlyStrictBillingMeterOn(): boolean {\n  try {\n    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n",
      "",
      "studio-billing.ts:051-hunk-3"
    ],
    [
      "/** The card's meters, daily then weekly (or monthly only under strict flat_strict); a meter whose share is unreadable is left out. */\n",
      "/** The card's meters, daily then weekly; a meter whose share is unreadable is left out (none at all when the read has neither). */\n",
      "studio-billing.ts:051-hunk-4"
    ],
    [
      "  if (\n    isMonthlyStrictBillingMeterOn() &&\n    (typeof quota.flags?.monthlyAt === 'boolean' ||\n      typeof quota.resetAt?.monthly === 'string' ||\n      (quota.remainingPct?.monthly !== undefined &&\n        quota.remainingPct?.daily === undefined &&\n        quota.remainingPct?.weekly === undefined))\n  ) {\n    const percent = studioBillingPercent(quota.remainingPct?.monthly)\n    if (percent === null) return []\n    return [{ id: 'monthly', label: 'Monthly', percent, reset: studioBillingReset(quota.resetAt?.monthly, now, formatDate ?? shortDateUtc) }]\n  }\n",
      "",
      "studio-billing.ts:051-hunk-5"
    ],
    [
      "    if (id === 'monthly') continue\n",
      "",
      "studio-billing.ts:051-hunk-6"
    ]
  ],
  "lib/studio-director-rest-sign.ts": [
    [
      "export const DIRECTOR_REST_BUILD_QUOTA_ENFORCED_FLAG = 'DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED'\n",
      "",
      "studio-director-rest-sign.ts:051-hunk-1"
    ],
    [
      "export function isDirectorRestBqClaimEnabled(): boolean {\n  try {\n    return (\n      process.env.STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' ||\n      process.env.DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED === 'true'\n    )\n  } catch {\n    return false\n  }\n}\n\nconst PAID_DIRECTOR_REST_POST_PATTERNS: readonly RegExp[] = [\n  /^\\/api\\/v1\\/slides\\/compose-one$/,\n  /^\\/api\\/v1\\/slides\\/refine-one$/,\n  /^\\/api\\/users\\/[^/]+\\/templates\\/[^/]+\\/enrich$/,\n  /^\\/api\\/sessions\\/[^/]+\\/handoff$/,\n  /^\\/api\\/template-ingest\\/stage\\/import-reference$/,\n]\n\nexport function isPaidDirectorRestPost(method: string, path?: string): boolean {\n  if (typeof method !== 'string' || method.toUpperCase() !== 'POST') return false\n  if (typeof path !== 'string' || !path) return false\n  return PAID_DIRECTOR_REST_POST_PATTERNS.some((pattern) => pattern.test(path))\n}\n\n",
      "",
      "studio-director-rest-sign.ts:051-hunk-2"
    ],
    [
      "  /** Optional explicit signed build-quota claim; paid POSTs mint live from DB when strict/REST quota is ON. */\n  bq?: object | null\n  /** Optional live claim minter override (tests only). */\n  mintBq?: (userId: string) => Promise<object>\n",
      "",
      "studio-director-rest-sign.ts:051-hunk-3"
    ],
    [
      "  bq?: object | null,\n",
      "",
      "studio-director-rest-sign.ts:051-hunk-4"
    ],
    [
      "  if (!isStudioDirectorRestSignAllEnabled() && !(isDirectorRestBqClaimEnabled() && isPaidDirectorRestPost(method, path))) {\n    return { ok: true, headers: {} }\n  }\n",
      "  if (!isStudioDirectorRestSignAllEnabled()) return { ok: true, headers: {} }\n",
      "studio-director-rest-sign.ts:051-hunk-5"
    ],
    [
      "    const value = mintRestEntitlement({ sub: verifiedUserId, method, ...(bq ? { bq } : {}), ...(path ? { path } : {}) })\n",
      "    const value = mintRestEntitlement({ sub: verifiedUserId, method, ...(path ? { path } : {}) })\n",
      "studio-director-rest-sign.ts:051-hunk-6"
    ],
    [
      "  const attachLiveBq = isDirectorRestBqClaimEnabled() && isPaidDirectorRestPost(method, options.path)\n  if (!isStudioDirectorRestSignAllEnabled() && !attachLiveBq) return { ok: true, headers: {} }\n",
      "  if (!isStudioDirectorRestSignAllEnabled()) return { ok: true, headers: {} }\n",
      "studio-director-rest-sign.ts:051-hunk-7"
    ],
    [
      "    let bq: object | null = options.bq ?? null\n    if (attachLiveBq && !bq) {\n      const mintBq = options.mintBq ?? (await import('@/lib/quota/build-quota-claim')).mintBuildQuotaClaim\n      bq = await mintBq(sentUserId)\n    }\n    const value = mintRestEntitlement({ sub: sentUserId, method, ...(bq ? { bq } : {}), ...(options.path ? { path: options.path } : {}) })\n",
      "    const value = mintRestEntitlement({ sub: sentUserId, method, ...(options.path ? { path: options.path } : {}) })\n",
      "studio-director-rest-sign.ts:051-hunk-8"
    ]
  ],
  "lib/studio-profile-menu.ts": [
    [
      "export type StudioUsageMeterId = 'daily' | 'weekly' | 'monthly'\n",
      "export type StudioUsageMeterId = 'daily' | 'weekly'\n",
      "studio-profile-menu.ts:051-hunk-1"
    ],
    [
      "  remainingPct?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null\n  resetAt?: { daily?: unknown; weekly?: unknown; monthly?: unknown } | null\n  flags?: { dailyNear?: unknown; dailyAt?: unknown; weeklyNear?: unknown; weeklyAt?: unknown; monthlyAt?: unknown; monthlyNear?: unknown } | null\n",
      "  remainingPct?: { daily?: unknown; weekly?: unknown } | null\n  resetAt?: { daily?: unknown; weekly?: unknown } | null\n",
      "studio-profile-menu.ts:051-hunk-2"
    ],
    [
      "const shortDateUtc = (date: Date): string => date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })\n\nfunction isMonthlyStrictUsageMeterOn(): boolean {\n  try {\n    return typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n",
      "",
      "studio-profile-menu.ts:051-hunk-3"
    ],
    [
      "/** The card's meters, daily then weekly (or monthly only under strict flat_strict); a meter whose share is unreadable is left out. */\n",
      "/** The card's meters, daily then weekly; a meter whose share is unreadable is left out (none at all when the read has neither). */\n",
      "studio-profile-menu.ts:051-hunk-4"
    ],
    [
      "  if (\n    isMonthlyStrictUsageMeterOn() &&\n    (typeof quota.flags?.monthlyAt === 'boolean' ||\n      typeof quota.resetAt?.monthly === 'string' ||\n      (quota.remainingPct?.monthly !== undefined &&\n        quota.remainingPct?.daily === undefined &&\n        quota.remainingPct?.weekly === undefined))\n  ) {\n    const percent = studioUsagePercent(quota.remainingPct?.monthly)\n    if (percent === null) return []\n    return [{ id: 'monthly', label: 'Monthly', percent, reset: studioUsageResetText(quota.resetAt?.monthly, now, formatDate ?? shortDateUtc) }]\n  }\n",
      "",
      "studio-profile-menu.ts:051-hunk-5"
    ],
    [
      "    if (id === 'monthly') continue\n",
      "",
      "studio-profile-menu.ts:051-hunk-6"
    ]
  ],
  "lib/wallet.ts": [
    [
      "\nexport class ReceiptOwnerConflictError extends Error {\n  public readonly sourceRef: string\n\n  constructor(sourceRef: string) {\n    super(`Receipt sourceRef belongs to a different owner: ${sourceRef}`)\n    this.name = \"ReceiptOwnerConflictError\"\n    this.sourceRef = sourceRef\n  }\n}\n\nexport interface PlanFirstTokenUsageParams {\n  userId: string\n  sessionId: string\n  messageId: string\n  tokens: number\n  costCents: number\n  actionType?: string | null\n  detached?: boolean\n  monthlyOnly: boolean\n  windowStarts: { dayStart: Date; weekStart: Date; monthStart: Date }\n  resolveCaps: (userId: string, storedTier: unknown) => {\n    tier: \"free\" | \"starter\" | \"pro\" | \"premium\"\n    caps: { dailyCents: number; weeklyCents: number; monthlyCents: number }\n  }\n  fitsWithinCaps: (\n    caps: { dailyCents: number; weeklyCents: number; monthlyCents: number },\n    spent: { dailyCents: number; weeklyCents: number; monthlyCents: number },\n    costCents: number,\n  ) => boolean\n  onOverCap?: (info: { userId: string; costCents: number }) => void\n}\n\nexport interface PlanFirstTokenUsageResult {\n  duplicate: boolean\n  tier: \"free\" | \"starter\" | \"pro\" | \"premium\"\n  costCents: number\n  deducted: boolean\n  source: \"plan\" | \"topup\"\n  capped: boolean\n  balanceAfterCents: number\n  transactionId: string\n}\n\nfunction readExistingReceiptOutcome(\n  existing: { id: string; userId: string; amountCents: number; balanceAfterCents: number; metadata: unknown },\n  userId: string,\n  tier: \"free\" | \"starter\" | \"pro\" | \"premium\",\n  sourceRef: string,\n): PlanFirstTokenUsageResult {\n  if (existing.userId !== userId) {\n    throw new ReceiptOwnerConflictError(sourceRef)\n  }\n  const meta =\n    existing.metadata && typeof existing.metadata === \"object\" && !Array.isArray(existing.metadata)\n      ? (existing.metadata as Record<string, unknown>)\n      : null\n  const isTopup = meta?.source === \"topup\"\n  return {\n    duplicate: true,\n    tier,\n    costCents: existing.amountCents,\n    deducted: isTopup,\n    source: isTopup ? \"topup\" : \"plan\",\n    capped: Boolean(meta?.capped),\n    balanceAfterCents: existing.balanceAfterCents,\n    transactionId: existing.id,\n  }\n}\n\n/**\n * Piece 051 (SERVER_TURN_RECEIPTS_ENABLED): apply a server-delivered turn receipt\n * once per wide `token_usage` message ID, under the owner's row lock (`auth_users`),\n * using plan-first accounting before overflowing to prepaid reserve.\n */\nexport async function applyPlanFirstTokenUsageDebit(\n  params: PlanFirstTokenUsageParams,\n): Promise<PlanFirstTokenUsageResult> {\n  const {\n    userId,\n    sessionId,\n    messageId,\n    tokens,\n    costCents,\n    actionType,\n    detached,\n    monthlyOnly,\n    windowStarts,\n    resolveCaps,\n    fitsWithinCaps,\n    onOverCap,\n  } = params\n  const sourceRef = `token_usage:${messageId}`\n\n  let resolvedTier: \"free\" | \"starter\" | \"pro\" | \"premium\" = \"free\"\n\n  try {\n    return await prisma.$transaction(async (tx) => {\n      // Acquire exclusive PostgreSQL row lock on the owner before reading caps/balance/receipts.\n      const lockedUser = await tx.user.update({\n        where: { id: userId },\n        data: { walletBalanceCents: { increment: 0 } },\n        select: { id: true, tier: true, walletBalanceCents: true },\n      })\n\n      const { tier, caps } = resolveCaps(userId, lockedUser.tier)\n      resolvedTier = tier\n\n      const existing = await tx.walletTransaction.findUnique({\n        where: { sourceRef },\n        select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },\n      })\n      if (existing) {\n        return readExistingReceiptOutcome(existing, userId, tier, sourceRef)\n      }\n\n      if (costCents <= 0) {\n        return {\n          duplicate: false,\n          tier,\n          costCents: 0,\n          deducted: false,\n          source: \"plan\",\n          capped: false,\n          balanceAfterCents: lockedUser.walletBalanceCents,\n          transactionId: \"\",\n        }\n      }\n\n      const sumSince = (gte: Date) =>\n        tx.walletTransaction.aggregate({\n          where: { userId, reason: \"token_usage\", createdAt: { gte } },\n          _sum: { amountCents: true },\n        })\n\n      let dailyCents = 0\n      let weeklyCents = 0\n      let monthlyCents = 0\n      if (monthlyOnly) {\n        const monthSum = await sumSince(windowStarts.monthStart)\n        monthlyCents = monthSum._sum.amountCents ?? 0\n      } else {\n        const [daySum, weekSum, monthSum] = await Promise.all([\n          sumSince(windowStarts.dayStart),\n          sumSince(windowStarts.weekStart),\n          sumSince(windowStarts.monthStart),\n        ])\n        dailyCents = daySum._sum.amountCents ?? 0\n        weeklyCents = weekSum._sum.amountCents ?? 0\n        monthlyCents = monthSum._sum.amountCents ?? 0\n      }\n\n      const baseMeta = {\n        messageId,\n        sessionId,\n        tokens,\n        actionType: actionType ?? null,\n        costCents,\n        receiptSource: \"server\",\n        ...(detached ? { detached: true } : {}),\n      }\n\n      if (fitsWithinCaps(caps, { dailyCents, weeklyCents, monthlyCents }, costCents)) {\n        const recorded = await recordPlanUsage({\n          userId,\n          amountCents: costCents,\n          tokens,\n          sourceRef,\n          metadata: { ...baseMeta, source: \"plan\" },\n          tx,\n        })\n        return {\n          duplicate: false,\n          tier,\n          costCents,\n          deducted: false,\n          source: \"plan\",\n          capped: false,\n          balanceAfterCents: recorded.balanceAfterCents,\n          transactionId: recorded.transactionId,\n        }\n      }\n\n      if (lockedUser.walletBalanceCents >= costCents) {\n        const debited = await debitWallet({\n          userId,\n          amountCents: costCents,\n          reason: \"token_usage\",\n          sourceRef,\n          tokens,\n          metadata: { ...baseMeta, source: \"topup\" },\n          tx,\n        })\n        return {\n          duplicate: false,\n          tier,\n          costCents,\n          deducted: true,\n          source: \"topup\",\n          capped: false,\n          balanceAfterCents: debited.balanceAfterCents,\n          transactionId: debited.transactionId,\n        }\n      }\n\n      onOverCap?.({ userId, costCents })\n      const recorded = await recordPlanUsage({\n        userId,\n        amountCents: costCents,\n        tokens,\n        sourceRef,\n        metadata: { ...baseMeta, source: \"plan\", capped: true },\n        tx,\n      })\n      return {\n        duplicate: false,\n        tier,\n        costCents,\n        deducted: false,\n        source: \"plan\",\n        capped: true,\n        balanceAfterCents: recorded.balanceAfterCents,\n        transactionId: recorded.transactionId,\n      }\n    })\n  } catch (error) {\n    if (isUniqueViolation(error)) {\n      const existing = await prisma.walletTransaction.findUnique({\n        where: { sourceRef },\n        select: { id: true, userId: true, amountCents: true, balanceAfterCents: true, metadata: true },\n      })\n      if (existing) {\n        return readExistingReceiptOutcome(existing, userId, resolvedTier, sourceRef)\n      }\n    }\n    throw error\n  }\n}\n",
      "",
      "wallet.ts:051-hunk-1"
    ]
  ],
  "scripts/studio-app-text-strip.mjs": [
    [
      "import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs' // PIECE-051-REAL-LIMIT\n",
      "",
      "studio-app-text-strip.mjs:051-hunk-1"
    ],
    [
      "  if (rel === REGISTRY) text = text.replace(/^.*import\\('\\.\\/studio-051-real-limit-strip\\.mjs'\\).*\\n/gm, '') // PIECE-051-REAL-LIMIT\n",
      "",
      "studio-app-text-strip.mjs:051-hunk-2"
    ],
    [
      "  text = stripRealLimit051Later(rel, text) // PIECE-051-REAL-LIMIT\n",
      "",
      "studio-app-text-strip.mjs:051-hunk-3"
    ]
  ],
  "scripts/studio-later-changes.mjs": [
    [
      "  ...(await import('./studio-051-real-limit-strip.mjs')).REAL_LIMIT_051_SCOPE_FILES, // LATER-CHANGE: BUILD-LEAD, Piece 051 real limit (STUDIO_BUILD_QUOTA_STRICT_ENABLED / SERVER_TURN_RECEIPTS_ENABLED)\n",
      "",
      "studio-later-changes.mjs:051-hunk-1"
    ],
    [
      "  (await import('./studio-051-real-limit-strip.mjs')).stripRealLimit051Later, // LATER-CHANGE: BUILD-LEAD, Piece 051 real limit (STUDIO_BUILD_QUOTA_STRICT_ENABLED / SERVER_TURN_RECEIPTS_ENABLED)\n",
      "",
      "studio-later-changes.mjs:051-hunk-2"
    ]
  ],
  "scripts/test-order-brand-owner-046.mjs": [
    [
      "    const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n",
      "",
      "test-order-brand-owner-046.mjs:051-hunk-1"
    ],
    [
      "      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, readRaw(rel)))))\n",
      "      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, readRaw(rel))))\n",
      "test-order-brand-owner-046.mjs:051-hunk-2"
    ],
    [
      "      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, stripRealLimit051Later(BUILDER_PAGE, rawPage)))),\n",
      "      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, rawPage))),\n",
      "test-order-brand-owner-046.mjs:051-hunk-3"
    ]
  ],
  "scripts/test-order-build-guard-054.mjs": [
    [
      "import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'\n",
      "",
      "test-order-build-guard-054.mjs:051-hunk-1"
    ],
    [
      "    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, text)))) : text\n",
      "    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, text))) : text\n",
      "test-order-build-guard-054.mjs:051-hunk-2"
    ],
    [
      "    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n",
      "    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))\n",
      "test-order-build-guard-054.mjs:051-hunk-3"
    ],
    [
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, stripRealLimit051Later(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))))))\n",
      "  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE)))))\n",
      "test-order-build-guard-054.mjs:051-hunk-4"
    ],
    [
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n",
      "  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))\n",
      "test-order-build-guard-054.mjs:051-hunk-5"
    ],
    [
      "  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n",
      "  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, readFile(rel)))))\n",
      "test-order-build-guard-054.mjs:051-hunk-6"
    ]
  ],
  "scripts/test-order-director-locks-047.mjs": [
    [
      "  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  // 1. lib/director-rest-entitlement.ts and app/builder/page.tsx match base da118b13 byte-for-byte\n",
      "  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n  // 1. lib/director-rest-entitlement.ts and app/builder/page.tsx match base da118b13 byte-for-byte\n",
      "test-order-director-locks-047.mjs:051-hunk-1"
    ],
    [
      "    stripStopCapability057Later('app/builder/page.tsx', stripRealLimit051Later('app/builder/page.tsx', readRaw('app/builder/page.tsx'))),\n",
      "    stripStopCapability057Later('app/builder/page.tsx', readRaw('app/builder/page.tsx')),\n",
      "test-order-director-locks-047.mjs:051-hunk-2"
    ],
    [
      "  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')\n",
      "  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')\n",
      "test-order-director-locks-047.mjs:051-hunk-3"
    ],
    [
      "    const current = stripStopCapability057Later(rel, stripRealLimit051Later(rel, readRaw(rel)))\n",
      "    const current = stripStopCapability057Later(rel, readRaw(rel))\n",
      "test-order-director-locks-047.mjs:051-hunk-4"
    ]
  ],
  "scripts/test-order-stop-capability-057.mjs": [
    [
      "import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'\n",
      "",
      "test-order-stop-capability-057.mjs:051-hunk-1"
    ],
    [
      "    const cur = stripRealLimit051Later(rel, readFile(rel))\n",
      "    const cur = readFile(rel)\n",
      "test-order-stop-capability-057.mjs:051-hunk-2"
    ]
  ],
  "scripts/test-order-stop-only-028.mjs": [
    [
      "import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'\n",
      "",
      "test-order-stop-only-028.mjs:051-hunk-1"
    ],
    [
      "  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8'))), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)\n",
      "  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8')), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)\n",
      "test-order-stop-only-028.mjs:051-hunk-2"
    ],
    [
      "const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE)))\n",
      "const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE))\n",
      "test-order-stop-only-028.mjs:051-hunk-3"
    ],
    [
      "    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel)))))\n",
      "    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, readFile(rel))))\n",
      "test-order-stop-only-028.mjs:051-hunk-4"
    ],
    [
      "    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel)))))\n",
      "    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, readFile(rel))))\n",
      "test-order-stop-only-028.mjs:051-hunk-5"
    ]
  ],
  "scripts/test-studio-agent-mode-wire.mjs": [
    [
      "import { stripRealLimit051Later, REAL_LIMIT_051_PRODUCT_FILES } from './studio-051-real-limit-strip.mjs' // LATER-CHANGES: registry read (PIECE-051)\n",
      "",
      "test-studio-agent-mode-wire.mjs:051-hunk-1"
    ],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && REAL_LIMIT_051_PRODUCT_FILES.includes(rel) ? stripRealLimit051Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-051)\n",
      "",
      "test-studio-agent-mode-wire.mjs:051-hunk-2"
    ]
  ],
  "scripts/test-studio-billing-l5.mjs": [
    [
      "  assert.equal(readNow(S.BILLING_L5_WALLET_DEBIT_ALREADY.file).split('\\n')[S.BILLING_L5_WALLET_DEBIT_ALREADY.line - 1].includes(S.BILLING_L5_WALLET_DEBIT_ALREADY.has), true, 'no wallet-debit draft is needed: dev already switches on WALLET_DEBIT_SOURCE there')\n",
      "  assert.equal(read(S.BILLING_L5_WALLET_DEBIT_ALREADY.file).split('\\n')[S.BILLING_L5_WALLET_DEBIT_ALREADY.line - 1].includes(S.BILLING_L5_WALLET_DEBIT_ALREADY.has), true, 'no wallet-debit draft is needed: dev already switches on WALLET_DEBIT_SOURCE there')\n",
      "test-studio-billing-l5.mjs:051-hunk-1"
    ]
  ],
  "hooks/use-studio-flow-control.ts": [
    [
      "  stopAwaiting: () => void\n  sessionKey: string | null | undefined\n  onStopFailed: () => void\n  /** Piece 051 (REPAIR-GEMINI-C): true while strict Resume check is pending. */\n  resumeChecking?: boolean\n  /** Piece 051 (REPAIR-GEMINI-C): returns the originating pending Resume metadata while checking. */\n  getPendingResume?: () => { requestId: string; sessionId: string; buildId: string | null } | null\n}\n\nexport interface StudioFlowControl {\n",
      "  stopAwaiting: () => void\n  sessionKey: string | null | undefined\n  onStopFailed: () => void\n}\n\nexport interface StudioFlowControl {\n",
      "use-studio-flow-control.ts:051-hunk-1"
    ],
    [
      "  rebuild: () => void\n  /** The viewer reported the slide it is on (0-based). */\n  noteSlideChange: (index: number) => void\n  /** Piece 051 (REPAIR-GEMINI-C): completes a deferred pending Resume after auth_refreshed dispatch. */\n  onResumeDispatched?: (buildId: string | null, requestId: string) => void\n  /** Piece 051 (REPAIR-GEMINI-C): discards pending Resume draft capture without altering live draft. */\n  clearPendingResume?: () => void\n}\n\nconst INITIAL_SIGNALS = initialFlowSignals()\n",
      "  rebuild: () => void\n  /** The viewer reported the slide it is on (0-based). */\n  noteSlideChange: (index: number) => void\n}\n\nconst INITIAL_SIGNALS = initialFlowSignals()\n",
      "use-studio-flow-control.ts:051-hunk-2"
    ],
    [
      "  const [amendTick, setAmendTick] = useState(0)\n  const sentRef = useRef<number | null>(null)\n  const resumedWithRef = useRef<string | null>(null)\n  const pendingResumeRef = useRef<{\n    requestId: string\n    sessionKey: string | null\n    buildId: string | null\n    capturedDraft: string\n    instructions?: string\n  } | null>(null)\n\n  // The socket hook shows the frames here (lib flowBus): only with their flags on, and not once the page is gone.\n  flowBus.focus = !STUDIO_FLOW_FOCUS_ENABLED ? null : frame => runFocus(flowFocusEventFromFrame(frame))\n",
      "  const [amendTick, setAmendTick] = useState(0)\n  const sentRef = useRef<number | null>(null)\n  const resumedWithRef = useRef<string | null>(null)\n\n  // The socket hook shows the frames here (lib flowBus): only with their flags on, and not once the page is gone.\n  flowBus.focus = !STUDIO_FLOW_FOCUS_ENABLED ? null : frame => runFocus(flowFocusEventFromFrame(frame))\n",
      "use-studio-flow-control.ts:051-hunk-3"
    ],
    [
      "  useEffect(() => {\n    if (!amendOn) return\n    resumedWithRef.current = null\n    pendingResumeRef.current = null\n    setRebuildState(null)\n    setSignals(INITIAL_SIGNALS)\n  }, [amendOn, input.sessionKey])\n\n  // Discard pending Resume capture on build change or when strict checking settles/cancels.\n  useEffect(() => {\n    pendingResumeRef.current = null\n  }, [input.narration.buildId])\n\n  useEffect(() => {\n    if (input.resumeChecking === false) {\n      pendingResumeRef.current = null\n    }\n  }, [input.resumeChecking])\n\n  // \"Applied to slides 4–7.\" is a moment, not a state.\n  useEffect(() => {\n    if (!amendOn || signals.appliedTo === null || signals.appliedAt === null) return\n",
      "  useEffect(() => {\n    if (!amendOn) return\n    resumedWithRef.current = null\n    setRebuildState(null)\n    setSignals(INITIAL_SIGNALS)\n  }, [amendOn, input.sessionKey])\n\n  // \"Applied to slides 4–7.\" is a moment, not a state.\n  useEffect(() => {\n    if (!amendOn || signals.appliedTo === null || signals.appliedAt === null) return\n",
      "use-studio-flow-control.ts:051-hunk-4"
    ],
    [
      "\n  const resume = useCallback(() => {\n    const current = latestRef.current\n    if (current.resumeChecking || pendingResumeRef.current) return\n    const draft = current.draft\n    const instructions = flowResumeInstructions({ instructionsEnabled: STUDIO_FLOW_AMEND_INSTRUCTIONS_ENABLED, draft })\n    const buildId = current.narration.buildId\n",
      "\n  const resume = useCallback(() => {\n    const current = latestRef.current\n    const draft = current.draft\n    const instructions = flowResumeInstructions({ instructionsEnabled: STUDIO_FLOW_AMEND_INSTRUCTIONS_ENABLED, draft })\n    const buildId = current.narration.buildId\n",
      "use-studio-flow-control.ts:051-hunk-5"
    ],
    [
      "    const requestId = current.sendBuildControl('resume', buildId ?? undefined)\n    flowBus.instructions = undefined\n    if (!requestId) return\n    if (requestId === 'checking') {\n      const meta = current.getPendingResume?.()\n      if (meta && meta.requestId) {\n        pendingResumeRef.current = {\n          requestId: meta.requestId,\n          sessionKey: current.sessionKey ?? null,\n          buildId: buildId ?? null,\n          capturedDraft: draft,\n          instructions,\n        }\n      }\n      return\n    }\n    current.markControl('resume_requested', buildId, requestId)\n    // Director has the text now; leave nothing behind to be sent a second time (if it applies it to no slide, it comes back).\n    if (instructions) {\n",
      "    const requestId = current.sendBuildControl('resume', buildId ?? undefined)\n    flowBus.instructions = undefined\n    if (!requestId) return\n    current.markControl('resume_requested', buildId, requestId)\n    // Director has the text now; leave nothing behind to be sent a second time (if it applies it to no slide, it comes back).\n    if (instructions) {\n",
      "use-studio-flow-control.ts:051-hunk-6"
    ],
    [
      "    }\n  }, [])\n\n  const onResumeDispatched = useCallback((buildId: string | null, requestId: string) => {\n    const pending = pendingResumeRef.current\n    if (!pending) return\n    const current = latestRef.current\n    if (\n      pending.requestId !== requestId ||\n      pending.sessionKey !== (current.sessionKey ?? null) ||\n      pending.buildId !== (buildId ?? null)\n    ) {\n      return\n    }\n    pendingResumeRef.current = null\n    if (pending.instructions) {\n      resumedWithRef.current = pending.instructions\n      current.setDraft(value => (value === pending.capturedDraft ? '' : value))\n    }\n  }, [])\n\n  const clearPendingResume = useCallback(() => {\n    pendingResumeRef.current = null\n  }, [])\n\n  const rebuild = useCallback(() => {\n    pendingResumeRef.current = null\n    const current = latestRef.current\n    const text = current.draft.trim()\n    if (!text || !amendOn) return\n",
      "    }\n  }, [])\n\n  const rebuild = useCallback(() => {\n    const current = latestRef.current\n    const text = current.draft.trim()\n    if (!text || !amendOn) return\n",
      "use-studio-flow-control.ts:051-hunk-7"
    ],
    [
      "\n  if (!STUDIO_FLOW_FOCUS_ENABLED && !amendOn) return IDLE\n  const bar = STUDIO_FLOW_AMEND_ENABLED ? createElement(FlowAmendBar, { state: amend, onResume: resume, onRebuild: rebuild }) : null\n  return { bar, amend, resume, rebuild, noteSlideChange, onResumeDispatched, clearPendingResume }\n}\n",
      "\n  if (!STUDIO_FLOW_FOCUS_ENABLED && !amendOn) return IDLE\n  const bar = STUDIO_FLOW_AMEND_ENABLED ? createElement(FlowAmendBar, { state: amend, onResume: resume, onRebuild: rebuild }) : null\n  return { bar, amend, resume, rebuild, noteSlideChange }\n}\n",
      "use-studio-flow-control.ts:051-hunk-8"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let n = 0
  let i = 0
  while ((i = haystack.indexOf(needle, i)) !== -1) {
    n += 1
    i += needle.length
  }
  return n
}

export function stripRealLimit051(rel, text) {
  const pairs = REAL_LIMIT_051_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-051-real-limit-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}

export function stripRealLimit051Later(rel, text) {
  const pairs = REAL_LIMIT_051_PAIRS[rel]
  if (!pairs) return text
  const counts = pairs.map(([after]) => countOccurrences(text, after))
  if (counts.every(c => c === 0)) return text
  for (let i = 0; i < pairs.length; i += 1) {
    const [, , label] = pairs[i]
    const c = counts[i]
    assert.equal(c, 1, `stripRealLimit051Later (${rel} :: ${label}): expected exact 1 match, found ${c}`)
  }
  return stripRealLimit051(rel, text)
}

stripRealLimit051Later.stripFirst = true
