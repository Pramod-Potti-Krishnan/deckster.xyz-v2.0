/**
 * POST /api/narration/speak — say one line out loud.
 *
 * The security shape matters more than anything else here. A public endpoint
 * that synthesises arbitrary caller-supplied text is a free TTS service on
 * somebody else's wallet, so this one **never accepts text from the caller**.
 *
 *   - `announcement` speaks a constant defined in the codebase
 *   - `answer` speaks the STORED answer of a question this deck already
 *     produced, looked up by id
 *
 * In both cases the words are ours, not the caller's. The most a determined
 * caller can do is make the deck repeat something it already said.
 */

import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { unlockCookieName, verifyUnlockCookie } from '@/lib/publish/passcode';
import { getSessionVoiceId } from '@/lib/narration/voice-store';
import {
  speakAnswer,
  speakFixedLine,
  canSpeakAnswers,
  spokenPrecis,
  RUNNING_LONG_LINE,
} from '@/lib/narration/spoken';
import { isNarrationConfigured } from '@/lib/narration/tts';
import { narrationCallContext } from '@/lib/narration/model-router';
import { contentKey, getMedia, putMedia } from '@/lib/narration/media-store';
import { getVoice } from '@/lib/narration/voices';
import { clientIpFrom, evaluateLimits, hashAskerIp, IP_BURST_WINDOW_MS, startOfUtcDay, startOfUtcMonth } from '@/lib/publish/qa-limits';
import {
  RATE_BUCKET_SPEAK,
  countRateEvents,
  isApiHardeningEnabled,
  recordRateEvent,
  spokenAnswerCachePath,
} from '@/lib/api-hardening';
import { STUDIO_VOICE_SUCCESSION_ENABLED, isRetiredVoice } from '@/lib/studio-voice-succession'; // VOICE-SUCCESSION (NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED, default off)

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const slug = typeof body.slug === 'string' ? body.slug : null;
    const kind = body.kind === 'answer' ? 'answer' : 'announcement';
    if (!slug) return NextResponse.json({ error: 'slug is required' }, { status: 400 });

    const deck = await prisma.publishedDeck.findUnique({
      where: { slug },
      select: {
        id: true,
        userId: true,
        sessionId: true,
        revokedAt: true,
        visibility: true,
        passcodeHash: true,
        narrationEnabled: true,
        qaDailyCap: true,
        qaMonthlyCap: true,
        qaVisitorBurstLimit: true,
        qaVisitorDailyLimit: true,
      },
    });
    if (!deck || deck.revokedAt || !deck.narrationEnabled) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    // The same gate the deck itself uses. Audio is never more reachable than
    // the slides it belongs to.
    if (deck.visibility === 'restricted') {
      const cookieStore = await cookies();
      const ok = verifyUnlockCookie(
        slug,
        deck.passcodeHash ?? '',
        cookieStore.get(unlockCookieName(slug))?.value
      );
      if (!ok) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (!isNarrationConfigured()) {
      return NextResponse.json({ error: 'Narration is not available' }, { status: 503 });
    }

    const { voiceId } = await getSessionVoiceId(deck.sessionId, deck.userId);
    const voice = voiceId ?? '';
    // Who the model router bills these lines to: the publisher, over this deck's session. Undefined unless NARRATION_VIA_ROUTER is on.
    const routed = narrationCallContext({ userId: deck.userId, sessionId: deck.sessionId });

    if (kind === 'announcement') {
      // Fixed text, one object per voice, shared by every deck in the system.
      const spoken = await speakFixedLine(RUNNING_LONG_LINE, voice, 'running-long', routed);
      if (!spoken) return NextResponse.json({ error: 'Could not speak that' }, { status: 502 });
      return new NextResponse(new Uint8Array(spoken.body), {
        headers: {
          'Content-Type': spoken.contentType,
          'Cache-Control': 'private, max-age=31536000, immutable',
        },
      });
    }

    // --- answer ------------------------------------------------------------
    // Only voices that start speaking inside the live-answer threshold get
    // here. A nine-second wait after asking reads as broken, not thoughtful.
    if (!canSpeakAnswers(voice)) {
      return NextResponse.json({ error: 'This voice does not speak answers' }, { status: 409 });
    }

    const questionId = typeof body.questionId === 'string' ? body.questionId : null;
    if (!questionId) {
      return NextResponse.json({ error: 'questionId is required' }, { status: 400 });
    }

    // The words come from OUR record, never from the caller. Scoped to this
    // deck so a question id from elsewhere cannot be spoken here.
    const question = await prisma.deckQuestion.findFirst({
      where: { id: questionId, publishedDeckId: deck.id },
      select: { aiAnswer: true, ownerAnswer: true, status: true },
    });
    const text = (question?.ownerAnswer || question?.aiAnswer || '').trim();
    if (!text) {
      // A deferred question has no answer to speak. Silence is correct: the
      // panel already shows the defer in words.
      return NextResponse.json({ error: 'That question has no spoken answer' }, { status: 404 });
    }

    // Said short, and pointed at the written answer for the rest. A minute of
    // speech to answer one question costs more of the session than the question
    // was worth, and the full text is already on screen with its citations.
    const precis = spokenPrecis(text);
    // VOICE-SUCCESSION: on, a deck in a retired voice speaks an answer only if it is already stored (the same object the replay cache keeps); otherwise the answer
    // VOICE-SUCCESSION stays written, the same answer a voice that does not speak answers gets (the viewer's player then moves on), and the retired model is never called.
    // VOICE-SUCCESSION Never in the successor's voice: the deck's recordings are in the retired one, and one deck speaks in one voice.
    if (STUDIO_VOICE_SUCCESSION_ENABLED && isRetiredVoice(voice)) { // VOICE-SUCCESSION
      const spec = getVoice(voice); // VOICE-SUCCESSION
      const stored = await getMedia(spokenAnswerCachePath(spec.id, contentKey({ text: precis, model: spec.model, providerVoice: spec.providerVoice }), spec.responseFormat === 'pcm' ? 'wav' : 'mp3')); // VOICE-SUCCESSION
      if (stored) return new NextResponse(new Uint8Array(stored.body), { headers: { 'Content-Type': stored.contentType, 'Cache-Control': 'no-store' } }); // VOICE-SUCCESSION
      return NextResponse.json({ error: 'This voice does not speak answers', code: 'voice_retired' }, { status: 409 }); // VOICE-SUCCESSION
    } // VOICE-SUCCESSION

    // STUDIO_API_HARDENING_V1_ENABLED (server, default off): a replayed answer is served from storage (one render per
    // answer text + voice), and a fresh render is bounded by the same per-visitor and per-deck limits as /ask, counted
    // in fe_api_rate_events. Off, every call renders and bills exactly as before.
    let cachePath: string | null = null;
    if (isApiHardeningEnabled()) {
      const spec = getVoice(voice);
      cachePath = spokenAnswerCachePath(
        spec.id,
        contentKey({ text: precis, model: spec.model, providerVoice: spec.providerVoice }),
        spec.responseFormat === 'pcm' ? 'wav' : 'mp3'
      );
      const stored = await getMedia(cachePath);
      if (stored) {
        return new NextResponse(new Uint8Array(stored.body), {
          headers: { 'Content-Type': stored.contentType, 'Cache-Control': 'no-store' },
        });
      }
      const ipHash = hashAskerIp(clientIpFrom(request.headers));
      const now = new Date();
      const [ipInWindow, ipToday, deckToday, deckThisMonth] = await Promise.all([
        countRateEvents({ bucket: RATE_BUCKET_SPEAK, subject: ipHash, since: new Date(now.getTime() - IP_BURST_WINDOW_MS) }),
        countRateEvents({ bucket: RATE_BUCKET_SPEAK, subject: ipHash, since: startOfUtcDay(now) }),
        countRateEvents({ bucket: RATE_BUCKET_SPEAK, scope: deck.id, since: startOfUtcDay(now) }),
        countRateEvents({ bucket: RATE_BUCKET_SPEAK, scope: deck.id, since: startOfUtcMonth(now) }),
      ]);
      const verdict = evaluateLimits({
        blocked: 0,
        ipInWindow,
        ipToday,
        deckToday,
        deckThisMonth,
        deckDailyCap: deck.qaDailyCap,
        deckMonthlyCap: deck.qaMonthlyCap,
        visitorBurstLimit: deck.qaVisitorBurstLimit,
        visitorDailyLimit: deck.qaVisitorDailyLimit,
      });
      if (!verdict.allowed) {
        return NextResponse.json(
          { error: 'Too many requests' },
          {
            status: 429,
            headers: verdict.reason === 'rate_limited' && verdict.retryAfterSeconds
              ? { 'Retry-After': String(verdict.retryAfterSeconds) }
              : undefined,
          }
        );
      }
      await recordRateEvent(RATE_BUCKET_SPEAK, deck.id, ipHash);
    }

    const spoken = await speakAnswer(precis, voice, routed);
    if (!spoken) return NextResponse.json({ error: 'Could not speak that' }, { status: 502 });
    if (cachePath) {
      try {
        await putMedia(cachePath, spoken.body, spoken.contentType);
      } catch (error) {
        console.error('[Narration] could not cache a spoken answer:', error);
      }
    }

    // Metered against the publisher, like every other model call this deck
    // makes on a viewer's behalf. Failure to bill must not withhold audio the
    // viewer is already waiting on — it is logged instead.
    try {
      const { debitWallet } = await import('@/lib/wallet');
      if (spoken.costCents > 0) {
        await debitWallet({
          userId: deck.userId,
          amountCents: spoken.costCents,
          reason: 'token_usage',
          sourceRef: `narration:answer:${questionId}`,
          metadata: { kind: 'spoken_answer', voice },
        });
      }
    } catch (error) {
      console.error('[Narration] spoken answer billed nothing:', error);
    }

    return new NextResponse(new Uint8Array(spoken.body), {
      headers: { 'Content-Type': spoken.contentType, 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('[Narration] speak failed:', error);
    return NextResponse.json({ error: 'Could not speak that' }, { status: 500 });
  }
}
