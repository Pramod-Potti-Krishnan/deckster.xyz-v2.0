import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { guardSessionPatch, sessionPatchRefusal } from '@/lib/studio-session-patch-guard';
import { deriveViewerUrlsFromBindings, isStudioDeckBindingsWriteEnabled, resolveDeckBindings } from '@/lib/studio-deck-bindings'; // PL-70 STEP B2

function isCloseDeckServerEnabled(): boolean {
  return process.env.STUDIO_CLOSE_DECK_ENABLED === 'true';
}

function hasCloseDeckRequestHeader(req: NextRequest | null | undefined): boolean {
  const headers = (req as { headers?: Headers | Record<string, unknown> } | null | undefined)?.headers;
  if (!headers) return false;
  let raw: unknown = null;
  if (typeof (headers as Headers).get === 'function') {
    raw = (headers as Headers).get('x-studio-close-deck');
  } else if (typeof headers === 'object') {
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'x-studio-close-deck') {
        raw = v;
        break;
      }
    }
  }
  return typeof raw === 'string' && raw.trim() === '1';
}

/**
 * GET /api/sessions/[id]
 * Fetch a specific session with all messages
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Await params (Next.js 15 requirement)
    const { id } = await params;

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

    // Fetch session with messages
    const chatSession = await prisma.chatSession.findUnique({
      where: { id },
      include: {
        messages: {
          orderBy: { timestamp: 'asc' }
        },
        stateCache: true
      }
    });

    if (!chatSession) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }

    // Verify ownership
    if (chatSession.userId !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Reject deleted sessions (and closing sessions when STUDIO_CLOSE_DECK_ENABLED is on)
    if (chatSession.status === 'deleted') {
      return NextResponse.json(
        { error: 'Session has been deleted' },
        { status: 410 } // 410 Gone - resource permanently deleted
      );
    }
    if (isCloseDeckServerEnabled() && chatSession.status === 'closing') {
      return NextResponse.json(
        { error: 'Session is closing', code: 'SESSION_CLOSING' },
        { status: 410 }
      );
    }

    // PL-70 STEP B2 START
    if (isStudioDeckBindingsWriteEnabled()) {
      try {
        const bindings = await resolveDeckBindings(prisma, id, user.id);
        const urls = deriveViewerUrlsFromBindings(bindings, process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL ?? '');
        const { blankPresentationUrl, strawmanPreviewUrl, finalPresentationUrl } = urls;
        return NextResponse.json({ session: {
          ...chatSession,
          ...(blankPresentationUrl ? { blankPresentationUrl, blankPresentationId: bindings.blank } : {}),
          ...(strawmanPreviewUrl ? { strawmanPreviewUrl, strawmanPresentationId: bindings.strawman } : {}),
          ...(finalPresentationUrl ? { finalPresentationUrl, finalPresentationId: bindings.final } : {}),
        } });
      } catch {
        console.warn('studio_deck_binding_read_failed');
      }
    }
    // PL-70 STEP B2 END
    return NextResponse.json({ session: chatSession });

  } catch (error) {
    console.error('Error fetching session:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/sessions/[id]
 * Update session metadata
 *
 * Body (all fields optional):
 * - title: string
 * - currentStage: number (1-6)
 * - strawmanPreviewUrl: string
 * - finalPresentationUrl: string
 * - strawmanPresentationId: string
 * - finalPresentationId: string
 * - slideCount: number
 * - status: 'active' | 'archived' | 'deleted'
 * - isFavorite: boolean
 * - lastMessageAt: Date
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Await params (Next.js 15 requirement)
    const { id } = await params;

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

    // Verify session exists and ownership
    const existing = await prisma.chatSession.findUnique({
      where: { id }
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }

    if (existing.userId !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Parse request body
    const body = await req.json();
    if (isCloseDeckServerEnabled()) {
      if (existing.status === 'closing' || existing.status === 'deleted') {
        return NextResponse.json(
          { error: 'Session is closing or deleted', code: 'SESSION_CLOSING' },
          { status: 409 }
        );
      }
      if (body && typeof body === 'object' && (body.status === 'closing' || body.status === 'deleted')) {
        return NextResponse.json(
          { error: 'Use DELETE to close a session', code: 'SESSION_CLOSING' },
          { status: 409 }
        );
      }
      const { withSessionRowLock } = await import('@/lib/publish/revoke');
      const lockedPatch = await withSessionRowLock(prisma, id, async (tx, locked) => {
        if (!locked || locked.userId !== user.id || locked.status === 'closing' || locked.status === 'deleted') {
          return NextResponse.json(
            { error: 'Session is closing or deleted', code: 'SESSION_CLOSING' },
            { status: 409 }
          );
        }
        const guarded = await guardSessionPatch({
          mode: 'enforce',
          prisma: tx as typeof prisma,
          userId: user.id,
          sessionId: id,
          existing: { ...existing, status: locked.status },
          body,
        });
        return guarded ?? sessionPatchRefusal();
      });
      return lockedPatch;
    }
    const guarded = await guardSessionPatch({ mode: 'enforce', prisma, userId: user.id, sessionId: id, existing, body });
    return guarded ?? sessionPatchRefusal();

  } catch (error) {
    console.error('Error updating session:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/sessions/[id]
 * Soft-delete a session (sets status to 'deleted')
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Await params (Next.js 15 requirement)
    const { id } = await params;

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

    // Verify session exists and ownership
    const existing = await prisma.chatSession.findUnique({
      where: { id }
    });

    if (!existing) {
      return NextResponse.json(
        { error: 'Session not found' },
        { status: 404 }
      );
    }

    if (existing.userId !== user.id) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }

    if (isCloseDeckServerEnabled()) {
      // Preserve Piece 047 stale-session verification before minting a signed Director REST entitlement.
      const sessionUserId = (session.user as { id?: unknown }).id;
      if (typeof sessionUserId === 'string' && sessionUserId && sessionUserId !== user.id) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const [
        { mintRestEntitlement, REST_ENTITLEMENT_HEADER },
        { requireServiceUrl, ServiceUrlConfigError },
        { hasPendingQaCorpus, revokePublishedDeck, withSessionRowLock },
      ] = await Promise.all([
        import('@/lib/director-rest-entitlement'),
        import('@/lib/service-url'),
        import('@/lib/publish/revoke'),
      ]);
      // 1. Signed owner-only Director deletion check (must succeed with closing: true).
      const closePath = `/api/sessions/${encodeURIComponent(id)}/close`;
      let baseUrl: string;
      try {
        baseUrl = requireServiceUrl('Director', [
          { name: 'DIRECTOR_API_URL', value: process.env.DIRECTOR_API_URL },
          { name: 'NEXT_PUBLIC_DIRECTOR_API_URL', value: process.env.NEXT_PUBLIC_DIRECTOR_API_URL },
        ], { stripTrailingSlash: true });
      } catch (err) {
        if (err instanceof ServiceUrlConfigError) {
          return NextResponse.json(
            { error: 'Could not verify deck status. Please try again.', code: 'DIRECTOR_CHECK_UNAVAILABLE' },
            { status: 503 }
          );
        }
        throw err;
      }
      const entitlement = mintRestEntitlement({ sub: user.id, method: 'POST', path: closePath });
      if (!entitlement) {
        return NextResponse.json(
          { error: 'Could not verify deck status. Please try again.', code: 'DIRECTOR_CHECK_UNAVAILABLE' },
          { status: 503 }
        );
      }
      let dirRes: Response;
      try {
        dirRes = await fetch(`${baseUrl}${closePath}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            [REST_ENTITLEMENT_HEADER]: entitlement,
          },
          body: JSON.stringify({ user_id: user.id }),
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
      } catch {
        return NextResponse.json(
          { error: 'Could not verify deck status. Please try again.', code: 'DIRECTOR_CHECK_UNAVAILABLE' },
          { status: 503 }
        );
      }
      let dirData: any = null;
      try {
        dirData = await dirRes.json();
      } catch {
        dirData = null;
      }
      if (dirRes.status === 409) {
        return NextResponse.json(
          {
            error: 'Stop any active build first.',
            code: 'ACTIVE_BUILD',
            busy: true,
            sessionId: id,
            buildId: typeof dirData?.build_id === 'string' ? dirData.build_id : null,
            phase: typeof dirData?.phase === 'string' ? dirData.phase : 'building',
            draining: Boolean(dirData?.draining),
          },
          { status: 409 }
        );
      }
      if (!dirRes.ok || dirData?.closing !== true) {
        return NextResponse.json(
          { error: 'Could not verify deck status. Please try again.', code: 'DIRECTOR_CHECK_UNAVAILABLE' },
          { status: 503 }
        );
      }

      // 2. Mark Studio status `closing` BEFORE revocation under the shared session row lock.
      const closingLock = await withSessionRowLock(prisma, id, async (tx, locked) => {
        if (!locked) return { kind: 'not_found' as const };
        if (locked.userId !== user.id) return { kind: 'forbidden' as const };
        if (locked.status !== 'closing' && locked.status !== 'deleted') {
          await tx.chatSession.update({
            where: { id },
            data: { status: 'closing', updatedAt: new Date() },
          });
        }
        return { kind: 'ok' as const, priorStatus: locked.status };
      });
      if (closingLock.kind === 'not_found') {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
      }
      if (closingLock.kind === 'forbidden') {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      // 3. Revoke PublishedDeck (under existing 052 version check), reap snapshots, tear down Q&A.
      const published = await prisma.publishedDeck.findUnique({ where: { sessionId: id } });
      if (published) {
        const rev = await revokePublishedDeck({
          prismaClient: prisma,
          deck: published,
          ownerUserId: user.id,
          preserveRevokedAt: true,
          awaitQaTeardown: true,
        });
        if (!rev.ok) {
          return NextResponse.json(
            {
              error: rev.error,
              code: 'CLEANUP_INCOMPLETE',
              status: 'closing',
              retryCleanup: true,
            },
            { status: rev.status === 409 ? 409 : 503 }
          );
        }
        if (!rev.snapshotDeleted || rev.remainingStale > 0 || !rev.qaTornDown) {
          return NextResponse.json(
            {
              error: !rev.snapshotDeleted
                ? 'Old access may still work. Retry removal.'
                : "We couldn't remove the saved questions yet. Try again.",
              code: 'CLEANUP_INCOMPLETE',
              status: 'closing',
              snapshotDeleted: rev.snapshotDeleted,
              qaTornDown: rev.qaTornDown,
              pendingCleanupCount: rev.remainingStale,
              retryCleanup: true,
            },
            { status: 503 }
          );
        }
      }

      // 4. Re-verify PublishedDeck cleanup and mark the owned session `deleted`
      //    ONLY AFTER cleanup succeeds, atomically under the shared row lock.
      const finalLock = await withSessionRowLock(prisma, id, async (tx, locked) => {
        if (!locked || locked.userId !== user.id) return { kind: 'not_found' as const };
        const freshDeck = await tx.publishedDeck.findUnique({ where: { sessionId: id } });
        if (freshDeck) {
          const freshStale = Array.isArray(freshDeck.staleSnapshotIds)
            ? freshDeck.staleSnapshotIds.length
            : 0;
          const pendingQa = hasPendingQaCorpus(freshDeck);
          if (!freshDeck.revokedAt || freshStale > 0 || pendingQa) {
            return {
              kind: 'cleanup_incomplete' as const,
              snapshotDeleted: Boolean(freshDeck.revokedAt && freshStale === 0),
              qaTornDown: !pendingQa,
              pendingCleanupCount: freshStale,
            };
          }
        }
        const row = await tx.chatSession.update({
          where: { id },
          data: { status: 'deleted', updatedAt: new Date() },
        });
        return { kind: 'deleted' as const, session: row };
      });
      if (finalLock.kind === 'not_found') {
        return NextResponse.json({ error: 'Session not found' }, { status: 404 });
      }
      if (finalLock.kind === 'cleanup_incomplete') {
        return NextResponse.json(
          {
            error: !finalLock.snapshotDeleted
              ? 'Old access may still work. Retry removal.'
              : "We couldn't remove the saved questions yet. Try again.",
            code: 'CLEANUP_INCOMPLETE',
            status: 'closing',
            snapshotDeleted: finalLock.snapshotDeleted,
            qaTornDown: finalLock.qaTornDown,
            pendingCleanupCount: finalLock.pendingCleanupCount,
            retryCleanup: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({
        session: finalLock.session,
        deleted: true,
        snapshotDeleted: true,
        qaTornDown: true,
      });
    }

    if (hasCloseDeckRequestHeader(req)) {
      return NextResponse.json(
        {
          error: 'Deck deletion requires an updated server. Please try again later.',
          code: 'CLOSE_DECK_UNAVAILABLE',
        },
        { status: 503 }
      );
    }

    // Soft delete by setting status to 'deleted'
    const deleted = await prisma.chatSession.update({
      where: { id },
      data: {
        status: 'deleted',
        updatedAt: new Date()
      }
    });

    return NextResponse.json({ session: deleted });

  } catch (error) {
    console.error('Error deleting session:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
