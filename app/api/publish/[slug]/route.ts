import { ServiceUrlConfigError } from '@/lib/service-url'
import { NextRequest, NextResponse } from 'next/server';
import { after } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { passcodeLengthPlausible } from '@/lib/api-hardening-core';
import { requireApprovedUser } from '@/lib/api-hardening';
import { isStudioAccountGuardsEnabled } from '@/lib/studio-account-guards';
import { prisma } from '@/lib/prisma';
import { hashPasscode, MIN_PASSCODE_LENGTH } from '@/lib/publish/passcode';
import {
  copyPublishedSnapshot,
  deletePresentationSnapshot,
  getLayoutServiceBaseUrl,
  isStudioFrozenRotationEnabled,
  isStudioUnpublishAlwaysClosesEnabled,
  retryDeleteStaleSnapshots,
} from '@/lib/publish/layout';
import { isPublishVisibility, serializePublishedDeck } from '@/lib/publish/serialize';
import { linkOriginOf } from '@/lib/studio-p2-publish';
import { isLegacyCorpusStatus, refreshQaCorpus, teardownQaCorpus } from '@/lib/publish/qa-corpus';
import { clampVisitorBurst, clampVisitorDaily } from '@/lib/publish/qa-limits';
import { isQaBackendConfigured } from '@/lib/publish/qa';
import type { QaCorpusBuildClaim } from '@/lib/publish/qa-corpus';
import {
  isStudioCloseDeckEnabled,
  parkClosingOrphanSnapshot,
  revokePublishedDeck,
  settleClosingOrphanSnapshot,
  withSessionRowLock,
} from '@/lib/publish/revoke';

function isStudioSilentPublishEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true';
  } catch {
    return false;
  }
}

/**
 * PATCH /api/publish/[slug]
 * Update sharing settings on a published deck.
 *
 * Body (all fields optional, whitelisted):
 * - visibility: 'public' | 'unlisted' | 'restricted'
 * - passcode: string (new passcode; empty string clears it)
 * - allowPdf: boolean
 * - allowPptx: boolean
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    if (isStudioAccountGuardsEnabled()) {
      const notApproved = await requireApprovedUser();
      if (notApproved) return notApproved;
    }

    // Await params (Next.js 15 requirement)
    const { slug } = await params;

    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Get user from database
    const user = await prisma.user.findUnique({
      where: { email: session.user.email }
    });

    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Verify record exists and ownership
    const existing = await prisma.publishedDeck.findUnique({
      where: { slug }
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Published deck not found' },
        { status: 404 }
      );
    }

    if (existing.userId !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Parse request body — explicit field whitelist, never spread raw bodies
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json(
        { error: 'Invalid request body' },
        { status: 400 }
      );
    }

    if (body.visibility !== undefined && !isPublishVisibility(body.visibility)) {
      return NextResponse.json(
        { error: "visibility must be 'public', 'unlisted' or 'restricted'" },
        { status: 400 }
      );
    }

    const data: {
      visibility?: string;
      passcodeHash?: string | null;
      allowPdf?: boolean;
      allowPptx?: boolean;
      qaEnabled?: boolean;
      qaDailyCap?: number;
      qaMonthlyCap?: number;
      qaVisitorBurstLimit?: number;
      qaVisitorDailyLimit?: number;
      qaTonePreset?: string;
      qaToneInstruction?: string | null;
      qaCiteWebSources?: boolean;
      qaAutoAnswer?: boolean;
      narrationEnabled?: boolean;
      narrationBudgetMinutes?: number | null;
      qaReserveMinutes?: number | null;
    } = {};

    if (body.visibility !== undefined) data.visibility = body.visibility;
    if (typeof body.passcode === 'string') {
      // Enforce unlock passcode length bounds at set time (empty string clears it)
      if (body.passcode.length > 0 && !passcodeLengthPlausible(body.passcode, MIN_PASSCODE_LENGTH)) {
        return NextResponse.json(
          {
            error:
              body.passcode.length < MIN_PASSCODE_LENGTH
                ? `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters`
                : 'Passcode must be 128 characters or fewer.',
          },
          { status: 400 }
        );
      }
      data.passcodeHash = body.passcode.length > 0 ? hashPasscode(body.passcode) : null;
    }
    if (typeof body.allowPdf === 'boolean') data.allowPdf = body.allowPdf;
    if (typeof body.allowPptx === 'boolean') data.allowPptx = body.allowPptx;

    // --- Q&A settings (rung 1) -------------------------------------------
    // Enabling attaches a public LLM endpoint to this deck that spends the
    // owner's wallet, so it rides the same version-CAS as visibility below:
    // a concurrent republish must not be able to silently revert it on.
    if (typeof body.qaEnabled === 'boolean') data.qaEnabled = body.qaEnabled;
    // Caps are the owner's spend ceiling. Clamped rather than rejected — a
    // nonsense value should land on a safe number, not leave the deck on the
    // previous (possibly higher) one.
    if (typeof body.qaDailyCap === 'number' && Number.isFinite(body.qaDailyCap)) {
      data.qaDailyCap = Math.min(1000, Math.max(0, Math.trunc(body.qaDailyCap)));
    }
    if (typeof body.qaMonthlyCap === 'number' && Number.isFinite(body.qaMonthlyCap)) {
      data.qaMonthlyCap = Math.min(20000, Math.max(0, Math.trunc(body.qaMonthlyCap)));
    }
    // Per-visitor throttle. Clamped, and the floor is 1 rather than 0: a deck
    // that takes questions and refuses every one on arrival is worse than one
    // with Q&A switched off, and that switch already exists.
    if (
      typeof body.qaVisitorBurstLimit === 'number' &&
      Number.isFinite(body.qaVisitorBurstLimit)
    ) {
      data.qaVisitorBurstLimit = clampVisitorBurst(body.qaVisitorBurstLimit);
    }
    if (
      typeof body.qaVisitorDailyLimit === 'number' &&
      Number.isFinite(body.qaVisitorDailyLimit)
    ) {
      data.qaVisitorDailyLimit = clampVisitorDaily(body.qaVisitorDailyLimit);
    }
    // Tone is STYLE ONLY. Researcher grounds with the tone absent from stage 1,
    // so no value here can move a refusal threshold — an unknown preset is a
    // cosmetic no-op, not a safety hole.
    if (typeof body.qaTonePreset === 'string') {
      const preset = body.qaTonePreset.trim().slice(0, 40);
      if (preset) data.qaTonePreset = preset;
    }
    if (typeof body.qaToneInstruction === 'string') {
      const instruction = body.qaToneInstruction.trim().slice(0, 200);
      data.qaToneInstruction = instruction || null;
    }
    if (typeof body.qaCiteWebSources === 'boolean') {
      data.qaCiteWebSources = body.qaCiteWebSources;
    }
    if (typeof body.qaAutoAnswer === 'boolean') {
      data.qaAutoAnswer = body.qaAutoAnswer;
    }

    // --- Narration -------------------------------------------------------
    const silentPublish = isStudioSilentPublishEnabled();
    if (typeof body.narrationEnabled === 'boolean') {
      data.narrationEnabled = silentPublish ? false : body.narrationEnabled;
    }
    // null is meaningful for both of these and must survive: it is how the
    // publisher says "no slot set" and "use the suggested reserve". Coercing
    // null to 0 would mean a deck budgeted at zero minutes, which is not the
    // same thing at all.
    if (body.narrationBudgetMinutes === null) {
      data.narrationBudgetMinutes = null;
    } else if (
      typeof body.narrationBudgetMinutes === 'number' &&
      Number.isFinite(body.narrationBudgetMinutes)
    ) {
      data.narrationBudgetMinutes = Math.min(480, Math.max(1, Math.trunc(body.narrationBudgetMinutes)));
    }
    if (body.qaReserveMinutes === null) {
      data.qaReserveMinutes = null;
    } else if (
      typeof body.qaReserveMinutes === 'number' &&
      Number.isFinite(body.qaReserveMinutes)
    ) {
      data.qaReserveMinutes = Math.min(480, Math.max(0, Math.trunc(body.qaReserveMinutes)));
    }

    const retryCleanupRequested = body.retryCleanup === true;
    if (retryCleanupRequested && Object.keys(data).length === 0) {
      let current = existing;
      for (let attempt = 0; attempt < 2; attempt++) {
        const pendingIds = Array.isArray(current.staleSnapshotIds) ? current.staleSnapshotIds : [];
        if (pendingIds.length === 0) {
          return NextResponse.json({
            deck: serializePublishedDeck(current, linkOriginOf(req)),
            snapshotDeleted: true,
            pendingCleanupCount: 0,
          });
        }
        const stillStale = await retryDeleteStaleSnapshots(pendingIds, existing.id, user.id);
        const confirmedGone = new Set(pendingIds.filter((id) => !stillStale.includes(id)));
        if (confirmedGone.size === 0) {
          return NextResponse.json({
            deck: serializePublishedDeck(current, linkOriginOf(req)),
            snapshotDeleted: false,
            pendingCleanupCount: pendingIds.length,
            cleanupError: 'Old access may still work. Retry removal.',
          });
        }
        const nextStale = pendingIds.filter((id) => !confirmedGone.has(id));
        const res = await prisma.publishedDeck.updateMany({
          where: { id: current.id, version: current.version },
          data: {
            staleSnapshotIds: nextStale,
            version: { increment: 1 },
          },
        });
        if (res.count > 0) {
          const updatedRecord = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
          if (!updatedRecord) {
            return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });
          }
          const remaining = Array.isArray(updatedRecord.staleSnapshotIds)
            ? updatedRecord.staleSnapshotIds.length
            : 0;
          const allDeleted = remaining === 0;
          return NextResponse.json({
            deck: serializePublishedDeck(updatedRecord, linkOriginOf(req)),
            snapshotDeleted: allDeleted,
            pendingCleanupCount: remaining,
            ...(!allDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),
          });
        }
        const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
        if (!fresh) {
          return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });
        }
        current = fresh;
      }
      return NextResponse.json(
        { error: 'Publish state changed, please retry' },
        { status: 409 }
      );
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { error: 'No fields to update' },
        { status: 400 }
      );
    }

    if (silentPublish) {
      data.narrationEnabled = false;
    }

    const closeDeckEnabled = isStudioCloseDeckEnabled();
    if (closeDeckEnabled) {
      const ownerSession = await prisma.chatSession.findUnique({
        where: { id: existing.sessionId },
      });
      if (ownerSession && (ownerSession.status === 'closing' || ownerSession.status === 'deleted')) {
        return NextResponse.json(
          { error: 'This deck is being deleted and cannot be updated.', code: 'SESSION_CLOSING' },
          { status: 409 }
        );
      }
    }

    // STUDIO_FROZEN_ROTATION_ENABLED (Piece 052, default OFF): changes to
    // passcode or visibility on a live published deck replace the public copy
    // by copying ONLY the frozen snapshot record (never the editable draft),
    // preserving slug, title, source, baseline, and slide count, deferring Q&A
    // until refreshed against the new copy, and parking the old snapshot ID
    // until Layout confirms deletion.
    const passcodeChanged =
      data.passcodeHash !== undefined &&
      (data.passcodeHash !== null || existing.passcodeHash !== null);
    const accessChanged =
      passcodeChanged ||
      (data.visibility !== undefined && data.visibility !== existing.visibility);
    const frozenRotation =
      typeof isStudioFrozenRotationEnabled === 'function'
        ? isStudioFrozenRotationEnabled()
        : process.env.STUDIO_FROZEN_ROTATION_ENABLED === 'true';
    if (frozenRotation && !existing.revokedAt && accessChanged) {
      const nextVisibility = data.visibility ?? existing.visibility;
      const nextPasscodeHash =
        data.passcodeHash !== undefined ? data.passcodeHash : existing.passcodeHash;
      if (nextVisibility === 'restricted' && !nextPasscodeHash) {
        return NextResponse.json(
          { error: 'A passcode is required for restricted visibility' },
          { status: 400 }
        );
      }

      getLayoutServiceBaseUrl();

      const copied = await copyPublishedSnapshot(existing.snapshotPresentationId, user.id);
      if (!copied) {
        return NextResponse.json(
          { error: 'Failed to copy the published presentation. Please try again.' },
          { status: 502 }
        );
      }

      const oldSnapshotId = existing.snapshotPresentationId;
      const carriedStale = await retryDeleteStaleSnapshots(existing.staleSnapshotIds, existing.id, user.id);
      const willReapOld = Boolean(oldSnapshotId && oldSnapshotId !== copied.snapshotId);
      const stagedStale = willReapOld
        ? Array.from(new Set([...carriedStale, oldSnapshotId]))
        : carriedStale;

      const attemptData: Record<string, unknown> = {
        ...data,
        snapshotPresentationId: copied.snapshotId,
        staleSnapshotIds: stagedStale,
      };
      const nextQaEnabled = data.qaEnabled !== undefined ? data.qaEnabled : existing.qaEnabled;
      if (data.qaEnabled === false) {
        attemptData.qaAutoAnswer = false;
        attemptData.qaCorpusStatus = 'none';
        attemptData.qaCorpusVersion = null;
      } else if (data.qaEnabled === true && !existing.qaEnabled) {
        attemptData.qaAutoAnswer = body.qaAutoAnswer === true;
        attemptData.qaCorpusStatus = 'needs_rebuild';
        attemptData.qaCorpusVersion = null;
      } else if (nextQaEnabled) {
        attemptData.qaCorpusStatus = 'needs_rebuild';
        attemptData.qaCorpusVersion = null;
        if (isLegacyCorpusStatus(existing.qaCorpusStatus)) {
          attemptData.qaAutoAnswer = false;
        }
      } else {
        attemptData.qaCorpusStatus = 'none';
        attemptData.qaCorpusVersion = null;
      }

      let res: { count: number };
      if (closeDeckEnabled) {
        const lockedOutcome = await withSessionRowLock(prisma, existing.sessionId, async (tx, locked) => {
          if (locked && (locked.status === 'closing' || locked.status === 'deleted')) {
            const parkedDeckId =
              locked.userId === user.id
                ? await parkClosingOrphanSnapshot(tx, {
                    sessionId: existing.sessionId,
                    snapshotId: copied.snapshotId,
                  })
                : null;
            return { closing: true as const, parkedDeckId, count: 0 };
          }
          const r = await tx.publishedDeck.updateMany({
            where: { id: existing.id, version: existing.version },
            data: { ...attemptData, version: { increment: 1 } },
          });
          return { closing: false as const, parkedDeckId: null as string | null, count: r.count };
        });
        if (lockedOutcome.closing) {
          await settleClosingOrphanSnapshot(prisma, {
            sessionId: existing.sessionId,
            userId: user.id,
            snapshotId: copied.snapshotId,
            parkedDeckId: lockedOutcome.parkedDeckId,
          });
          return NextResponse.json(
            { error: 'This deck is being deleted and cannot be updated.', code: 'SESSION_CLOSING' },
            { status: 409 }
          );
        }
        res = { count: lockedOutcome.count };
      } else {
        res = await prisma.publishedDeck.updateMany({
          where: { id: existing.id, version: existing.version },
          data: { ...attemptData, version: { increment: 1 } },
        });
      }
      if (res.count === 0) {
        const { ok } = await deletePresentationSnapshot(copied.snapshotId, user.id);
        if (!ok) {
          if (closeDeckEnabled) {
            await withSessionRowLock(prisma, existing.sessionId, async (tx, locked) => {
              const parkedDeckId = await parkClosingOrphanSnapshot(tx, {
                sessionId: existing.sessionId,
                snapshotId: copied.snapshotId,
              });
              if (parkedDeckId && locked && locked.userId === user.id && locked.status === 'deleted') {
                await tx.chatSession.update({
                  where: { id: existing.sessionId },
                  data: { status: 'closing', updatedAt: new Date() },
                });
              }
            }).catch(() => {});
          } else {
            await prisma.publishedDeck.update({
              where: { id: existing.id },
              data: { staleSnapshotIds: { push: copied.snapshotId }, version: { increment: 1 } },
            }).catch(() => {});
          }
        }
        return NextResponse.json(
          { error: 'Publish state changed, please retry' },
          { status: 409 }
        );
      }

      let snapshotDeleted = true;
      if (willReapOld) {
        const { ok } = await deletePresentationSnapshot(oldSnapshotId, user.id);
        snapshotDeleted = ok;
        if (ok) {
          const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
          if (fresh && fresh.staleSnapshotIds.includes(oldSnapshotId)) {
            await prisma.publishedDeck.updateMany({
              where: { id: existing.id, version: fresh.version },
              data: {
                staleSnapshotIds: fresh.staleSnapshotIds.filter((sid) => sid !== oldSnapshotId),
                version: { increment: 1 },
              },
            }).catch(() => {});
          }
        }
      }

      const updatedRecord = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
      if (!updatedRecord) {
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
      }
      const remainingStale = Array.isArray(updatedRecord.staleSnapshotIds)
        ? updatedRecord.staleSnapshotIds.length
        : 0;
      if (remainingStale > 0) snapshotDeleted = false;

      return NextResponse.json({
        deck: serializePublishedDeck(updatedRecord, linkOriginOf(req)),
        snapshotDeleted,
        pendingCleanupCount: remainingStale,
        ...(!snapshotDeleted ? { cleanupError: 'Old access may still work. Retry removal.' } : {}),
      });
    }

    // Apply the settings change under an optimistic version-CAS so a concurrent
    // republish/rotate can't silently revert it (a lost passcode/visibility change
    // would leave the deck more exposed than the owner believes). The
    // restricted-must-have-a-passcode invariant is re-validated against the fresh
    // record on each attempt. On a lost CAS, re-read and retry ONCE, then 409.
    let current = existing;
    let updated = null;
    let buildClaim: QaCorpusBuildClaim | null = null;
    for (let attempt = 0; attempt < 2 && !updated; attempt++) {
      const currentPasscodeChanged =
        data.passcodeHash !== undefined &&
        (data.passcodeHash !== null || current.passcodeHash !== null);
      const currentAccessChanged =
        currentPasscodeChanged ||
        (data.visibility !== undefined && data.visibility !== current.visibility);
      if (frozenRotation && !current.revokedAt && currentAccessChanged) {
        return NextResponse.json(
          { error: 'Publish state changed, please retry' },
          { status: 409 }
        );
      }

      const nextVisibility = data.visibility ?? current.visibility;
      const nextPasscodeHash =
        data.passcodeHash !== undefined ? data.passcodeHash : current.passcodeHash;
      if (nextVisibility === 'restricted' && !nextPasscodeHash) {
        return NextResponse.json(
          { error: 'A passcode is required for restricted visibility' },
          { status: 400 }
        );
      }

      const attemptData: Record<string, unknown> = { ...data };
      let attemptClaim: QaCorpusBuildClaim | null = null;

      if (data.qaEnabled === true && !current.qaEnabled) {
        // Enabling questions: treat omitted qaAutoAnswer as false, and claim
        // the build token atomically at request time BEFORE scheduling after().
        const explicitAutoAnswer = body.qaAutoAnswer === true;
        attemptData.qaAutoAnswer = explicitAutoAnswer;
        if (!current.revokedAt && isQaBackendConfigured()) {
          const nextVersion = current.version + 1;
          attemptData.qaCorpusStatus = 'building';
          attemptData.qaCorpusVersion = nextVersion;
          attemptClaim = {
            corpusVersion: nextVersion,
            snapshotPresentationId: current.snapshotPresentationId,
            qaAutoAnswer: explicitAutoAnswer,
          };
        } else {
          attemptData.qaCorpusStatus = 'none';
          attemptData.qaCorpusVersion = null;
        }
      } else if (data.qaEnabled === false) {
        // Disabling questions: clear automatic-answer consent and corpus
        // readiness/token atomically.
        attemptData.qaAutoAnswer = false;
        attemptData.qaCorpusStatus = 'none';
        attemptData.qaCorpusVersion = null;
      }

      let res: { count: number };
      if (closeDeckEnabled) {
        const lockedOutcome = await withSessionRowLock(prisma, existing.sessionId, async (tx, locked) => {
          if (locked && (locked.status === 'closing' || locked.status === 'deleted')) {
            return { closing: true as const, count: 0 };
          }
          const r = await tx.publishedDeck.updateMany({
            where: { id: current.id, version: current.version },
            data: { ...attemptData, version: { increment: 1 } },
          });
          return { closing: false as const, count: r.count };
        });
        if (lockedOutcome.closing) {
          return NextResponse.json(
            { error: 'This deck is being deleted and cannot be updated.', code: 'SESSION_CLOSING' },
            { status: 409 }
          );
        }
        res = { count: lockedOutcome.count };
      } else {
        res = await prisma.publishedDeck.updateMany({
          where: { id: current.id, version: current.version },
          data: { ...attemptData, version: { increment: 1 } },
        });
      }
      if (res.count > 0) {
        buildClaim = attemptClaim;
        updated = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
        break;
      }
      const fresh = await prisma.publishedDeck.findUnique({ where: { id: existing.id } });
      if (!fresh) {
        return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });
      }
      current = fresh;
    }

    if (!updated) {
      return NextResponse.json(
        { error: 'Publish state changed, please retry' },
        { status: 409 }
      );
    }

    if (buildClaim) {
      const claim = buildClaim;
      after(() => refreshQaCorpus(updated.id, claim));
    }

    return NextResponse.json({ deck: serializePublishedDeck(updated, linkOriginOf(req)) });

  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('Error updating published deck:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/publish/[slug]
 * Unpublish a deck: set revokedAt and delete the snapshot (best effort).
 * The row is kept so the record (and slug) survives for republish.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // Await params (Next.js 15 requirement)
    const { slug } = await params;

    // Authenticate user
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Get user from database
    const user = await prisma.user.findUnique({
      where: { email: session.user.email }
    });

    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }

    // Verify record exists and ownership
    const existing = await prisma.publishedDeck.findUnique({
      where: { slug }
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Published deck not found' },
        { status: 404 }
      );
    }

    if (existing.userId !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    if (isStudioUnpublishAlwaysClosesEnabled()) {
      const body = typeof req?.json === 'function' ? await req.json().catch(() => null) : null;
      const targetDeckId =
        body && typeof body === 'object' && !Array.isArray(body) && typeof body.deckId === 'string' && body.deckId.length > 0
          ? body.deckId
          : null;
      const targetSnapshotId =
        body && typeof body === 'object' && !Array.isArray(body) && typeof body.snapshotPresentationId === 'string' && body.snapshotPresentationId.length > 0
          ? body.snapshotPresentationId
          : null;
      if (
        !targetDeckId ||
        !targetSnapshotId ||
        targetDeckId !== existing.id ||
        targetSnapshotId !== existing.snapshotPresentationId ||
        Boolean(existing.revokedAt)
      ) {
        return NextResponse.json(
          { error: 'Publish state changed, please retry' },
          { status: 409 }
        );
      }
    }

    const revokeResult = await revokePublishedDeck({
      prismaClient: prisma,
      deck: existing,
      ownerUserId: user.id,
    });
    if (!revokeResult.ok) {
      return NextResponse.json(
        {
          error: revokeResult.error,
          ...(revokeResult.code ? { code: revokeResult.code } : {}),
        },
        { status: revokeResult.status }
      );
    }

    const { deck: revoked, snapshotDeleted, remainingStale } = revokeResult;

    // Drop the frozen corpus with the deck. /ask already refuses a revoked
    // deck before it reads anything, so this is hygiene rather than the
    // security boundary — but leaving a corpus behind for a deck the owner
    // deliberately revoked is not a defensible default.
    if (isStudioUnpublishAlwaysClosesEnabled()) {
      const revokedId = revoked.id;
      const revokedOwnerId = revoked.userId;
      const revokedSlug = revoked.slug;
      const revokedSnapshotId = revoked.snapshotPresentationId;
      after(async () => {
        try {
          const latest = await prisma.publishedDeck.findUnique({ where: { id: revokedId } });
          if (
            !latest ||
            !latest.revokedAt ||
            latest.userId !== revokedOwnerId ||
            latest.slug !== revokedSlug ||
            latest.snapshotPresentationId !== revokedSnapshotId
          ) {
            return;
          }
          await teardownQaCorpus(revokedId);
        } catch {
          // Keep post-response corpus teardown isolated
        }
      });
    } else {
      after(() => teardownQaCorpus(revoked.id));
    }

    return NextResponse.json({
      deck: serializePublishedDeck(revoked, linkOriginOf(req)),
      snapshotDeleted,
      ...(!snapshotDeleted
        ? {
            pendingCleanupCount: remainingStale,
            cleanupError: 'Old access may still work. Retry removal.',
          }
        : {}),
    });

  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('Error unpublishing deck:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
