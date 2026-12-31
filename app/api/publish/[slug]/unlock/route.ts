import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  UNLOCK_COOKIE_MAX_AGE,
  unlockCookieName,
  unlockCookieValue,
  verifyPasscode,
  MIN_PASSCODE_LENGTH,
} from '@/lib/publish/passcode';
import { clientIpFrom, hashAskerIp } from '@/lib/publish/qa-limits';
import {
  RATE_BUCKET_UNLOCK,
  UNLOCK_WINDOW_MS,
  countRateEvents,
  passcodeLengthPlausible,
  recordRateEvent,
  unlockVerdict,
} from '@/lib/api-hardening';

// Small fixed delay on failed attempts — cheap brute-force damper.
// NOTE: this delay is per-request only (an attacker can parallelize it) and
// scryptSync per attempt is a CPU vector. The real fix is a per-slug/per-IP
// rate limiter backed by shared state (edge KV / DB) — deferred. Vercel lambdas
// don't share memory, so in-process counters would be ineffective here. For now
// we lean on the enforced minimum passcode length to raise the keyspace.
const FAILURE_DELAY_MS = 500;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * POST /api/publish/[slug]/unlock
 * Public endpoint: verify the passcode for a restricted deck and set the
 * httpOnly unlock cookie (HMAC of the slug, scoped to the slug's name).
 *
 * Body: { passcode: string }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // Await params (Next.js 15 requirement)
    const { slug } = await params;

    const body = await req.json().catch(() => null);
    const passcode = typeof body?.passcode === 'string' ? body.passcode : '';

    const deck = await prisma.publishedDeck.findUnique({
      where: { slug }
    });

    if (!deck || deck.revokedAt) {
      return NextResponse.json(
        { error: 'Published deck not found' },
        { status: 404 }
      );
    }

    // Nothing to unlock for public/unlisted decks
    if (deck.visibility !== 'restricted' || !deck.passcodeHash) {
      return NextResponse.json({ success: true });
    }

    // Always enforce per-IP and per-deck failure limits and passcode length
    // bounds before running scrypt verification. Fail closed if rate-limit
    // counts cannot be read.
    const ipHash = hashAskerIp(clientIpFrom(req.headers));
    const since = new Date(Date.now() - UNLOCK_WINDOW_MS);
    let ipFailures: number;
    let slugFailures: number;
    try {
      [ipFailures, slugFailures] = await Promise.all([
        countRateEvents({ bucket: RATE_BUCKET_UNLOCK, scope: deck.id, subject: ipHash, since }),
        countRateEvents({ bucket: RATE_BUCKET_UNLOCK, scope: deck.id, since }),
      ]);
    } catch (countError) {
      console.error('[Publish unlock] rate-limit lookup failed:', countError);
      return NextResponse.json(
        { error: 'Unable to verify passcode right now. Try again later.' },
        { status: 503 }
      );
    }
    if (
      !Number.isInteger(ipFailures) ||
      ipFailures < 0 ||
      !Number.isInteger(slugFailures) ||
      slugFailures < 0
    ) {
      return NextResponse.json(
        { error: 'Unable to verify passcode right now. Try again later.' },
        { status: 503 }
      );
    }
    const verdict = unlockVerdict({ ipFailures, slugFailures });
    if (!verdict.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Try again later.', retryAfterSeconds: verdict.retryAfterSeconds },
        { status: 429, headers: { 'Retry-After': String(verdict.retryAfterSeconds) } }
      );
    }

    const plausible = passcodeLengthPlausible(passcode, MIN_PASSCODE_LENGTH);
    if (!passcode || !plausible || !verifyPasscode(passcode, deck.passcodeHash)) {
      await recordRateEvent(RATE_BUCKET_UNLOCK, deck.id, ipHash);
      await delay(FAILURE_DELAY_MS);
      return NextResponse.json(
        { error: 'Incorrect passcode' },
        { status: 401 }
      );
    }

    const response = NextResponse.json({ success: true });
    response.cookies.set(unlockCookieName(slug), unlockCookieValue(slug, deck.passcodeHash), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: UNLOCK_COOKIE_MAX_AGE,
      secure: process.env.NODE_ENV === 'production',
    });
    return response;

  } catch (error) {
    console.error('Error unlocking published deck:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
