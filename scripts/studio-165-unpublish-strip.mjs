// Piece 165 ("Confirm that Unpublish closed the link", E05-15 / LT-14 / CA2-2574 §D / CA2-2576) exact-once reverse-hunk strip helper.
// Reverses ONLY the exact Piece 165 hunks back to verified Commit 1 base 02990d17f86fc50594be8e730687850910a78e90 in memory, so historical
// base-commit and strip-chain proofs stay 100% green without altering saved fixtures.
// Plain node, zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.
import assert from "node:assert/strict"

export const UNPUBLISH_165_BASE_COMMIT = "02990d17f86fc50594be8e730687850910a78e90"
export const UNPUBLISH_165_PRODUCT_FILES = [
  "app/p/[slug]/page.tsx",
  "lib/publish/layout.ts",
  "lib/publish/revoke.ts",
  "app/api/publish/[slug]/route.ts",
  "components/publish-dialog.tsx"
]
export const UNPUBLISH_165_SCOPE_FILES = new Set([
  ...UNPUBLISH_165_PRODUCT_FILES,
  "scripts/studio-165-unpublish-strip.mjs",
  "scripts/test-order-unpublish-165.mjs",
  "scripts/studio-later-changes.mjs",
  "scripts/test-order-close-deck-058.mjs",
  "scripts/test-order-frozen-link-052.mjs",
  "scripts/test-order-silent-publish-088.mjs",
  "scripts/test-order-owner-chain-020.mjs",
  "scripts/test-studio-p2-publish.mjs",
  "scripts/test-studio-row5-server-auth.mjs",
])

export const UNPUBLISH_165_PAIRS = {
  "app/p/[slug]/page.tsx": [
    [
      "export const dynamic = 'force-dynamic'\n\nfunction isStudioUnpublishAlwaysClosesEnabled(): boolean {\n  if (typeof window !== 'undefined') return false\n  try {\n    return typeof process !== 'undefined' && process.env?.STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED === 'true'\n  } catch {\n    return false\n  }\n}\n\ninterface PublishedDeckPageProps {\n  params: Promise<{ slug: string }>",
      "export const dynamic = 'force-dynamic'\n\ninterface PublishedDeckPageProps {\n  params: Promise<{ slug: string }>",
      "page.tsx:165-hunk-1"
    ],
    [
      "  }\n\n  if (isStudioUnpublishAlwaysClosesEnabled()) {\n    const deckId = deck.id\n    try {\n      const { after } = await import('next/server')\n      after(async () => {\n        try {\n          await prisma.$transaction([\n            prisma.$executeRaw`SELECT set_config('idle_in_transaction_session_timeout', '2000', true), set_config('lock_timeout', '1000', true)`,\n            prisma.$executeRaw`UPDATE fe_published_decks SET view_count = view_count + 1 WHERE id = ${deckId}`,\n          ])\n        } catch {\n          // Keep view-count failures isolated from page rendering and response completion\n        }\n      })\n    } catch {\n      // Keep view-count scheduling failures isolated from page rendering\n    }\n  } else {\n    // Fire-and-forget view counter — rendering never waits on (or fails with) it\n    prisma.publishedDeck\n      .update({ where: { id: deck.id }, data: { viewCount: { increment: 1 } } })\n      .catch(() => {})\n  }\n\n  const ownerName = deck.user?.name?.trim() || 'the deck owner'",
      "  }\n\n  // Fire-and-forget view counter — rendering never waits on (or fails with) it\n  prisma.publishedDeck\n    .update({ where: { id: deck.id }, data: { viewCount: { increment: 1 } } })\n    .catch(() => {})\n\n  const ownerName = deck.user?.name?.trim() || 'the deck owner'",
      "page.tsx:165-hunk-2"
    ]
  ],
  "lib/publish/layout.ts": [
    [
      "}\n\nexport const STUDIO_UNPUBLISH_ALWAYS_CLOSES_FLAG = 'STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED'\n\n/** Exact \"true\" server-side gate (default OFF). Always false in browser contexts. */\nexport function isStudioUnpublishAlwaysClosesEnabled(\n  env: Record<string, string | undefined> | null | undefined =\n    typeof process !== 'undefined' ? process.env : undefined,\n): boolean {\n  if (typeof window !== 'undefined') return false\n  return Boolean(env && env[STUDIO_UNPUBLISH_ALWAYS_CLOSES_FLAG] === 'true')\n}\n\n/** Hard ceiling per snapshot delete call when STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED is on. */\nexport const SNAPSHOT_DELETE_TIMEOUT_MS = 10_000\n\nexport interface DeleteResult {\n  /** true only when the snapshot is confirmed gone from the Layout Service */",
      "}\n\nexport interface DeleteResult {\n  /** true only when the snapshot is confirmed gone from the Layout Service */",
      "layout.ts:165-hunk-1"
    ],
    [
      "  ownerUserId?: string,\n): Promise<DeleteResult> {\n  const bounded = isStudioUnpublishAlwaysClosesEnabled()\n  const controller = bounded ? new AbortController() : null\n  const timer = controller ? setTimeout(() => controller.abort(), SNAPSHOT_DELETE_TIMEOUT_MS) : null\n  try {\n    const deleteInit: { method: string; headers: Record<string, string>; signal?: AbortSignal } = {\n      method: 'DELETE',\n      headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n      ...(controller ? { signal: controller.signal } : {}),\n    }\n    const owner = cleanPublishOwnerUserId(ownerUserId)",
      "  ownerUserId?: string,\n): Promise<DeleteResult> {\n  try {\n    const deleteInit: { method: string; headers: Record<string, string> } = {\n      method: 'DELETE',\n      headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }, // ROW5-SERVER-AUTH\n    }\n    const owner = cleanPublishOwnerUserId(ownerUserId)",
      "layout.ts:165-hunk-2"
    ],
    [
      "      deleteInit\n    )\n    if (response.ok || response.status === 404) {\n      if (bounded && typeof response.text === 'function') {\n        await response.text()\n      }\n      return { ok: true }\n    }\n    console.error('[Publish] Snapshot delete failed:', presentationId, response.status)\n    return { ok: false }",
      "      deleteInit\n    )\n    if (response.ok || response.status === 404) return { ok: true }\n    console.error('[Publish] Snapshot delete failed:', presentationId, response.status)\n    return { ok: false }",
      "layout.ts:165-hunk-3"
    ],
    [
      "    console.error('[Publish] Snapshot delete error:', presentationId, error)\n    return { ok: false }\n  } finally {\n    if (timer !== null) clearTimeout(timer)\n  }\n}",
      "    console.error('[Publish] Snapshot delete error:', presentationId, error)\n    return { ok: false }\n  }\n}",
      "layout.ts:165-hunk-4"
    ],
    [
      "  const unique = Array.from(new Set(ids))\n  const stillStale: string[] = []\n  if (isStudioUnpublishAlwaysClosesEnabled()) {\n    const outcomes = await Promise.allSettled(\n      unique.map((id) => deletePresentationSnapshot(id, ownerUserId))\n    )\n    outcomes.forEach((outcome, index) => {\n      if (outcome.status !== 'fulfilled' || !outcome.value?.ok) {\n        stillStale.push(unique[index])\n      }\n    })\n  } else {\n    await Promise.all(\n      unique.map(async (id) => {\n        const { ok } = await deletePresentationSnapshot(id, ownerUserId)\n        if (!ok) stillStale.push(id)\n      })\n    )\n  }\n  // A growing backlog means revocation DELETEs keep failing — surface it loudly\n  // for operators instead of accumulating silently. Do NOT cap or discard ids",
      "  const unique = Array.from(new Set(ids))\n  const stillStale: string[] = []\n  await Promise.all(\n    unique.map(async (id) => {\n      const { ok } = await deletePresentationSnapshot(id, ownerUserId)\n      if (!ok) stillStale.push(id)\n    })\n  )\n  // A growing backlog means revocation DELETEs keep failing — surface it loudly\n  // for operators instead of accumulating silently. Do NOT cap or discard ids",
      "layout.ts:165-hunk-5"
    ]
  ],
  "lib/publish/revoke.ts": [
    [
      "import {\n  deletePresentationSnapshot,\n  isStudioUnpublishAlwaysClosesEnabled,\n  retryDeleteStaleSnapshots,\n} from '@/lib/publish/layout';",
      "import {\n  deletePresentationSnapshot,\n  retryDeleteStaleSnapshots,\n} from '@/lib/publish/layout';",
      "revoke.ts:165-hunk-1"
    ],
    [
      "}\n\nexport const UNPUBLISH_LOCK_TIMEOUT_MS = 3_000;\nexport const UNPUBLISH_MAX_ATTEMPTS = 3;\nexport const UNPUBLISH_RETRY_DELAY_MS = 1_000;\nexport const LINK_STILL_OPEN_CODE = 'LINK_STILL_OPEN' as const;\nexport const LINK_STILL_OPEN_ERROR = 'The link is still open. Please try again.';\n\nexport interface RevokePublishedDeckInput {\n  prismaClient?: any;\n  deck: {\n    id: string;\n    userId?: string;\n    slug?: string;\n    version: number;\n    snapshotPresentationId: string;",
      "}\n\nexport interface RevokePublishedDeckInput {\n  prismaClient?: any;\n  deck: {\n    id: string;\n    version: number;\n    snapshotPresentationId: string;",
      "revoke.ts:165-hunk-2"
    ],
    [
      "  | {\n      ok: false;\n      status: 404 | 409 | 500 | 503;\n      error: string;\n      code?: typeof LINK_STILL_OPEN_CODE;\n    };\n\nasync function revokePublishedDeckAlwaysCloses({\n  prismaClient = prisma,\n  deck,\n  ownerUserId,\n  preserveRevokedAt = false,\n  awaitQaTeardown = false,\n}: RevokePublishedDeckInput): Promise<RevokePublishedDeckResult> {\n  const targetId = deck.id;\n  const targetOwnerId = deck.userId ?? ownerUserId;\n  const targetSlug = deck.slug;\n  const targetVersion = deck.version;\n  const targetSnapshotId = deck.snapshotPresentationId;\n  const startedAlreadyRevoked = Boolean(deck.revokedAt);\n\n  const matchesIdentity = (row: any): boolean => {\n    if (!row || row.id !== targetId) return false;\n    if (row.userId !== undefined && row.userId !== targetOwnerId) return false;\n    if (targetSlug !== undefined && row.slug !== targetSlug) return false;\n    if (row.snapshotPresentationId !== targetSnapshotId) return false;\n    return true;\n  };\n\n  const isSameLivePublication = (row: any): boolean =>\n    matchesIdentity(row) && !row.revokedAt;\n\n  const isConfirmedTargetRevocation = (row: any): boolean => {\n    if (!matchesIdentity(row) || !row.revokedAt) return false;\n    if (!startedAlreadyRevoked) return true;\n    const stale = Array.isArray(row.staleSnapshotIds) ? row.staleSnapshotIds : [];\n    return row.version > targetVersion || !targetSnapshotId || stale.includes(targetSnapshotId);\n  };\n\n  let current = deck;\n  let confirmedRevoked: any = null;\n\n  for (let attempt = 0; attempt < UNPUBLISH_MAX_ATTEMPTS; attempt++) {\n    const existingStale = Array.isArray(current.staleSnapshotIds) ? current.staleSnapshotIds : [];\n    const stagedStale = targetSnapshotId\n      ? Array.from(new Set([...existingStale, targetSnapshotId]))\n      : Array.from(new Set(existingStale));\n\n    const updateData = {\n      revokedAt: preserveRevokedAt && current.revokedAt ? current.revokedAt : new Date(),\n      ...(awaitQaTeardown\n        ? {}\n        : {\n            qaCorpusStatus: 'none',\n            qaCorpusVersion: null,\n          }),\n      ...(isLegacyCorpusStatus(current.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),\n      staleSnapshotIds: stagedStale,\n      version: { increment: 1 },\n    };\n\n    let writeCount = 0;\n    let writeFailed = false;\n    try {\n      if (typeof prismaClient?.$transaction !== 'function') {\n        throw new Error('Closing write transaction unavailable');\n      }\n      const res = await prismaClient.$transaction(async (tx: any) => {\n        if (typeof tx?.$executeRaw !== 'function') {\n          throw new Error('Closing write lock_timeout unavailable');\n        }\n        await tx.$executeRaw`SELECT set_config('lock_timeout', '3000', true)`;\n        return tx.publishedDeck.updateMany({\n          where: {\n            id: current.id,\n            version: current.version,\n            ...(current.userId !== undefined ? { userId: targetOwnerId } : {}),\n            ...(targetSlug !== undefined ? { slug: targetSlug } : {}),\n            snapshotPresentationId: targetSnapshotId,\n          },\n          data: updateData,\n        });\n      });\n      writeCount = res?.count ?? 0;\n    } catch {\n      writeFailed = true;\n    }\n\n    if (!writeFailed && writeCount > 0) {\n      let readBack: any = null;\n      try {\n        readBack = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });\n      } catch {\n        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n      }\n      if (!readBack) {\n        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n      }\n      if (!matchesIdentity(readBack)) {\n        return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n      }\n      if (!readBack.revokedAt) {\n        return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n      }\n      confirmedRevoked = readBack;\n      break;\n    }\n\n    if (attempt < UNPUBLISH_MAX_ATTEMPTS - 1) {\n      await new Promise((resolve) => setTimeout(resolve, UNPUBLISH_RETRY_DELAY_MS));\n    }\n\n    let fresh: any = null;\n    try {\n      fresh = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });\n    } catch {\n      return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n    }\n    if (!fresh) {\n      return { ok: false, status: 404, error: 'Published deck not found' };\n    }\n    if (fresh.revokedAt) {\n      if (isConfirmedTargetRevocation(fresh)) {\n        confirmedRevoked = fresh;\n        break;\n      }\n      if (!matchesIdentity(fresh)) {\n        return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n      }\n      current = fresh;\n      continue;\n    }\n    if (!isSameLivePublication(fresh)) {\n      return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n    }\n    current = fresh;\n  }\n\n  if (!confirmedRevoked) {\n    return {\n      ok: false,\n      status: 503,\n      code: LINK_STILL_OPEN_CODE,\n      error: LINK_STILL_OPEN_ERROR,\n    };\n  }\n\n  // Confirmed revocation read back; now start all snapshot deletions together in parallel (bounded at 10s).\n  const idsToReap = Array.from(\n    new Set(Array.isArray(confirmedRevoked.staleSnapshotIds) ? confirmedRevoked.staleSnapshotIds : []),\n  ) as string[];\n  const stillStale =\n    idsToReap.length > 0 ? await retryDeleteStaleSnapshots(idsToReap, targetId, ownerUserId) : [];\n  const confirmedGone = new Set(idsToReap.filter((sid) => !stillStale.includes(sid)));\n\n  if (confirmedGone.size > 0) {\n    for (let attempt = 0; attempt < 2; attempt++) {\n      const fresh =\n        attempt === 0\n          ? confirmedRevoked\n          : await prismaClient.publishedDeck.findUnique({ where: { id: targetId } }).catch(() => null);\n      if (!fresh || !fresh.revokedAt || !matchesIdentity(fresh)) {\n        break;\n      }\n      const curStale = Array.isArray(fresh.staleSnapshotIds) ? fresh.staleSnapshotIds : [];\n      const nextStale = curStale.filter((sid: string) => !confirmedGone.has(sid));\n      if (nextStale.length === curStale.length) {\n        break;\n      }\n      const updated = await prismaClient.publishedDeck\n        .updateMany({\n          where: { id: fresh.id, version: fresh.version },\n          data: {\n            staleSnapshotIds: nextStale,\n            version: { increment: 1 },\n          },\n        })\n        .catch(() => ({ count: 0 }));\n      if (updated.count > 0) break;\n    }\n  }\n\n  let revoked: any = null;\n  try {\n    revoked = await prismaClient.publishedDeck.findUnique({ where: { id: targetId } });\n  } catch {\n    return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n  }\n  if (!revoked) {\n    return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n  }\n  if (!revoked.revokedAt || !matchesIdentity(revoked)) {\n    return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n  }\n\n  const remainingStale = Array.isArray(revoked.staleSnapshotIds)\n    ? revoked.staleSnapshotIds.length\n    : 0;\n  const snapshotDeleted = remainingStale === 0;\n\n  let qaTornDown = true;\n  let finalDeck = revoked;\n  if (awaitQaTeardown) {\n    const hadQaSigns = hasPendingQaCorpus(deck) || hasPendingQaCorpus(revoked);\n    const deletedCorpus = await deleteQaCorpusForClose(revoked.id, {\n      allowNotFound: !hadQaSigns,\n    });\n    if (!deletedCorpus) {\n      qaTornDown = false;\n    } else if (hadQaSigns) {\n      let savedCompletion = false;\n      let qaCurrent = revoked;\n      try {\n        for (let attempt = 0; attempt < 2 && !savedCompletion; attempt++) {\n          if (!qaCurrent.revokedAt || !matchesIdentity(qaCurrent)) {\n            return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n          }\n          const cleared = await prismaClient.publishedDeck.updateMany({\n            where: { id: qaCurrent.id, version: qaCurrent.version },\n            data: {\n              qaEnabled: false,\n              qaAutoAnswer: false,\n              qaCorpusStatus: 'none',\n              qaCorpusVersion: null,\n              version: { increment: 1 },\n            },\n          });\n          if (cleared.count > 0) {\n            savedCompletion = true;\n            const afterClear = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });\n            if (!afterClear) {\n              return { ok: false, status: 503, code: LINK_STILL_OPEN_CODE, error: LINK_STILL_OPEN_ERROR };\n            }\n            if (!afterClear.revokedAt || !matchesIdentity(afterClear)) {\n              return { ok: false, status: 409, error: 'Publish state changed, please retry' };\n            }\n            finalDeck = afterClear;\n            break;\n          }\n          const fresh = await prismaClient.publishedDeck.findUnique({ where: { id: qaCurrent.id } });\n          if (!fresh) break;\n          qaCurrent = fresh;\n        }\n      } catch {\n        savedCompletion = false;\n      }\n      qaTornDown = savedCompletion;\n    }\n  }\n\n  return {\n    ok: true,\n    deck: finalDeck,\n    snapshotDeleted,\n    remainingStale,\n    qaTornDown,\n  };\n}\n\n/**",
      "  | {\n      ok: false;\n      status: 404 | 409 | 500;\n      error: string;\n    };\n\n/**",
      "revoke.ts:165-hunk-3"
    ],
    [
      "  awaitQaTeardown = false,\n}: RevokePublishedDeckInput): Promise<RevokePublishedDeckResult> {\n  if (isStudioUnpublishAlwaysClosesEnabled()) {\n    return revokePublishedDeckAlwaysCloses({\n      prismaClient,\n      deck,\n      ownerUserId,\n      preserveRevokedAt,\n      awaitQaTeardown,\n    });\n  }\n\n  let current = deck;\n  let revokedCount = 0;",
      "  awaitQaTeardown = false,\n}: RevokePublishedDeckInput): Promise<RevokePublishedDeckResult> {\n  let current = deck;\n  let revokedCount = 0;",
      "revoke.ts:165-hunk-4"
    ]
  ],
  "app/api/publish/[slug]/route.ts": [
    [
      "  getLayoutServiceBaseUrl,\n  isStudioFrozenRotationEnabled,\n  isStudioUnpublishAlwaysClosesEnabled,\n  retryDeleteStaleSnapshots,\n} from '@/lib/publish/layout';",
      "  getLayoutServiceBaseUrl,\n  isStudioFrozenRotationEnabled,\n  retryDeleteStaleSnapshots,\n} from '@/lib/publish/layout';",
      "route.ts:165-hunk-1"
    ],
    [
      "    if (existing.userId !== user.id) {\n      return NextResponse.json(\n        { error: 'Forbidden' },\n        { status: 403 }\n      );\n    }\n\n    if (isStudioUnpublishAlwaysClosesEnabled()) {\n      const body = typeof req?.json === 'function' ? await req.json().catch(() => null) : null;\n      const targetDeckId =\n        body && typeof body === 'object' && !Array.isArray(body) && typeof body.deckId === 'string' && body.deckId.length > 0\n          ? body.deckId\n          : null;\n      const targetSnapshotId =\n        body && typeof body === 'object' && !Array.isArray(body) && typeof body.snapshotPresentationId === 'string' && body.snapshotPresentationId.length > 0\n          ? body.snapshotPresentationId\n          : null;\n      if (\n        !targetDeckId ||\n        !targetSnapshotId ||\n        targetDeckId !== existing.id ||\n        targetSnapshotId !== existing.snapshotPresentationId ||\n        Boolean(existing.revokedAt)\n      ) {\n        return NextResponse.json(\n          { error: 'Publish state changed, please retry' },\n          { status: 409 }\n        );\n      }\n    }\n\n    const revokeResult = await revokePublishedDeck({",
      "    if (existing.userId !== user.id) {\n      return NextResponse.json(\n        { error: 'Forbidden' },\n        { status: 403 }\n      );\n    }\n\n    const revokeResult = await revokePublishedDeck({",
      "route.ts:165-hunk-1b"
    ],
    [
      "    if (!revokeResult.ok) {\n      return NextResponse.json(\n        {\n          error: revokeResult.error,\n          ...(revokeResult.code ? { code: revokeResult.code } : {}),\n        },\n        { status: revokeResult.status }\n      );",
      "    if (!revokeResult.ok) {\n      return NextResponse.json(\n        { error: revokeResult.error },\n        { status: revokeResult.status }\n      );",
      "route.ts:165-hunk-2"
    ],
    [
      "    // security boundary — but leaving a corpus behind for a deck the owner\n    // deliberately revoked is not a defensible default.\n    if (isStudioUnpublishAlwaysClosesEnabled()) {\n      const revokedId = revoked.id;\n      const revokedOwnerId = revoked.userId;\n      const revokedSlug = revoked.slug;\n      const revokedSnapshotId = revoked.snapshotPresentationId;\n      after(async () => {\n        try {\n          const latest = await prisma.publishedDeck.findUnique({ where: { id: revokedId } });\n          if (\n            !latest ||\n            !latest.revokedAt ||\n            latest.userId !== revokedOwnerId ||\n            latest.slug !== revokedSlug ||\n            latest.snapshotPresentationId !== revokedSnapshotId\n          ) {\n            return;\n          }\n          await teardownQaCorpus(revokedId);\n        } catch {\n          // Keep post-response corpus teardown isolated\n        }\n      });\n    } else {\n      after(() => teardownQaCorpus(revoked.id));\n    }\n\n    return NextResponse.json({",
      "    // security boundary — but leaving a corpus behind for a deck the owner\n    // deliberately revoked is not a defensible default.\n    after(() => teardownQaCorpus(revoked.id));\n\n    return NextResponse.json({",
      "route.ts:165-hunk-3"
    ]
  ],
  "components/publish-dialog.tsx": [
    [
      "const PASSCODE_TOO_LONG_ERROR = 'Passcode must be 128 characters or fewer.'\nconst CLEANUP_PENDING_ERROR = 'Old access may still work. Retry removal.'\nconst LINK_STILL_OPEN_CODE = 'LINK_STILL_OPEN'\nconst LINK_STILL_OPEN_ERROR = 'The link is still open. Please try again.'\n\ntype LinkStillOpenTarget = {\n  sessionId: string\n  id: string\n  slug: string\n  snapshotPresentationId: string\n  version: number\n}\n\nconst matchesLinkStillOpenTarget = (\n  deck: SerializedPublishedDeck | null | undefined,\n  target: LinkStillOpenTarget | null,\n  currentSessionId?: string,\n): boolean =>\n  Boolean(\n    deck &&\n      !deck.revokedAt &&\n      target &&\n      (currentSessionId === undefined || target.sessionId === currentSessionId) &&\n      deck.id === target.id &&\n      deck.slug === target.slug &&\n      deck.snapshotPresentationId === target.snapshotPresentationId &&\n      typeof deck.version === 'number' &&\n      deck.version >= target.version\n  )\n\nexport interface PublishControlsProps {",
      "const PASSCODE_TOO_LONG_ERROR = 'Passcode must be 128 characters or fewer.'\nconst CLEANUP_PENDING_ERROR = 'Old access may still work. Retry removal.'\n\nexport interface PublishControlsProps {",
      "publish-dialog.tsx:165-hunk-1"
    ],
    [
      "  const [isRotating, setIsRotating] = useState(false)\n  const [isUnpublishing, setIsUnpublishing] = useState(false)\n  const [linkStillOpenTarget, setLinkStillOpenTargetState] = useState<LinkStillOpenTarget | null>(null)\n  const linkStillOpenTargetRef = React.useRef<LinkStillOpenTarget | null>(null)\n  const currentRecordRef = React.useRef<SerializedPublishedDeck | null>(record)\n  currentRecordRef.current = record\n  const currentSessionIdRef = React.useRef(sessionId)\n  currentSessionIdRef.current = sessionId\n  const currentOpenRef = React.useRef(open)\n  currentOpenRef.current = open\n  const mountedRef = React.useRef(true)\n  const dialogGenerationRef = React.useRef(0)\n  const prevDialogKeyRef = React.useRef({ open, sessionId })\n  if (\n    prevDialogKeyRef.current.open !== open ||\n    prevDialogKeyRef.current.sessionId !== sessionId\n  ) {\n    prevDialogKeyRef.current = { open, sessionId }\n    dialogGenerationRef.current += 1\n  }\n  useEffect(() => {\n    mountedRef.current = true\n    return () => {\n      mountedRef.current = false\n    }\n  }, [])\n  const isStaleDialogRequest = useCallback(\n    (reqSessionId: string, reqGen: number) =>\n      !mountedRef.current ||\n      !currentOpenRef.current ||\n      currentSessionIdRef.current !== reqSessionId ||\n      dialogGenerationRef.current !== reqGen,\n    [],\n  )\n  const setLinkStillOpenTarget = useCallback(\n    (\n      next:\n        | LinkStillOpenTarget\n        | null\n        | ((prev: LinkStillOpenTarget | null) => LinkStillOpenTarget | null),\n    ) => {\n      if (typeof next === 'function') {\n        const resolved = next(linkStillOpenTargetRef.current)\n        linkStillOpenTargetRef.current = resolved\n        setLinkStillOpenTargetState(resolved)\n        return\n      }\n      linkStillOpenTargetRef.current = next\n      setLinkStillOpenTargetState(next)\n    },\n    [],\n  )\n  const [isRetryingCleanup, setIsRetryingCleanup] = useState(false)\n  const [cleanupPending, setCleanupPending] = useState(false)",
      "  const [isRotating, setIsRotating] = useState(false)\n  const [isUnpublishing, setIsUnpublishing] = useState(false)\n  const [isRetryingCleanup, setIsRetryingCleanup] = useState(false)\n  const [cleanupPending, setCleanupPending] = useState(false)",
      "publish-dialog.tsx:165-hunk-2"
    ],
    [
      "\n  const isLive = Boolean(record && !record.revokedAt)\n  const activeLinkStillOpenTarget =\n    isLive && matchesLinkStillOpenTarget(record, linkStillOpenTarget, sessionId)\n      ? linkStillOpenTarget\n      : null\n  const isStale = staleness === 'stale'\n  const busy = isPublishing || savingField !== null || isRotating || isUnpublishing || isRetryingCleanup",
      "\n  const isLive = Boolean(record && !record.revokedAt)\n  const isStale = staleness === 'stale'\n  const busy = isPublishing || savingField !== null || isRotating || isUnpublishing || isRetryingCleanup",
      "publish-dialog.tsx:165-hunk-3"
    ],
    [
      "      setPasscode('')\n      setCleanupPending(false)\n      setLinkStillOpenTarget(null)\n      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n      return\n    }\n    setLinkStillOpenTarget((prev) =>\n      matchesLinkStillOpenTarget(deck, prev, currentSessionIdRef.current) ? prev : null\n    )\n    setVisibility((deck.visibility as PublishVisibility) || 'unlisted')\n    setAllowPdf(deck.allowPdf)\n    setAllowPptx(deck.allowPptx)\n    setPasscode('')\n  }, [setLinkStillOpenTarget])\n\n  // Load the current publish state whenever the dialog opens, in TWO decoupled",
      "      setPasscode('')\n      setCleanupPending(false)\n      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n      return\n    }\n    setVisibility((deck.visibility as PublishVisibility) || 'unlisted')\n    setAllowPdf(deck.allowPdf)\n    setAllowPptx(deck.allowPptx)\n    setPasscode('')\n  }, [])\n\n  // Load the current publish state whenever the dialog opens, in TWO decoupled",
      "publish-dialog.tsx:165-hunk-4"
    ],
    [
      "      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n      setIsUnpublishing(false)\n      setLinkStillOpenTarget(null)\n      return\n    }",
      "      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n      return\n    }",
      "publish-dialog.tsx:165-hunk-5"
    ],
    [
      "    setIsLoading(true)\n    setLoadError(false)\n    setConfirmUnpublish(false)\n    setConfirmRotate(false)\n    setIsUnpublishing(false)\n    setLinkStillOpenTarget(null)\n    setStaleness('checking')\n    setCurrentSlideCount(null)",
      "    setIsLoading(true)\n    setLoadError(false)\n    setStaleness('checking')\n    setCurrentSlideCount(null)",
      "publish-dialog.tsx:165-hunk-6"
    ],
    [
      "      cancelled = true\n    }\n  }, [open, sessionId, reloadToken, syncFormFromRecord, setLinkStillOpenTarget])\n\n  // A revoked record keeps its passcode hash, so republishing a restricted",
      "      cancelled = true\n    }\n  }, [open, sessionId, reloadToken, syncFormFromRecord])\n\n  // A revoked record keeps its passcode hash, so republishing a restricted",
      "publish-dialog.tsx:165-hunk-7"
    ],
    [
      "    (deck: SerializedPublishedDeck, sent: Record<string, unknown>) => {\n      setRecord(deck)\n      setLinkStillOpenTarget((prev) =>\n        matchesLinkStillOpenTarget(deck, prev, currentSessionIdRef.current) ? prev : null\n      )\n      if (sent.visibility !== undefined) setVisibility(deck.visibility as PublishVisibility)\n      if (sent.allowPdf !== undefined) setAllowPdf(deck.allowPdf)",
      "    (deck: SerializedPublishedDeck, sent: Record<string, unknown>) => {\n      setRecord(deck)\n      if (sent.visibility !== undefined) setVisibility(deck.visibility as PublishVisibility)\n      if (sent.allowPdf !== undefined) setAllowPdf(deck.allowPdf)",
      "publish-dialog.tsx:165-hunk-8"
    ],
    [
      "      if (sent.passcode !== undefined) setPasscode('')\n    },\n    [setLinkStillOpenTarget]\n  )\n",
      "      if (sent.passcode !== undefined) setPasscode('')\n    },\n    []\n  )\n",
      "publish-dialog.tsx:165-hunk-9"
    ],
    [
      "      const publishCleanupPending = published.snapshotDeleted === false\n      setRecord(deck)\n      setLinkStillOpenTarget(null)\n      syncFormFromRecord(deck)\n      setCleanupPending(publishCleanupPending)",
      "      const publishCleanupPending = published.snapshotDeleted === false\n      setRecord(deck)\n      syncFormFromRecord(deck)\n      setCleanupPending(publishCleanupPending)",
      "publish-dialog.tsx:165-hunk-10"
    ],
    [
      "      })\n      const settled = await settings.json().catch(() => ({}))\n      if (settings.ok && settled?.deck) {\n        setRecord(settled.deck)\n        setLinkStillOpenTarget((prev) =>\n          matchesLinkStillOpenTarget(settled.deck, prev, currentSessionIdRef.current) ? prev : null\n        )\n      }\n      update(1, settings.ok ? { status: 'done' } : { status: 'failed', detail: settled?.error })\n",
      "      })\n      const settled = await settings.json().catch(() => ({}))\n      if (settings.ok && settled?.deck) setRecord(settled.deck)\n      update(1, settings.ok ? { status: 'done' } : { status: 'failed', detail: settled?.error })\n",
      "publish-dialog.tsx:165-hunk-11"
    ],
    [
      "      setIsPublishing(false)\n    }\n  }, [sessionId, syncFormFromRecord, setLinkStillOpenTarget, toast])\n\n",
      "      setIsPublishing(false)\n    }\n  }, [sessionId, syncFormFromRecord, toast])\n\n",
      "publish-dialog.tsx:165-hunk-12"
    ],
    [
      "      if (!data?.deck) throw new Error('The server did not return the rotated deck')\n      setRecord(data.deck)\n      setLinkStillOpenTarget(null)\n      setConfirmRotate(false)\n      if (data.frozenCopy !== true) {",
      "      if (!data?.deck) throw new Error('The server did not return the rotated deck')\n      setRecord(data.deck)\n      setConfirmRotate(false)\n      if (data.frozenCopy !== true) {",
      "publish-dialog.tsx:165-hunk-13"
    ],
    [
      "      setIsRotating(false)\n    }\n  }, [record, setLinkStillOpenTarget, toast])\n\n  const applyUnpublishResponse = useCallback(\n    async (\n      targetRecord: SerializedPublishedDeck,\n      response: Response,\n      reqSessionId: string,\n      reqGen: number,\n    ) => {\n      const data = await response.json().catch(() => ({}))\n      if (isStaleDialogRequest(reqSessionId, reqGen)) return\n      if (!response.ok) {\n        if (response.status === 409) {\n          setConfirmUnpublish(false)\n          setLinkStillOpenTarget(null)\n          let refreshedLive = false\n          try {\n            const stateRes = await fetch(`/api/publish/by-session/${reqSessionId}`)\n            if (isStaleDialogRequest(reqSessionId, reqGen)) return\n            if (!stateRes.ok) {\n              setLoadError(true)\n              setStaleness('unknown')\n              refreshedLive = true\n            } else {\n              const stateData = await stateRes.json().catch(() => ({}))\n              if (isStaleDialogRequest(reqSessionId, reqGen)) return\n              const freshDeck = (stateData?.deck ?? null) as SerializedPublishedDeck | null\n              const pendingCleanup = Boolean(\n                stateData?.snapshotDeleted === false ||\n                (typeof stateData?.pendingCleanupCount === 'number' && stateData.pendingCleanupCount > 0)\n              )\n              setLoadError(false)\n              setRecord(freshDeck)\n              syncFormFromRecord(freshDeck)\n              setCleanupPending(Boolean(freshDeck && pendingCleanup))\n              setStaleness('unknown')\n              setCurrentSlideCount(null)\n              setConfirmUnpublish(false)\n              setLinkStillOpenTarget(null)\n              refreshedLive = Boolean(freshDeck && !freshDeck.revokedAt)\n            }\n          } catch {\n            if (isStaleDialogRequest(reqSessionId, reqGen)) return\n            setLoadError(true)\n            setStaleness('unknown')\n            refreshedLive = true\n          }\n          if (refreshedLive) {\n            toast({\n              title: 'Failed to unpublish',\n              description: data.error || 'Publish state changed, please retry',\n              variant: 'destructive',\n            })\n          }\n          return\n        }\n        if (data?.code === LINK_STILL_OPEN_CODE) {\n          setLinkStillOpenTarget({\n            sessionId: reqSessionId,\n            id: targetRecord.id,\n            slug: targetRecord.slug,\n            snapshotPresentationId: targetRecord.snapshotPresentationId,\n            version: targetRecord.version,\n          })\n          setConfirmUnpublish(false)\n          return\n        }\n        throw new Error(data.error || 'Failed to unpublish')\n      }\n      const returnedDeck = data?.deck as SerializedPublishedDeck | undefined\n      if (\n        !returnedDeck ||\n        !returnedDeck.revokedAt ||\n        returnedDeck.id !== targetRecord.id ||\n        returnedDeck.slug !== targetRecord.slug ||\n        returnedDeck.snapshotPresentationId !== targetRecord.snapshotPresentationId\n      ) {\n        throw new Error('Could not confirm that the link was closed. Please try again.')\n      }\n      setLinkStillOpenTarget(null)\n      setRecord(returnedDeck)\n      // No live copy left to compare against; the verdict is simply not applicable.\n      setStaleness('unknown')",
      "      setIsRotating(false)\n    }\n  }, [record, toast])\n\n  const handleUnpublish = useCallback(async () => {\n    if (!record) return\n    setIsUnpublishing(true)\n    try {\n      const response = await fetch(`/api/publish/${record.slug}`, { method: 'DELETE' })\n      const data = await response.json().catch(() => ({}))\n      if (!response.ok) {\n        throw new Error(data.error || 'Failed to unpublish')\n      }\n      if (!data?.deck) throw new Error('The server did not return the unpublished deck')\n      setRecord(data.deck)\n      // No live copy left to compare against; the verdict is simply not applicable.\n      setStaleness('unknown')",
      "publish-dialog.tsx:165-hunk-14"
    ],
    [
      "        })\n      }\n    },\n    [isStaleDialogRequest, setLinkStillOpenTarget, syncFormFromRecord, toast]\n  )\n\n  const handleUnpublish = useCallback(async () => {\n    if (!record) return\n    const targetRecord = record\n    const reqSessionId = sessionId\n    const reqGen = dialogGenerationRef.current\n    setIsUnpublishing(true)\n    try {\n      const response = await fetch(`/api/publish/${targetRecord.slug}`, {\n        method: 'DELETE',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify({\n          deckId: targetRecord.id,\n          snapshotPresentationId: targetRecord.snapshotPresentationId,\n        }),\n      })\n      if (isStaleDialogRequest(reqSessionId, reqGen)) return\n      await applyUnpublishResponse(targetRecord, response, reqSessionId, reqGen)\n    } catch (error) {\n      if (isStaleDialogRequest(reqSessionId, reqGen)) return\n      toast({",
      "        })\n      }\n    } catch (error) {\n      toast({",
      "publish-dialog.tsx:165-hunk-15"
    ],
    [
      "      if (!isStaleDialogRequest(reqSessionId, reqGen)) {\n        setIsUnpublishing(false)\n      }\n    }\n  }, [record, sessionId, isStaleDialogRequest, applyUnpublishResponse, toast])\n\n  const handleRetryUnpublish = useCallback(async () => {\n    const target = linkStillOpenTargetRef.current\n    const currentRecord = currentRecordRef.current\n    const reqSessionId = sessionId\n    const reqGen = dialogGenerationRef.current\n    if (\n      !target ||\n      !matchesLinkStillOpenTarget(currentRecord, target, reqSessionId) ||\n      isStaleDialogRequest(reqSessionId, reqGen)\n    ) {\n      setLinkStillOpenTarget(null)\n      return\n    }\n    setIsUnpublishing(true)\n    try {\n      const stateRes = await fetch(`/api/publish/by-session/${reqSessionId}`)\n      if (\n        isStaleDialogRequest(reqSessionId, reqGen) ||\n        linkStillOpenTargetRef.current !== target\n      ) {\n        return\n      }\n      if (!stateRes.ok) {\n        throw new Error('Failed to refresh publish status')\n      }\n      const stateData = await stateRes.json().catch(() => ({}))\n      if (\n        isStaleDialogRequest(reqSessionId, reqGen) ||\n        linkStillOpenTargetRef.current !== target\n      ) {\n        return\n      }\n      const freshDeck = (stateData?.deck ?? null) as SerializedPublishedDeck | null\n      const pendingCleanup = Boolean(\n        stateData?.snapshotDeleted === false ||\n        (typeof stateData?.pendingCleanupCount === 'number' && stateData.pendingCleanupCount > 0)\n      )\n      if (!freshDeck || Boolean(freshDeck.revokedAt)) {\n        setRecord(freshDeck)\n        syncFormFromRecord(freshDeck)\n        setCleanupPending(Boolean(freshDeck && pendingCleanup))\n        setLinkStillOpenTarget(null)\n        setStaleness('unknown')\n        return\n      }\n      if (!matchesLinkStillOpenTarget(freshDeck, target, reqSessionId)) {\n        setRecord(freshDeck)\n        syncFormFromRecord(freshDeck)\n        setCleanupPending(Boolean(pendingCleanup))\n        setConfirmUnpublish(false)\n        setLinkStillOpenTarget(null)\n        return\n      }\n      setRecord(freshDeck)\n      syncFormFromRecord(freshDeck)\n      const response = await fetch(`/api/publish/${freshDeck.slug}`, {\n        method: 'DELETE',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify({\n          deckId: freshDeck.id,\n          snapshotPresentationId: freshDeck.snapshotPresentationId,\n        }),\n      })\n      if (\n        isStaleDialogRequest(reqSessionId, reqGen) ||\n        linkStillOpenTargetRef.current !== target\n      ) {\n        return\n      }\n      await applyUnpublishResponse(freshDeck, response, reqSessionId, reqGen)\n    } catch (error) {\n      if (isStaleDialogRequest(reqSessionId, reqGen)) return\n      toast({\n        title: 'Failed to unpublish',\n        description: error instanceof Error ? error.message : 'Unknown error',\n        variant: 'destructive',\n      })\n    } finally {\n      if (!isStaleDialogRequest(reqSessionId, reqGen)) {\n        setIsUnpublishing(false)\n      }\n    }\n  }, [sessionId, isStaleDialogRequest, syncFormFromRecord, applyUnpublishResponse, setLinkStillOpenTarget, toast])\n\n  const handleRetryCleanup = useCallback(async () => {",
      "      setIsUnpublishing(false)\n    }\n  }, [record, toast])\n\n  const handleRetryCleanup = useCallback(async () => {",
      "publish-dialog.tsx:165-hunk-16"
    ],
    [
      "  )\n\n  const linkStillOpenNotice = activeLinkStillOpenTarget && (\n    <div\n      role=\"alert\"\n      data-publish-link-still-open=\"true\"\n      className=\"flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200\"\n    >\n      <p className=\"flex-1 font-medium\">{LINK_STILL_OPEN_ERROR}</p>\n      <Button\n        type=\"button\"\n        variant=\"outline\"\n        size=\"sm\"\n        onClick={handleRetryUnpublish}\n        disabled={busy}\n        className=\"flex-shrink-0\"\n      >\n        {isUnpublishing ? <Loader2 className=\"mr-1.5 h-3.5 w-3.5 animate-spin\" /> : null}\n        Try again\n      </Button>\n    </div>\n  )\n\n  const cleanupNotice = cleanupPending && record && (\n    <div",
      "  )\n\n  const cleanupNotice = cleanupPending && record && (\n    <div",
      "publish-dialog.tsx:165-hunk-17"
    ],
    [
      "          <div className=\"space-y-5 studio-publish-live\">\n            {loadError && loadErrorNotice}\n            {linkStillOpenNotice}\n            {cleanupNotice}\n",
      "          <div className=\"space-y-5 studio-publish-live\">\n            {loadError && loadErrorNotice}\n            {cleanupNotice}\n",
      "publish-dialog.tsx:165-hunk-18"
    ]
  ]
}

const UNPUBLISH_165_SIGS = {
  "app/p/[slug]/page.tsx": [
    "STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED",
    "idle_in_transaction_session_timeout"
  ],
  "lib/publish/layout.ts": [
    "STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED",
    "SNAPSHOT_DELETE_TIMEOUT_MS"
  ],
  "lib/publish/revoke.ts": [
    "revokePublishedDeckAlwaysCloses",
    "LINK_STILL_OPEN_CODE"
  ],
  "app/api/publish/[slug]/route.ts": [
    "isStudioUnpublishAlwaysClosesEnabled"
  ],
  "components/publish-dialog.tsx": [
    "LINK_STILL_OPEN_CODE",
    "data-publish-link-still-open",
    "linkStillOpenTarget"
  ]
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

const REGISTRY = "scripts/studio-later-changes.mjs"
const REGISTRY_RE = /^.*import\('\.\/studio-165-unpublish-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 165\b.*\n/gm

export function stripUnpublish165(rel, text) {
  if (typeof text !== "string") return text
  if (rel === REGISTRY) return text.replace(REGISTRY_RE, "")
  if (!Object.hasOwn(UNPUBLISH_165_PAIRS, rel)) return text
  const pairs = UNPUBLISH_165_PAIRS[rel]
  let out = text
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(out, after)
    assert.equal(n, 1, `stripUnpublish165(${rel} :: ${label}): expected exact 1 match, found ${n}`)
    out = out.replace(after, () => before)
  }
  for (const sig of UNPUBLISH_165_SIGS[rel] ?? []) {
    assert.equal(out.includes(sig), false, `stripUnpublish165(${rel}): residual signature ${sig} after strip`)
  }
  return out
}

export function stripUnpublish165R3Route(rel, text) {
  if (typeof text !== "string" || rel !== "app/api/publish/[slug]/route.ts") return text
  const pair = UNPUBLISH_165_PAIRS[rel].find(([, , label]) => label === "route.ts:165-hunk-1b")
  if (!pair) return text
  const [after, before] = pair
  const n = countOccurrences(text, after)
  if (n === 0) return text
  assert.equal(n, 1, `stripUnpublish165R3Route(${rel}): expected exact 1 match, found ${n}`)
  return text.replace(after, () => before)
}

export function stripUnpublish165Later(rel, text) {
  if (typeof text !== "string") return text
  if (rel === REGISTRY) return text.replace(REGISTRY_RE, "")
  if (!Object.hasOwn(UNPUBLISH_165_PAIRS, rel)) return text
  const pairs = UNPUBLISH_165_PAIRS[rel]
  const counts = pairs.map(([after]) => countOccurrences(text, after))
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0) {
    for (const sig of UNPUBLISH_165_SIGS[rel] ?? []) {
      assert.equal(text.includes(sig), false, `stripUnpublish165Later(${rel}): drifted (signature ${sig} present)`)
    }
    return text
  }
  return stripUnpublish165(rel, text)
}
stripUnpublish165Later.stripFirst = true
