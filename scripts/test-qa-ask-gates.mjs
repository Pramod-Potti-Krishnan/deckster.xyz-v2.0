/**
 * Integration test for Published Q&A routes, corpus freeze, and ask gates.
 *
 * Drives the REAL Studio route handlers (`ask`, `qa-sources`, `qa-corpus`,
 * `qa-corpus.ts`, `thread/[token]`, `qa-serialize.ts`) with only external
 * boundaries faked (Prisma, Researcher HTTP, Layout HTTP, wallet, quota,
 * next/server, next/headers).
 *
 * Run: node scripts/test-qa-ask-gates.mjs
 */
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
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
    if (!id.startsWith('@/')) return nodeRequire(id);
    return cache.has(id) ? cache.get(id) : loadReal(id, shims);
  };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  cache.set(alias, mod.exports);
  return mod.exports;
}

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

const DOC_A_UUID = '11111111-1111-5111-8111-111111111111';
const DOC_A_REF = `file-v1:${DOC_A_UUID}`;
const DOC_B_UUID = '22222222-2222-5222-8222-222222222222';
const DOC_B_REF = `file-v1:${DOC_B_UUID}`;

const DECK = {
  id: 'deck-1',
  userId: 'user-1',
  sessionId: 'chat-1',
  title: 'Q3 Business Review',
  snapshotPresentationId: 'snap-1',
  version: 3,
  visibility: 'unlisted',
  passcodeHash: null,
  revokedAt: null,
  qaEnabled: true,
  qaAutoAnswer: true,
  qaCorpusStatus: 'consent_ready',
  qaCorpusVersion: 3,
  qaDailyCap: 50,
  qaMonthlyCap: 500,
  qaVisitorBurstLimit: 10,
  qaVisitorDailyLimit: 40,
  qaTonePreset: 'professional',
  qaToneInstruction: null,
  qaCiteWebSources: true,
  user: { name: 'Priya', tier: 'pro', email: 'priya@example.com' },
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

function scenario(overrides = {}) {
  const state = {
    deck: { ...DECK, ...(overrides.deck ?? {}) },
    counts: {
      blocked: 0, ipInWindow: 0, ipToday: 0, deckToday: 0, deckThisMonth: 0,
      ...(overrides.counts ?? {}),
    },
    recentQuestions: overrides.recentQuestions ?? [],
    session: overrides.session ?? null,
    sessionThrows: overrides.sessionThrows ?? false,
    faqs: overrides.faqs ?? [],
    sources: overrides.sources ?? [],
    snapshot: 'snapshot' in overrides ? overrides.snapshot : CLEAN_SNAPSHOT,
    snapshotTimeoutArg: null,
    onSnapshot: overrides.onSnapshot ?? null,
    onFaqQuery: overrides.onFaqQuery ?? null,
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
        const id = data.id ?? `q-${state.created.length + 1}`;
        if (state.rows.some((r) => r.id === id)) {
          const dup = new Error('Unique constraint failed on the fields: (`id`)');
          dup.code = 'P2002';
          throw dup;
        }
        if (state.txVersion !== txSnapshot.version) {
          const err = new Error('Transaction failed due to a write conflict or a deadlock');
          err.code = 'P2034';
          throw err;
        }
        state.txVersion += 1;
        const row = { id, ...data };
        state.created.push({ ...data, id });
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
        if (state.onFaqQuery) await state.onFaqQuery(state);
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
      getPresentationJson: async (_id, timeoutMs) => {
        if (inOwnTx()) state.externalCallInsideTx = true;
        state.snapshotTimeoutArg = timeoutMs;
        if (state.onSnapshot) return await state.onSnapshot(state, timeoutMs);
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
      freezeQaCorpus: async () => ({ status: 'ready', policy: 'file-v1', copied_document_refs: [], total: 1 }),
      listResearcherQaDocuments: async () => ({ documents: [], unavailable: [] }),
      listQaCorpusSources: async () => [],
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
    const payload = 'requestId' in body ? body : { ...body, requestId: randomUUID() };
    const original = console.error;
    if (state.researcherThrows) console.error = () => {};
    try {
      return await route.POST(
        { headers: new Headers({ 'x-forwarded-for': '203.0.113.7' }), json: async () => payload },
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

test('the happy path calls Researcher once, meters once against prefixed request UUID, and passes 2s snapshot bound', async () => {
  const reqId = randomUUID();
  const { run, state } = scenario();
  const res = await run({ question: 'What is the payback period?', requestId: reqId });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'answered');
  assert.equal(state.researcherCalls, 1);
  assert.equal(state.snapshotTimeoutArg, 2000);
  assert.equal(state.walletCalls.length, 1);
  assert.equal(state.walletCalls[0].tokens, 3280);
  assert.equal(state.walletCalls[0].sourceRef, `deck_qa:qa-req:${reqId}`);
  assert.equal(res.body.followUp.questionId, `qa-req:${reqId}`);
});

test('missing requestId on an automatic-answer deck returns 400 asking older clients to reload with zero calls', async () => {
  const { run, state } = scenario();
  const res = await run({ question: 'What is the payback period?', requestId: undefined });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /reload/i);
  assert.equal(state.researcherCalls, 0);
  assert.equal(state.rows.length, 0);
  assert.equal(state.walletCalls.length, 0);
});

test('duplicate requestId returns 409 Already submitted without follow-up token, text, or another call', async () => {
  const reqId = randomUUID();
  const { run, state } = scenario();
  const first = await run({ question: 'What is the payback period?', requestId: reqId });
  assert.equal(first.status, 200);
  assert.equal(state.researcherCalls, 1);
  assert.equal(state.walletCalls.length, 1);

  const dup = await run({ question: 'What is the payback period?', requestId: reqId });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, 'Already submitted');
  assert.equal(dup.body.followUp, undefined);
  assert.equal(dup.body.answer, undefined);
  assert.equal(state.researcherCalls, 1);
  assert.equal(state.walletCalls.length, 1);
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
  const busy = scenario({ deck: { qaVisitorBurstLimit: 40 }, counts: { ipInWindow: 25 } });
  assert.equal((await busy.run()).status, 200);
  assert.equal(busy.state.researcherCalls, 1);

  const strict = scenario({ deck: { qaVisitorBurstLimit: 5 }, counts: { ipInWindow: 5 } });
  assert.equal((await strict.run()).status, 429);
  assert.equal(strict.state.researcherCalls, 0);
});

test('the signed-in OWNER is not rate-limited on their own deck', async () => {
  const { run, state } = scenario({
    counts: { ipInWindow: 9999, ipToday: 9999 },
    session: { user: { id: 'user-1' } },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(state.researcherCalls, 1);
});

test('a signed-in NON-owner gets no exemption', async () => {
  const { run, state } = scenario({
    counts: { ipInWindow: 9999 },
    session: { user: { id: 'someone-else' } },
  });
  assert.equal((await run()).status, 429);
  assert.equal(state.researcherCalls, 0);
});

test('the owner exemption does not override the deck spend caps', async () => {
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
  assert.equal(state.researcherCalls, 0);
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
// FAQ short-circuit + pre-save recheck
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
  assert.equal(state.researcherCalls, 0);
});

test('FAQ suppresses answer and citations if deck turned Off mid-flight before saving', async () => {
  const { run, state } = scenario({
    faqs: [{
      id: 'f1',
      question: 'What is the payback period?',
      answer: 'Owner FAQ answer.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 4', slide_number: 4 }],
      approvedByName: 'Priya',
    }],
    onFaqQuery: (s) => { s.deck.qaAutoAnswer = false; },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'disabled');
  assert.equal(res.body.answer ?? null, null);
  assert.deepEqual(res.body.citations, []);
  assert.ok(res.body.followUp?.token);
  assert.equal(state.rows[0].status, 'deferred');
  assert.equal(state.rows[0].aiAnswer, null);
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
  assert.ok(stored.includes('Acme_internal'));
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
// Deferral & outage handling
// ---------------------------------------------------------------------------

test('EVERY defer carries a follow-up token', async () => {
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

test('a Researcher outage degrades to a defer without retrying the model', async () => {
  const { run, state } = scenario({ researcherThrows: true });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(state.created.length, 1);
  assert.equal(state.researcherCalls, 1);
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
  assert.equal(state.walletCalls.length, 1);
});

// ---------------------------------------------------------------------------
// Per-file canonical grants & slide denials travel separately to Researcher
// ---------------------------------------------------------------------------

test('no recorded decisions sends empty allowedDocumentRefs and empty excludedSourceRefs', async () => {
  const { run, state } = scenario();
  await run();
  assert.deepEqual(state.researcherArgs.allowedDocumentRefs, []);
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, []);
});

test('ask sends canonical file-v1 document grants separately from denied slides, ignoring unversioned/unknown rows', async () => {
  const { run, state } = scenario({
    sources: [
      { sourceRef: 'slide_1', sourceKind: 'deck', allowedForQa: true },
      { sourceRef: 'slide_2#1', sourceKind: 'deck', allowedForQa: false },
      { sourceRef: DOC_A_REF, sourceKind: 'document', allowedForQa: true },
      { sourceRef: DOC_B_REF, sourceKind: 'document', allowedForQa: false },
      { sourceRef: 'legacy-unversioned-doc', sourceKind: 'document', allowedForQa: true },
      { sourceRef: 'res-secret', sourceKind: 'research', allowedForQa: true },
    ],
  });
  await run();
  assert.deepEqual(state.researcherArgs.allowedDocumentRefs, [DOC_A_REF]);
  assert.deepEqual(state.researcherArgs.excludedSourceRefs, ['slide_2#1', 'slide_2']);
  assert.ok(!(state.researcherArgs.allowedSourceRefs || []).length);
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
// Repair 004: off_defer, legacy/needs_rebuild, ordinary settings, slow preflight, last_slot
// ---------------------------------------------------------------------------

test('off_defer: qaAutoAnswer=false defers immediately with follow-up, zero Researcher calls, and skips FAQ', async () => {
  const { run, state } = scenario({
    deck: { qaAutoAnswer: false },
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
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'disabled');
  assert.ok(res.body.followUp?.token);
  assert.equal(state.researcherCalls, 0);
  assert.equal(state.walletCalls.length, 0);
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
  }
});

test('off_defer: mid-flight consent revocation suppresses AI answer and citations while keeping follow-up', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => { s.deck.qaAutoAnswer = false; },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'disabled');
  assert.equal(res.body.answer ?? null, null);
  assert.deepEqual(res.body.citations, []);
  assert.ok(res.body.followUp?.token);
  assert.equal(state.rows[0].aiAnswer, null);
  assert.deepEqual(state.rows[0].aiCitations, []);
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

test('off_defer: mid-flight access change (switched to restricted) returns 401 and suppresses answer', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => {
      s.deck.visibility = 'restricted';
      s.deck.passcodeHash = 'scrypt:aa:bb';
    },
  });
  const res = await run();
  assert.equal(res.status, 401);
  assert.equal(res.body.answer ?? null, null);
  assert.equal(state.rows[0].aiAnswer, null);
});

test('old_corpus: legacy ready/partial/slides_ready and needs_rebuild all defer immediately without Researcher or FAQ', async () => {
  for (const legacyStatus of ['ready', 'partial', 'slides_ready', 'needs_rebuild', 'none', 'building', 'failed']) {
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
    assert.equal(res.body.status, 'deferred', `status ${legacyStatus} must defer`);
    assert.equal(res.body.deferReason, 'not_ready');
    assert.ok(res.body.followUp?.token);
    assert.equal(state.researcherCalls, 0);
  }
});

test('ordinary settings keep answering when deck.version advances while qaCorpusVersion stays positive', async () => {
  const { run, state } = scenario({
    deck: { qaCorpusStatus: 'consent_ready', version: 8, qaCorpusVersion: 5 },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'answered');
  assert.equal(state.researcherCalls, 1);
  assert.equal(state.researcherArgs.corpusVersion, 5);
});

test('missing or non-positive qaCorpusVersion defers immediately without Researcher', async () => {
  for (const badVersion of [null, 0, -1]) {
    const { run, state } = scenario({
      deck: { qaCorpusStatus: 'consent_ready', version: 3, qaCorpusVersion: badVersion },
    });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred');
    assert.equal(res.body.deferReason, 'not_ready');
    assert.equal(state.researcherCalls, 0);
  }
});

test('mid-flight version or corpusVersion change suppresses AI answer and returns reserved follow-up', async () => {
  const { run, state } = scenario({
    onResearcher: (s) => { s.deck.version = 4; },
  });
  const res = await run();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'deferred');
  assert.equal(res.body.deferReason, 'not_ready');
  assert.equal(res.body.answer ?? null, null);
  assert.ok(res.body.followUp?.token);
  assert.equal(state.rows[0].aiAnswer, null);
});

test('isCorpusUsable accepts ONLY consent_ready', () => {
  cache.clear();
  const qaCorpus = loadReal('@/lib/publish/qa-corpus', {
    '@/lib/prisma': { prisma: {} },
    '@/lib/publish/layout': { getPresentationJson: async () => null },
    '@/lib/publish/qa-owner': { resolveOwnedDeckUploadContext: async () => ({ ok: false, reason: 'owner_mismatch' }) },
    '@/lib/publish/qa': {
      deleteQaCorpus: async () => true,
      freezeQaCorpus: async () => ({ status: 'ready', policy: 'file-v1', copied_document_refs: [], total: 1 }),
      listResearcherQaDocuments: async () => ({ documents: [], unavailable: [] }),
      isQaBackendConfigured: () => true,
    },
  });
  assert.equal(qaCorpus.isCorpusUsable('consent_ready'), true);
  for (const status of ['slides_ready', 'ready', 'partial', 'needs_rebuild', 'none', 'building', 'failed', '']) {
    assert.equal(qaCorpus.isCorpusUsable(status), false, `status ${status} must not be usable`);
  }
});

test('slow preflight exceeding 3s defers BEFORE calling Researcher', async () => {
  const origNow = Date.now;
  let clock = 10_000;
  Date.now = () => clock;
  try {
    const { run, state } = scenario({
      onSnapshot: async () => {
        clock += 3500;
        return CLEAN_SNAPSHOT;
      },
    });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred');
    assert.equal(res.body.deferReason, 'not_ready');
    assert.equal(state.researcherCalls, 0);
    assert.equal(state.walletCalls.length, 0);
  } finally {
    Date.now = origNow;
  }
});

test('last_slot: two and four concurrent asks at one remaining slot cause at most one call and charge', async () => {
  for (const concurrency of [2, 4]) {
    const { run, state } = scenario({ counts: { deckToday: 49 } });
    const results = await Promise.all(Array.from({ length: concurrency }, () => run()));
    const answered = results.filter((r) => r.status === 200 && r.body.status === 'answered').length;
    const limited = results.filter((r) => r.status === 429).length;
    assert.equal(answered, 1);
    assert.equal(limited, concurrency - 1);
    assert.equal(state.researcherCalls, 1);
    assert.equal(state.walletCalls.length, 1);
    assert.equal(state.rows.length, 1);
    assert.ok(state.txOptions.every((o) => o?.isolationLevel === 'Serializable'));
    assert.equal(state.externalCallInsideTx, false);
  }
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

test('unstripped snapshots defer immediately without calling Researcher', async () => {
  const badSnapshots = [
    null,
    { metadata: { source: 'director' }, slides: [{ slide_id: 's1', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', speaker_notes: 'Private', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', notes: 'Top-level note', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', script: 'Narration', content: {} }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', content: { script: 'In-content' } }] },
    { metadata: { source: 'publish_snapshot' }, slides: [{ slide_id: 's1', hidden: true, content: {} }] },
  ];
  for (const snapshot of badSnapshots) {
    const { run, state } = scenario({ snapshot });
    const res = await run();
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'deferred');
    assert.equal(res.body.deferReason, 'not_ready');
    assert.equal(state.researcherCalls, 0);
  }
});

test('refreshQaCorpus claims qaCorpusVersion, validates file-v1 policy & sorted copied refs, and allows ordinary settings during freeze', async () => {
  let frozenArgs = null;
  let dbDeck = {
    id: 'deck-consent',
    userId: 'user-1',
    sessionId: 'chat-1',
    snapshotPresentationId: 'snap-1',
    version: 5,
    revokedAt: null,
    qaEnabled: true,
    qaAutoAnswer: true,
    qaCorpusStatus: 'needs_rebuild',
    qaCorpusVersion: null,
    user: { email: 'priya@example.com' },
  };

  const makeCorpusMod = ({ freezeResult, onFreeze, storedRows, inventory } = {}) => {
    cache.clear();
    return loadReal('@/lib/publish/qa-corpus', {
      'next/server': { NextResponse: makeResponse(), NextRequest: class {} },
      'next-auth': { getServerSession: async () => null },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': {
        prisma: {
          chatSession: {
            findUnique: async () => ({ id: 'chat-1', userId: 'user-1', geminiStoreId: 'store-legacy-1' }),
          },
          publishedDeck: {
            findUnique: async () => ({ ...dbDeck }),
            updateMany: async ({ where, data }) => {
              const matches =
                where.id === dbDeck.id &&
                (where.version === undefined || where.version === dbDeck.version) &&
                (where.qaCorpusStatus === undefined || where.qaCorpusStatus === dbDeck.qaCorpusStatus) &&
                (where.qaCorpusVersion === undefined || where.qaCorpusVersion === dbDeck.qaCorpusVersion) &&
                (where.snapshotPresentationId === undefined || where.snapshotPresentationId === dbDeck.snapshotPresentationId) &&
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
            findMany: async () => storedRows ?? [
              { sourceRef: DOC_A_REF, sourceKind: 'document', allowedForQa: true },
              { sourceRef: 'slide_2#1', sourceKind: 'deck', allowedForQa: false },
            ],
          },
        },
      },
      '@/lib/publish/layout': { getPresentationJson: async () => CLEAN_SNAPSHOT },
      '@/lib/publish/qa': {
        isQaBackendConfigured: () => true,
        listResearcherQaDocuments: async () => inventory ?? {
          documents: [{
            session_id: 'chat-1',
            document_id: DOC_A_UUID,
            source_ref: DOC_A_REF,
            display_name: 'Model.pdf',
            uploaded_at: '2026-12-10T10:00:00Z',
            chunk_count: 3,
          }],
          unavailable: [],
        },
        freezeQaCorpus: async (args) => {
          frozenArgs = args;
          if (onFreeze) onFreeze();
          return freezeResult ?? { status: 'ready', policy: 'file-v1', copied_document_refs: [DOC_A_REF], total: 4 };
        },
        deleteQaCorpus: async () => true,
      },
    });
  };

  // Ordinary setting (e.g. allowPdf) bumps version 6 -> 7 during freeze -> STILL commits consent_ready at claim 6!
  const modOk = makeCorpusMod({ onFreeze: () => { dbDeck.version = 7; } });
  const statusOk = await modOk.refreshQaCorpus('deck-consent');
  assert.equal(statusOk, 'consent_ready');
  assert.equal(dbDeck.qaCorpusStatus, 'consent_ready');
  assert.equal(dbDeck.qaCorpusVersion, 6);
  assert.equal(dbDeck.version, 7);
  assert.deepEqual(frozenArgs.selectedDocuments, [{ session_id: 'chat-1', document_ids: [DOC_A_UUID] }]);
  assert.deepEqual(frozenArgs.excludedSourceRefs, ['slide_2#1', 'slide_2']);

  // Missing file-v1 policy marker -> REJECTED (marks failed, never consent_ready!)
  dbDeck = { ...dbDeck, version: 10, qaCorpusStatus: 'needs_rebuild', qaCorpusVersion: null };
  const modBadPolicy = makeCorpusMod({ freezeResult: { status: 'ready', copied_document_refs: [DOC_A_REF], total: 4 } });
  assert.equal(await modBadPolicy.refreshQaCorpus('deck-consent'), 'failed');
  assert.equal(dbDeck.qaCorpusStatus, 'failed');
  assert.equal(dbDeck.qaCorpusVersion, null);

  // Source turned Off during freeze (status -> needs_rebuild, qaCorpusVersion -> null) -> superseded completion does NOTHING!
  dbDeck = { ...dbDeck, version: 20, qaCorpusStatus: 'needs_rebuild', qaCorpusVersion: null };
  const modSuperseded = makeCorpusMod({
    onFreeze: () => {
      dbDeck.version = 22;
      dbDeck.qaCorpusStatus = 'needs_rebuild';
      dbDeck.qaCorpusVersion = null;
    },
  });
  assert.equal(await modSuperseded.refreshQaCorpus('deck-consent'), 'none');
  assert.equal(dbDeck.qaCorpusStatus, 'needs_rebuild');
  assert.equal(dbDeck.qaCorpusVersion, null);
});

test('PublishQaSettings renders per-file controls, exact warning copy, Off/On after rebuild/On states, and needs_rebuild banner without repeated slides-only copy', () => {
  const src = fs.readFileSync(path.join(root, 'components/publish-qa-settings.tsx'), 'utf8');
  assert.ok(src.includes("status === 'consent_ready'"));
  assert.ok(src.includes("status === 'needs_rebuild'"));
  assert.ok(src.includes('Anyone with the link can get answers from anything in this file, even details that aren’t on the slides.'));
  assert.ok(src.includes('Questions go to you until you rebuild'));
  assert.ok(src.includes('On after rebuild'));
  assert.ok(!src.includes('Uploaded files do not answer visitors in this release.'));
  assert.ok(!src.includes('Answers use published slides only.'));
  assert.ok(!src.includes('autoBuiltRef'), 'must never self-heal on needs_rebuild');
});

// ---------------------------------------------------------------------------

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${error.stack || error.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
