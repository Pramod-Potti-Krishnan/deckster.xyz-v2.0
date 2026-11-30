import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { guardSessionPatch } from '@/lib/studio-session-patch-guard'; // PL-70 STEP A: the named allowlist (shadow and enforce flags, both default off); off, the route is exactly what it was
import { deriveViewerUrlsFromBindings, isStudioDeckBindingsWriteEnabled, resolveDeckBindings } from '@/lib/studio-deck-bindings'; // PL-70 STEP B2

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

    // Reject deleted sessions
    if (chatSession.status === 'deleted') {
      return NextResponse.json(
        { error: 'Session has been deleted' },
        { status: 410 } // 410 Gone - resource permanently deleted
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
    const guarded = await guardSessionPatch({ prisma, userId: user.id, sessionId: id, existing, body }); // PL-70 STEP A: flags off, returns null before it reads anything; shadow logs refused key names only; enforce refuses a body with any other key
    if (guarded) return guarded; // PL-70 STEP A: the one uniform 400, or the enforced write's answer
    const { stateCache, ...sessionUpdates } = body;
    const stateCacheUpdate = stateCache && typeof stateCache === 'object'
      ? {
          stateCache: {
            upsert: {
              create: {
                currentStatus: stateCache.currentStatus,
                slideStructure: stateCache.slideStructure,
                activeVersion: stateCache.activeVersion,
              },
              update: {
                currentStatus: stateCache.currentStatus,
                slideStructure: stateCache.slideStructure,
                activeVersion: stateCache.activeVersion,
              },
            },
          },
        }
      : {};

    // Update session
    const updated = await prisma.chatSession.update({
      where: { id },
      data: {
        ...sessionUpdates,
        ...stateCacheUpdate,
        updatedAt: new Date()
      }
    });

    return NextResponse.json({ session: updated });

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
