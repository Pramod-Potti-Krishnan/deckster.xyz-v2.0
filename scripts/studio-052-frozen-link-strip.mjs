// Exact reverse-hunk strip for Piece 052 (frozen-link) Studio changes.
// Pure zero-I/O helper: peels Piece 052 hunks from the 6 modified Studio publish files
// back to repaired Piece 020 HEAD (b326b86e66c438ff7779091e6f0e6b249adf3da4) so historical byte-pin checks compare against their exact baselines.

export const PIECE_052_BASE_COMMIT = 'b326b86e66c438ff7779091e6f0e6b249adf3da4'

export const PIECE_052_SCOPE_FILES = new Set([
  'lib/publish/layout.ts',
  'app/api/publish/route.ts',
  'app/api/publish/[slug]/route.ts',
  'app/api/publish/[slug]/rotate/route.ts',
  'app/api/publish/by-session/[sessionId]/route.ts',
  'components/publish-dialog.tsx',
  'scripts/studio-052-frozen-link-strip.mjs',
  'scripts/test-order-frozen-link-052.mjs',
])

const HUNKS = {
  "lib/publish/layout.ts": [
    [
      "\nexport { getLayoutServiceBaseUrl }\n\nexport const STUDIO_FROZEN_ROTATION_FLAG = 'STUDIO_FROZEN_ROTATION_ENABLED'\n\n/** Exact \"true\" server-side gate (default OFF). Always false in browser contexts. */\nexport function isStudioFrozenRotationEnabled(\n  env: Record<string, string | undefined> | null | undefined = process.env,\n): boolean {\n  if (typeof window !== 'undefined') return false\n  return Boolean(env && env[STUDIO_FROZEN_ROTATION_FLAG] === 'true')\n}\n\nfunction cleanPublishOwnerUserId(ownerUserId?: string | null): string | null {\n",
      "\nexport { getLayoutServiceBaseUrl }\n\nfunction cleanPublishOwnerUserId(ownerUserId?: string | null): string | null {\n"
    ],
    [
      "    if (error instanceof ServiceUrlConfigError) throw error\n    console.error('[Publish] Snapshot request error:', error)\n    return null\n  }\n}\n\n/**\n * Copy an existing write-locked publish snapshot into a new frozen snapshot ID\n * without reading the editable draft deck (Piece 052).\n * POST /api/publish/copy -> {\"snapshot_id\", \"source_id\"}\n */\nexport async function copyPublishedSnapshot(\n  snapshotId: string,\n  ownerUserId?: string,\n): Promise<SnapshotResult | null> {\n  try {\n    const owner = cleanPublishOwnerUserId(ownerUserId)\n    if (!owner) {\n      console.error('[Publish] Frozen snapshot copy refused: missing or invalid owner')\n      return null\n    }\n    const serverAuth = layoutServerAuthHeaders()\n    const serviceToken =\n      serverAuth['X-Layout-Service-Token'] ||\n      (typeof window === 'undefined' ? process.env.LAYOUT_SERVICE_TOKEN?.trim() : '') ||\n      ''\n    const headers: Record<string, string> = {\n      'Content-Type': 'application/json',\n      'X-Deckster-User-Id': owner,\n      ...(serviceToken ? { 'X-Layout-Service-Token': serviceToken } : {}),\n    }\n    const response = await fetch(\n      `${getLayoutServiceBaseUrl()}/api/publish/copy`,\n      {\n        method: 'POST',\n        headers,\n        body: JSON.stringify({ snapshot_id: snapshotId }),\n      }\n    )\n    if (!response.ok) {\n      console.error('[Publish] Frozen snapshot copy failed:', response.status, await response.text().catch(() => ''))\n      return null\n    }\n    const data = await response.json()\n    if (!data?.snapshot_id) return null\n    return { snapshotId: data.snapshot_id, sourceId: data.source_id ?? snapshotId }\n  } catch (error) {\n    if (error instanceof ServiceUrlConfigError) throw error\n    console.error('[Publish] Frozen snapshot copy request error:', error)\n    return null\n  }\n",
      "    if (error instanceof ServiceUrlConfigError) throw error\n    console.error('[Publish] Snapshot request error:', error)\n    return null\n  }\n"
    ]
  ],
  "app/api/publish/route.ts": [
    [
      "import type { PublishedDeck } from '@prisma/client';\nimport { authOptions } from '@/lib/auth-options';\nimport { passcodeLengthPlausible, requireApprovedUser } from '@/lib/api-hardening';\nimport { prisma } from '@/lib/prisma';\nimport { generateSlug } from '@/lib/publish/slug';\n",
      "import type { PublishedDeck } from '@prisma/client';\nimport { authOptions } from '@/lib/auth-options';\nimport { requireApprovedUser } from '@/lib/api-hardening';\nimport { prisma } from '@/lib/prisma';\nimport { generateSlug } from '@/lib/publish/slug';\n"
    ],
    [
      "    const passcode: string | undefined =\n      typeof body.passcode === 'string' ? body.passcode : undefined;\n    // Enforce unlock passcode length bounds at set time (empty string clears it)\n    if (passcode !== undefined && passcode.length > 0 && !passcodeLengthPlausible(passcode, MIN_PASSCODE_LENGTH)) {\n      return NextResponse.json(\n        {\n          error:\n            passcode.length < MIN_PASSCODE_LENGTH\n              ? `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters`\n              : 'Passcode must be 128 characters or fewer.',\n        },\n        { status: 400 }\n      );\n",
      "    const passcode: string | undefined =\n      typeof body.passcode === 'string' ? body.passcode : undefined;\n    // Enforce a minimum passcode length at set time (empty string clears it)\n    if (passcode !== undefined && passcode.length > 0 && passcode.length < MIN_PASSCODE_LENGTH) {\n      return NextResponse.json(\n        { error: `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters` },\n        { status: 400 }\n      );\n"
    ],
    [
      "    }\n\n    const remainingStale = Array.isArray(record.staleSnapshotIds) ? record.staleSnapshotIds.length : 0;\n    if (remainingStale > 0) {\n      snapshotDeleted = false;\n    }\n\n    // Rebuild the Q&A corpus AFTER the response. Embedding a deck takes tens of\n    // seconds; awaiting it would make every publish that slow, and a corpus\n",
      "    }\n\n    // Rebuild the Q&A corpus AFTER the response. Embedding a deck takes tens of\n    // seconds; awaiting it would make every publish that slow, and a corpus\n"
    ],
    [
      "    }\n\n    return NextResponse.json({\n      deck: serializePublishedDeck(record, linkOriginOf(req)),\n      snapshotDeleted,\n      ...(!snapshotDeleted\n        ? {\n            pendingCleanupCount: remainingStale,\n            cleanupError: 'Old access may still work. Retry removal.',\n          }\n        : {}),\n    });\n\n  } catch (error) {\n",
      "    }\n\n    return NextResponse.json({ deck: serializePublishedDeck(record, linkOriginOf(req)), snapshotDeleted });\n\n  } catch (error) {\n"
    ]
  ],
  "app/api/publish/[slug]/route.ts": [
    [
      "import { getServerSession } from 'next-auth';\nimport { authOptions } from '@/lib/auth-options';\nimport { passcodeLengthPlausible } from '@/lib/api-hardening-core';\nimport { prisma } from '@/lib/prisma';\nimport { hashPasscode, MIN_PASSCODE_LENGTH } from '@/lib/publish/passcode';\nimport {\n  copyPublishedSnapshot,\n  deletePresentationSnapshot,\n  getLayoutServiceBaseUrl,\n  isStudioFrozenRotationEnabled,\n  retryDeleteStaleSnapshots,\n} from '@/lib/publish/layout';\nimport { isPublishVisibility, serializePublishedDeck } from '@/lib/publish/serialize';\nimport { linkOriginOf } from '@/lib/studio-p2-publish';\n",
      "import { getServerSession } from 'next-auth';\nimport { authOptions } from '@/lib/auth-options';\nimport { prisma } from '@/lib/prisma';\nimport { hashPasscode, MIN_PASSCODE_LENGTH } from '@/lib/publish/passcode';\nimport { deletePresentationSnapshot, retryDeleteStaleSnapshots } from '@/lib/publish/layout';\nimport { isPublishVisibility, serializePublishedDeck } from '@/lib/publish/serialize';\nimport { linkOriginOf } from '@/lib/studio-p2-publish';\n"
    ],
    [
      "    if (body.visibility !== undefined) data.visibility = body.visibility;\n    if (typeof body.passcode === 'string') {\n      // Enforce unlock passcode length bounds at set time (empty string clears it)\n      if (body.passcode.length > 0 && !passcodeLengthPlausible(body.passcode, MIN_PASSCODE_LENGTH)) {\n        return NextResponse.json(\n          {\n            error:\n              body.passcode.length < MIN_PASSCODE_LENGTH\n                ? `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters`\n                : 'Passcode must be 128 characters or fewer.',\n          },\n          { status: 400 }\n        );\n",
      "    if (body.visibility !== undefined) data.visibility = body.visibility;\n    if (typeof body.passcode === 'string') {\n      // Enforce a minimum passcode length at set time (empty string clears it)\n      if (body.passcode.length > 0 && body.passcode.length < MIN_PASSCODE_LENGTH) {\n        return NextResponse.json(\n          { error: `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters` },\n          { status: 400 }\n        );\n"
    ],
    [
      "    }\n\n    const retryCleanupRequested = body.retryCleanup === true;\n    if (retryCleanupRequested && Object.keys(data).length === 0) {\n      let current = existing;\n      for (let attempt = 0; attempt < 2; attempt++) {\n        const pendingIds = Array.isArray(current.staleSnapshotIds) ? current.staleSnapshotIds : [];\n        if (pendingIds.length === 0) {\n          return NextResponse.json({\n            deck: serializePublishedDeck(current, linkOriginOf(req)),\n            snapshotDeleted: true,\n            pendingCleanupCount: 0,\n          });\n        }\n        const stillStale = await retryDeleteStaleSnapshots(pendingIds, existing.id, user.id);\n        const confirmedGone = new Set(pendingIds.filter((id) => !stillStale.includes(id)));\n        if (confirmedGone.size === 0) {\n          return NextResponse.json({\n            deck: serializePublishedDeck(current, linkOriginOf(req)),\n            snapshotDeleted: false,\n            pendingCleanupCount: pendingIds.length,\n            cleanupError: 'Old access may still work. Retry removal.',\n          });\n        }\n        const nextStale = pendingIds.filter((id) => !confirmedGone.has(id));\n        const res = await prisma.publishedDeck.updateMany({\n          where: { id: current.id, version: current.version },\n          data: {\n            staleSnapshotIds: nextStale,\n            version: { increment: 1 },\n          },\n        });\n        if (res.count > 0) {\n          const updatedRecord = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n          if (!updatedRecord) {\n            return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });\n          }\n          const remaining = Array.isArray(updatedRecord.staleSnapshotIds)\n            ? updatedRecord.staleSnapshotIds.length\n            : 0;\n          const allDeleted = remaining === 0;\n          return NextResponse.json({\n            deck: serializePublishedDeck(updatedRecord, linkOriginOf(req)),\n            snapshotDeleted: allDeleted,\n            pendingCleanupCount: remaining,\n            ...(!allDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),\n          });\n        }\n        const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n        if (!fresh) {\n          return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });\n        }\n        current = fresh;\n      }\n      return NextResponse.json(\n        { error: 'Publish state changed, please retry' },\n        { status: 409 }\n      );\n    }\n\n    if (Object.keys(data).length === 0) {\n      return NextResponse.json(\n",
      "    }\n\n    if (Object.keys(data).length === 0) {\n      return NextResponse.json(\n"
    ],
    [
      "        { status: 400 }\n      );\n    }\n\n    // STUDIO_FROZEN_ROTATION_ENABLED (Piece 052, default OFF): changes to\n    // passcode or visibility on a live published deck replace the public copy\n    // by copying ONLY the frozen snapshot record (never the editable draft),\n    // preserving slug, title, source, baseline, and slide count, deferring Q&A\n    // until refreshed against the new copy, and parking the old snapshot ID\n    // until Layout confirms deletion.\n    const passcodeChanged =\n      data.passcodeHash !== undefined &&\n      (data.passcodeHash !== null || existing.passcodeHash !== null);\n    const accessChanged =\n      passcodeChanged ||\n      (data.visibility !== undefined && data.visibility !== existing.visibility);\n    const frozenRotation =\n      typeof isStudioFrozenRotationEnabled === 'function'\n        ? isStudioFrozenRotationEnabled()\n        : process.env.STUDIO_FROZEN_ROTATION_ENABLED === 'true';\n    if (frozenRotation && !existing.revokedAt && accessChanged) {\n      const nextVisibility = data.visibility ?? existing.visibility;\n      const nextPasscodeHash =\n        data.passcodeHash !== undefined ? data.passcodeHash : existing.passcodeHash;\n      if (nextVisibility === 'restricted' && !nextPasscodeHash) {\n        return NextResponse.json(\n          { error: 'A passcode is required for restricted visibility' },\n          { status: 400 }\n        );\n      }\n\n      getLayoutServiceBaseUrl();\n\n      const copied = await copyPublishedSnapshot(existing.snapshotPresentationId, user.id);\n      if (!copied) {\n        return NextResponse.json(\n          { error: 'Failed to copy the published presentation. Please try again.' },\n          { status: 502 }\n        );\n      }\n\n      const oldSnapshotId = existing.snapshotPresentationId;\n      const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id, user.id);\n      const willReapOld = Boolean(oldSnapshotId && oldSnapshotId !== copied.snapshotId);\n      const stagedStale = willReapOld\n        ? Array.from(new Set([...carriedStale, oldSnapshotId]))\n        : carriedStale;\n\n      const attemptData: Record<string, unknown> = {\n        ...data,\n        snapshotPresentationId: copied.snapshotId,\n        staleSnapshotIds: stagedStale,\n      };\n      const nextQaEnabled = data.qaEnabled !== undefined ? data.qaEnabled : existing.qaEnabled;\n      if (data.qaEnabled === false) {\n        attemptData.qaAutoAnswer = false;\n        attemptData.qaCorpusStatus = 'none';\n        attemptData.qaCorpusVersion = null;\n      } else if (data.qaEnabled === true && !existing.qaEnabled) {\n        attemptData.qaAutoAnswer = body.qaAutoAnswer === true;\n        attemptData.qaCorpusStatus = 'needs_rebuild';\n        attemptData.qaCorpusVersion = null;\n      } else if (nextQaEnabled) {\n        attemptData.qaCorpusStatus = 'needs_rebuild';\n        attemptData.qaCorpusVersion = null;\n        if (isLegacyCorpusStatus(existing.qaCorpusStatus)) {\n          attemptData.qaAutoAnswer = false;\n        }\n      } else {\n        attemptData.qaCorpusStatus = 'none';\n        attemptData.qaCorpusVersion = null;\n      }\n\n      const res = await prisma.publishedDeck.updateMany({\n        where: { id: existing.id, version: existing.version },\n        data: { ...attemptData, version: { increment: 1 } },\n      });\n      if (res.count === 0) {\n        const { ok } = await deletePresentationSnapshot(copied.snapshotId, user.id);\n        if (!ok) {\n          await prisma.publishedDeck.update({\n            where: { id: existing.id },\n            data: { staleSnapshotIds: { push: copied.snapshotId }, version: { increment: 1 } },\n          }).catch(() => {});\n        }\n        return NextResponse.json(\n          { error: 'Publish state changed, please retry' },\n          { status: 409 }\n        );\n      }\n\n      let snapshotDeleted = true;\n      if (willReapOld) {\n        const { ok } = await deletePresentationSnapshot(oldSnapshotId, user.id);\n        snapshotDeleted = ok;\n        if (ok) {\n          const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n          if (fresh && fresh.staleSnapshotIds.includes(oldSnapshotId)) {\n            await prisma.publishedDeck.updateMany({\n              where: { id: existing.id, version: fresh.version },\n              data: {\n                staleSnapshotIds: fresh.staleSnapshotIds.filter((sid) => sid !== oldSnapshotId),\n                version: { increment: 1 },\n              },\n            }).catch(() => {});\n          }\n        }\n      }\n\n      const updatedRecord = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n      if (!updatedRecord) {\n        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });\n      }\n      const remainingStale = Array.isArray(updatedRecord.staleSnapshotIds)\n        ? updatedRecord.staleSnapshotIds.length\n        : 0;\n      if (remainingStale > 0) snapshotDeleted = false;\n\n      return NextResponse.json({\n        deck: serializePublishedDeck(updatedRecord, linkOriginOf(req)),\n        snapshotDeleted,\n        pendingCleanupCount: remainingStale,\n        ...(!snapshotDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),\n      });\n    }\n\n",
      "        { status: 400 }\n      );\n    }\n\n"
    ],
    [
      "    for (let attempt = 0; attempt < 2 && !updated; attempt++) {\n      const currentPasscodeChanged =\n        data.passcodeHash !== undefined &&\n        (data.passcodeHash !== null || current.passcodeHash !== null);\n      const currentAccessChanged =\n        currentPasscodeChanged ||\n        (data.visibility !== undefined && data.visibility !== current.visibility);\n      if (frozenRotation && !current.revokedAt && currentAccessChanged) {\n        return NextResponse.json(\n          { error: 'Publish state changed, please retry' },\n          { status: 409 }\n        );\n      }\n\n      const nextVisibility = data.visibility ?? current.visibility;\n",
      "    for (let attempt = 0; attempt < 2 && !updated; attempt++) {\n      const nextVisibility = data.visibility ?? current.visibility;\n"
    ],
    [
      "    }\n\n    const remainingStale = Array.isArray(revoked.staleSnapshotIds)\n      ? revoked.staleSnapshotIds.length\n      : 0;\n    if (remainingStale > 0) snapshotDeleted = false;\n\n    // Drop the frozen corpus with the deck. /ask already refuses a revoked\n    // deck before it reads anything, so this is hygiene rather than the\n",
      "    }\n\n    // Drop the frozen corpus with the deck. /ask already refuses a revoked\n    // deck before it reads anything, so this is hygiene rather than the\n"
    ],
    [
      "    after(() => teardownQaCorpus(revoked.id));\n\n    return NextResponse.json({\n      deck: serializePublishedDeck(revoked, linkOriginOf(req)),\n      snapshotDeleted,\n      ...(!snapshotDeleted\n        ? {\n            pendingCleanupCount: remainingStale,\n            cleanupError: 'Old access may still work. Retry removal.',\n          }\n        : {}),\n    });\n\n  } catch (error) {\n",
      "    after(() => teardownQaCorpus(revoked.id));\n\n    return NextResponse.json({ deck: serializePublishedDeck(revoked, linkOriginOf(req)), snapshotDeleted });\n\n  } catch (error) {\n"
    ]
  ],
  "app/api/publish/[slug]/rotate/route.ts": [
    [
      "import { generateSlug } from '@/lib/publish/slug';\nimport {\n  copyPublishedSnapshot,\n  deletePresentationSnapshot,\n  getPresentationUpdatedAt,\n  getPresentationUpdatedAtWithRetry,\n  getSnapshotSlideCountWithRetry,\n  isStudioFrozenRotationEnabled,\n  resolveStalenessBaseline,\n  retryDeleteStaleSnapshots,\n",
      "import { generateSlug } from '@/lib/publish/slug';\nimport {\n  deletePresentationSnapshot,\n  getPresentationUpdatedAt,\n  getPresentationUpdatedAtWithRetry,\n  getSnapshotSlideCountWithRetry,\n  resolveStalenessBaseline,\n  retryDeleteStaleSnapshots,\n"
    ],
    [
      "        { status: 403 }\n      );\n    }\n\n    const frozenRotation =\n      typeof isStudioFrozenRotationEnabled === 'function'\n        ? isStudioFrozenRotationEnabled()\n        : process.env.STUDIO_FROZEN_ROTATION_ENABLED === 'true';\n    if (frozenRotation) {\n      if (existing.revokedAt) {\n        return NextResponse.json(\n          { error: 'This deck is unpublished. Republish it first.' },\n          { status: 409 }\n        );\n      }\n\n      // Mandatory copy work requires explicit configuration before any dispatch or persistence.\n      getLayoutServiceBaseUrl();\n\n      // Copy ONLY the frozen published snapshot (never read the live draft deck).\n      const snapshot = await copyPublishedSnapshot(existing.snapshotPresentationId, user.id);\n      if (!snapshot) {\n        return NextResponse.json(\n          { error: 'Failed to copy the published presentation. Please try again.' },\n          { status: 502 }\n        );\n      }\n\n      const oldSnapshotId = existing.snapshotPresentationId;\n      const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id, user.id);\n      const willReapOld = Boolean(oldSnapshotId && oldSnapshotId !== snapshot.snapshotId);\n      const stagedStale = willReapOld\n        ? Array.from(new Set([...carriedStale, oldSnapshotId]))\n        : carriedStale;\n\n      // Under the existing version-CAS, swap slug + snapshotPresentationId while\n      // preserving title, sourcePresentationId, sourceUpdatedAt (baseline), and slideCount.\n      let swapCount = 0;\n      for (let attempt = 0; attempt < 5 && swapCount === 0; attempt++) {\n        try {\n          const res = await prisma.publishedDeck.updateMany({\n            where: { id: existing.id, version: existing.version },\n            data: {\n              slug: generateSlug(),\n              snapshotPresentationId: snapshot.snapshotId,\n              staleSnapshotIds: stagedStale,\n              qaCorpusStatus: existing.qaEnabled ? 'needs_rebuild' : 'none',\n              qaCorpusVersion: null,\n              ...(isLegacyCorpusStatus(existing.qaCorpusStatus) ? { qaAutoAnswer: false } : {}),\n              version: { increment: 1 },\n            },\n          });\n          swapCount = res.count;\n          if (swapCount === 0) {\n            const { ok } = await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n            if (!ok) {\n              await prisma.publishedDeck.update({\n                where: { id: existing.id },\n                data: { staleSnapshotIds: { push: snapshot.snapshotId }, version: { increment: 1 } },\n              }).catch(() => {});\n            }\n            return NextResponse.json(\n              { error: 'Publish state changed, please retry' },\n              { status: 409 }\n            );\n          }\n        } catch (error: any) {\n          if (error?.code !== 'P2002') throw error;\n        }\n      }\n\n      if (swapCount === 0) {\n        const { ok } = await deletePresentationSnapshot(snapshot.snapshotId, user.id);\n        if (!ok) {\n          await prisma.publishedDeck.update({\n            where: { id: existing.id },\n            data: { staleSnapshotIds: { push: snapshot.snapshotId }, version: { increment: 1 } },\n          }).catch(() => {});\n        }\n        return NextResponse.json(\n          { error: 'Failed to rotate link. Please try again.' },\n          { status: 500 }\n        );\n      }\n\n      let snapshotDeleted = true;\n      if (willReapOld) {\n        const { ok } = await deletePresentationSnapshot(oldSnapshotId, user.id);\n        snapshotDeleted = ok;\n        if (ok) {\n          const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n          if (fresh && fresh.staleSnapshotIds.includes(oldSnapshotId)) {\n            await prisma.publishedDeck.updateMany({\n              where: { id: existing.id, version: fresh.version },\n              data: {\n                staleSnapshotIds: fresh.staleSnapshotIds.filter((sid) => sid !== oldSnapshotId),\n                version: { increment: 1 },\n              },\n            }).catch(() => {});\n          }\n        }\n      }\n\n      const updated = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n      if (!updated) {\n        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });\n      }\n      const remainingStale = Array.isArray(updated.staleSnapshotIds)\n        ? updated.staleSnapshotIds.length\n        : 0;\n      if (remainingStale > 0) snapshotDeleted = false;\n\n      return NextResponse.json({\n        deck: serializePublishedDeck(updated, linkOriginOf(req)),\n        snapshotDeleted,\n        frozenCopy: true,\n        pendingCleanupCount: remainingStale,\n        ...(!snapshotDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),\n      });\n    }\n\n",
      "        { status: 403 }\n      );\n    }\n\n"
    ],
    [
      "    // Re-read for the response (updateMany returns only a count).\n    const updated = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n    if (!updated) {\n      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });\n    }\n    const remainingStale = Array.isArray(updated.staleSnapshotIds)\n      ? updated.staleSnapshotIds.length\n      : 0;\n    if (remainingStale > 0) snapshotDeleted = false;\n\n    return NextResponse.json({\n      deck: serializePublishedDeck(updated, linkOriginOf(req)),\n      snapshotDeleted,\n      pendingCleanupCount: remainingStale,\n      ...(!snapshotDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),\n    });\n",
      "    // Re-read for the response (updateMany returns only a count).\n    const updated = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });\n    if (!updated) {\n      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });\n    }\n\n    return NextResponse.json({ deck: serializePublishedDeck(updated, linkOriginOf(req)), snapshotDeleted });\n"
    ]
  ],
  "app/api/publish/by-session/[sessionId]/route.ts": [
    [
      "    // the multi-MB deck GET entirely rather than pay for an answer that is only\n    // read in the live branch of the dialog.\n    const pendingCleanupCount = Array.isArray(deck.staleSnapshotIds) ? deck.staleSnapshotIds.length : 0;\n    if (req.nextUrl.searchParams.get('checkStale') !== '1' || deck.revokedAt) {\n      return NextResponse.json({\n        deck: serializePublishedDeck(deck, linkOriginOf(req)),\n        ...(pendingCleanupCount > 0 ? { pendingCleanupCount } : {}),\n      });\n    }\n\n",
      "    // the multi-MB deck GET entirely rather than pay for an answer that is only\n    // read in the live branch of the dialog.\n    if (req.nextUrl.searchParams.get('checkStale') !== '1' || deck.revokedAt) {\n      return NextResponse.json({ deck: serializePublishedDeck(deck, linkOriginOf(req)) });\n    }\n\n"
    ],
    [
      "      isStale: staleness === 'stale',\n      currentSlideCount: slideCount,\n      ...(pendingCleanupCount > 0 ? { pendingCleanupCount } : {}),\n    });\n\n",
      "      isStale: staleness === 'stale',\n      currentSlideCount: slideCount,\n    });\n\n"
    ]
  ],
  "components/publish-dialog.tsx": [
    [
      "import { STUDIO_TOP_BAR_V2_ENABLED } from '@/lib/studio-top-bar-v2'\nimport { PublishManageDock, PublishPasscodeCounter, PublishPasscodeInput, PublishQuestionsBadge, publishedLink, useP2ManageFacts } from '@/components/publish-p2'\nimport { audienceCopy, dialogSubtitle, narrationFact, PASSCODE_MIN_LENGTH, passcodeShortBy, questionsFact, recordingVerdict, STUDIO_P2_PUBLISH_ENABLED as STUDIO_P2_PUBLISH } from '@/lib/studio-p2-publish'\nimport { passcodeLengthPlausible, UNLOCK_MAX_PASSCODE_LENGTH } from '@/lib/api-hardening-core'\nimport { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'\nimport { PublishCompanionOptInSwitches } from '@/components/publish/floating-presenter-tile'\n",
      "import { STUDIO_TOP_BAR_V2_ENABLED } from '@/lib/studio-top-bar-v2'\nimport { PublishManageDock, PublishPasscodeCounter, PublishPasscodeInput, PublishQuestionsBadge, publishedLink, useP2ManageFacts } from '@/components/publish-p2'\nimport { audienceCopy, dialogSubtitle, narrationFact, passcodeShortBy, questionsFact, recordingVerdict, STUDIO_P2_PUBLISH_ENABLED as STUDIO_P2_PUBLISH } from '@/lib/studio-p2-publish'\nimport { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'\nimport { PublishCompanionOptInSwitches } from '@/components/publish/floating-presenter-tile'\n"
    ],
    [
      "\nconst plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`\nconst PASSCODE_TOO_LONG_ERROR = 'Passcode must be 128 characters or fewer.'\nconst CLEANUP_PENDING_ERROR = 'Old access may still work. Retry removal.'\n\nexport interface PublishControlsProps {\n",
      "\nconst plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`\n\nexport interface PublishControlsProps {\n"
    ],
    [
      "  const [isRotating, setIsRotating] = useState(false)\n  const [isUnpublishing, setIsUnpublishing] = useState(false)\n  const [isRetryingCleanup, setIsRetryingCleanup] = useState(false)\n  const [cleanupPending, setCleanupPending] = useState(false)\n  const [confirmUnpublish, setConfirmUnpublish] = useState(false)\n  const [confirmRotate, setConfirmRotate] = useState(false)\n",
      "  const [isRotating, setIsRotating] = useState(false)\n  const [isUnpublishing, setIsUnpublishing] = useState(false)\n  const [confirmUnpublish, setConfirmUnpublish] = useState(false)\n  const [confirmRotate, setConfirmRotate] = useState(false)\n"
    ],
    [
      "  const isLive = Boolean(record && !record.revokedAt)\n  const isStale = staleness === 'stale'\n  const busy = isPublishing || savingField !== null || isRotating || isUnpublishing || isRetryingCleanup\n  // NEXT_PUBLIC_STUDIO_P2_PUBLISH (PUB-11): question counts and narration state of the live copy. Flag off: no request, nothing returned.\n  const p2Facts = useP2ManageFacts(record, open)\n",
      "  const isLive = Boolean(record && !record.revokedAt)\n  const isStale = staleness === 'stale'\n  const busy = isPublishing || savingField !== null || isRotating || isUnpublishing\n  // NEXT_PUBLIC_STUDIO_P2_PUBLISH (PUB-11): question counts and narration state of the live copy. Flag off: no request, nothing returned.\n  const p2Facts = useP2ManageFacts(record, open)\n"
    ],
    [
      "      setAllowPptx(true)\n      setPasscode('')\n      setCleanupPending(false)\n      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n",
      "      setAllowPptx(true)\n      setPasscode('')\n      setConfirmUnpublish(false)\n      setConfirmRotate(false)\n"
    ],
    [
      "    const load = async () => {\n      let deck: SerializedPublishedDeck | null = null\n      let pendingCleanup = false\n      try {\n        const response = await fetch(`/api/publish/by-session/${sessionId}`)\n",
      "    const load = async () => {\n      let deck: SerializedPublishedDeck | null = null\n      try {\n        const response = await fetch(`/api/publish/by-session/${sessionId}`)\n"
    ],
    [
      "        const data = await response.json()\n        deck = (data?.deck ?? null) as SerializedPublishedDeck | null\n        pendingCleanup = Boolean(\n          data?.snapshotDeleted === false ||\n          (typeof data?.pendingCleanupCount === 'number' && data.pendingCleanupCount > 0)\n        )\n      } catch {\n        if (cancelled) return\n",
      "        const data = await response.json()\n        deck = (data?.deck ?? null) as SerializedPublishedDeck | null\n      } catch {\n        if (cancelled) return\n"
    ],
    [
      "      setRecord(deck)\n      syncFormFromRecord(deck)\n      setCleanupPending(Boolean(deck && pendingCleanup))\n      setIsLoading(false)\n\n",
      "      setRecord(deck)\n      syncFormFromRecord(deck)\n      setIsLoading(false)\n\n"
    ],
    [
      "    !record!.hasPasscode\n  const pendingPasscode = isLive && visibility === 'restricted' && passcode.length > 0\n  const passcodeTooLong =\n    passcode.length > 0 &&\n    !passcodeLengthPlausible(passcode, PASSCODE_MIN_LENGTH) &&\n    passcode.length > UNLOCK_MAX_PASSCODE_LENGTH\n  /**\n   * Only TYPED passcode text blocks Republish. A held 'restricted' selection\n",
      "    !record!.hasPasscode\n  const pendingPasscode = isLive && visibility === 'restricted' && passcode.length > 0\n  /**\n   * Only TYPED passcode text blocks Republish. A held 'restricted' selection\n"
    ],
    [
      "        if (!data?.deck) throw new Error('The server did not return the updated settings')\n        applySavedRecord(data.deck, body)\n        if (data.snapshotDeleted === false) {\n          setCleanupPending(true)\n          toast({\n            title: CLEANUP_PENDING_ERROR,\n            description: data.cleanupError || CLEANUP_PENDING_ERROR,\n            variant: 'destructive',\n          })\n        } else if (data.snapshotDeleted === true) {\n          setCleanupPending(false)\n        }\n      } catch (error) {\n        revert()\n",
      "        if (!data?.deck) throw new Error('The server did not return the updated settings')\n        applySavedRecord(data.deck, body)\n      } catch (error) {\n        revert()\n"
    ],
    [
      "\n  const handlePasscodeSubmit = useCallback(() => {\n    if (!passcode || passcodeTooLong) return\n    const body: Record<string, unknown> = { passcode }\n    // A held-but-unsaved 'restricted' selection rides along in the SAME request,\n",
      "\n  const handlePasscodeSubmit = useCallback(() => {\n    if (!passcode) return\n    const body: Record<string, unknown> = { passcode }\n    // A held-but-unsaved 'restricted' selection rides along in the SAME request,\n"
    ],
    [
      "    // Nothing to revert: keep the typed text on failure so it can be retried.\n    void patchSettings('passcode', body, () => {})\n  }, [passcode, passcodeTooLong, pendingRestricted, visibility, patchSettings])\n\n  // Progress through the post-publish work. Null while the wizard is collecting\n",
      "    // Nothing to revert: keep the typed text on failure so it can be retried.\n    void patchSettings('passcode', body, () => {})\n  }, [passcode, pendingRestricted, visibility, patchSettings])\n\n  // Progress through the post-publish work. Null while the wizard is collecting\n"
    ],
    [
      "\n    try {\n      if (\n        choices.passcode &&\n        !passcodeLengthPlausible(choices.passcode, PASSCODE_MIN_LENGTH) &&\n        choices.passcode.length > UNLOCK_MAX_PASSCODE_LENGTH\n      ) {\n        update(0, { status: 'failed', detail: PASSCODE_TOO_LONG_ERROR })\n        if (STUDIO_PUBLISH) {\n          steps.forEach((item, i) => {\n            if (item.status === 'pending') update(i, { status: 'skipped', detail: 'Publication did not complete' })\n          })\n        }\n        return\n      }\n      const publishResponse = await fetch('/api/publish', {\n        method: 'POST',\n",
      "\n    try {\n      const publishResponse = await fetch('/api/publish', {\n        method: 'POST',\n"
    ],
    [
      "      }\n      const deck = published.deck as SerializedPublishedDeck\n      const publishCleanupPending = published.snapshotDeleted === false\n      setRecord(deck)\n      syncFormFromRecord(deck)\n      setCleanupPending(publishCleanupPending)\n      setStaleness(stalenessAfterResnapshot(deck))\n      setCurrentSlideCount(deck?.slideCount ?? null)\n      update(0, publishCleanupPending ? { status: 'done', detail: CLEANUP_PENDING_ERROR } : { status: 'done' })\n\n      // The feature switches live on the published record, so they can only be\n",
      "      }\n      const deck = published.deck as SerializedPublishedDeck\n      setRecord(deck)\n      syncFormFromRecord(deck)\n      setStaleness(stalenessAfterResnapshot(deck))\n      setCurrentSlideCount(deck?.slideCount ?? null)\n      update(0, { status: 'done' })\n\n      // The feature switches live on the published record, so they can only be\n"
    ],
    [
      "\n      const setupFailed = STUDIO_PUBLISH && steps.some((item) => item.status === 'failed')\n      if (publishCleanupPending) {\n        toast({\n          title: CLEANUP_PENDING_ERROR,\n          description: published.cleanupError || CLEANUP_PENDING_ERROR,\n          variant: 'destructive',\n        })\n      } else {\n        toast({\n          title: setupFailed ? 'Deck published · setup needs attention' : 'Your deck is live',\n          description: setupFailed ? 'Review the setup results before sharing.' : 'Share the link with your audience.',\n        })\n      }\n    } catch (error) {\n      if (STUDIO_PUBLISH) {\n",
      "\n      const setupFailed = STUDIO_PUBLISH && steps.some((item) => item.status === 'failed')\n      toast({\n        title: setupFailed ? 'Deck published · setup needs attention' : 'Your deck is live',\n        description: setupFailed ? 'Review the setup results before sharing.' : 'Share the link with your audience.',\n      })\n    } catch (error) {\n      if (STUDIO_PUBLISH) {\n"
    ],
    [
      "      setRecord(data.deck)\n      setConfirmRotate(false)\n      if (data.frozenCopy !== true) {\n        // Legacy re-snapshot rotate (STUDIO_FROZEN_ROTATION_ENABLED OFF):\n        // server re-baselined staleness and slide count from the live draft.\n        setStaleness(stalenessAfterResnapshot(data.deck))\n        setCurrentSlideCount(data.deck?.slideCount ?? null)\n      }\n      // When data.frozenCopy === true, leave staleness and currentSlideCount\n      // alone so the stale indicator stays visible until Republish.\n      const cleanupFailed = data.snapshotDeleted === false\n      setCleanupPending(cleanupFailed)\n      if (cleanupFailed) {\n        toast({\n          title: CLEANUP_PENDING_ERROR,\n          description: data.cleanupError || CLEANUP_PENDING_ERROR,\n          variant: 'destructive',\n        })\n      } else {\n        toast({\n          title: 'Link rotated',\n          description: 'The old link no longer works and the previous copy has been removed. Share the new one.',\n        })\n      }\n    } catch (error) {\n      toast({\n",
      "      setRecord(data.deck)\n      setConfirmRotate(false)\n      // Rotate re-snapshots too, so it re-baselines staleness server-side (same\n      // \"unless the baseline couldn't be read\" caveat as republish).\n      setStaleness(stalenessAfterResnapshot(data.deck))\n      setCurrentSlideCount(data.deck?.slideCount ?? null)\n      toast({\n        title: 'Link rotated',\n        description: data.snapshotDeleted\n          ? 'The old link no longer works and the previous copy has been removed. Share the new one.'\n          : 'The old link is disabled and the new one is live. The previous copy is still being cleaned up.',\n      })\n    } catch (error) {\n      toast({\n"
    ],
    [
      "      setStaleness('unknown')\n      setConfirmUnpublish(false)\n      const cleanupFailed = data.snapshotDeleted === false\n      setCleanupPending(cleanupFailed)\n      if (cleanupFailed) {\n        toast({\n          title: CLEANUP_PENDING_ERROR,\n          description: data.cleanupError || CLEANUP_PENDING_ERROR,\n          variant: 'destructive',\n        })\n      } else {\n        toast({\n          title: 'Deck unpublished',\n          description: 'The link no longer works and the copy has been removed. You can publish again anytime.',\n        })\n      }\n    } catch (error) {\n      toast({\n",
      "      setStaleness('unknown')\n      setConfirmUnpublish(false)\n      toast({\n        title: 'Deck unpublished',\n        description: data.snapshotDeleted\n          ? 'The link no longer works and the copy has been removed. You can publish again anytime.'\n          : 'The share link is disabled. The published copy is still being cleaned up — you can publish again anytime.',\n      })\n    } catch (error) {\n      toast({\n"
    ],
    [
      "    } finally {\n      setIsUnpublishing(false)\n    }\n  }, [record, toast])\n\n  const handleRetryCleanup = useCallback(async () => {\n    if (!record) return\n    setIsRetryingCleanup(true)\n    try {\n      const response = await fetch(`/api/publish/${record.slug}`, {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json' },\n        body: JSON.stringify({ retryCleanup: true }),\n      })\n      const data = await response.json().catch(() => ({}))\n      if (!response.ok) {\n        throw new Error(data.error || CLEANUP_PENDING_ERROR)\n      }\n      if (data?.deck) setRecord(data.deck)\n      const stillPending = data.snapshotDeleted !== true\n      setCleanupPending(stillPending)\n      if (stillPending) {\n        toast({\n          title: CLEANUP_PENDING_ERROR,\n          description: data.cleanupError || CLEANUP_PENDING_ERROR,\n          variant: 'destructive',\n        })\n      } else {\n        toast({\n          title: 'Previous copy removed',\n          description: 'Old access has been removed.',\n        })\n      }\n    } catch (error) {\n      setCleanupPending(true)\n      toast({\n        title: CLEANUP_PENDING_ERROR,\n        description: error instanceof Error ? error.message : CLEANUP_PENDING_ERROR,\n        variant: 'destructive',\n      })\n    } finally {\n      setIsRetryingCleanup(false)\n    }\n  }, [record, toast])\n",
      "    } finally {\n      setIsUnpublishing(false)\n    }\n  }, [record, toast])\n"
    ],
    [
      "              size=\"sm\"\n              onClick={handlePasscodeSubmit}\n              disabled={busy || !passcode || passcodeTooLong || (STUDIO_P2_PUBLISH && passcodeShortBy(passcode) > 0)}\n              className=\"flex-shrink-0\"\n            >\n",
      "              size=\"sm\"\n              onClick={handlePasscodeSubmit}\n              disabled={busy || !passcode || (STUDIO_P2_PUBLISH && passcodeShortBy(passcode) > 0)}\n              className=\"flex-shrink-0\"\n            >\n"
    ],
    [
      "            </Button>\n          </div>\n          {passcodeTooLong && (\n            <p role=\"alert\" className=\"text-xs text-red-600 dark:text-red-400\">\n              {PASSCODE_TOO_LONG_ERROR}\n            </p>\n          )}\n          {STUDIO_P2_PUBLISH && <PublishPasscodeCounter text={passcode} />}\n          {STUDIO_PUBLISH && <p id=\"publish-passcode-help\" className=\"text-xs text-muted-foreground\">Use at least six characters. Apply the passcode with Update passcode.</p>}\n",
      "            </Button>\n          </div>\n          {STUDIO_P2_PUBLISH && <PublishPasscodeCounter text={passcode} />}\n          {STUDIO_PUBLISH && <p id=\"publish-passcode-help\" className=\"text-xs text-muted-foreground\">Use at least six characters. Apply the passcode with Update passcode.</p>}\n"
    ],
    [
      "            </p>\n          ))}\n          {!pendingRestricted && pendingPasscode && !passcodeTooLong && (\n            <p className=\"text-xs text-amber-700 dark:text-amber-400\">\n              Unsaved passcode — press “Update passcode” to apply it.\n",
      "            </p>\n          ))}\n          {!pendingRestricted && pendingPasscode && (\n            <p className=\"text-xs text-amber-700 dark:text-amber-400\">\n              Unsaved passcode — press “Update passcode” to apply it.\n"
    ],
    [
      "  )\n\n  const cleanupNotice = cleanupPending && record && (\n    <div\n      role=\"alert\"\n      data-publish-cleanup-pending=\"true\"\n      className=\"flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-800/70 dark:bg-red-950/50 dark:text-red-200\"\n    >\n      <p className=\"flex-1 font-medium\">{CLEANUP_PENDING_ERROR}</p>\n      <Button\n        type=\"button\"\n        variant=\"outline\"\n        size=\"sm\"\n        onClick={handleRetryCleanup}\n        disabled={busy}\n        className=\"flex-shrink-0\"\n      >\n        {isRetryingCleanup ? <Loader2 className=\"mr-1.5 h-3.5 w-3.5 animate-spin\" /> : null}\n        Retry removal\n      </Button>\n    </div>\n  )\n\n  // Keep the source-backed four-state verdict ahead of long settings in v4.\n  // A failed record read already owns the message and withholds Republish.\n",
      "  )\n\n  // Keep the source-backed four-state verdict ahead of long settings in v4.\n  // A failed record read already owns the message and withholds Republish.\n"
    ],
    [
      "          loadErrorNotice\n        ) : STUDIO_PUBLISH && !loadError && (wizardProgress || !isLive || republishing) ? (\n          <>\n            {cleanupNotice}\n            <PublishWizard\n              sessionId={sessionId}\n              deckPreview={deckPreview}\n              slideCount={currentSlideCount ?? slideCount ?? null}\n              record={isLive ? record : null}\n              busy={busy}\n              progress={wizardProgress}\n              onPublish={runWizard}\n              onProgressClose={() => {\n                setWizardProgress(null)\n                if (wizardProgress?.[0]?.status === 'done') setRepublishing(false)\n              }}\n              onCancel={() => {\n                if (isLive) setRepublishing(false)\n                else onOpenChange(false)\n                setWizardProgress(null)\n              }}\n            />\n          </>\n        ) : !isLive ? (\n          <>\n            {cleanupNotice}\n            <PublishWizard\n              sessionId={sessionId}\n",
      "          loadErrorNotice\n        ) : STUDIO_PUBLISH && !loadError && (wizardProgress || !isLive || republishing) ? (\n          <PublishWizard\n            sessionId={sessionId}\n            deckPreview={deckPreview}\n            slideCount={currentSlideCount ?? slideCount ?? null}\n            record={isLive ? record : null}\n            busy={busy}\n            progress={wizardProgress}\n            onPublish={runWizard}\n            onProgressClose={() => {\n              setWizardProgress(null)\n              if (wizardProgress?.[0]?.status === 'done') setRepublishing(false)\n            }}\n            onCancel={() => {\n              if (isLive) setRepublishing(false)\n              else onOpenChange(false)\n              setWizardProgress(null)\n            }}\n          />\n        ) : !isLive ? (\n          <>\n            <PublishWizard\n              sessionId={sessionId}\n"
    ],
    [
      "          </>\n        ) : republishing && record && (!STUDIO_PUBLISH || !loadError) ? (\n          <>\n            {cleanupNotice}\n            <PublishWizard\n              sessionId={sessionId}\n              slideCount={currentSlideCount ?? slideCount ?? null}\n              record={record}\n              busy={busy}\n              progress={wizardProgress}\n              onPublish={runWizard}\n              onCancel={() => {\n                setRepublishing(false)\n                setWizardProgress(null)\n              }}\n            />\n          </>\n        ) : (\n          <div className=\"space-y-5 studio-publish-live\">\n            {loadError && loadErrorNotice}\n            {cleanupNotice}\n\n            {/* The link */}\n",
      "          </>\n        ) : republishing && record && (!STUDIO_PUBLISH || !loadError) ? (\n          <PublishWizard\n            sessionId={sessionId}\n            slideCount={currentSlideCount ?? slideCount ?? null}\n            record={record}\n            busy={busy}\n            progress={wizardProgress}\n            onPublish={runWizard}\n            onCancel={() => {\n              setRepublishing(false)\n              setWizardProgress(null)\n            }}\n          />\n        ) : (\n          <div className=\"space-y-5 studio-publish-live\">\n            {loadError && loadErrorNotice}\n\n            {/* The link */}\n"
    ]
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

function matchTrimmedContext(text, after, before) {
  const aLines = after.split('\n')
  const bLines = before.split('\n')
  let p = 0
  while (p < aLines.length && p < bLines.length && aLines[p] === bLines[p]) p += 1
  let s = 0
  while (s < aLines.length - p && s < bLines.length - p && aLines[aLines.length - 1 - s] === bLines[bLines.length - 1 - s]) s += 1
  const aCore = aLines.slice(p, aLines.length - s)
  const bCore = bLines.slice(p, bLines.length - s)
  if (aCore.length === 0) return null
  const prefix = aLines.slice(0, p)
  const suffix = aLines.slice(aLines.length - s)
  if (!prefix.some(l => l && !text.includes(l)) && !suffix.some(l => l && !text.includes(l))) return null
  for (let keepP = prefix.length; keepP >= 0; keepP -= 1) {
    for (let keepS = suffix.length; keepS >= 0; keepS -= 1) {
      const candAfter = [...prefix.slice(prefix.length - keepP), ...aCore, ...suffix.slice(0, keepS)].join('\n')
      if (countOccurrences(text, candAfter) === 1) {
        return [candAfter, [...prefix.slice(prefix.length - keepP), ...bCore, ...suffix.slice(0, keepS)].join('\n')]
      }
    }
  }
  return null
}

export function strip052FrozenLink(rel, text) {
  if (typeof text !== 'string' || !Object.hasOwn(HUNKS, rel)) return text
  const hunks = HUNKS[rel]
  let matched = 0
  const resolved = []
  for (let i = 0; i < hunks.length; i += 1) {
    const [after, before] = hunks[i]
    const n = countOccurrences(text, after)
    if (n > 1) throw new Error(`strip052FrozenLink(${rel}): hunk #${i} appeared ${n} times`)
    if (n === 1) {
      matched += 1
      resolved.push([after, before])
    } else {
      const trimmed = matchTrimmedContext(text, after, before)
      if (trimmed) {
        matched += 1
        resolved.push(trimmed)
      }
    }
  }
  if (matched === 0) return text
  if (matched !== hunks.length) {
    throw new Error(`strip052FrozenLink(${rel}): partial match (${matched}/${hunks.length})`)
  }
  let out = text
  for (const [after, before] of resolved) {
    out = out.replace(after, () => before)
  }
  return out
}
