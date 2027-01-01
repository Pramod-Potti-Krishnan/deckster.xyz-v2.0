/**
 * The `/ask` route is the only unauthenticated endpoint in the product that
 * spends a signed-in user's money. These are the pure decisions that stand
 * between a public URL and a drained wallet, tested without a database.
 *
 * Run: node scripts/test-qa-limits.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

process.env.NEXTAUTH_SECRET = 'test-secret-for-qa-limits';

const require = createRequire(import.meta.url);
function load(relPath) {
  const source = fs.readFileSync(new URL(relPath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} };
  vm.runInNewContext(compiled.outputText, {
    module: mod, exports: mod.exports, require, process, Buffer,
    decodeURIComponent, encodeURIComponent, JSON,
  });
  return mod.exports;
}

const mod = load('../lib/publish/qa-limits.ts');
const threads = load('../lib/publish/qa-threads.ts');

const {
  hashAskerIp, clientIpFrom, newFollowUpToken, hashFollowUpToken, followUpTokenMatches,
  normaliseQuestion, questionSimilarity, matchFaq, evaluateLimits, validateQuestion,
  startOfUtcDay, startOfUtcMonth,
  IP_BURST_LIMIT, IP_DAILY_LIMIT, FAQ_MATCH_THRESHOLD,
  clampVisitorBurst, clampVisitorDaily,
  VISITOR_BURST_MIN, VISITOR_BURST_MAX, VISITOR_DAILY_MIN, VISITOR_DAILY_MAX,
} = mod;

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const CAPS = { deckDailyCap: 50, deckMonthlyCap: 500 };
const clean = { blocked: 0, ipInWindow: 0, ipToday: 0, deckToday: 0, deckThisMonth: 0, ...CAPS };

// ---------------------------------------------------------------------------
// Asker identity — pseudonymous, and not reversible
// ---------------------------------------------------------------------------

test('the IP hash is keyed, so it cannot be brute-forced back to an IP', () => {
  // An unkeyed sha256 of an IPv4 address is reversible by enumerating the whole
  // 2^32 space in seconds. Keying is what makes the stored value not personal data.
  const withSecret = hashAskerIp('203.0.113.7');
  process.env.NEXTAUTH_SECRET = 'a-different-secret';
  const withOther = hashAskerIp('203.0.113.7');
  process.env.NEXTAUTH_SECRET = 'test-secret-for-qa-limits';
  assert.notEqual(withSecret, withOther, 'hash does not depend on the secret — it is a bare digest');
  assert.equal(hashAskerIp('203.0.113.7'), withSecret, 'hashing must be stable');
  assert.notEqual(hashAskerIp('203.0.113.8'), withSecret);
});

test('one visitor and two visitors use validated x-vercel-forwarded-for addresses', () => {
  const visitorA = new Headers({ 'x-vercel-forwarded-for': '203.0.113.7' });
  const visitorB = new Headers({ 'x-vercel-forwarded-for': '198.51.100.42' });
  assert.equal(clientIpFrom(visitorA), '203.0.113.7');
  assert.equal(clientIpFrom(visitorB), '198.51.100.42');
  assert.notEqual(hashAskerIp(clientIpFrom(visitorA)), hashAskerIp(clientIpFrom(visitorB)));

  // IPv6 literals are accepted and normalised to lowercase so casing does not split buckets.
  assert.equal(clientIpFrom(new Headers({ 'x-vercel-forwarded-for': ' 2001:DB8::1 ' })), '2001:db8::1');
  assert.equal(clientIpFrom(new Headers({ 'x-vercel-forwarded-for': '2001:db8::1' })), '2001:db8::1');
});

test('forged x-forwarded-for, x-real-ip, multi-IP, and invalid proxy headers fall back to unknown', () => {
  // Forged caller headers without Vercel's overwriting header all share the unknown bucket.
  assert.equal(clientIpFrom(new Headers({ 'x-forwarded-for': '203.0.113.7' })), 'unknown');
  assert.equal(clientIpFrom(new Headers({ 'x-forwarded-for': '203.0.113.7, 70.41.3.18' })), 'unknown');
  assert.equal(clientIpFrom(new Headers({ 'x-real-ip': '203.0.113.7' })), 'unknown');

  // When Vercel sets x-vercel-forwarded-for, a forged x-forwarded-for is ignored.
  const forgedAlongside = new Headers({
    'x-forwarded-for': '198.51.100.99',
    'x-vercel-forwarded-for': '203.0.113.7',
  });
  assert.equal(clientIpFrom(forgedAlongside), '203.0.113.7');

  // Multiple IPs, ports, zone suffixes, and invalid strings are rejected to the shared bucket.
  for (const bad of [
    '',
    '   ',
    '203.0.113.7, 198.51.100.2',
    '203.0.113.7:8080',
    '[2001:db8::1]',
    'fe80::1%eth0',
    '999.999.999.999',
    'not-an-ip',
    '01.02.03.04',
  ]) {
    assert.equal(
      clientIpFrom(new Headers({ 'x-vercel-forwarded-for': bad })),
      'unknown',
      `accepted invalid proxy IP ${JSON.stringify(bad)}`
    );
  }
});

test('a request with no forwarding headers falls back to a shared bucket', () => {
  assert.equal(clientIpFrom(new Headers()), 'unknown');
});

test('follow-up tokens round-trip and reject anything else', () => {
  const token = newFollowUpToken();
  assert.ok(token.length >= 42, 'token is too short to be unguessable');
  assert.ok(followUpTokenMatches(token, hashFollowUpToken(token)));
  assert.ok(!followUpTokenMatches(newFollowUpToken(), hashFollowUpToken(token)));
  assert.ok(!followUpTokenMatches(token, 'not-a-hash'));
  assert.ok(!followUpTokenMatches('', hashFollowUpToken(token)));
});

test('the raw token is never derivable from its stored hash', () => {
  const token = newFollowUpToken();
  assert.ok(!hashFollowUpToken(token).includes(token));
});

// ---------------------------------------------------------------------------
// FAQ matching — a human's byline may only be reused for the same question
// ---------------------------------------------------------------------------

const FAQS = [
  { id: 'f1', question: 'What is the pricing?', answer: 'Three tiers.', citations: null, approvedByName: 'Priya' },
  { id: 'f2', question: 'When does it ship?', answer: 'Q3.', citations: null, approvedByName: 'Priya' },
];

test('an identical question hits the FAQ', () => {
  assert.equal(matchFaq('What is the pricing?', FAQS)?.id, 'f1');
});

test('punctuation and case do not prevent a match', () => {
  assert.equal(matchFaq('what is the PRICING', FAQS)?.id, 'f1');
});

test('a different question sharing most words does NOT hit the FAQ', () => {
  // "What is the pricing" vs "What is the timeline" — 3 of 5 tokens shared.
  // Reusing f1's answer here would put the publisher's name on an answer to a
  // question nobody asked.
  assert.equal(matchFaq('What is the timeline?', FAQS), null);
});

test('a NEGATED question does not match its affirmative', () => {
  assert.equal(matchFaq('What is not the pricing?', FAQS), null);
});

test('an empty or whitespace question matches nothing', () => {
  assert.equal(matchFaq('   ', FAQS), null);
  assert.equal(matchFaq('?!.', FAQS), null);
});

test('similarity is bounded and symmetric', () => {
  assert.equal(questionSimilarity('what is the pricing', 'what is the pricing'), 1);
  assert.equal(questionSimilarity('a b c', 'x y z'), 0);
  assert.equal(
    questionSimilarity('what is the pricing', 'the pricing'),
    questionSimilarity('the pricing', 'what is the pricing')
  );
});

test('the FAQ threshold is high enough that only near-identical text reuses a byline', () => {
  assert.ok(FAQ_MATCH_THRESHOLD >= 0.9, 'threshold too loose for a human-approved answer');
});

test('normalisation collapses whitespace and strips punctuation', () => {
  assert.equal(normaliseQuestion('  What   is   the pricing?!  '), 'what is the pricing');
});

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

test('a clean caller is allowed', () => {
  assert.equal(evaluateLimits(clean).allowed, true);
});

test('a blocked asker is rejected before any other limit is consulted', () => {
  // Blocked wins even when every counter is clean, so an abuser cannot infer
  // anything from which rejection they receive.
  const verdict = evaluateLimits({ ...clean, blocked: 1 });
  assert.equal(verdict.allowed, false);
  assert.equal(verdict.reason, 'blocked');
});

test('the per-IP burst limit trips at the documented count', () => {
  assert.equal(evaluateLimits({ ...clean, ipInWindow: IP_BURST_LIMIT - 1 }).allowed, true);
  const verdict = evaluateLimits({ ...clean, ipInWindow: IP_BURST_LIMIT });
  assert.equal(verdict.reason, 'rate_limited');
  assert.ok(verdict.retryAfterSeconds > 0, 'a rate limit must tell the caller when to retry');
});

test('the per-IP daily limit trips independently of the burst window', () => {
  assert.equal(evaluateLimits({ ...clean, ipToday: IP_DAILY_LIMIT }).reason, 'rate_limited');
});

test('one abuser cannot make a deck look capped to everyone else', () => {
  // Per-IP is checked BEFORE per-deck: the noisy caller gets 'rate_limited'
  // while the deck's own budget is still intact.
  const verdict = evaluateLimits({ ...clean, ipInWindow: 99, deckToday: 0 });
  assert.equal(verdict.reason, 'rate_limited');
});

test('the deck daily cap trips at the owner-configured value', () => {
  assert.equal(evaluateLimits({ ...clean, deckToday: 49 }).allowed, true);
  assert.equal(evaluateLimits({ ...clean, deckToday: 50 }).reason, 'capped');
});

test('the deck monthly cap trips even when the day is quiet', () => {
  assert.equal(evaluateLimits({ ...clean, deckToday: 1, deckThisMonth: 500 }).reason, 'capped');
});

test('a cap of zero blocks everything', () => {
  assert.equal(evaluateLimits({ ...clean, deckDailyCap: 0 }).reason, 'capped');
});

// ---------------------------------------------------------------------------
// Per-visitor limits: owner-adjustable, and the owner is exempt on own deck
// ---------------------------------------------------------------------------

test("a deck's own visitor limit overrides the deployment default", () => {
  // The point of the setting: a deck in front of a live audience raises it, a
  // quiet client deck lowers it, and neither has to match the global constant.
  assert.equal(evaluateLimits({ ...clean, ipInWindow: 30, visitorBurstLimit: 40 }).allowed, true);
  assert.equal(evaluateLimits({ ...clean, ipInWindow: 4, visitorBurstLimit: 5 }).allowed, true);
  assert.equal(evaluateLimits({ ...clean, ipInWindow: 5, visitorBurstLimit: 5 }).reason, 'rate_limited');
});

test("a deck's own daily visitor limit overrides the deployment default", () => {
  assert.equal(evaluateLimits({ ...clean, ipToday: 150, visitorDailyLimit: 200 }).allowed, true);
  assert.equal(evaluateLimits({ ...clean, ipToday: 20, visitorDailyLimit: 20 }).reason, 'rate_limited');
});

test('with no per-deck limits stored, the deployment defaults still apply', () => {
  // Rows created before the columns existed, and any caller that forgets to
  // pass them, must not silently become unlimited.
  assert.equal(evaluateLimits({ ...clean, ipInWindow: IP_BURST_LIMIT }).reason, 'rate_limited');
  assert.equal(evaluateLimits({ ...clean, ipToday: IP_DAILY_LIMIT }).reason, 'rate_limited');
});

test('the deck owner is exempt from the per-visitor limits on their own deck', () => {
  // This is why the exemption exists: the owner asking a handful of test
  // questions was being treated as an anonymous abuser and locked out of their
  // own feature. Ownership is established server-side against deck.userId.
  assert.equal(evaluateLimits({ ...clean, ipInWindow: 9999, isOwner: true }).allowed, true);
  assert.equal(evaluateLimits({ ...clean, ipToday: 9999, isOwner: true }).allowed, true);
});

test('the owner exemption does NOT extend to the deck spend caps', () => {
  // The caps are the owner's own spend ceiling, so bypassing them for the owner
  // would remove the only thing bounding cost on the account paying for it.
  assert.equal(evaluateLimits({ ...clean, deckToday: 50, isOwner: true }).reason, 'capped');
  assert.equal(
    evaluateLimits({ ...clean, deckToday: 1, deckThisMonth: 500, isOwner: true }).reason,
    'capped'
  );
});

test('the owner exemption does NOT unblock a blocked asker', () => {
  // Block is checked first and is unconditional; otherwise a blocked visitor who
  // happened to be signed in as the owner would walk straight through.
  assert.equal(evaluateLimits({ ...clean, blocked: 1, isOwner: true }).reason, 'blocked');
});

test('an owner-supplied limit is clamped, and never to zero', () => {
  // 0 would make a deck that accepts questions and refuses every one on arrival
  // — strictly worse than turning Q&A off, which is already a switch.
  assert.equal(clampVisitorBurst(0), VISITOR_BURST_MIN);
  assert.equal(clampVisitorBurst(-5), VISITOR_BURST_MIN);
  assert.equal(clampVisitorBurst(10_000), VISITOR_BURST_MAX);
  assert.equal(clampVisitorBurst(12.7), 12);
  assert.equal(clampVisitorDaily(0), VISITOR_DAILY_MIN);
  assert.equal(clampVisitorDaily(10_000), VISITOR_DAILY_MAX);
});

test('a clamped limit still throttles — there is no unlimited setting', () => {
  const burst = clampVisitorBurst(Number.MAX_SAFE_INTEGER);
  assert.equal(evaluateLimits({ ...clean, ipInWindow: burst, visitorBurstLimit: burst }).reason,
    'rate_limited');
});

test('the default per-visitor allowance is 10 in a 5-minute window', () => {
  // The number PK asked for. Asserted so a future edit to the constant is a
  // deliberate decision rather than a drive-by.
  assert.equal(IP_BURST_LIMIT, 10);
  assert.equal(mod.IP_BURST_WINDOW_MS, 5 * 60 * 1000);
});

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

test('question length bounds are enforced and the result is trimmed', () => {
  assert.equal(validateQuestion('  How big is the market?  '), 'How big is the market?');
  assert.equal(validateQuestion('hi'), null);
  assert.equal(validateQuestion('x'.repeat(501)), null);
  assert.equal(validateQuestion('x'.repeat(500)), 'x'.repeat(500));
});

test('whitespace-only and non-string questions are rejected', () => {
  for (const input of ['     ', '', null, undefined, 42, {}, ['a question']]) {
    assert.equal(validateQuestion(input), null, `accepted ${JSON.stringify(input)}`);
  }
});

// ---------------------------------------------------------------------------
// Window boundaries
// ---------------------------------------------------------------------------

test('day and month windows are UTC and start at the boundary', () => {
  const now = new Date('2026-08-09T13:45:12.000Z');
  assert.equal(startOfUtcDay(now).toISOString(), '2026-08-09T00:00:00.000Z');
  assert.equal(startOfUtcMonth(now).toISOString(), '2026-08-01T00:00:00.000Z');
});

test('the first instant of a UTC day is inside that day, not the previous one', () => {
  const midnight = new Date('2026-08-09T00:00:00.000Z');
  assert.equal(startOfUtcDay(midnight).getTime(), midnight.getTime());
});

// ---------------------------------------------------------------------------
// The asker's thread cookie — the only way an anonymous asker finds their answer
// ---------------------------------------------------------------------------

const { parseThreads, appendThread, serialiseThreads, MAX_TRACKED_THREADS } = threads;
const entry = (n) => ({ token: `tok${n}`, questionId: `q${n}`, askedAt: '2026-08-09T00:00:00.000Z' });

test('a malformed or tampered cookie degrades to an empty list, not a crash', () => {
  for (const raw of [null, undefined, '', 'not json', '{"not":"an array"}', '[1,2,3]', '%%%']) {
    assert.deepEqual(parseThreads(raw).length, 0, `threw or accepted garbage: ${raw}`);
  }
});

test('entries missing required fields are dropped rather than trusted', () => {
  const raw = serialiseThreads([entry(1), { token: 'x' }, { questionId: 'y', askedAt: 'z' }]);
  assert.equal(parseThreads(raw).length, 1);
});

test('a thread survives a serialise/parse round trip', () => {
  const parsed = parseThreads(serialiseThreads([entry(1), entry(2)]));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].token, 'tok2');
});

test('re-asking does not duplicate a thread already tracked', () => {
  const list = appendThread([entry(1)], entry(1));
  assert.equal(list.length, 1);
});

test('the thread list is capped, dropping the OLDEST first', () => {
  // An unbounded cookie eventually exceeds the header limit and makes every
  // request to the deck fail — so the cap is a correctness property, not tidiness.
  let list = [];
  for (let i = 0; i < MAX_TRACKED_THREADS + 5; i += 1) list = appendThread(list, entry(i));
  assert.equal(list.length, MAX_TRACKED_THREADS);
  assert.equal(list[list.length - 1].token, `tok${MAX_TRACKED_THREADS + 4}`, 'newest was lost');
  assert.ok(!list.some((row) => row.token === 'tok0'), 'oldest should have been evicted');
});

// ---------------------------------------------------------------------------
// Public text-only speech closure & unconditional unlock limits (Piece 005)
// ---------------------------------------------------------------------------

function loadWithShims(relPath, shims = {}, globals = {}) {
  const source = fs.readFileSync(new URL(relPath, import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} };
  const localRequire = (id) => (id in shims ? shims[id] : require(id));
  vm.runInNewContext(compiled.outputText, {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    process,
    Buffer,
    Date,
    Headers,
    Promise,
    Number,
    String,
    Math,
    console,
    decodeURIComponent,
    encodeURIComponent,
    JSON,
    ...globals,
  });
  return mod.exports;
}

function makeNextResponseShim() {
  return {
    json(body, init = {}) {
      const setCookies = [];
      return {
        status: init.status ?? 200,
        headers: new Headers(init.headers ?? {}),
        body,
        cookies: {
          set(name, value, options) {
            setCookies.push({ name, value, options });
          },
          getAll() {
            return setCookies;
          },
        },
      };
    },
  };
}

test('public_text_only', async () => {
  const NextResponse = makeNextResponseShim();
  let workAttempted = 0;
  const trap = new Proxy(
    {},
    {
      get() {
        workAttempted += 1;
        throw new Error('speak route attempted work before returning 404');
      },
    }
  );
  const speakRoute = loadWithShims('../app/api/narration/speak/route.ts', {
    'next/server': { NextResponse, NextRequest: class {} },
    '@/lib/prisma': { prisma: trap },
    '@/lib/narration/spoken': trap,
    '@/lib/narration/tts': trap,
    '@/lib/narration/voice-store': trap,
    '@/lib/wallet': trap,
  });

  // Both public kinds (answer and announcement) plus malformed/empty bodies return 404 before any work.
  for (const payload of [
    { slug: 'northwind-q3', kind: 'answer', questionId: 'q-1' },
    { slug: 'northwind-q3', kind: 'announcement' },
    null,
  ]) {
    let jsonRead = 0;
    const req = {
      headers: new Headers({ 'x-vercel-forwarded-for': '203.0.113.7' }),
      json: async () => {
        jsonRead += 1;
        if (payload === null) throw new SyntaxError('bad json');
        return payload;
      },
    };
    const res = await speakRoute.POST(req);
    assert.equal(res.status, 404, `expected 404 for ${JSON.stringify(payload)}`);
    assert.equal(jsonRead, 0, 'speak route must return 404 before parsing the request body');
    assert.equal(workAttempted, 0, 'speak route must perform zero DB/TTS/wallet work');
  }

  // PublishedPresenter removes both /api/narration/speak fetches, passes canSpeak={false},
  // keeps the visual time notice, and never queues answers.
  const presenterSrc = fs.readFileSync(new URL('../components/published-presenter.tsx', import.meta.url), 'utf8');
  assert.equal(presenterSrc.includes('/api/narration/speak'), false, 'PublishedPresenter still calls /api/narration/speak');
  assert.ok(presenterSrc.includes('canSpeak={false}'), 'PublishedPresenter must pass canSpeak={false}');
  assert.ok(presenterSrc.includes('Running long — switching to the short version so we finish.'), 'visual time notice missing');
  assert.equal(presenterSrc.includes('setQueued('), false, 'PublishedPresenter must never queue answers');
});

test('unlock_limits', async () => {
  const prevHardening = process.env.STUDIO_API_HARDENING_V1_ENABLED;
  // Explicitly OFF: limits must run unconditionally with no feature switch.
  process.env.STUDIO_API_HARDENING_V1_ENABLED = 'false';

  try {
    const NextResponse = makeNextResponseShim();
    const passcodeMod = load('../lib/publish/passcode.ts');
    const hardeningCore = load('../lib/api-hardening-core.ts');
    const validPasscode = 'northwind-2026';
    const storedHash = passcodeMod.hashPasscode(validPasscode);

    const events = [];
    let verifyCalls = 0;
    let countShouldFail = false;

    const unlockRoute = loadWithShims(
      '../app/api/publish/[slug]/unlock/route.ts',
      {
        'next/server': { NextResponse, NextRequest: class {} },
        '@/lib/prisma': {
          prisma: {
            publishedDeck: {
              findUnique: async ({ where }) =>
                where.slug === 'northwind-q3'
                  ? {
                      id: 'deck-northwind',
                      slug: 'northwind-q3',
                      revokedAt: null,
                      visibility: 'restricted',
                      passcodeHash: storedHash,
                    }
                  : null,
            },
          },
        },
        '@/lib/publish/passcode': {
          ...passcodeMod,
          verifyPasscode: (passcode, hash) => {
            verifyCalls += 1;
            return passcodeMod.verifyPasscode(passcode, hash);
          },
        },
        '@/lib/publish/qa-limits': mod,
        '@/lib/api-hardening': {
          ...hardeningCore,
          countRateEvents: async ({ bucket, scope, subject, since }) => {
            if (countShouldFail) throw new Error('rate store unavailable');
            return events.filter(
              (ev) =>
                ev.bucket === bucket &&
                (!scope || ev.scope === scope) &&
                (!subject || ev.subject === subject) &&
                ev.createdAt >= since
            ).length;
          },
          recordRateEvent: async (bucket, scope, subject) => {
            events.push({ bucket, scope, subject, createdAt: new Date() });
          },
        },
      },
      {
        setTimeout: (fn) => {
          fn();
          return 0;
        },
        console: { ...console, error: () => {} },
      }
    );

    const callUnlock = (passcode, headersObj = {}) =>
      unlockRoute.POST(
        {
          headers: new Headers(headersObj),
          json: async () => ({ passcode }),
        },
        { params: Promise.resolve({ slug: 'northwind-q3' }) }
      );

    // 1. Implausible lengths skip scrypt verification yet record failures.
    const tooShort = await callUnlock('12345', { 'x-vercel-forwarded-for': '203.0.113.10' });
    assert.equal(tooShort.status, 401);
    assert.equal(verifyCalls, 0, 'short passcode must skip verifyPasscode');

    const tooLong = await callUnlock('x'.repeat(129), { 'x-vercel-forwarded-for': '203.0.113.10' });
    assert.equal(tooLong.status, 401);
    assert.equal(verifyCalls, 0, 'overlong passcode must skip verifyPasscode');

    // 2. One visitor: 3 more wrong attempts hit the 5-failure per-IP limit; 6th gets 429 + Retry-After before scrypt.
    for (let i = 0; i < 3; i += 1) {
      const wrong = await callUnlock('wrong-passcode', { 'x-vercel-forwarded-for': '203.0.113.10' });
      assert.equal(wrong.status, 401);
    }
    assert.equal(verifyCalls, 3);

    const lockedVisitor1 = await callUnlock(validPasscode, { 'x-vercel-forwarded-for': '203.0.113.10' });
    assert.equal(lockedVisitor1.status, 429);
    assert.equal(lockedVisitor1.headers.get('Retry-After'), '900');
    assert.equal(verifyCalls, 3, 'locked-out visitor must not trigger verifyPasscode');

    // Forging x-forwarded-for does not bypass Visitor 1's lockout when x-vercel-forwarded-for is set.
    const forgedBypass = await callUnlock(validPasscode, {
      'x-vercel-forwarded-for': '203.0.113.10',
      'x-forwarded-for': '198.51.100.77',
    });
    assert.equal(forgedBypass.status, 429);
    assert.equal(forgedBypass.headers.get('Retry-After'), '900');
    assert.equal(verifyCalls, 3);

    // 3. Two visitors: Visitor 2 has an independent bucket and unlocks with the valid passcode + cookie.
    const visitor2Ok = await callUnlock(validPasscode, { 'x-vercel-forwarded-for': '198.51.100.42' });
    assert.equal(visitor2Ok.status, 200);
    assert.equal(visitor2Ok.body.success, true);
    assert.equal(verifyCalls, 4);
    const cookiesSet = visitor2Ok.cookies.getAll();
    assert.equal(cookiesSet.length, 1);
    assert.equal(cookiesSet[0].name, passcodeMod.unlockCookieName('northwind-q3'));
    assert.equal(cookiesSet[0].options.httpOnly, true);

    // 4. Forged x-forwarded-for (rotating values) and no header at all share the 'unknown' bucket.
    const beforeUnknownVerify = verifyCalls;
    for (let i = 1; i <= 4; i += 1) {
      const res = await callUnlock('wrong-passcode', { 'x-forwarded-for': `192.0.2.${i}` });
      assert.equal(res.status, 401);
    }
    const noHeader5th = await callUnlock('wrong-passcode', {});
    assert.equal(noHeader5th.status, 401);
    assert.equal(verifyCalls, beforeUnknownVerify + 5);

    const noHeaderLocked = await callUnlock(validPasscode, {});
    assert.equal(noHeaderLocked.status, 429);
    assert.equal(noHeaderLocked.headers.get('Retry-After'), '900');
    const forgedRotatedLocked = await callUnlock(validPasscode, { 'x-forwarded-for': '192.0.2.99' });
    assert.equal(forgedRotatedLocked.status, 429);
    assert.equal(forgedRotatedLocked.headers.get('Retry-After'), '900');
    assert.equal(verifyCalls, beforeUnknownVerify + 5, 'shared unknown bucket lockout must stop verification');

    // 5. Per-deck cap (50 failures across visitors) blocks even a brand-new visitor IP before verification.
    while (events.length < hardeningCore.UNLOCK_MAX_FAILURES_PER_SLUG) {
      events.push({
        bucket: hardeningCore.RATE_BUCKET_UNLOCK,
        scope: 'deck-northwind',
        subject: hashAskerIp(`198.51.100.${events.length}`),
        createdAt: new Date(),
      });
    }
    const beforeDeckCapVerify = verifyCalls;
    const deckLocked = await callUnlock(validPasscode, { 'x-vercel-forwarded-for': '203.0.113.250' });
    assert.equal(deckLocked.status, 429);
    assert.equal(deckLocked.headers.get('Retry-After'), '900');
    assert.equal(verifyCalls, beforeDeckCapVerify, 'deck cap must reject before verifyPasscode');

    // 6. Fail closed when rate-limit counts fail: 503, zero verification, zero cookie.
    events.length = 0;
    countShouldFail = true;
    const beforeFailClosedVerify = verifyCalls;
    const failClosed = await callUnlock(validPasscode, { 'x-vercel-forwarded-for': '198.51.100.42' });
    assert.equal(failClosed.status, 503);
    assert.equal(verifyCalls, beforeFailClosedVerify, 'count failure must fail closed before verifyPasscode');
    assert.equal(failClosed.cookies.getAll().length, 0, 'count failure must never set unlock cookie');
  } finally {
    if (prevHardening === undefined) delete process.env.STUDIO_API_HARDENING_V1_ENABLED;
    else process.env.STUDIO_API_HARDENING_V1_ENABLED = prevHardening;
  }
});

// ---------------------------------------------------------------------------

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${error.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
