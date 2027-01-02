import { ServiceUrlConfigError } from '@/lib/service-url'
/**
 * GET /api/narration/manifest — what this deck can play right now.
 *
 * One call, one deck read, one indexed query. The player then fetches audio by
 * segment id, which costs a row lookup and a bucket read — no deck JSON behind
 * every play button.
 *
 * Accepts either `slug` (a viewer, or a creator looking at a published deck) or
 * `presentationId` (the creator previewing before publishing).
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { cookies } from 'next/headers';
import { authOptions } from '@/lib/auth-options';
import { prisma } from '@/lib/prisma';
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode';
import { isQaBackendConfigured } from '@/lib/publish/qa';
import { getPresentation, getLayoutServiceUrl } from '@/lib/layout-service-client';
import { getSessionVoiceId } from '@/lib/narration/voice-store';
import { buildManifest } from '@/lib/narration/manifest';
import { resolveBudget } from '@/lib/narration/budget';
import { deckBindingsReadMode, findOwnedSessionByBoundFinalPresentation, noteDeckBindingShadow, resolveAuthoritativeSlotPresentationId } from '@/lib/studio-deck-bindings'; // PL-70 B3a

export const dynamic = 'force-dynamic';

function isStudioSilentPublishEnabled(): boolean {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true';
  } catch {
    return false;
  }
}

function silentPublishClosedResponse(): NextResponse {
  return NextResponse.json(
    { error: 'Not found' },
    { status: 404, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function GET(request: NextRequest) {
  if (isStudioSilentPublishEnabled()) return silentPublishClosedResponse();
  try {
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug');
    const presentationIdParam = url.searchParams.get('presentationId');

    let presentationId: string | null = null;
    let sessionId: string | null = null;
    let ownerId: string | null = null;
    let privatePreviewOwnerId: string | undefined;
    let allowed = false;
    // The session's shape, so the player knows when it is running late and
    // whether the audience may interrupt at all.
    let budget: ReturnType<typeof resolveBudget> = null;
    let qaEnabled = false;

    if (slug) {
      const deck = await prisma.publishedDeck.findUnique({
        where: { slug },
        select: {
          userId: true,
          sessionId: true,
          revokedAt: true,
          visibility: true,
          passcodeHash: true,
          narrationEnabled: true,
          narrationBudgetMinutes: true,
          qaReserveMinutes: true,
          qaEnabled: true,
          session: { select: { finalPresentationId: true } },
        },
      });
      if (!deck || deck.revokedAt) {
        return NextResponse.json({ error: 'Published deck not found' }, { status: 404 });
      }
      // Narration off means no manifest at all, not an empty one: an empty
      // manifest reads as "recorded nothing", which is a different fact.
      if (!deck.narrationEnabled) {
        return NextResponse.json({ error: 'Narration is not enabled for this deck' }, { status: 404 });
      }
      presentationId = await resolveAuthoritativeSlotPresentationId(prisma, { sessionId: deck.sessionId, userId: deck.userId, slot: 'final', legacyPresentationId: deck.session?.finalPresentationId, route: 'narration.manifest' }); // PL-70 B3a: enforce: the bound final deck or none
      sessionId = deck.sessionId;
      ownerId = deck.userId;
      budget = resolveBudget(deck.narrationBudgetMinutes, deck.qaReserveMinutes);
      qaEnabled = deck.qaEnabled && isQaBackendConfigured();

      if (deck.visibility === 'restricted') {
        const cookieStore = await cookies();
        allowed = verifyUnlockCookie(
          slug,
          deck.passcodeHash ?? '',
          cookieStore.get(unlockCookieName(slug))?.value
        );
      } else {
        allowed = true;
      }
    }

    // The creator's own preview, before or independent of publishing.
    if (!allowed || presentationIdParam) {
      const auth = await getServerSession(authOptions).catch(() => null);
      if (auth?.user?.email) {
        const user = await prisma.user.findUnique({
          where: { email: auth.user.email },
          select: { id: true },
        });
        if (user) {
          if (presentationIdParam) {
            // PL-70 B3a: enforce asks the bindings and nothing else (the ChatSession column is not asked); off and shadow ask the column as before, and shadow also asks the bindings and logs a closed reason on a difference
            const bindingMode = deckBindingsReadMode(); // PL-70 B3a
            const boundSessionId = bindingMode === 'enforce' ? await findOwnedSessionByBoundFinalPresentation(prisma, user.id, presentationIdParam) : null; // PL-70 B3a
            const owned = bindingMode === 'enforce' ? (boundSessionId ? { id: boundSessionId } : null) : await prisma.chatSession.findFirst({ // PL-70 B3a
              where: { userId: user.id, finalPresentationId: presentationIdParam },
              select: { id: true },
            });
            if (bindingMode === 'shadow') { // PL-70 B3a
              try { // PL-70 B3a
                const shadowSessionId = await findOwnedSessionByBoundFinalPresentation(prisma, user.id, presentationIdParam); // PL-70 B3a
                if ((owned?.id ?? null) !== shadowSessionId) noteDeckBindingShadow({ route: 'narration.manifest', slot: 'final', reason: shadowSessionId === null ? 'missing_binding' : 'binding_mismatch' }); // PL-70 B3a
              } catch { // PL-70 B3a
                noteDeckBindingShadow({ route: 'narration.manifest', slot: 'final', reason: 'lookup_failed' }); // PL-70 B3a
              } // PL-70 B3a
            } // PL-70 B3a
            if (owned) {
              presentationId = presentationIdParam;
              sessionId = owned.id;
              ownerId = user.id;
              privatePreviewOwnerId = user.id;
              allowed = true;
            }
          } else if (ownerId === user.id) {
            allowed = true;
          }
        }
      }
    }

    if (!allowed || !presentationId || !sessionId || !ownerId) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { voiceId } = await getSessionVoiceId(sessionId, ownerId);
    getLayoutServiceUrl();
    const presentation = await getPresentation(presentationId, undefined, privatePreviewOwnerId);
    const slides: Record<string, unknown>[] = (presentation?.slides as never) ?? [];

    const manifest = await buildManifest(presentationId, slides, voiceId ?? '');
    return NextResponse.json({ ...manifest, budget, qaEnabled });
  } catch (error) {
    if (error instanceof ServiceUrlConfigError) return NextResponse.json({ error: error.message, code: error.code }, { status: 503 })
    console.error('[Narration] manifest failed:', error);
    return NextResponse.json({ error: 'Could not load the narration' }, { status: 500 });
  }
}
