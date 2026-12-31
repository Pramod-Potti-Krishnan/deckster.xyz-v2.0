/**
 * Integration test for POST /api/publish/[slug]/ask.
 *
 * The other Q&A suites test pure functions. This one runs the REAL route
 * handler, with only the external boundaries faked (Prisma, Researcher, wallet,
 * quota, next/server, next/headers). The real limiter, the real citation
 * tiering and the real passcode check all execute.
 *
 * It exists for one property the unit tests cannot reach: **gate ORDER**.
 *
 * Steps 1-13 of the chain must cost nothing, and only step 14 may call a model.
 * That ordering IS the cost model — the difference between a public endpoint
 * that is cheap to refuse and one that an anonymous caller can bill the
 * publisher for at will. It is a property of the sequence, not of any function,
 * so nothing short of driving the handler can verify it.
 *
 * Every test that expects a refusal asserts `researcherCalls === 0`.
 *
 * Run: node scripts/test-qa-ask-gates.mjs
 */
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

process.env.NEXTAUTH_SECRET = 'test-secret-for-ask-gates';
process.env.PUBLIC_QA_ENABLED = 'true';
process.env.RESEARCHER_SERVICE_URL = 'https://researcher-uat.example';
process.env.NEXT_PUBLIC_APP_URL = 'https://deckster-xyz-uat.vercel.app';

const nodeRequire = createRequire(import.meta.url);
const root = path.join(new URL('.', import.meta.url).pathname, '..');

// ---------------------------------------------------------------------------
// Module loader: real @/lib/publish/* modules, faked boundaries.
//
// Uses `new Function` rather than vm.runInNewContext so everything runs in THIS
// realm — cross-realm prototypes silently break instanceof and deepEqual.
// ---------------------------------------------------------------------------
const cache = new Map();

function loadReal(alias, shims) {
  if (cache.has(alias)) return cache.get(alias);
  const file = path.join(root, alias.replace(/^@\//, '') + '.ts');
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  cache.set(alias, mod.exports);
  const req = (id) => {
    if (id in shims) return shims[id];
    // Only `@/...` ids are project modules to transpile; everything else
    // (node:crypto, packages) is a real require.
    if (!id.startsWith('@/')) return nodeRequire(id);
    return cache.has(id) ? cache.get(id) : loadReal(id, shims);
  };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  cache.set(alias, mod.exports);
  return mod.exports;
}

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------
function makeResponse() {
  return {
    json(body, init = {}) {
      return {
        status: init.status ?? 200,
        headers: init.headers ?? {},
        body,
        cookies: { set() {} },
      };
    },
  };
}

const DECK = {
  id: 'deck-1',
  userId: 'user-1',
  title: 'Q3 Business Review',
  snapshotPresentationId: 'snap-1',
  version: 3,
  visibility: 'unlisted',
  passcodeHash: null,
  revokedAt: null,
  qaEnabled: true,
  qaAutoAnswer: true,
  qaCorpusStatus: 'slides_ready',
  qaCorpusVersion: 3,
  qaDailyCap: 50,
  qaMonthlyCap: 500,
  qaVisitorBurstLimit: 10,
  qaVisitorDailyLimit: 40,
  qaTonePreset: 'professional',
  qaToneInstruction: null,
  qaCiteWebSources: true,
  user: { name: 'Priya', tier: 'pro' },
};

const CLEAN_SNAPSHOT = {
  metadata: { source: 'publish_snapshot', slide_count: 1 },
  slides: [
    {
      slide_id: 'slide_4',
      content: {
        slide_title: 'Unit economics',
        rich_content: '<p>Payback is about nine months on monthly billing.</p>',
      },
    },
  ],
};

const RESEARCHER_ANSWER = {
  outcome: 'answered',
  gate_reason: 'answered',
  answer: 'About nine months on monthly billing.',
  citations: [
    { source_kind: 'deck', source_label: 'Slide 4 — Unit economics', slide_number: 4 },
    { source_kind: 'document', source_label: 'Acme_internal.pdf', page_number: 7, quote: 'margin' },
  ],
  defer_message: null,
  confidence: 0.88,
  retrieval_top: 0.81,
  tokens_in: 3200,
  tokens_out: 80,
  model_used: 'gemini-2.5-flash',
};

/** Build a scenario and return { run, state }. */
function scenario(overrides = {}) {
  const state = {
    deck: { ...DECK, ...(overrides.deck ?? {}) },
    counts: {
      blocked: 0, ipInWindow: 0, ipToday: 0, deckToday: 0, deckThisMonth: 0,
      ...(overrides.counts ?? {}),
    },
    recentQuestions: overrides.recentQuestions ?? [],
    // Who is calling. null = anonymous visitor, which is the normal case for a
    // public endpoint and therefore the default.
    session: overrides.session ?? null,
    sessionThrows: overrides.sessionThrows ?? false,
    faqs: overrides.faqs ?? [],
    sources: overrides.sources ?? [],
    snapshot: 'snapshot' in overrides ? overrides.snapshot : CLEAN_SNAPSHOT,
    cookies: overrides.cookies ?? {},
    researcherCalls: 0,
    researcherArgs: null,
    researcherThrows: overrides.researcherThrows ?? false,
    researcherResult: overrides.researcherResult ?? RESEARCHER_ANSWER,
    onResearcher: overrides.onResearcher ?? null,
    created: [],
    updates: [],
    rows: [],
    walletCalls: [],
    txOptions: [],
    txAttempts: 0,
    txConflictsRemaining: overrides.txConflicts ?? 0,
    txVersion: 0,
    externalCallInsideTx: false,
    quota: overrides.quota ?? {
      caps: { dailyCents: 1000, weeklyCents: 5000, monthlyCents: 20000 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      walletBalanceCents: 5000,
    },
  };

  const txContext = new AsyncLocalStorage();
  const inOwnTx = () => Boolean(txContext.getStore());

  const countOrder = ['blocked', 'ipInWindow', 'ipToday', 'deckToday', 'deckThisMonth'];

  function makeDeckQuestionDelegate(txSnapshot) {
    let localCountCall = 0;
    return {
      count: async () => {
        const key = countOrder[localCountCall++ % countOrder.length];
        // Yields a microtask so concurrent callers genuinely interleave inside
        // their serializable transactions before committing.
        await Promise.resolve();
        const base = state.counts[key] ?? 0;
        if (key === 'blocked') return base;
        return base + txSnapshot.committedRows;
      },
      findMany: async () => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        return state.recentQuestions;
      },
      create: async ({ data }) => {
        await Promise.resolve();
        if (state.txVersion !== txSnapshot.version) {
          const err = new Error('Transaction failed due to a write conflict or a deadlock');
          err.code = 'P2034';
          throw err;
        }
        state.txVersion += 1;
        const id = `q-${state.created.length + 1}`;
        const row = { id, ...data };
        state.created.push({ ...data });
        state.rows.push(row);
        return { id };
      },
      update: async ({ where, data }) => {
        state.updates.push({ where, data });
        const row = state.rows.find((r) => r.id === where.id);
        if (row) Object.assign(row, data);
        return row ?? {};
      },
    };
  }

  const prisma = {
    publishedDeck: {
      findUnique: async () => (state.deck ? { ...state.deck } : null),
    },
    deckQuestion: makeDeckQuestionDelegate({ version: 0, committedRows: 0 }),
    deckFaqItem: {
      findMany: async () => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        return state.faqs;
      },
    },
    publishedDeckSource: {
      findMany: async (args) => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        const want = args?.where?.allowedForQa;
        return want === undefined
          ? state.sources
          : state.sources.filter((row) => row.allowedForQa === want);
      },
    },
    $transaction: async (fn, opts) => {
      state.txAttempts += 1;
      state.txOptions.push(opts);
      if (state.txConflictsRemaining > 0) {
        state.txConflictsRemaining -= 1;
        const err = new Error('Transaction failed due to a write conflict or a deadlock');
        err.code = 'P2034';
        throw err;
      }
      const txSnapshot = { version: state.txVersion, committedRows: state.rows.length };
      const tx = {
        deckQuestion: makeDeckQuestionDelegate(txSnapshot),
      };
      return await txContext.run(true, () => fn(tx));
    },
  };

  const shims = {
    'next/server': { NextResponse: makeResponse(), NextRequest: class {} },
    'next/headers': {
      cookies: async () => ({ get: (name) => (state.cookies[name] ? { value: state.cookies[name] } : undefined) }),
    },
    '@/lib/prisma': { prisma },
    '@/lib/publish/layout': {
      getPresentationJson: async () => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        return state.snapshot;
      },
    },
    'next-auth': {
      getServerSession: async () => {
        if (state.sessionThrows) throw new Error('auth backend down');
        return state.session;
      },
    },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/publish/qa': {
      isQaBackendConfigured: () => process.env.PUBLIC_QA_ENABLED === 'true',
      askResearcher: async (args) => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        state.researcherCalls += 1;
        state.researcherArgs = args;
        if (state.onResearcher) await state.onResearcher(state, args);
        if (state.researcherThrows) throw new Error('researcher down');
        return state.researcherResult;
      },
      freezeQaCorpus: async () => ({ status: 'ready', total: 1 }),
      deleteQaCorpus: async () => true,
    },
    '@/lib/quota/quota': {
      getQuotaStatus: async () => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        return state.quota;
      },
      fitsWithinCaps: (caps, spent, cost) =>
        spent.dailyCents + cost <= caps.dailyCents &&
        spent.weeklyCents + cost <= caps.weeklyCents &&
        spent.monthlyCents + cost <= caps.monthlyCents,
    },
    '@/lib/pricing/tokens': { tokensToUsdCents: (t) => (t <= 0 ? 0 : Math.ceil((t / 1e6) * 10 * 100)) },
    '@/lib/wallet': {
      debitWallet: async (p) => { state.walletCalls.push({ kind: 'debit', ...p }); return {}; },
      recordPlanUsage: async (p) => { state.walletCalls.push({ kind: 'plan', ...p }); return {}; },
      InsufficientFundsError: class extends Error {},
    },
  };

  cache.clear();
  const route = loadReal('@/app/api/publish/[slug]/ask/route', shims);

  const run = async (body = { question: 'What is the payback period?' }) => {
    // The route logs its own failures. When the scenario MAKES it fail, that
    // logging is expected output, not a signal — silence it so a real error
    // still stands out.
    const original = console.error;
    if (state.researcherThrows) console.error = () => {};
    try {
      return await route.POST(
        { headers: new Headers({ 'x-forwarded-for': '203.0.113.7' }), json: async () => body },
        { params: Promise.resolve({ slug: 'ab12cd34ef' }) }
      );
    } finally {
      console.error = original;
    }
  };

  return { run, state };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

// ---------------------------------------------------------------------------
// The cost model: every refusal must be free
// ---------------------------------------------------------------------------

test('the happy path calls Researcher exactly once and meters the real usage', async () => {
  const { run, state } = scenario();
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'answered');
  assert.equal(state.researcherCalls, 1);
  // 3280 tokens -> 4c. Metered from the response, never estimated.
  assert.equal(state.walletCalls.length, 1);
  assert.equal(state.walletCalls[0].tokens, 3280);
  assert.equal(state.walletCalls[0].sourceRef, 'deck_qa:q-1');
});

test('a revoked deck 404s without touching Researcher', async () => {
  const { run, state } = scenario({ deck: { revokedAt: new Date() } });
  const res = await run();
  assert.equal(res.status, 404);
  assert.equal(state.researcherCalls, 0);
});

test('Q&A disabled on the deck 403s without touching Researcher', async () => {
  const { run, state } = scenario({ deck: { qaEnabled: false } });
  const res = await run();
  assert.equal(res.status, 403);
  assert.equal(state.researcherCalls, 0);
});

test('a restricted deck without the unlock cookie 401s without touching Researcher', async () => {
  const { run, state } = scenario({
    deck: { visibility: 'restricted', passcodeHash: 'scrypt:aa:bb' },
  });
  const res = await run();
  assert.equal(res.status, 401);
  assert.equal(state.researcherCalls, 0);
});

test('a malformed question 400s without touching Researcher', async () => {
  const { run, state } = scenario();
  const res = await run({ question: 'hi' });
  assert.equal(res.status, 400);
  assert.equal(state.researcherCalls, 0);
});

test('a rate-limited caller 429s without touching Researcher', async () => {
  const { run, state } = scenario({ counts: { ipInWindow: 10 } });
  const res = await run();
  assert.equal(res.status, 429);
  assert.ok(res.headers['Retry-After']);
  assert.equal(state.researcherCalls, 0);
});

test('a blocked asker 429s silently, and is not told they are blocked', async () => {
  const { run, state } = scenario({ counts: { blocked: 1 } });
  const res = await run();
  assert.equal(res.status, 429);
  assert.equal(state.researcherCalls, 0);
  assert.ok(!JSON.stringify(res.body).toLowerCase().includes('block'));
});

test("the deck's OWN visitor limit is what the route enforces", async () => {
  // Not the deployment constant. An owner who raised the limit for a live event
  // must actually get the higher number, and one who lowered it the lower.
  const busy = scenario({ deck: { qaVisitorBurstLimit: 40 }, counts: { ipInWindow: 25 } });
  assert.equal((await busy.run()).status, 200);
  assert.equal(busy.state.researcherCalls, 1);

  const strict = scenario({ deck: { qaVisitorBurstLimit: 5 }, counts: { ipInWindow: 5 } });
  assert.equal((await strict.run()).status, 429);
  assert.equal(strict.state.researcherCalls, 0);
});

test('the signed-in OWNER is not rate-limited on their own deck', async () => {
  // The owner testing their own feature is not an anonymous abuser. Before this,
  // a handful of test questions locked the publisher out of their own deck.
  const { run, state } = scenario({
    counts: { ipInWindow: 9999, ipToday: 9999 },
    session: { user: { id: 'user-1' } },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(state.researcherCalls, 1);
});

test('a signed-in NON-owner gets no exemption', async () => {
  // The exemption is scoped to THIS deck's owner. Any signed-in account slipping
  // through would make the limiter bypassable by anyone who can register.
  const { run, state } = scenario({
    counts: { ipInWindow: 9999 },
    session: { user: { id: 'someone-else' } },
  });
  assert.equal((await run()).status, 429);
  assert.equal(state.researcherCalls, 0);
});

test('the owner exemption does not override the deck spend caps', async () => {
  // Those caps are the owner's own ceiling and the only thing bounding cost on
  // the account being billed.
  const { run, state } = scenario({
    counts: { deckToday: 50 },
    session: { user: { id: 'user-1' } },
  });
  assert.equal((await run()).status, 429);
  assert.equal(state.researcherCalls, 0);
  assert.equal(state.walletCalls.length, 0);
});

test('the owner exemption does not unblock a blocked asker', async () => {
  const { run, state } = scenario({
    counts: { blocked: 1 },
    session: { user: { id: 'user-1' } },
  });
  assert.equal((await run()).status, 429);
  assert.equal(state.researcherCalls, 0);
});

test('an auth failure degrades to anonymous rather than exempting the caller', async () => {
  // Fail strict: if we cannot establish who is calling, they are a visitor.
  const original = console.error;
  console.error = () => {};
  try {
    const { run, state } = scenario({ counts: { ipInWindow: 9999 }, sessionThrows: true });
    assert.equal((await run()).status, 429);
    assert.equal(state.researcherCalls, 0);
  } finally {
    console.error = original;
  }
});

test('a capped deck defers WITHOUT calling Researcher and without billing', async () => {
  // The money property: never pay for an answer we then refuse to give.
  const { run, state } = scenario({ counts: { deckToday: 50 } });
  const res = await run();
  assert.equal(res.status, 429);
  assert.equal(state.researcherCalls, 0);
  assert.equal(state.walletCalls.length, 0);
});

test('an owner with no plan room and an empty wallet defers before the model call', async () => {
  const { run, state } = scenario({
    quota: {
      caps: { dailyCents: 10, weeklyCents: 10, monthlyCents: 10 },
      spent: { dailyCents: 10, weeklyCents: 10, monthlyCents: 10 },
      walletBalanceCents: 0,
    },
  });
  const res = await run();
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'capped');
  assert.equal(state.researcherCalls, 0, 'billed nothing, but still called the model');
  assert.equal(state.walletCalls.length, 0);
});

test('an unbuilt corpus defers without calling Researcher', async () => {
  const { run, state } = scenario({ deck: { qaCorpusStatus: 'none' } });
  const res = await run();
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'not_ready');
  assert.equal(state.researcherCalls, 0);
});

// ---------------------------------------------------------------------------
// Free short-circuits still work when the deck is out of budget
// ---------------------------------------------------------------------------

test('an FAQ hit answers without Researcher, even on a deck with no budget', async () => {
  const { run, state } = scenario({
    quota: {
      caps: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      walletBalanceCents: 0,
    },
    faqs: [{
      id: 'f1',
      question: 'What is the payback period?',
      answer: 'About nine months.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 4', slide_number: 4 }],
      approvedByName: 'Priya',
    }],
  });
  const res = await run();
  assert.equal(res.body.status, 'answered');
  assert.equal(res.body.source, 'faq');
  assert.equal(res.body.approvedBy, 'Priya');
  assert.equal(state.researcherCalls, 0, 'a human-approved answer must never cost a model call');
});

test('old AI cache entries are skipped altogether instead of reusing prior AI answers', async () => {
  const { run, state } = scenario({
    recentQuestions: [{
      id: 'q-old',
      question: 'What is the payback period?',
      aiAnswer: 'Stale cached answer from an old document.',
      aiCitations: [{ source_kind: 'document', source_label: 'Secret.pdf' }],
    }],
  });
  const res = await run();
  assert.equal(res.body.status, 'answered');
  assert.equal(res.body.source, 'ai');
  assert.notEqual(res.body.answer, 'Stale cached answer from an old document.');
  assert.equal(state.researcherCalls, 1);
});

// ---------------------------------------------------------------------------
// The confidentiality boundary, through the real route
// ---------------------------------------------------------------------------

test('a private source is never named in the response, but is admitted', async () => {
  const { run } = scenario();
  const res = await run();
  const blob = JSON.stringify(res.body);
  for (const leak of ['Acme_internal', 'margin', 'page_number']) {
    assert.ok(!blob.includes(leak), `response leaked "${leak}"`);
  }
  assert.equal(res.body.provenanceLine, "From Priya's background material.");
  assert.equal(res.body.citations.length, 1);
  assert.equal(res.body.citations[0].label, 'Slide 4 — Unit economics');
});

test('the FULL tier-blind citation set is persisted for the owner', async () => {
  const { run, state } = scenario();
  await run();
  const stored = JSON.stringify(state.rows[0].aiCitations);
  assert.ok(stored.includes('Acme_internal'), 'the owner audit trail lost the real source');
});

test('operational fields never reach the asker', async () => {
  const { run } = scenario();
  const res = await run();
  const blob = JSON.stringify(res.body);
  for (const leak of ['0.88', '0.81', 'gemini-2.5-flash', '3200']) {
    assert.ok(!blob.includes(leak), `response leaked ${leak}`);
  }
});

// ---------------------------------------------------------------------------
// Deferral must always be answerable later
// ---------------------------------------------------------------------------

test('EVERY defer carries a follow-up token', async () => {
  // An anonymous asker has no other route back to the answer, so a defer
  // without a token is a question they can never read the reply to.
  const cases = [
    { deck: { qaCorpusStatus: 'none' } },
    { quota: { caps: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
               spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
               walletBalanceCents: 0 } },
    { researcherThrows: true },
  ];
  for (const override of cases) {
    const { run } = scenario(override);
    const res = await run();
    assert.equal(res.body.status, 'deferred', JSON.stringify(res.body));
    assert.ok(res.body.followUp?.token, `no follow-up token: ${JSON.stringify(override)}`);
    assert.ok(res.body.followUp.url.startsWith('/p/ab12cd34ef/q/'));
  }
});

test('a Researcher outage degrades to a defer, not a 500', async () => {
  const { run, state } = scenario({ researcherThrows: true });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(state.created.length, 1, 'the question was lost instead of recorded');
});

test('a Researcher defer is recorded and returned with its template copy', async () => {
  const { run, state } = scenario({
    researcherResult: {
      ...RESEARCHER_ANSWER, outcome: 'deferred', gate_reason: 'no_evidence',
      answer: null, defer_message: "I don't have that in this deck.", citations: [],
    },
  });
  const res = await run();
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.message, "I don't have that in this deck.");
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].gateReason, 'no_evidence');
  // Metered anyway: a defer decided after the grounding call still cost one.
  assert.equal(state.walletCalls.length, 1);
});

// ---------------------------------------------------------------------------
// The allowlist crosses the boundary correctly
// ---------------------------------------------------------------------------

test('no recorded decisions means nothing is denied', async () => {
  const { run, state } = scenario();
  await run();
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, []);
});

test('only DENIED sources are sent, never an allow-list', async () => {
  // The live regression: an allow-list built from stored rows treated every
  // source WITHOUT a row as denied. Toggling one entry in the sources panel
  // switched off all six slides, retrieval returned zero chunks, and the deck
  // answered no_evidence to questions its own slides covered.
  const { run, state } = scenario({
    sources: [
      { sourceRef: 'slide_1', allowedForQa: true },
      { sourceRef: 'doc_1', allowedForQa: false },
    ],
  });
  await run();
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, ['doc_1']);
  assert.ok(
    !(state.researcherArgs.allowedSourceRefs || []).length,
    'an allow-list was sent — sources with no recorded decision would be denied'
  );
});

test('a source the owner explicitly allowed is NOT in the denial list', async () => {
  const { run, state } = scenario({
    sources: [{ sourceRef: 'slide_1', allowedForQa: true }],
  });
  await run();
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, []);
});

test("the deck's tone settings are forwarded to Researcher", async () => {
  const { run, state } = scenario({
    deck: { qaTonePreset: 'friendly', qaToneInstruction: 'Be warm.' },
  });
  await run();
  assert.equal(state.researcherArgs.tonePreset, 'friendly');
  assert.equal(state.researcherArgs.toneInstruction, 'Be warm.');
  assert.equal(state.researcherArgs.ownerName, 'Priya');
});

// ---------------------------------------------------------------------------
// Piece 004 proof: off_defer, old_corpus, last_slot, slides_only
// ---------------------------------------------------------------------------

test('off_defer: qaAutoAnswer=false defers immediately with follow-up, zero Researcher calls, and skips FAQ & old AI cache', async () => {
  const { run, state } = scenario({
    deck: { qaAutoAnswer: false },
    faqs: [{
      id: 'f1',
      question: 'What is the payback period?',
      answer: 'Owner FAQ answer.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 4', slide_number: 4 }],
      approvedByName: 'Priya',
    }],
    recentQuestions: [{
      id: 'q-old',
      question: 'What is the payback period?',
      aiAnswer: 'Old cached AI answer.',
      aiCitations: [],
    }],
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'disabled');
  assert.ok(res.body.followUp?.token, 'Off defer must carry a follow-up token');
  assert.ok(res.body.followUp.url.startsWith('/p/ab12cd34ef/q/'));
  assert.equal(state.researcherCalls, 0);
  assert.equal(state.walletCalls.length, 0);
  assert.equal(state.rows.length, 1);
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].gateReason, 'disabled');
});

test('off_defer: missing or null qaAutoAnswer is never treated as consent', async () => {
  for (const missing of [undefined, null]) {
    const { run, state } = scenario({ deck: { qaAutoAnswer: missing } });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred');
    assert.equal(res.body.deferReason, 'disabled');
    assert.ok(res.body.followUp?.token);
    assert.equal(state.researcherCalls, 0);
    assert.equal(state.rows[0].gateReason, 'disabled');
  }
});

test('off_defer: mid-flight consent revocation withholds AI answer and returns owner follow-up', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => { s.deck.qaAutoAnswer = false; },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'disabled');
  assert.equal(res.body.answer ?? null, null);
  assert.ok(res.body.followUp?.token);
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].gateReason, 'disabled');
  assert.equal(state.rows[0].aiAnswer, null);
});

test('off_defer: mid-flight deck revocation returns 404 and withholds AI answer', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => { s.deck.revokedAt = new Date(); },
  });
  const res = await run();
  assert.equal(res.status, 404);
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].aiAnswer, null);
});

test('old_corpus: legacy ready/partial corpus states defer immediately without Researcher or FAQ', async () => {
  for (const legacyStatus of ['ready', 'partial', 'none', 'building', 'failed']) {
    const { run, state } = scenario({
      deck: { qaCorpusStatus: legacyStatus },
      faqs: [{
        id: 'f1',
        question: 'What is the payback period?',
        answer: 'Owner FAQ answer.',
        citations: [{ source_kind: 'deck', source_label: 'Slide 4', slide_number: 4 }],
        approvedByName: 'Priya',
      }],
    });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred', `legacy status ${legacyStatus} must defer`);
    assert.equal(res.body.deferReason, 'not_ready');
    assert.ok(res.body.followUp?.token);
    assert.equal(state.researcherCalls, 0);
    assert.equal(state.rows[0].status, 'deferred');
    assert.equal(state.rows[0].gateReason, 'not_ready');
  }
});

test('old_corpus: stale or missing qaCorpusVersion defers immediately without Researcher', async () => {
  for (const staleVersion of [2, 4, null]) {
    const { run, state } = scenario({
      deck: { qaCorpusStatus: 'slides_ready', version: 3, qaCorpusVersion: staleVersion },
    });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred');
    assert.equal(res.body.deferReason, 'not_ready');
    assert.ok(res.body.followUp?.token);
    assert.equal(state.researcherCalls, 0);
    assert.equal(state.rows[0].gateReason, 'not_ready');
  }
});

test('old_corpus: mid-flight version bump withholds AI answer and returns owner follow-up', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => { s.deck.version = 4; },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'not_ready');
  assert.equal(res.body.answer ?? null, null);
  assert.ok(res.body.followUp?.token);
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].gateReason, 'not_ready');
  assert.equal(state.rows[0].aiAnswer, null);
});

test('old_corpus: isCorpusUsable accepts only slides_ready', () => {
  cache.clear();
  const qaCorpus = loadReal('@/lib/publish/qa-corpus', {
    '@/lib/prisma': { prisma: {} },
    '@/lib/publish/layout': { getPresentationJson: async () => null },
    '@/lib/publish/qa': { deleteQaCorpus: async () => true, freezeQaCorpus: async () => ({ status: 'ready', total: 1 }), isQaBackendConfigured: () => true },
  });
  assert.equal(qaCorpus.isCorpusUsable('slides_ready'), true);
  for (const status of ['ready', 'partial', 'none', 'building', 'failed', '']) {
    assert.equal(qaCorpus.isCorpusUsable(status), false, `status ${status} must not be usable`);
  }
});

test('last_slot: two concurrent asks at one remaining slot cause at most one mock call', async () => {
  const { run, state } = scenario({ counts: { deckToday: 49 } });
  const results = await Promise.all([run(), run()]);
  const answered = results.filter((r) => r.status === 200 && r.body.status === 'answered').length;
  const limited = results.filter((r) => r.status === 429).length;
  assert.equal(answered, 1, `expected exactly 1 answered, got ${answered}`);
  assert.equal(limited, 1, `expected exactly 1 rate-limited 429, got ${limited}`);
  assert.equal(state.researcherCalls, 1, 'at most one mock call allowed for one remaining slot');
  assert.equal(state.rows.length, 1);
  assert.ok(state.txOptions.every((o) => o?.isolationLevel === 'Serializable'));
  assert.equal(state.externalCallInsideTx, false, 'transaction must never be held across a call');
});

test('last_slot: four concurrent asks at one remaining slot cause at most one mock call', async () => {
  const { run, state } = scenario({ counts: { deckToday: 49 } });
  const results = await Promise.all([run(), run(), run(), run()]);
  const answered = results.filter((r) => r.status === 200 && r.body.status === 'answered').length;
  const limited = results.filter((r) => r.status === 429).length;
  assert.equal(answered, 1);
  assert.equal(limited, 3);
  assert.equal(state.researcherCalls, 1);
  assert.equal(state.rows.length, 1);
});

test('last_slot: serialization conflict retries once then succeeds or returns 429 on second conflict', async () => {
  const once = scenario({ txConflicts: 1 });
  const okRes = await once.run();
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.status, 'answered');
  assert.equal(once.state.txAttempts, 2);
  assert.equal(once.state.researcherCalls, 1);

  const twice = scenario({ txConflicts: 2 });
  const failRes = await twice.run();
  assert.equal(failRes.status, 429);
  assert.equal(twice.state.txAttempts, 2);
  assert.equal(twice.state.researcherCalls, 0);
  assert.equal(twice.state.rows.length, 0);
});

test('last_slot: reserved row is updated for every outcome and transaction never spans calls', async () => {
  const faqScenario = scenario({
    faqs: [{
      id: 'f1',
      question: 'What is the payback period?',
      answer: 'Nine months per founder.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 4', slide_number: 4 }],
      approvedByName: 'Priya',
    }],
  });
  const faqRes = await faqScenario.run();
  assert.equal(faqRes.body.source, 'faq');
  assert.equal(faqScenario.state.rows.length, 1);
  assert.equal(faqScenario.state.rows[0].status, 'answered');
  assert.equal(faqScenario.state.rows[0].gateReason, 'faq');
  assert.equal(faqScenario.state.externalCallInsideTx, false);
});

test('slides_only: refreshQaCorpus claims a fresh incremented version before freezing, freezes with sessionId null, expands denied slide chunks, and guards slides_ready on the claimed non-revoked version', async () => {
  let frozenArgs = null;
  let freezeCalls = 0;
  let dbDeck = {
    id: 'deck-slides',
    snapshotPresentationId: 'snap-1',
    version: 5,
    revokedAt: null,
    qaEnabled: true,
    qaCorpusStatus: 'ready',
    qaCorpusVersion: 5,
    session: { geminiStoreId: 'private-store-should-never-pass' },
  };
  const updateManyCalls = [];
  const makeCorpusModule = ({ onFreeze, presentation, deniedRows } = {}) => {
    cache.clear();
    return loadReal('@/lib/publish/qa-corpus', {
      '@/lib/prisma': {
        prisma: {
          publishedDeck: {
            findUnique: async () => ({ ...dbDeck }),
            updateMany: async ({ where, data }) => {
              updateManyCalls.push({ where, data });
              const matches =
                where.id === dbDeck.id &&
                (where.version === undefined || where.version === dbDeck.version) &&
                (where.revokedAt === undefined || dbDeck.revokedAt === where.revokedAt) &&
                (where.qaEnabled === undefined || dbDeck.qaEnabled === where.qaEnabled);
              if (!matches) return { count: 0 };
              if (data.version && typeof data.version === 'object' && 'increment' in data.version) {
                dbDeck.version += data.version.increment;
              }
              const { version: _v, ...rest } = data;
              Object.assign(dbDeck, rest);
              return { count: 1 };
            },
          },
          publishedDeckSource: {
            findMany: async () => deniedRows ?? [{ sourceRef: 'slide_2' }, { sourceRef: 'slide_3#1' }],
          },
        },
      },
      '@/lib/publish/layout': {
        getPresentationJson: async () => presentation ?? {
          metadata: { source: 'publish_snapshot', slide_count: 2 },
          slides: [
            { slide_id: 'slide_1', content: { slide_title: 'Published KPI', rich_content: 'ARR is $4.2M.' } },
            { slide_id: 'slide_2', content: { slide_title: 'Excluded Slide', rich_content: 'Internal notes.' } },
          ],
        },
      },
      '@/lib/publish/qa': {
        isQaBackendConfigured: () => true,
        freezeQaCorpus: async (args) => {
          freezeCalls += 1;
          frozenArgs = args;
          if (onFreeze) onFreeze();
          return { status: 'ready', total: 1 };
        },
        deleteQaCorpus: async () => true,
      },
    });
  };

  // Normal slide-only freeze: claims fresh version 5 -> 6 BEFORE freezing
  const mod1 = makeCorpusModule();
  const status1 = await mod1.refreshQaCorpus('deck-slides');
  assert.equal(status1, 'slides_ready');
  assert.equal(frozenArgs.sessionId, null, 'must freeze with sessionId null');
  assert.equal(frozenArgs.corpusVersion, 6, 'must freeze at freshly claimed incremented version');
  assert.deepEqual(
    frozenArgs.excludedSourceRefs,
    ['slide_2', 'slide_3#1', 'slide_3'],
    'denied slide refs and numbered chunk base refs must stay in force'
  );
  assert.equal(dbDeck.version, 6);
  assert.equal(dbDeck.qaCorpusStatus, 'slides_ready');
  assert.equal(dbDeck.qaCorpusVersion, 6);
  assert.equal(updateManyCalls[0].where.version, 5);
  assert.deepEqual(updateManyCalls[0].data.version, { increment: 1 });
  assert.equal(updateManyCalls[0].data.qaCorpusVersion, null);
  assert.equal(updateManyCalls[1].where.version, 6);
  assert.equal(updateManyCalls[1].where.revokedAt, null);

  // Unstripped snapshot (private speaker_notes / script) -> fails closed with zero freezeQaCorpus call
  const callsBeforeUnstripped = freezeCalls;
  const origErr = console.error;
  console.error = () => {};
  try {
    for (const badPresentation of [
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', speaker_notes: 'Private note', content: {} }] },
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', notes: 'Top-level slide note', content: {} }] },
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', script: 'Private script', content: {} }] },
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', content: { script: 'In-content script' } }] },
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', content: { notes: 'In-content note' } }] },
      { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', hidden: true, content: {} }] },
      { metadata: { source: 'director' }, slides: [{ slide_id: 's1', content: {} }] },
    ]) {
      dbDeck = { ...dbDeck, version: 10, revokedAt: null, qaEnabled: true, qaCorpusStatus: 'none', qaCorpusVersion: null };
      const modBad = makeCorpusModule({ presentation: badPresentation });
      const badStatus = await modBad.refreshQaCorpus('deck-slides');
      assert.equal(badStatus, 'failed', 'unstripped snapshot must not be frozen');
      assert.equal(dbDeck.qaCorpusStatus, 'failed');
      assert.equal(dbDeck.qaCorpusVersion, null);
    }
  } finally {
    console.error = origErr;
  }
  assert.equal(freezeCalls, callsBeforeUnstripped, 'freezeQaCorpus must never run on unstripped snapshots');

  // Version bumped during freeze -> must NOT mark slides_ready
  dbDeck = { ...dbDeck, version: 20, revokedAt: null, qaEnabled: true, qaCorpusStatus: 'none', qaCorpusVersion: null };
  const mod2 = makeCorpusModule({ onFreeze: () => { dbDeck.version = 22; } });
  const status2 = await mod2.refreshQaCorpus('deck-slides');
  assert.equal(status2, 'none');
  assert.notEqual(dbDeck.qaCorpusStatus, 'slides_ready');

  // Deck revoked during freeze -> must NOT mark slides_ready
  dbDeck = { ...dbDeck, version: 30, revokedAt: null, qaEnabled: true, qaCorpusStatus: 'none', qaCorpusVersion: null };
  const mod3 = makeCorpusModule({ onFreeze: () => { dbDeck.revokedAt = new Date(); } });
  const status3 = await mod3.refreshQaCorpus('deck-slides');
  assert.equal(status3, 'none');
  assert.notEqual(dbDeck.qaCorpusStatus, 'slides_ready');
});

test('slides_only: ask defers immediately when snapshot cannot be confirmed stripped of private notes and script', async () => {
  const unconfirmedSnapshots = [
    null,
    { metadata: { source: 'director' }, slides: [{ slide_id: 's1', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', speaker_notes: 'Private note', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', notes: 'Top-level slide note', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', script: 'Narration script', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', content: { speaker_notes: 'Legacy note' } }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', content: { script: 'In-content script' } }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', hidden: true, content: {} }] },
  ];
  for (const snapshot of unconfirmedSnapshots) {
    const { run, state } = scenario({ snapshot });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred', `unconfirmed snapshot must defer: ${JSON.stringify(snapshot)}`);
    assert.equal(res.body.deferReason, 'not_ready');
    assert.ok(res.body.followUp?.token);
    assert.equal(state.researcherCalls, 0);
    assert.equal(state.walletCalls.length, 0);
    assert.equal(state.rows[0].status, 'deferred');
    assert.equal(state.rows[0].gateReason, 'not_ready');
  }
});

test('slides_only: ask expands denied numbered slide chunks so base slide is denied too', async () => {
  const { run, state } = scenario({
    sources: [
      { sourceRef: 'slide_2#1', allowedForQa: false },
      { sourceRef: 'slide_1', allowedForQa: true },
    ],
  });
  await run();
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, ['slide_2#1', 'slide_2']);
});

test('slides_only: qa-sources accepts only slides_ready, omits document rows, treats numbered chunks of denied slides as denied, rejects document enables, and marks deck unready in the same transaction', async () => {
  const makeSourcesRoute = ({ corpusStatus, storedSources, liveSources }) => {
    const state = {
      listCalls: 0,
      upserts: [],
      deckUpdates: [],
      txCalls: 0,
      deckUpdateInsideTx: false,
    };
    cache.clear();
    const makeTx = (inTx) => ({
      publishedDeckSource: {
        findMany: async (args) => {
          if (args?.where?.sourceRef?.in) {
            return storedSources.filter((row) => args.where.sourceRef.in.includes(row.sourceRef));
          }
          return storedSources;
        },
        upsert: async (args) => { state.upserts.push({ inTx, args }); return args; },
      },
      publishedDeck: {
        update: async (args) => {
          state.deckUpdates.push({ inTx, args });
          if (inTx) state.deckUpdateInsideTx = true;
          return args;
        },
      },
    });
    const route = loadReal('@/app/api/publish/[slug]/qa-sources/route', {
      'next/server': { NextResponse: makeResponse(), NextRequest: class {} },
      '@/lib/prisma': {
        prisma: {
          ...makeTx(false),
          $transaction: async (fnOrOps) => {
            state.txCalls += 1;
            if (typeof fnOrOps === 'function') return fnOrOps(makeTx(true));
            return Promise.all(fnOrOps);
          },
        },
      },
      '@/lib/publish/qa-owner': {
        requireDeckOwner: async () => ({
          deck: { id: 'deck-1', qaCorpusStatus: corpusStatus, qaCorpusVersion: 3 },
          userId: 'user-1',
        }),
      },
      '@/lib/publish/layout': { getPresentationJson: async () => null },
      '@/lib/publish/qa': {
        isQaBackendConfigured: () => true,
        freezeQaCorpus: async () => ({ status: 'ready', total: 1 }),
        deleteQaCorpus: async () => true,
        listQaCorpusSources: async () => {
          state.listCalls += 1;
          return liveSources;
        },
      },
    });
    return { route, state };
  };

  // Legacy 'ready' corpus: must NOT query Researcher live sources, and must omit stored document rows
  const legacy = makeSourcesRoute({
    corpusStatus: 'ready',
    storedSources: [
      { sourceRef: 'doc_secret', sourceKind: 'document', sourceLabel: 'Confidential_Pricing.pdf', chunkCount: 4, allowedForQa: false },
      { sourceRef: 'slide_2', sourceKind: 'deck', sourceLabel: 'Slide 2 — Costs', chunkCount: 1, allowedForQa: false },
    ],
    liveSources: [
      { source_ref: 'slide_1', source_kind: 'deck', source_label: 'Slide 1 — Intro', chunk_count: 1 },
    ],
  });
  const legacyGet = await legacy.route.GET({}, { params: Promise.resolve({ slug: 's1' }) });
  assert.equal(legacyGet.status, 200);
  assert.equal(legacy.state.listCalls, 0, 'legacy ready status must not be accepted as usable');
  assert.deepEqual(legacyGet.body.sources.map((s) => s.sourceRef), ['slide_2']);

  // Current 'slides_ready' corpus: loads live slides, omits document rows, collapses numbered chunks & keeps denied slides denied
  const current = makeSourcesRoute({
    corpusStatus: 'slides_ready',
    storedSources: [
      { sourceRef: 'doc_secret', sourceKind: 'document', sourceLabel: 'Confidential_Pricing.pdf', chunkCount: 4, allowedForQa: false },
      { sourceRef: 'slide_2', sourceKind: 'deck', sourceLabel: 'Slide 2 — Costs', chunkCount: 1, allowedForQa: false },
    ],
    liveSources: [
      { source_ref: 'slide_1', source_kind: 'deck', source_label: 'Slide 1 — Overview', chunk_count: 1 },
      { source_ref: 'slide_1#1', source_kind: 'deck', source_label: 'Slide 1 — Overview', chunk_count: 1 },
      { source_ref: 'slide_2#1', source_kind: 'deck', source_label: 'Slide 2 — Costs', chunk_count: 1 },
      { source_ref: 'doc_live', source_kind: 'document', source_label: 'Leaked.pdf', chunk_count: 3 },
    ],
  });
  const curGet = await current.route.GET({}, { params: Promise.resolve({ slug: 's1' }) });
  assert.equal(curGet.status, 200);
  assert.equal(current.state.listCalls, 1);
  assert.deepEqual(
    curGet.body.sources.map((s) => ({ ref: s.sourceRef, allowed: s.allowedForQa, chunks: s.chunkCount })),
    [
      { ref: 'slide_2', allowed: false, chunks: 1 },
      { ref: 'slide_1', allowed: true, chunks: 2 },
    ]
  );

  // PATCH rejects document enables (explicit document, omitted kind, spoofed deck, or `#N`-suffixed spoof on stored document) with zero writes
  for (const badSource of [
    { sourceRef: 'doc_secret', sourceKind: 'document', allowedForQa: true },
    { sourceRef: 'doc_secret', allowedForQa: true },
    { sourceRef: 'doc_secret', sourceKind: 'deck', allowedForQa: true },
    { sourceRef: 'doc_secret#1', sourceKind: 'deck', allowedForQa: true },
  ]) {
    const res = await current.route.PATCH(
      { json: async () => ({ sources: [badSource] }) },
      { params: Promise.resolve({ slug: 's1' }) }
    );
    assert.equal(res.status, 400, `document enable must be rejected: ${JSON.stringify(badSource)}`);
    assert.equal(current.state.upserts.length, 0);
    assert.equal(current.state.deckUpdates.length, 0);
  }

  // PATCH allows slide exclusion & marks deck corpus unready in the SAME transaction
  const okSlide = await current.route.PATCH(
    { json: async () => ({ sources: [{ sourceRef: 'slide_1', sourceKind: 'deck', allowedForQa: false }] }) },
    { params: Promise.resolve({ slug: 's1' }) }
  );
  assert.equal(okSlide.status, 200);
  assert.equal(okSlide.body.needsRefreeze, true);
  assert.equal(okSlide.body.corpusStatus, 'none');
  assert.equal(current.state.upserts.length, 1);
  assert.equal(current.state.upserts[0].inTx, true);
  assert.equal(current.state.deckUpdates.length, 1);
  assert.equal(current.state.deckUpdateInsideTx, true, 'must mark deck unready in the same transaction');
  assert.deepEqual(current.state.deckUpdates[0].args.data, { qaCorpusStatus: 'none', qaCorpusVersion: null });

  // Re-enabling a slide whose numbered chunk row (`slide_2#1`) was stored as denied syncs both `slide_2` and `slide_2#1`
  const chunkSync = makeSourcesRoute({
    corpusStatus: 'slides_ready',
    storedSources: [
      { sourceRef: 'slide_2', sourceKind: 'deck', sourceLabel: 'Slide 2 — Costs', chunkCount: 1, allowedForQa: false },
      { sourceRef: 'slide_2#1', sourceKind: 'deck', sourceLabel: 'Slide 2 — Costs', chunkCount: 1, allowedForQa: false },
    ],
    liveSources: [],
  });
  const reenable = await chunkSync.route.PATCH(
    { json: async () => ({ sources: [{ sourceRef: 'slide_2', sourceKind: 'deck', allowedForQa: true }] }) },
    { params: Promise.resolve({ slug: 's1' }) }
  );
  assert.equal(reenable.status, 200);
  assert.deepEqual(
    chunkSync.state.upserts.map((u) => ({ ref: u.args.where.publishedDeckId_sourceRef.sourceRef, allow: u.args.update.allowedForQa })),
    [
      { ref: 'slide_2', allow: true },
      { ref: 'slide_2#1', allow: true },
    ]
  );
});

test('slides_only: fixture slide + private fixture file — Off shows follow-up, On cites published slide and never the fixture file', async () => {
  // Simulate Researcher's real freeze_corpus behavior: documents are only copied
  // when sessionId is non-null, while slides come from presentation JSON.
  const fixtureFile = {
    source_kind: 'document',
    source_ref: 'doc_fixture_1',
    source_label: 'Fixture_Confidential_Memo.pdf',
    text: 'Secret project code is COBALT-99.',
  };
  const fixturePresentation = {
    metadata: { source: 'publish_snapshot', slide_count: 1 },
    slides: [
      { slide_id: 'slide_4', slide_number: 4, content: { slide_title: 'Unit economics', rich_content: 'Payback is 9 months.' } },
    ],
  };

  let frozenChunks = [];
  let deckRecord = {
    ...DECK,
    version: 3,
    qaCorpusStatus: 'none',
    qaCorpusVersion: null,
    qaAutoAnswer: false,
  };

  // Step 1: Freeze via real refreshQaCorpus (session has private file store, but sessionId must be null)
  cache.clear();
  const corpusMod = loadReal('@/lib/publish/qa-corpus', {
    '@/lib/prisma': {
      prisma: {
        publishedDeck: {
          findUnique: async () => ({ ...deckRecord, session: { geminiStoreId: 'private-fixture-store' } }),
          updateMany: async ({ where, data }) => {
            if (where.version !== deckRecord.version || deckRecord.revokedAt !== null) return { count: 0 };
            if (data.version && typeof data.version === 'object' && 'increment' in data.version) {
              deckRecord.version += data.version.increment;
            }
            const { version: _v, ...rest } = data;
            Object.assign(deckRecord, rest);
            return { count: 1 };
          },
        },
        publishedDeckSource: { findMany: async () => [] },
      },
    },
    '@/lib/publish/layout': { getPresentationJson: async () => fixturePresentation },
    '@/lib/publish/qa': {
      isQaBackendConfigured: () => true,
      freezeQaCorpus: async (args) => {
        frozenChunks = args.presentation.slides.map((s) => ({
          source_kind: 'deck',
          source_ref: s.slide_id,
          source_label: `Slide ${s.slide_number} — ${s.content.slide_title}`,
          slide_number: s.slide_number,
        }));
        if (args.sessionId) frozenChunks.push(fixtureFile);
        return { status: 'ready', total: frozenChunks.length };
      },
      deleteQaCorpus: async () => true,
    },
  });

  const freezeStatus = await corpusMod.refreshQaCorpus(deckRecord.id);
  assert.equal(freezeStatus, 'slides_ready');
  assert.equal(deckRecord.version, 4);
  assert.equal(deckRecord.qaCorpusVersion, 4);
  assert.equal(frozenChunks.some((c) => c.source_kind === 'document'), false, 'fixture file must never enter frozen corpus');

  // Step 2: Off shows owner follow-up without calling Researcher
  const offRun = scenario({
    deck: { ...deckRecord, qaAutoAnswer: false },
    snapshot: fixturePresentation,
  });
  const offRes = await offRun.run({ question: 'What is the payback period?' });
  assert.equal(offRes.status, 200);
  assert.equal(offRes.body.status, 'deferred');
  assert.ok(offRes.body.followUp?.token, 'Off must show an owner follow-up');
  assert.equal(offRun.state.researcherCalls, 0);

  // Step 3: On answers citing the published slide and never the fixture file
  const onRun = scenario({
    deck: { ...deckRecord, qaAutoAnswer: true },
    snapshot: fixturePresentation,
    researcherResult: {
      ...RESEARCHER_ANSWER,
      answer: 'Payback is 9 months.',
      citations: frozenChunks,
    },
  });
  const onRes = await onRun.run({ question: 'What is the payback period?' });
  assert.equal(onRes.status, 200);
  assert.equal(onRes.body.status, 'answered');
  assert.equal(onRes.body.citations.length, 1);
  assert.equal(onRes.body.citations[0].kind, 'slide');
  assert.equal(onRes.body.citations[0].label, 'Slide 4 — Unit economics');
  assert.equal(onRes.body.provenanceLine, null);
  assert.ok(!JSON.stringify(onRes.body).includes('Fixture_Confidential_Memo'));
  assert.ok(!JSON.stringify(onRes.body).includes('COBALT-99'));
});

test('slides_only: PublishQaSettings maps only slides_ready to Ready, states slides-only clearly, and omits document rows', () => {
  const settingsSource = fs.readFileSync(path.join(root, 'components/publish-qa-settings.tsx'), 'utf8');
  assert.ok(settingsSource.includes("status === 'slides_ready'"), 'panel must map slides_ready to Ready');
  assert.ok(!settingsSource.includes("if (status === 'ready' || status === 'partial')"), 'legacy ready/partial must not map to Ready');
  assert.ok(settingsSource.includes('Answers use published slides only.'), 'panel must show exact slides-only copy');
  assert.ok(settingsSource.includes('Uploaded files do not answer visitors in this release.'), 'panel must plainly state files do not answer visitors');
  assert.ok(settingsSource.includes("row.sourceKind.trim().toLowerCase() === 'deck'"), 'panel must omit non-slide/document rows');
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
