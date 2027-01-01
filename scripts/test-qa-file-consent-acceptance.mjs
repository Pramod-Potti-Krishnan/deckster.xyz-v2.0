/**
 * Repair 004 — Offline End-to-End Acceptance Suite (ALL 18 Named Scenarios).
 *
 * Drives the REAL Studio route handlers, REAL Studio Q&A libraries
 * (`qa.ts`, `qa-corpus.ts`, `qa-owner.ts`, `qa-citations.ts`, `qa-limits.ts`,
 * `qa-serialize.ts`), REAL `PublishQaSettings` panel, and BOTH REAL visitor
 * thread views (`thread/[token]/route.ts` and `app/p/[slug]/q/[token]/page.tsx`)
 * over a real localhost HTTP transport into the REAL Researcher FastAPI router,
 * corpus code, answer gate pipeline, and owner-verification modules — with
 * simulated stores and a scripted deterministic model (zero live DB, zero
 * external services, zero paid calls).
 *
 * Run: node scripts/test-qa-file-consent-acceptance.mjs
 */

import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import readline from 'node:readline';
import ts from 'typescript';

const nodeRequire = createRequire(import.meta.url);
const studioRoot = path.resolve(new URL('.', import.meta.url).pathname, '..');

function resolveResearcherDir() {
  const candidates = [
    process.env.RESEARCHER_REPO_DIR,
    path.resolve(studioRoot, '../researcher'),
    '/Users/pramodkrishnan/Software/pre-release-build/wt/r004/researcher',
  ].filter(Boolean);
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'services/qa_corpus.py'))) return dir;
  }
  throw new Error('Could not locate Researcher checkout; set RESEARCHER_REPO_DIR');
}

function resolvePythonBin() {
  const candidates = [
    process.env.RESEARCHER_PYTHON,
    path.resolve(studioRoot, '../../../.pyvenv/bin/python'),
    '/Users/pramodkrishnan/Software/pre-release-build/.pyvenv/bin/python',
    'python3',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin === 'python3' || fs.existsSync(bin)) return bin;
  }
  return 'python3';
}

const RESEARCHER_DIR = resolveResearcherDir();
const PYTHON_BIN = resolvePythonBin();
const API_KEY = 'acceptance-fixture-key';

process.env.NEXTAUTH_SECRET = 'acceptance-secret-key';
process.env.PUBLIC_QA_ENABLED = 'true';
process.env.KNOWLEDGE_API_KEY = API_KEY;
process.env.NEXT_PUBLIC_APP_URL = 'https://deckster-acceptance.example';
process.env.LAYOUT_SERVICE_URL = 'https://layout-fixture.example';

// ---------------------------------------------------------------------------
// Start the REAL Researcher FastAPI fixture server on an ephemeral localhost port
// ---------------------------------------------------------------------------
async function startResearcherFixture() {
  const scriptPath = path.join(studioRoot, 'scripts/fixtures/qa-researcher-fixture-server.py');
  const child = spawn(PYTHON_BIN, [scriptPath, RESEARCHER_DIR], {
    env: { ...process.env, RESEARCHER_REPO_DIR: RESEARCHER_DIR, KNOWLEDGE_API_KEY: API_KEY },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrBuf = '';
  child.stderr.on('data', (d) => { stderrBuf += d.toString(); });

  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out starting Researcher fixture server. stderr:\n${stderrBuf}`));
    }, 15_000);
    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      const m = /^PORT=(\d+)$/.exec(line.trim());
      if (m) {
        clearTimeout(timer);
        rl.close();
        resolve(Number(m[1]));
      }
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Researcher fixture exited early (${code}). stderr:\n${stderrBuf}`));
    });
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  process.env.RESEARCHER_SERVICE_URL = baseUrl;

  return {
    baseUrl,
    async configure(payload) {
      const res = await fetch(`${baseUrl}/__fixture/configure`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      assert.equal(res.status, 200, 'fixture configure failed');
    },
    async docId(sessionId, jobId) {
      const res = await fetch(`${baseUrl}/__fixture/doc_id`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_id: sessionId, job_id: jobId }),
      });
      assert.equal(res.status, 200);
      return await res.json();
    },
    async inspect() {
      const res = await fetch(`${baseUrl}/__fixture/inspect`);
      assert.equal(res.status, 200);
      return await res.json();
    },
    async stop() {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
    },
  };
}

// ---------------------------------------------------------------------------
// Module loader for REAL Studio TS/TSX modules (zero mocking of Q&A business code)
// ---------------------------------------------------------------------------
function loadStudioModule(alias, shims, cache) {
  if (cache.has(alias)) return cache.get(alias);
  const rel = alias.replace(/^@\//, '');
  const tsPath = path.join(studioRoot, rel + '.ts');
  const tsxPath = path.join(studioRoot, rel + '.tsx');
  const filePath = fs.existsSync(tsPath) ? tsPath : tsxPath;
  const isTsx = filePath.endsWith('.tsx');
  const code = ts.transpileModule(fs.readFileSync(filePath, 'utf8'), {
    fileName: filePath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: isTsx ? ts.JsxEmit.ReactJSX : ts.JsxEmit.None,
    },
  }).outputText;

  const mod = { exports: {} };
  cache.set(alias, mod.exports);
  const req = (id) => {
    if (id in shims) return shims[id];
    if (id.endsWith('.css')) return {};
    if (id.startsWith('./') || id.startsWith('../')) {
      const resolved = path.resolve(path.dirname(filePath), id);
      const relFromRoot = path.relative(studioRoot, resolved).replace(/\.(ts|tsx)$/, '');
      const canonicalAlias = '@/' + relFromRoot;
      if (canonicalAlias in shims) return shims[canonicalAlias];
      if (fs.existsSync(resolved + '.ts') || fs.existsSync(resolved + '.tsx')) {
        return loadStudioModule(canonicalAlias, shims, cache);
      }
    }
    if (!id.startsWith('@/')) return nodeRequire(id);
    return loadStudioModule(id, shims, cache);
  };
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  cache.set(alias, mod.exports);
  return mod.exports;
}

// ---------------------------------------------------------------------------
// Simulated transactional Prisma & Studio harness
// ---------------------------------------------------------------------------
function makeNextResponse() {
  return {
    json(body, init = {}) {
      return { status: init.status ?? 200, headers: init.headers ?? {}, body, cookies: { set() {} } };
    },
  };
}

function createStudioWorld(researcher) {
  const db = {
    users: new Map(),
    chatSessions: new Map(),
    decks: new Map(),
    sources: new Map(), // key: `${deckId}::${sourceRef}`
    questions: new Map(), // key: id
    faqs: new Map(),
    mediaSegments: [],
    presentations: new Map(),
    txVersion: 0,
    walletCharges: [],
    afterQueue: [],
    snapshots: new Map(),
    snapshotDelayMs: 0,
    snapshotTimeoutSeen: [],
    authSession: null,
    cookies: {},
    quota: {
      caps: { dailyCents: 1000, weeklyCents: 5000, monthlyCents: 20000 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      walletBalanceCents: 5000,
    },
    countsOverride: null,
  };

  const txContext = new AsyncLocalStorage();

  function deckWithUser(d) {
    if (!d) return null;
    const u = db.users.get(d.userId) ?? null;
    const s = db.chatSessions.get(d.sessionId) ?? null;
    return { ...d, user: u ? { ...u } : null, session: s ? { ...s } : null };
  }

  function makePrisma(txSnapshot = null) {
    const matchDeck = (d, where) => {
      if (!where) return true;
      for (const [k, v] of Object.entries(where)) {
        if (v === undefined) continue;
        if (d[k] !== v) return false;
      }
      return true;
    };

    return {
      user: {
        findUnique: async ({ where }) => {
          for (const u of db.users.values()) {
            if ((where.email && u.email === where.email) || (where.id && u.id === where.id)) {
              return { ...u };
            }
          }
          return null;
        },
      },
      chatSession: {
        findUnique: async ({ where }) => {
          const s = db.chatSessions.get(where.id);
          return s ? { ...s } : null;
        },
        findFirst: async ({ where } = {}) => {
          for (const s of db.chatSessions.values()) {
            if (where?.userId && s.userId !== where.userId) continue;
            if (where?.finalPresentationId && s.finalPresentationId !== where.finalPresentationId) continue;
            return { ...s };
          }
          return null;
        },
      },
      mediaSegment: {
        findMany: async ({ where } = {}) => {
          return db.mediaSegments.filter((row) => {
            if (where?.presentationId && row.presentationId !== where.presentationId) return false;
            if (where?.renderSpecHash && row.renderSpecHash !== where.renderSpecHash) return false;
            if (where?.kind && row.kind !== where.kind) return false;
            if (where?.status && row.status !== where.status) return false;
            return true;
          }).map((row) => ({ ...row }));
        },
      },
      $queryRaw: async () => [],
      publishedDeck: {
        findUnique: async ({ where }) => {
          for (const d of db.decks.values()) {
            if (
              (where.id && d.id === where.id) ||
              (where.slug && d.slug === where.slug) ||
              (where.sessionId && d.sessionId === where.sessionId)
            ) {
              return deckWithUser(d);
            }
          }
          return null;
        },
        create: async ({ data }) => {
          for (const d of db.decks.values()) {
            if (d.sessionId === data.sessionId || d.slug === data.slug) {
              const e = new Error('Unique constraint'); e.code = 'P2002'; throw e;
            }
          }
          const row = {
            id: data.id ?? `deck-${db.decks.size + 1}`,
            slug: data.slug,
            userId: data.userId,
            sessionId: data.sessionId,
            sourcePresentationId: data.sourcePresentationId,
            snapshotPresentationId: data.snapshotPresentationId,
            sourceUpdatedAt: data.sourceUpdatedAt ?? null,
            title: data.title,
            slideCount: data.slideCount,
            visibility: data.visibility ?? 'unlisted',
            passcodeHash: data.passcodeHash ?? null,
            allowPdf: data.allowPdf ?? true,
            allowPptx: data.allowPptx ?? true,
            staleSnapshotIds: data.staleSnapshotIds ?? [],
            version: data.version ?? 0,
            viewCount: 0,
            publishedAt: new Date(),
            republishedAt: null,
            revokedAt: null,
            qaEnabled: data.qaEnabled ?? false,
            qaCorpusStatus: data.qaCorpusStatus ?? 'none',
            qaCorpusVersion: data.qaCorpusVersion ?? null,
            qaDailyCap: data.qaDailyCap ?? 50,
            qaMonthlyCap: data.qaMonthlyCap ?? 500,
            qaVisitorBurstLimit: data.qaVisitorBurstLimit ?? 10,
            qaVisitorDailyLimit: data.qaVisitorDailyLimit ?? 40,
            qaTonePreset: data.qaTonePreset ?? 'professional',
            qaToneInstruction: data.qaToneInstruction ?? null,
            qaCiteWebSources: data.qaCiteWebSources ?? true,
            // Prisma schema default is true — proves POST /api/publish sets false explicitly!
            qaAutoAnswer: 'qaAutoAnswer' in data ? data.qaAutoAnswer : true,
            narrationEnabled: false,
            narrationBudgetMinutes: null,
            qaReserveMinutes: null,
          };
          db.decks.set(row.id, row);
          return deckWithUser(row);
        },
        update: async ({ where, data }) => {
          const d = db.decks.get(where.id);
          if (!d) throw new Error('Deck not found');
          for (const [k, v] of Object.entries(data)) {
            if (k === 'version' && v && typeof v === 'object' && 'increment' in v) d.version += v.increment;
            else d[k] = v;
          }
          return deckWithUser(d);
        },
        updateMany: async ({ where, data }) => {
          let count = 0;
          for (const d of db.decks.values()) {
            if (!matchDeck(d, where)) continue;
            for (const [k, v] of Object.entries(data)) {
              if (k === 'version' && v && typeof v === 'object' && 'increment' in v) d.version += v.increment;
              else d[k] = v;
            }
            count += 1;
          }
          return { count };
        },
      },
      publishedDeckSource: {
        findMany: async ({ where } = {}) => {
          if (db.sourceQueryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, db.sourceQueryDelayMs));
          }
          const out = [];
          for (const s of db.sources.values()) {
            if (where?.publishedDeckId && s.publishedDeckId !== where.publishedDeckId) continue;
            if (where?.sourceKind && s.sourceKind !== where.sourceKind) continue;
            if (where?.allowedForQa !== undefined && s.allowedForQa !== where.allowedForQa) continue;
            out.push({ ...s });
          }
          return out;
        },
        findFirst: async ({ where }) => {
          for (const s of db.sources.values()) {
            if (where.publishedDeckId && s.publishedDeckId !== where.publishedDeckId) continue;
            if (where.sourceRef && s.sourceRef !== where.sourceRef) continue;
            if (where.sourceKind && s.sourceKind !== where.sourceKind) continue;
            return { ...s };
          }
          return null;
        },
        upsert: async ({ where, create, update }) => {
          const key = `${where.publishedDeckId_sourceRef.publishedDeckId}::${where.publishedDeckId_sourceRef.sourceRef}`;
          const existing = db.sources.get(key);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const row = {
            id: `src-${db.sources.size + 1}`,
            chunkCount: 0,
            updatedAt: new Date(),
            ...create,
          };
          db.sources.set(key, row);
          return { ...row };
        },
      },
      deckQuestion: {
        count: async ({ where } = {}) => {
          await Promise.resolve();
          if (db.countsOverride) {
            if (where?.status === 'blocked') return db.countsOverride.blocked ?? 0;
            if (where?.publishedDeckId && where?.createdAt) {
              return (db.countsOverride.deckToday ?? 0) + (txSnapshot ? txSnapshot.committedRows : 0);
            }
          }
          const list = txSnapshot ? txSnapshot.questionsSnapshot : [...db.questions.values()];
          return list.filter((q) => {
            if (where?.publishedDeckId && q.publishedDeckId !== where.publishedDeckId) return false;
            if (where?.askerIpHash && q.askerIpHash !== where.askerIpHash) return false;
            if (where?.status && q.status !== where.status) return false;
            if (where?.createdAt?.gte && q.createdAt < where.createdAt.gte) return false;
            return true;
          }).length;
        },
        findUnique: async ({ where }) => {
          for (const q of db.questions.values()) {
            if ((where.id && q.id === where.id) || (where.askerTokenHash && q.askerTokenHash === where.askerTokenHash)) {
              return { ...q };
            }
          }
          return null;
        },
        create: async ({ data }) => {
          await Promise.resolve();
          const id = data.id ?? `q-${db.questions.size + 1}`;
          if (db.questions.has(id)) {
            const dup = new Error('Unique constraint failed on (`id`)'); dup.code = 'P2002'; throw dup;
          }
          if (txSnapshot && db.txVersion !== txSnapshot.version) {
            const err = new Error('Serializable write conflict'); err.code = 'P2034'; throw err;
          }
          db.txVersion += 1;
          const row = {
            id,
            createdAt: new Date(),
            ownerAnswer: null,
            ownerAnsweredAt: null,
            ownerReadAt: null,
            askerSeenAt: null,
            aiAnswer: null,
            aiCitations: null,
            confidence: null,
            retrievalTop: null,
            modelUsed: null,
            tokensIn: null,
            tokensOut: null,
            costCents: null,
            ...data,
          };
          db.questions.set(id, row);
          return { id };
        },
        update: async ({ where, data }) => {
          const row = db.questions.get(where.id);
          if (!row) throw new Error(`Question not found: ${where.id}`);
          Object.assign(row, data);
          return { ...row };
        },
      },
      deckFaqItem: {
        findMany: async ({ where } = {}) => {
          const out = [];
          for (const f of db.faqs.values()) {
            if (where?.publishedDeckId && f.publishedDeckId !== where.publishedDeckId) continue;
            if (where?.published !== undefined && f.published !== where.published) continue;
            out.push({ ...f });
          }
          return out;
        },
      },
      $transaction: async (fn) => {
        const snap = {
          version: db.txVersion,
          committedRows: db.questions.size,
          questionsSnapshot: [...db.questions.values()].map((q) => ({ ...q })),
        };
        return await txContext.run(true, () => fn(makePrisma(snap)));
      },
    };
  }

  const prisma = makePrisma();
  const cache = new Map();

  const jsx = (type, props) => ({ type, props: props || {} });
  const shims = {
    'next/server': {
      NextResponse: makeNextResponse(),
      NextRequest: class {},
      after: (fn) => { db.afterQueue.push(fn); },
    },
    'next/headers': {
      cookies: async () => ({
        get: (name) => (db.cookies[name] ? { value: db.cookies[name] } : undefined),
      }),
    },
    'next/navigation': {
      notFound: () => { const e = new Error('NEXT_NOT_FOUND'); e.code = 'NOT_FOUND'; throw e; },
    },
    'next-auth': { getServerSession: async () => db.authSession },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma },
    '@/lib/publish/layout': {
      getLayoutServiceBaseUrl: () => 'https://layout-fixture.example',
      snapshotPresentation: async (srcId) => ({ snapshotId: `snap-of-${srcId}-${db.snapshots.size + 1}`, sourceId: srcId }),
      deletePresentationSnapshot: async () => ({ ok: true }),
      retryDeleteStaleSnapshots: async () => [],
      getPresentationUpdatedAtWithRetry: async () => '2026-12-20T00:00:00Z',
      getPresentationUpdatedAt: async () => '2026-12-20T00:00:00Z',
      resolveStalenessBaseline: (b, a) => b ?? a,
      getSnapshotSlideCountWithRetry: async () => 2,
      getPresentationJson: async (id, timeoutMs = 30000) => {
        db.snapshotTimeoutSeen.push({ id, timeoutMs });
        if (db.snapshotDelayMs > timeoutMs) {
          return null; // Simulates AbortSignal.timeout(timeoutMs) firing!
        }
        if (db.snapshotDelayMs > 0) {
          await new Promise((r) => setTimeout(r, db.snapshotDelayMs));
        }
        return db.snapshots.get(id) ?? null;
      },
    },
    '@/lib/studio-deck-bindings': {
      deckBindingsReadMode: () => 'off',
      findOwnedSessionByBoundFinalPresentation: async () => null,
      noteDeckBindingShadow: () => {},
      resolveAuthoritativeSlotPresentationId: async (_p, { legacyPresentationId }) => legacyPresentationId,
    },
    '@/lib/layout-service-client': {
      getLayoutServiceUrl: () => 'https://layout-fixture.example',
      getPresentation: async (id) => db.presentations.get(id) ?? db.snapshots.get(id) ?? { slides: [] },
    },
    '@/lib/quota/quota': {
      getQuotaStatus: async () => db.quota,
      fitsWithinCaps: (caps, spent, cost) =>
        spent.dailyCents + cost <= caps.dailyCents &&
        spent.weeklyCents + cost <= caps.weeklyCents &&
        spent.monthlyCents + cost <= caps.monthlyCents,
    },
    '@/lib/pricing/tokens': { tokensToUsdCents: (t) => (t <= 0 ? 0 : Math.ceil((t / 1e6) * 10 * 100)) },
    '@/lib/wallet': {
      debitWallet: async (p) => { db.walletCharges.push({ kind: 'debit', ...p }); return {}; },
      recordPlanUsage: async (p) => { db.walletCharges.push({ kind: 'plan', ...p }); return {}; },
      InsufficientFundsError: class extends Error {},
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    '@/components/publish-passcode-gate': { PublishPasscodeGate: 'PublishPasscodeGate' },
    '@/components/published-question-view': { PublishedQuestionView: 'PublishedQuestionView' },
    '@/components/published-viewer': { PublishedViewer: 'PublishedViewer' },
  };

  // Load ALL REAL Studio routes & modules (qa.ts talks via real fetch() to localhost Researcher!)
  const publishRoute = loadStudioModule('@/app/api/publish/route', shims, cache);
  const deckRoute = loadStudioModule('@/app/api/publish/[slug]/route', shims, cache);
  const rotateRoute = loadStudioModule('@/app/api/publish/[slug]/rotate/route', shims, cache);
  const qaSourcesRoute = loadStudioModule('@/app/api/publish/[slug]/qa-sources/route', shims, cache);
  const qaCorpusRoute = loadStudioModule('@/app/api/publish/[slug]/qa-corpus/route', shims, cache);
  const askRoute = loadStudioModule('@/app/api/publish/[slug]/ask/route', shims, cache);
  const threadApiRoute = loadStudioModule('@/app/api/publish/[slug]/thread/[token]/route', shims, cache);
  const faqApiRoute = loadStudioModule('@/app/api/publish/[slug]/faq/route', shims, cache);
  const threadPageMod = loadStudioModule('@/app/p/[slug]/q/[token]/page', shims, cache);
  const publicPageMod = loadStudioModule('@/app/p/[slug]/page', shims, cache);
  const narrationManifestRoute = loadStudioModule('@/app/api/narration/manifest/route', shims, cache);
  const qaCorpusLib = loadStudioModule('@/lib/publish/qa-corpus', shims, cache);

  async function drainAfter() {
    while (db.afterQueue.length > 0) {
      const fn = db.afterQueue.shift();
      await fn();
    }
  }

  function makeReq(body = undefined, headers = {}) {
    return {
      url: 'https://deckster-acceptance.example/api/publish',
      headers: new Headers({ 'x-forwarded-for': '198.51.100.42', ...headers }),
      json: async () => body,
    };
  }

  // Render the REAL PublishQaSettings component against our real Studio route handlers
  async function renderQaSettingsPanel(deck, { openSources = true, fetchWrapper = null } = {}) {
    const slots = [];
    const effects = [];
    let cursor = 0;
    let stateDirty = false;
    const intervals = new Map();
    let nextIntervalId = 1;
    const reactMock = {
      useState(init) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init };
        return [
          slots[i].value,
          (v) => {
            const nextVal = typeof v === 'function' ? v(slots[i].value) : v;
            if (!Object.is(nextVal, slots[i].value)) {
              slots[i].value = nextVal;
              stateDirty = true;
            }
          },
        ];
      },
      useCallback: (fn) => fn,
      useEffect(fn, deps) {
        const i = cursor++;
        const prev = slots[i];
        if (!prev || !deps || deps.some((d, idx) => d !== prev.deps[idx])) {
          effects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
        }
      },
      useRef(init) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { current: init };
        return slots[i];
      },
    };

    const panelCache = new Map();
    const uiProxy = new Proxy({}, { get: (_t, key) => String(key) });
    const panelShims = {
      react: reactMock,
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': uiProxy,
      '@/components/ui/label': uiProxy,
      '@/components/ui/switch': uiProxy,
      '@/components/ui/input': uiProxy,
      '@/components/ui/select': uiProxy,
    };

    const origFetch = globalThis.fetch;
    const inFlight = new Set();
    const baseFakeFetch = async (url, init = {}) => {
      const u = String(url);
      if (u.startsWith(`/api/publish/${deck.slug}/qa-sources`)) {
        const res = init.method === 'PATCH'
          ? await qaSourcesRoute.PATCH(makeReq(JSON.parse(init.body)), { params: Promise.resolve({ slug: deck.slug }) })
          : await qaSourcesRoute.GET(makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
        return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body };
      }
      if (u.startsWith(`/api/publish/${deck.slug}/qa-corpus`)) {
        const res = init.method === 'POST'
          ? await qaCorpusRoute.POST(makeReq(init.body ? JSON.parse(init.body) : {}), { params: Promise.resolve({ slug: deck.slug }) })
          : await qaCorpusRoute.GET(makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
        return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body };
      }
      if (u === `/api/publish/${deck.slug}`) {
        const res = await deckRoute.PATCH(makeReq(JSON.parse(init.body)), { params: Promise.resolve({ slug: deck.slug }) });
        return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body };
      }
      return origFetch(url, init);
    };
    const fakeFetch = (url, init = {}) => {
      const p = Promise.resolve().then(() =>
        fetchWrapper ? fetchWrapper(url, init, baseFakeFetch) : baseFakeFetch(url, init)
      );
      inFlight.add(p);
      p.then(() => { inFlight.delete(p); }, () => { inFlight.delete(p); });
      return p;
    };

    const withGlobals = async (fn) => {
      const prevFetch = globalThis.fetch;
      const prevSetInterval = globalThis.setInterval;
      const prevClearInterval = globalThis.clearInterval;
      globalThis.fetch = fakeFetch;
      globalThis.setInterval = (cb, ms) => {
        const id = nextIntervalId++;
        intervals.set(id, { cb, ms });
        return id;
      };
      globalThis.clearInterval = (id) => {
        intervals.delete(id);
      };
      try {
        return await fn();
      } finally {
        globalThis.fetch = prevFetch;
        globalThis.setInterval = prevSetInterval;
        globalThis.clearInterval = prevClearInterval;
      }
    };

    const waitIdle = async () => {
      for (let round = 0; round < 20; round++) {
        if (inFlight.size === 0) {
          await new Promise((r) => setTimeout(r, 0));
          if (inFlight.size === 0) break;
        }
        await Promise.allSettled([...inFlight]);
      }
    };

    return await withGlobals(async () => {
      const { PublishQaSettings } = loadStudioModule('@/components/publish-qa-settings', panelShims, panelCache);
      let currentRecord = { ...deck };
      const materialize = (node) => {
        if (Array.isArray(node)) return node.map(materialize);
        if (!node || typeof node !== 'object') return node;
        if (typeof node.type === 'function') return materialize(node.type(node.props));
        return { ...node, props: { ...node.props, children: materialize(node.props?.children) } };
      };
      const flatten = (node) => {
        if (Array.isArray(node)) return node.flatMap(flatten);
        if (!node || typeof node !== 'object') return [];
        return [node, ...flatten(node.props?.children)];
      };
      const textOf = (node) => {
        if (typeof node === 'string' || typeof node === 'number') return String(node);
        if (Array.isArray(node)) return node.map(textOf).join(' ');
        if (node && typeof node === 'object') return textOf(node.props?.children);
        return '';
      };

      const render = () => {
        let out;
        for (let pass = 0; pass < 8; pass++) {
          stateDirty = false;
          cursor = 0;
          out = materialize(PublishQaSettings({
            record: currentRecord,
            onRecordChange: (next) => { currentRecord = next; },
          }));
          while (effects.length > 0) effects.shift()();
          if (!stateDirty) break;
        }
        return out;
      };

      let tree = render();
      if (openSources) {
        const accordionBtn = flatten(tree).find((n) => n.type === 'button' && textOf(n).includes('What it can answer from'));
        if (accordionBtn) {
          accordionBtn.props.onClick();
          tree = render();
          await waitIdle();
          tree = render();
        }
      }

      const snapshot = () => ({ tree, nodes: flatten(tree), text: textOf(tree), record: currentRecord });

      return {
        get tree() { return tree; },
        get nodes() { return flatten(tree); },
        get text() { return textOf(tree); },
        rerender() {
          tree = render();
          return snapshot();
        },
        setRecord(nextRecord) {
          currentRecord = { ...nextRecord };
          tree = render();
          return snapshot();
        },
        async toggleSourcesAccordion() {
          return await withGlobals(async () => {
            const btn = flatten(tree).find((n) => n.type === 'button' && textOf(n).includes('What it can answer from'));
            assert.ok(btn, 'Sources accordion button not found');
            btn.props.onClick();
            tree = render();
            await waitIdle();
            tree = render();
            return snapshot();
          });
        },
        async clickSwitch(ariaLabelSubstring, nextVal) {
          return await withGlobals(async () => {
            const sw = flatten(tree).find(
              (n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes(ariaLabelSubstring)
            );
            assert.ok(sw, `Switch matching "${ariaLabelSubstring}" not found`);
            await sw.props.onCheckedChange(nextVal);
            await waitIdle();
            tree = render();
            return snapshot();
          });
        },
        startSwitch(ariaLabelSubstring, nextVal) {
          const sw = flatten(tree).find(
            (n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes(ariaLabelSubstring)
          );
          assert.ok(sw, `Switch matching "${ariaLabelSubstring}" not found`);
          const prevFetch = globalThis.fetch;
          globalThis.fetch = fakeFetch;
          let promise;
          try {
            promise = sw.props.onCheckedChange(nextVal);
            tree = render();
          } finally {
            globalThis.fetch = prevFetch;
          }
          return {
            during: snapshot(),
            async finish() {
              return await withGlobals(async () => {
                await promise;
                await waitIdle();
                tree = render();
                return snapshot();
              });
            },
          };
        },
        async clickSwitchById(id, nextVal) {
          return await withGlobals(async () => {
            const sw = flatten(tree).find((n) => n.type === 'Switch' && n.props?.id === id);
            assert.ok(sw, `Switch with id "${id}" not found`);
            await sw.props.onCheckedChange(nextVal);
            await waitIdle();
            tree = render();
            return snapshot();
          });
        },
        async clickRebuild() {
          return await withGlobals(async () => {
            const btn = flatten(tree).find(
              (n) => n.type === 'button' && /Rebuild now|Prepare now|Start again/.test(textOf(n))
            );
            assert.ok(btn, 'Rebuild button not found');
            await btn.props.onClick();
            await waitIdle();
            tree = render();
            return snapshot();
          });
        },
        async tickPoll() {
          return await withGlobals(async () => {
            for (const entry of [...intervals.values()]) {
              await entry.cb();
            }
            await waitIdle();
            tree = render();
            return snapshot();
          });
        },
        getRecord: () => currentRecord,
      };
    });
  }

  return {
    db,
    routes: {
      publishRoute,
      deckRoute,
      rotateRoute,
      qaSourcesRoute,
      qaCorpusRoute,
      askRoute,
      threadApiRoute,
      faqApiRoute,
      threadPageMod,
      publicPageMod,
      narrationManifestRoute,
    },
    qaCorpusLib,
    drainAfter,
    makeReq,
    renderQaSettingsPanel,
  };
}

// Helper to assert ZERO occurrence of forbidden secret text across ALL 7+ boundaries!
async function assertZeroSecretAcrossAllBoundaries(researcher, secretNeedles, extraObjects = []) {
  const inspected = await researcher.inspect();
  const boundaries = {
    inventory_queries: JSON.stringify(inspected.inventory_queries),
    chunk_reads: JSON.stringify(inspected.chunk_reads),
    embeddings: JSON.stringify(inspected.embeddings),
    frozen_rows: JSON.stringify(inspected.frozen_rows),
    returned_rows: JSON.stringify(inspected.returned_rows),
    model_inputs: JSON.stringify(inspected.model_inputs),
    extra_outputs: JSON.stringify(extraObjects),
  };
  for (const needle of secretNeedles) {
    for (const [boundary, blob] of Object.entries(boundaries)) {
      assert.ok(
        !blob.includes(needle),
        `LEAK DETECTED: "${needle}" found in boundary [${boundary}]!\n${blob.slice(0, 600)}`
      );
    }
  }
  return inspected;
}

// Standard clean deck fixture builder
async function seedStandardDeck(researcher, world, opts = {}) {
  await researcher.configure({ reset: true });
  const ownerId = 'cuser00000000000000000001';
  const ownerEmail = 'priya@northwind.example';
  const otherId = 'cuser00000000000000000002';
  const otherEmail = 'sam@other.example';
  const chatSessionId = 'chat-sess-1';
  const legacyStoreId = opts.legacyStoreId ?? 'legacy-store-1';

  world.db.users.set(ownerId, { id: ownerId, email: ownerEmail, name: 'Priya', tier: 'pro', approved: true });
  world.db.users.set(otherId, { id: otherId, email: otherEmail, name: 'Sam', tier: 'pro', approved: true });
  world.db.chatSessions.set(chatSessionId, {
    id: chatSessionId,
    userId: opts.chatOwnerId ?? ownerId,
    title: 'Northwind Q3 Review',
    finalPresentationId: 'pres-1',
    geminiStoreId: legacyStoreId,
  });

  const snapId = 'snap-1';
  world.db.snapshots.set(snapId, opts.snapshot ?? {
    metadata: { source: 'publish_snapshot', slide_count: 2 },
    slides: [
      {
        slide_id: 'slide_1',
        content: {
          slide_title: 'Quarterly Revenue',
          rich_content: '<p>Annual recurring revenue reached $4.2M with 9 months payback.</p>',
        },
      },
      {
        slide_id: 'slide_2',
        content: {
          slide_title: 'Customer Retention',
          rich_content: '<p>Net dollar retention stood at 118% across enterprise accounts.</p>',
        },
      },
    ],
  });

  const deck = {
    id: 'deck-1',
    slug: 'nw-q3-deck',
    userId: ownerId,
    sessionId: chatSessionId,
    sourcePresentationId: 'pres-1',
    snapshotPresentationId: snapId,
    sourceUpdatedAt: '2026-12-20T00:00:00Z',
    title: 'Northwind Q3 Review',
    slideCount: 2,
    visibility: 'unlisted',
    passcodeHash: null,
    allowPdf: true,
    allowPptx: true,
    staleSnapshotIds: [],
    version: opts.version ?? 3,
    viewCount: 0,
    publishedAt: new Date('2026-12-01T00:00:00Z'),
    republishedAt: null,
    revokedAt: null,
    qaEnabled: opts.qaEnabled ?? true,
    qaAutoAnswer: opts.qaAutoAnswer ?? true,
    qaCorpusStatus: opts.qaCorpusStatus ?? 'none',
    qaCorpusVersion: opts.qaCorpusVersion ?? null,
    qaDailyCap: opts.qaDailyCap ?? 50,
    qaMonthlyCap: 500,
    qaVisitorBurstLimit: 10,
    qaVisitorDailyLimit: 40,
    qaTonePreset: 'professional',
    qaToneInstruction: null,
    qaCiteWebSources: true,
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
  };
  world.db.decks.set(deck.id, deck);
  world.db.authSession = { user: { id: ownerId, email: ownerEmail, name: 'Priya' } };

  return { ownerId, ownerEmail, otherId, otherEmail, chatSessionId, legacyStoreId, deck };
}

// ---------------------------------------------------------------------------
// ALL 18 NAMED SCENARIOS
// ---------------------------------------------------------------------------
const scenarios = [];
const scenarioTest = (name, fn) => scenarios.push([name, fn]);

// (1) Two same-name uploads + (18) Selected file answering question absent from slides
scenarioTest('1 & 18. Two same-name uploads stay distinct by UUID/date/shortId; selected file answers question absent from slides with zero unapproved text at every boundary', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, ownerEmail, chatSessionId, legacyStoreId, deck } = await seedStandardDeck(researcher, world);

  const doc1 = await researcher.docId(chatSessionId, 'job-upload-1');
  const doc2 = await researcher.docId(chatSessionId, 'job-upload-2');
  const docLegacyStore = await researcher.docId(legacyStoreId, 'job-legacy-store');
  assert.notEqual(doc1.document_id, doc2.document_id);

  await researcher.configure({
    bindings: {
      [chatSessionId]: { session_id: chatSessionId, user_id: ownerEmail, durable: true },
      [legacyStoreId]: { session_id: legacyStoreId, user_id: ownerId, durable: true },
    },
    jobs: {
      [chatSessionId]: [
        { job_id: 'job-upload-1', file_name: 'Nordic_Ops_Report.pdf', storage_path: 'private/u1/j1.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' },
        { job_id: 'job-upload-2', file_name: 'Nordic_Ops_Report.pdf', storage_path: 'private/u1/j2.pdf', status: 'ready', created_at: '2026-12-14T15:30:00Z' },
        { job_id: 'job-tabular', file_name: 'Raw_Costs.xlsx', storage_path: 'private/u1/j3.xlsx', status: 'ready', created_at: '2026-12-15T09:00:00Z' },
      ],
      [legacyStoreId]: [
        { job_id: 'job-legacy-store', file_name: 'Archive_Brief.pdf', storage_path: 'private/u1/j4.pdf', status: 'ready', created_at: '2026-11-01T08:00:00Z' },
      ],
    },
    text_chunks: [
      {
        session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Nordic_Ops_Report.pdf',
        chunk_index: 0, text: 'The 2027 Gothenburg cobalt recycling yield target is 94.5% across all pilot lines.',
        page_number: 4, token_count: 16,
      },
      {
        session_id: chatSessionId, document_id: doc2.document_id, document_filename: 'Nordic_Ops_Report.pdf',
        chunk_index: 0, text: 'UNAPPROVED SECRET ACQUISITION CODENAME ORION-77 WITH 38% FLOOR DISCOUNT.',
        page_number: 1, token_count: 14,
      },
      {
        session_id: legacyStoreId, document_id: docLegacyStore.document_id, document_filename: 'Archive_Brief.pdf',
        chunk_index: 0, text: 'UNAPPROVED ARCHIVE SECRET FALCON-99.',
        page_number: 1, token_count: 8,
      },
    ],
  });

  // GET /qa-sources returns both same-name uploads + legacyStoreId upload, zero internal session_id, zero secrets!
  const getRes = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(getRes.status, 200);
  const getBlob = JSON.stringify(getRes.body);
  assert.ok(!getBlob.includes(chatSessionId), 'must NEVER send internal session_id to browser');
  assert.ok(!getBlob.includes(legacyStoreId), 'must NEVER send internal geminiStoreId to browser');
  assert.ok(!getBlob.includes('private/u1'), 'must NEVER send storage paths');
  const docs = getRes.body.sources.filter((s) => s.sourceKind === 'document');
  assert.equal(docs.length, 3);
  const sameNamed = docs.filter((d) => d.sourceLabel === 'Nordic_Ops_Report.pdf');
  assert.equal(sameNamed.length, 2);
  assert.notEqual(sameNamed[0].shortId, sameNamed[1].shortId);
  assert.notEqual(sameNamed[0].uploadedAt, sameNamed[1].uploadedAt);
  assert.ok(sameNamed.every((d) => d.allowedForQa === false && d.effectiveState === 'off'));
  assert.ok(getRes.body.unavailableSources.some((u) => u.sourceLabel === 'Raw_Costs.xlsx' && u.available === false));

  // Turn ON ONLY doc1 (first Nordic_Ops_Report.pdf)
  const patchRes = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: getRes.body.deckVersion }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.corpusStatus, 'needs_rebuild');

  // Render owner panel BEFORE rebuild -> shows "On after rebuild", "Off", warning sentence, "Questions go to you until you rebuild", ONE Rebuild now button
  const panelBefore = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  assert.ok(panelBefore.text.includes('Anyone with the link can get answers from anything in this file, even details that aren’t on the slides.'));
  assert.ok(panelBefore.text.includes('Questions go to you until you rebuild'));
  assert.ok(panelBefore.text.includes('On after rebuild'));
  assert.ok(panelBefore.text.includes('Off'));
  assert.ok(panelBefore.text.includes('Unavailable'));
  const rebuildButtons = panelBefore.nodes.filter((n) => n.type === 'button' && JSON.stringify(n).includes('Rebuild now'));
  assert.equal(rebuildButtons.length, 1, 'must show exactly ONE Rebuild now button');

  // Rebuild corpus
  const rebuildRes = await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(rebuildRes.status, 200);
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');

  // Render owner panel AFTER rebuild -> doc1 is "On", doc2 is still "Off"
  const panelAfter = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  const doc1Card = panelAfter.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc1.source_ref);
  const doc2Card = panelAfter.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc2.source_ref);
  assert.equal(doc1Card.props['data-qa-source-state'], 'On');
  assert.equal(doc2Card.props['data-qa-source-state'], 'Off');

  // Visitor asks a question COMPLETELY ABSENT from slides (only in approved doc1)!
  world.db.authSession = null;
  const askRes = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the 2027 Gothenburg cobalt recycling yield target?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(askRes.status, 200);
  assert.equal(askRes.body.status, 'answered');
  assert.ok(askRes.body.answer.includes('94.5%'), 'selected file must answer question absent from slides');
  assert.equal(askRes.body.provenanceLine, "From Priya's background material.");
  assert.ok(!JSON.stringify(askRes.body).includes('Nordic_Ops_Report'), 'must NEVER leak private filename to visitor');

  // Visitor asks about unapproved doc2 secret (without knowing the secret code!) -> defers, ZERO secret text anywhere!
  const askSecret = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the secret acquisition codename and floor discount?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(askSecret.status, 200);
  assert.equal(askSecret.body.status, 'deferred');

  // Inspect BOTH thread views for the answered question
  const token = askRes.body.followUp.token;
  const threadApi = await world.routes.threadApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug, token }) });
  assert.equal(threadApi.status, 200);
  assert.ok(threadApi.body.thread.answer.includes('94.5%'));
  assert.ok(!JSON.stringify(threadApi.body).includes('Nordic_Ops_Report'));

  const threadPage = await world.routes.threadPageMod.default({ params: Promise.resolve({ slug: deck.slug, token }) });
  assert.ok(threadPage.props.thread.answer.includes('94.5%'));
  assert.ok(!JSON.stringify(threadPage.props).includes('Nordic_Ops_Report'));

  // Assert ZERO unapproved file text across ALL 7+ boundaries!
  await assertZeroSecretAcrossAllBoundaries(
    researcher,
    ['ORION-77', '38% FLOOR DISCOUNT', 'FALCON-99'],
    [getRes.body, askRes.body, askSecret.body, threadApi.body, threadPage.props]
  );
});

// (2) Unknown kind
scenarioTest('2. Unknown kind rows are rejected on PATCH and ignored on GET, freeze, and retrieve', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  world.db.sources.set(`${deck.id}::res-1`, {
    id: 's-unknown', publishedDeckId: deck.id, sourceRef: 'res-1', sourceKind: 'research',
    sourceLabel: 'Internal Research', chunkCount: 5, allowedForQa: true, updatedAt: new Date(),
  });
  world.db.sources.set(`${deck.id}::web-1`, {
    id: 's-web', publishedDeckId: deck.id, sourceRef: 'https://example.com', sourceKind: 'web',
    sourceLabel: 'Web', chunkCount: 2, allowedForQa: true, updatedAt: new Date(),
  });

  for (const badKind of ['research', 'web', 'connector', 'unknown', '']) {
    const res = await world.routes.qaSourcesRoute.PATCH(
      world.makeReq({ sourceRef: 'res-1', sourceKind: badKind, allowedForQa: true, expectedVersion: deck.version }),
      { params: Promise.resolve({ slug: deck.slug }) }
    );
    assert.equal(res.status, 400);
  }

  const getRes = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(getRes.body.sources.some((s) => s.sourceKind === 'research' || s.sourceKind === 'web'), false);

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  const inspected = await researcher.inspect();
  assert.ok(inspected.frozen_rows.every((r) => r.source_kind === 'deck'));
});

// (3) Later addition defaults Off
scenarioTest('3. Later upload added after consent_ready defaults Off and is never copied or answered from', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const doc1 = await researcher.docId(chatSessionId, 'job-1');
  const docLater = await researcher.docId(chatSessionId, 'job-later');

  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-1', file_name: 'Public_Guide.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{
      session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Public_Guide.pdf',
      chunk_index: 0, text: 'Solar battery warranty covers 12 years.', page_number: 1, token_count: 8,
    }],
  });

  await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');

  // Later addition uploaded to same session
  await researcher.configure({
    jobs: {
      [chatSessionId]: [
        { job_id: 'job-1', file_name: 'Public_Guide.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' },
        { job_id: 'job-later', file_name: 'Board_Confidential.pdf', status: 'ready', created_at: '2026-12-22T10:00:00Z' },
      ],
    },
    append_text_chunks: [{
      session_id: chatSessionId, document_id: docLater.document_id, document_filename: 'Board_Confidential.pdf',
      chunk_index: 0, text: 'LATER SECRET PAYROLL FIGURE $999,432.', page_number: 1, token_count: 8,
    }],
    clear_logs: true,
  });

  const getRes = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  const laterRow = getRes.body.sources.find((s) => s.sourceRef === docLater.source_ref);
  assert.equal(laterRow.allowedForQa, false);
  assert.equal(laterRow.effectiveState, 'off');

  // Rebuild WITHOUT clicking Yes on later upload -> later upload MUST NOT be read, embedded, or copied!
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();

  await assertZeroSecretAcrossAllBoundaries(researcher, ['LATER SECRET PAYROLL', '999,432']);
});

// (4) Wrong owner
scenarioTest('4. Wrong owner rejected at Studio deck check, ChatSession ownership check, and Researcher durable binding check', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { otherId, otherEmail, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const docSecret = await researcher.docId(chatSessionId, 'job-secret');

  // 4a. Different signed-in user gets 404 on qa-sources
  world.db.authSession = { user: { id: otherId, email: otherEmail, name: 'Sam' } };
  const wrongUserRes = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(wrongUserRes.status, 404);

  // 4b. Signed in as deck owner, but Researcher binding belongs to otherId -> 403 -> inventory fails, On blocked, ZERO chunk reads!
  world.db.authSession = { user: { id: deck.userId, email: 'priya@northwind.example', name: 'Priya' } };
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: otherId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-secret', file_name: 'Other_Owner.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{
      session_id: chatSessionId, document_id: docSecret.document_id, document_filename: 'Other_Owner.pdf',
      chunk_index: 0, text: 'WRONG OWNER SECRET ZEBRA-88.', page_number: 1, token_count: 8,
    }],
  });

  const getRes = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.inventoryAvailable, false);
  assert.equal(getRes.body.sources.filter((s) => s.sourceKind === 'document').length, 0);

  const patchRes = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: docSecret.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(patchRes.status, 503);

  // 4c. ChatSession belongs to otherId -> Studio refuses before calling Researcher!
  world.db.chatSessions.get(chatSessionId).userId = otherId;
  const patchChatMismatch = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: docSecret.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(patchChatMismatch.status, 403);

  await assertZeroSecretAcrossAllBoundaries(researcher, ['ZEBRA-88', 'Other_Owner']);
});

// (5) Stale tab (409)
scenarioTest('5. Stale tab PATCH gets 409 with zero writes and panel reloads fresh state', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const doc1 = await researcher.docId(chatSessionId, 'job-1');
  const doc2 = await researcher.docId(chatSessionId, 'job-2');

  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: {
      [chatSessionId]: [
        { job_id: 'job-1', file_name: 'Alpha.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' },
        { job_id: 'job-2', file_name: 'Beta.pdf', status: 'ready', created_at: '2026-12-11T10:00:00Z' },
      ],
    },
    text_chunks: [
      { session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Alpha.pdf', chunk_index: 0, text: 'Alpha text.', page_number: 1, token_count: 4 },
      { session_id: chatSessionId, document_id: doc2.document_id, document_filename: 'Beta.pdf', chunk_index: 0, text: 'Beta text.', page_number: 1, token_count: 4 },
    ],
  });

  // Tab B opens panel at version 3
  const tabB = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  // Tab A edits doc1 -> version becomes 4
  const tabARes = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: 3 }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(tabARes.status, 200);
  assert.equal(tabARes.body.deckVersion, 4);

  // Tab B tries to edit doc2 using stale expectedVersion=3 -> 409, zero writes for doc2, reloads fresh state showing Alpha On after rebuild & Beta Off!
  const afterStaleClick = await tabB.clickSwitch('Beta.pdf', true);
  assert.ok(afterStaleClick.text.includes('Reloading') || afterStaleClick.text.includes('changed'));
  assert.equal(world.db.sources.has(`${deck.id}::${doc2.source_ref}`), false, 'stale edit must not write doc2');
  const betaCard = afterStaleClick.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc2.source_ref);
  assert.equal(betaCard.props['data-qa-source-state'], 'Off');
  const alphaCard = afterStaleClick.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc1.source_ref);
  assert.equal(alphaCard.props['data-qa-source-state'], 'On after rebuild');
});

// (6) Partial read (inventory failure + mid-freeze failure + unexpected row)
scenarioTest('6. Partial read: inventory failure preserves saved choices, permits Off, blocks new On; freeze page failure fails closed', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const doc1 = await researcher.docId(chatSessionId, 'job-1');
  const doc2 = await researcher.docId(chatSessionId, 'job-2');

  // Seed a saved choice for doc1 = On
  world.db.sources.set(`${deck.id}::${doc1.source_ref}`, {
    id: 'src-doc1', publishedDeckId: deck.id, sourceRef: doc1.source_ref, sourceKind: 'document',
    sourceLabel: 'Saved_Spec.pdf', chunkCount: 2, allowedForQa: true, updatedAt: new Date(),
  });

  // Inventory fails
  await researcher.configure({ fail_inventory: true });
  const getFail = await world.routes.qaSourcesRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(getFail.status, 200);
  assert.equal(getFail.body.inventoryAvailable, false);
  const preserved = getFail.body.unavailableSources.find((u) => u.sourceRef === doc1.source_ref);
  assert.ok(preserved && preserved.allowedForQa === true && preserved.canTurnOff === true && preserved.canTurnOn === false);

  // New On is BLOCKED (503) while inventory is down
  const onBlocked = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc2.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(onBlocked.status, 503);

  // Turning existing decision OFF is PERMITTED even while inventory is down!
  const offAllowed = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: false, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(offAllowed.status, 200);
  assert.equal(offAllowed.body.corpusStatus, 'needs_rebuild');
  assert.equal(world.db.sources.get(`${deck.id}::${doc1.source_ref}`).allowedForQa, false);

  // Mid-freeze partial read failure -> fails closed, writes ZERO chunks!
  await researcher.configure({
    fail_inventory: false,
    fail_on_page: 1,
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-1', file_name: 'Large.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: Array.from({ length: 505 }, (_, i) => ({
      session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Large.pdf',
      chunk_index: i, text: `Chunk ${i} content`, page_number: 1, token_count: 5,
    })),
  });
  // Re-enable doc1 (metadata inventory only has 505 rows -> page 1 would fail inventory too if fail_on_page=1, so enable first then set fail_on_page=1)
  await researcher.configure({ fail_on_page: null });
  const reOn = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: world.db.decks.get(deck.id).version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(reOn.status, 200);

  // Now fail on page 1 during paged text read in freeze -> fails closed with ZERO frozen rows!
  await researcher.configure({ fail_on_page: 1 });
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'failed');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
  assert.equal((await researcher.inspect()).frozen_rows.length, 0);

  // Also test unexpected row returned by text_chunks during freeze -> fails closed with ZERO frozen rows!
  await researcher.configure({
    fail_on_page: null,
    inject_unexpected_row: { session_id: chatSessionId, document_id: doc2.document_id, document_filename: 'Leak.pdf', chunk_index: 0, text: 'UNEXPECTED_ROW_LEAK' },
  });
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'failed');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
  const inspected = await researcher.inspect();
  assert.equal(inspected.frozen_rows.length, 0);
  assert.ok(!JSON.stringify(inspected.embeddings).includes('UNEXPECTED_ROW_LEAK'));
  assert.ok(!JSON.stringify(inspected.frozen_rows).includes('UNEXPECTED_ROW_LEAK'));
  assert.ok(!JSON.stringify(inspected.returned_rows).includes('UNEXPECTED_ROW_LEAK'));
  assert.ok(!JSON.stringify(inspected.model_inputs).includes('UNEXPECTED_ROW_LEAK'));
});

// (7) Legacy link
scenarioTest('7. Legacy link (ready/partial/slides_ready + unversioned doc decision) defers, hides old machine threads, and requires explicit opt-in on rebuild', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'slides_ready',
    qaCorpusVersion: 3,
    qaAutoAnswer: true,
    version: 3,
  });

  // Seed legacy unversioned document approval & legacy frozen chunk + pre-existing answered question
  world.db.sources.set(`${deck.id}::legacy-bare-doc`, {
    id: 'src-leg', publishedDeckId: deck.id, sourceRef: 'legacy-bare-doc', sourceKind: 'document',
    sourceLabel: 'Legacy_Secret.pdf', chunkCount: 2, allowedForQa: true, updatedAt: new Date(),
  });
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    published_qa_chunks: [{
      qa_corpus_id: deck.id, corpus_version: 3, source_kind: 'document', source_ref: 'legacy-bare-doc',
      source_label: 'Legacy_Secret.pdf', text: 'LEGACY UNCONSENTED SECRET DELTA-42',
    }],
  });

  const { hashFollowUpToken, newFollowUpToken } = loadStudioModule('@/lib/publish/qa-limits', {}, new Map());
  const oldToken = newFollowUpToken();
  world.db.questions.set('q-legacy-1', {
    id: 'q-legacy-1', publishedDeckId: deck.id, deckVersion: 3,
    askerTokenHash: hashFollowUpToken(oldToken), askerIpHash: 'ip',
    question: 'What is the legacy secret?', status: 'answered', gateReason: 'answered',
    aiAnswer: 'LEGACY UNCONSENTED SECRET DELTA-42',
    aiCitations: [{ source_kind: 'document', source_label: 'Legacy_Secret.pdf' }],
    ownerAnswer: null, ownerAnsweredAt: null, askerSeenAt: null, createdAt: new Date(),
  });

  // 1. /ask defers on all 3 legacy statuses
  for (const legacyStatus of ['ready', 'partial', 'slides_ready']) {
    world.db.decks.get(deck.id).qaCorpusStatus = legacyStatus;
    const askRes = await world.routes.askRoute.POST(
      world.makeReq({ question: 'What is the legacy secret?', requestId: randomUUID() }),
      { params: Promise.resolve({ slug: deck.slug }) }
    );
    assert.equal(askRes.status, 200);
    assert.equal(askRes.body.status, 'deferred');
    assert.equal(askRes.body.deferReason, 'not_ready');
  }

  // 2. BOTH thread views suppress legacy machine answer & citations
  const tApi = await world.routes.threadApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug, token: oldToken }) });
  assert.equal(tApi.body.thread.answer, null);
  assert.deepEqual(tApi.body.thread.citations, []);
  const tPage = await world.routes.threadPageMod.default({ params: Promise.resolve({ slug: deck.slug, token: oldToken }) });
  assert.equal(tPage.props.thread.answer, null);
  assert.deepEqual(tPage.props.thread.citations, []);

  // 3. Legacy rebuild with omitted qaAutoAnswer sets qaAutoAnswer=false!
  const rebOmit = await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(rebOmit.status, 200);
  assert.equal(rebOmit.body.qaAutoAnswer, false);
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');
  assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false);

  // Even after rebuild + turning qaAutoAnswer back On, q-legacy-1 (deckVersion 3 < qaCorpusVersion 4) NEVER resurrects!
  world.db.decks.get(deck.id).qaAutoAnswer = true;
  const tApiAfter = await world.routes.threadApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug, token: oldToken }) });
  assert.equal(tApiAfter.body.thread.answer, null);
  const tPageAfter = await world.routes.threadPageMod.default({ params: Promise.resolve({ slug: deck.slug, token: oldToken }) });
  assert.equal(tPageAfter.props.thread.answer, null);

  // Legacy unversioned doc was ignored on freeze -> zero DELTA-42 in new frozen rows!
  const inspected = await researcher.inspect();
  assert.equal(inspected.model_calls, 0);
  assert.ok(!JSON.stringify(inspected.frozen_rows).includes('DELTA-42'));

  // 4. Legacy opt-in bypass regressions: leaving legacy status via source toggle,
  //    republish, rotate, or revoke MUST atomically clear qaAutoAnswer=false so
  //    unconsented qaAutoAnswer=true can NEVER slip into consent_ready!
  const docLeg = await researcher.docId(chatSessionId, 'job-leg-1');
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-leg-1', file_name: 'Annex.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{
      session_id: chatSessionId, document_id: docLeg.document_id, document_filename: 'Annex.pdf',
      chunk_index: 0, text: 'Annex SLA clause is 30 days.', page_number: 1, token_count: 8,
    }],
  });

  // 4a. Legacy source-toggle (ready -> needs_rebuild) clears qaAutoAnswer=false;
  //     subsequent ordinary Rebuild now ({}) lands consent_ready with qaAutoAnswer=false!
  for (const legacyStatus of ['ready', 'partial', 'slides_ready']) {
    const d = world.db.decks.get(deck.id);
    d.qaCorpusStatus = legacyStatus;
    d.qaCorpusVersion = d.version;
    d.qaAutoAnswer = true;
    d.revokedAt = null;
    const panelLegacy = await world.renderQaSettingsPanel(d);
    const afterToggle = await panelLegacy.clickSwitch('Annex.pdf', true);
    assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
    assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
    assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false, `PATCH /qa-sources from ${legacyStatus} must clear qaAutoAnswer`);
    assert.equal(afterToggle.record.qaAutoAnswer, false, 'PublishQaSettings must propagate cleared qaAutoAnswer');

    const rebAfterToggle = await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
    assert.equal(rebAfterToggle.status, 200);
    assert.equal(rebAfterToggle.body.qaAutoAnswer, false);
    await world.drainAfter();
    assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');
    assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false, `rebuild after legacy ${legacyStatus} toggle must keep qaAutoAnswer=false`);
    const askBlocked = await world.routes.askRoute.POST(
      world.makeReq({ question: 'What is the annex SLA clause?', requestId: randomUUID() }),
      { params: Promise.resolve({ slug: deck.slug }) }
    );
    assert.equal(askBlocked.body.status, 'deferred');
    assert.equal(askBlocked.body.deferReason, 'disabled');
    // Reset doc choice Off for next iteration
    await world.routes.qaSourcesRoute.PATCH(
      world.makeReq({ sourceRef: docLeg.source_ref, sourceKind: 'document', allowedForQa: false, expectedVersion: world.db.decks.get(deck.id).version }),
      { params: Promise.resolve({ slug: deck.slug }) }
    );
  }

  // 4b. Legacy republish (POST /api/publish) clears qaAutoAnswer=false
  {
    const d = world.db.decks.get(deck.id);
    d.qaCorpusStatus = 'ready';
    d.qaCorpusVersion = d.version;
    d.qaAutoAnswer = true;
    const repub = await world.routes.publishRoute.POST(world.makeReq({ sessionId: chatSessionId }));
    assert.equal(repub.status, 200);
    assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
    assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
    assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false, 'legacy republish must clear qaAutoAnswer');
  }

  // 4c. Legacy rotate (POST /api/publish/[slug]/rotate) clears qaAutoAnswer=false
  {
    const d = world.db.decks.get(deck.id);
    d.qaCorpusStatus = 'partial';
    d.qaCorpusVersion = d.version;
    d.qaAutoAnswer = true;
    const rot = await world.routes.rotateRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: d.slug }) });
    assert.equal(rot.status, 200);
    assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
    assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
    assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false, 'legacy rotate must clear qaAutoAnswer');
  }

  // 4d. Legacy revoke (DELETE /api/publish/[slug]) clears qaAutoAnswer=false
  {
    const d = world.db.decks.get(deck.id);
    d.qaCorpusStatus = 'slides_ready';
    d.qaCorpusVersion = d.version;
    d.qaAutoAnswer = true;
    const del = await world.routes.deckRoute.DELETE(world.makeReq(), { params: Promise.resolve({ slug: d.slug }) });
    assert.equal(del.status, 200);
    assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'none');
    assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
    assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false, 'legacy revoke must clear qaAutoAnswer');
  }

  // 4e. PublishWizard starts qaAutoAnswer=false for legacy decks (never pre-checked),
  //     while preserving qaAutoAnswer=true for already consent_ready decks.
  {
    const capturedChoices = [];
    const jsx = (type, props) => ({ type, props: props || {} });
    const uiProxy = new Proxy({}, { get: (_t, prop) => (p) => jsx(String(prop), p) });
    for (const status of ['ready', 'partial', 'slides_ready', 'consent_ready']) {
      let stateIdx = 0;
      const states = [];
      const wizardMod = loadStudioModule(
        '@/components/publish-wizard',
        {
          react: {
            useState: (init) => {
              const i = stateIdx++;
              if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
              return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
            },
            useRef: (init) => ({ current: init }),
            useCallback: (fn) => fn,
            useMemo: (fn) => fn(),
            useEffect: () => {},
            useLayoutEffect: () => {},
            forwardRef: (fn) => fn,
          },
          'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
          'lucide-react': uiProxy,
          '@/components/ui/button': uiProxy,
          '@/components/ui/input': uiProxy,
          '@/components/ui/label': uiProxy,
          '@/components/ui/switch': uiProxy,
          '@/components/narration-voice-picker': uiProxy,
          '@/components/studio-publish-preview': uiProxy,
          '@/components/publish-p2': {
            ...uiProxy,
            PublishCapabilityRows: (p) => jsx('PublishCapabilityRows', p),
            PublishDoneLink: (p) => jsx('PublishDoneLink', p),
            PublishPasscodeCounter: (p) => jsx('PublishPasscodeCounter', p),
            PublishPasscodeInput: (p) => jsx('PublishPasscodeInput', p),
            PublishQuestionsNote: (p) => jsx('PublishQuestionsNote', p),
            PublishRecordReview: (p) => jsx('PublishRecordReview', p),
            publishedLink: () => '/p/test',
          },
          '@/lib/narration/budget': {
            resolveBudget: () => ({ narrationMinutes: 5, qaReserveMinutes: 2, totalMinutes: 7 }),
            suggestedReserveMinutes: () => 2,
          },
          '@/lib/studio-p2-publish': {
            audienceCopy: () => ({ title: '', hint: '' }),
            passcodeShortBy: () => 0,
            publishChoicesFor: () => [],
            STUDIO_P2_PUBLISH_ENABLED: false,
          },
          '@/lib/studio-p2-polish': {
            STUDIO_P2_POLISH_ATTR: 'data-p2-polish',
            STUDIO_P2_POLISH_ENABLED: false,
          },
          './studio-publish.css': {},
        },
        new Map()
      );
      wizardMod.PublishWizard({
        sessionId: chatSessionId,
        deckPreview: null,
        slideCount: 2,
        record: {
          visibility: 'unlisted', allowPdf: true, allowPptx: true,
          qaEnabled: true, qaAutoAnswer: true, qaCorpusStatus: status,
          narrationEnabled: false, hasPasscode: false,
        },
        busy: false,
        progress: null,
        onPublish: () => {},
        onCancel: () => {},
      });
      capturedChoices.push([status, states[1].qaAutoAnswer]);
    }
    assert.deepEqual(capturedChoices, [
      ['ready', false],
      ['partial', false],
      ['slides_ready', false],
      ['consent_ready', true],
    ]);
  }
});

// (8) New Yes before/after rebuild + (9) Off during freeze
scenarioTest('8 & 9. New Yes pauses until rebuild; turning Off during freeze supersedes completion immediately', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const doc1 = await researcher.docId(chatSessionId, 'job-1');

  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-1', file_name: 'Terms.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{
      session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Terms.pdf',
      chunk_index: 0, text: 'Enterprise SLA uptime guarantee is 99.95% annually.', page_number: 1, token_count: 10,
    }],
  });

  // Initial slides-only build -> consent_ready
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');

  // Turn ON doc1 -> immediately needs_rebuild, old build CANNOT answer!
  const onRes = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: world.db.decks.get(deck.id).version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(onRes.status, 200);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);

  const askBeforeRebuild = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the enterprise SLA uptime guarantee?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(askBeforeRebuild.body.status, 'deferred');
  assert.equal(askBeforeRebuild.body.deferReason, 'not_ready');
  assert.equal((await researcher.inspect()).model_calls, 0);

  // Start slow freeze (150ms) and turn doc1 OFF mid-flight!
  await researcher.configure({ freeze_delay_ms: 150 });
  const rebRes = await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(rebRes.status, 200);
  const bgPromise = world.drainAfter();
  await new Promise((r) => setTimeout(r, 30));

  const offDuringFreeze = await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: false, expectedVersion: world.db.decks.get(deck.id).version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(offDuringFreeze.status, 200);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);

  // Superseded freeze completes -> MUST NOT overwrite needs_rebuild with consent_ready!
  await bgPromise;
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);

  // Asking now defers (zero stale answers!)
  const askAfterOff = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the enterprise SLA uptime guarantee?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(askAfterOff.body.status, 'deferred');
  assert.equal((await researcher.inspect()).model_calls, 0);
});

// (10) FAQ and answer (plus preserving owner-published FAQs separately when Off)
scenarioTest('10. FAQ answers when On + consent_ready, suppresses on Off, and owner-published FAQs remain preserved separately', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  world.db.faqs.set('faq-1', {
    id: 'faq-1', publishedDeckId: deck.id, published: true, sortOrder: 0,
    question: 'What is the payback period?', answer: 'Nine months on monthly billing.',
    citations: [{ source_kind: 'deck', source_label: 'Slide 1 — Quarterly Revenue', slide_number: 1 }],
    approvedByName: 'Priya', approvedAt: new Date(),
  });

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();

  // FAQ hit while On & consent_ready -> answered with 0 model calls
  const faqAsk = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the payback period?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(faqAsk.status, 200);
  assert.equal(faqAsk.body.source, 'faq');
  assert.equal((await researcher.inspect()).model_calls, 0);

  // Non-FAQ question -> answered via Researcher
  const aiAsk = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What was net dollar retention across enterprise accounts?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(aiAsk.status, 200);
  assert.equal(aiAsk.body.source, 'ai');
  assert.ok(aiAsk.body.answer.includes('118%'));
  assert.equal((await researcher.inspect()).model_calls, 1);

  // Turn qaAutoAnswer Off -> /ask skips FAQ, thread hides machine text, BUT public FAQ route preserves owner-published FAQs!
  await world.routes.deckRoute.PATCH(
    world.makeReq({ qaAutoAnswer: false }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  const faqAskOff = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What is the payback period?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(faqAskOff.body.status, 'deferred');
  assert.equal(faqAskOff.body.deferReason, 'disabled');

  const publicFaq = await world.routes.faqApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(publicFaq.status, 200);
  assert.equal(publicFaq.body.faq.length, 1);
  assert.equal(publicFaq.body.faq[0].answer, 'Nine months on monthly billing.');

  // Owner reply on the AI thread IS projected while Off, while machine answer without owner reply is hidden!
  const token = aiAsk.body.followUp.token;
  const hiddenThread = await world.routes.threadApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug, token }) });
  assert.equal(hiddenThread.body.thread.answer, null);
  world.db.questions.get(aiAsk.body.followUp.questionId).ownerAnswer = 'Confirmed personally: 118%.';
  world.db.questions.get(aiAsk.body.followUp.questionId).ownerAnsweredAt = new Date();
  const ownerThread = await world.routes.threadApiRoute.GET(world.makeReq(), { params: Promise.resolve({ slug: deck.slug, token }) });
  assert.equal(ownerThread.body.thread.answer, 'Confirmed personally: 118%.');
  assert.equal(ownerThread.body.thread.answeredBy, 'Priya');
});

// (11) Missing grants
scenarioTest('11. Missing allowed_document_refs on Researcher /answer allows ZERO documents; missing selected_documents copies ZERO files', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  const doc1 = await researcher.docId(chatSessionId, 'job-1');

  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-1', file_name: 'Private.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{
      session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Private.pdf',
      chunk_index: 0, text: 'Secret cobalt mine capacity is 7,500 tonnes.', page_number: 1, token_count: 10,
    }],
  });

  // Freeze WITH doc1 approved
  await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: doc1.source_ref, sourceKind: 'document', allowedForQa: true, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  const corpusVersion = world.db.decks.get(deck.id).qaCorpusVersion;

  // Call Researcher /answer directly WITHOUT allowed_document_refs (missing list!) -> ZERO document chunks!
  const direct = await fetch(`${researcher.baseUrl}/api/v1/qa/answer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
    body: JSON.stringify({
      qa_corpus_id: deck.id,
      corpus_version: corpusVersion,
      question: 'What is the secret cobalt mine capacity?',
      excluded_source_refs: ['slide_1', 'slide_2'],
    }),
  });
  const directBody = await direct.json();
  assert.equal(direct.status, 200);
  assert.equal(directBody.outcome, 'deferred');
  assert.equal(directBody.gate_reason, 'no_evidence');
  const inspected = await researcher.inspect();
  assert.equal(inspected.model_calls, 0);
  assert.ok(!JSON.stringify(inspected.returned_rows).includes('7,500 tonnes'));
});

// (12) Hidden/denied split slides & (13) Speaker notes
scenarioTest('12 & 13. Hidden slides, denied split slide chunks, and speaker notes/scripts never enter corpus or model input', async (researcher) => {
  const world = createStudioWorld(researcher);
  const longDeniedBody = '<p>' + ('Denied confidential roadmap item. '.repeat(45) + '</p><p>').repeat(12) + '</p>';
  const cleanSnap = {
    metadata: { source: 'publish_snapshot', slide_count: 3 },
    slides: [
      { slide_id: 'slide_1', content: { slide_title: 'Public ARR', rich_content: '<p>Public revenue grew to $4.2M this quarter.</p>' } },
      { slide_id: 'slide_2', content: { slide_title: 'Denied Long Slide', rich_content: longDeniedBody } },
      { slide_id: 'slide_20', content: { slide_title: 'Sibling Slide Twenty', rich_content: '<p>Slide twenty confirms 450 enterprise logos.</p>' } },
    ],
  };
  const { deck } = await seedStandardDeck(researcher, world, { snapshot: cleanSnap });

  // Deny slide_2#1 -> must exclude slide_2 AND ALL numbered chunks without touching slide_20 or unrecorded slide_1!
  await world.routes.qaSourcesRoute.PATCH(
    world.makeReq({ sourceRef: 'slide_2#1', sourceKind: 'deck', allowedForQa: false, expectedVersion: deck.version }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');

  const inspected = await researcher.inspect();
  assert.deepEqual(new Set(inspected.frozen_rows.map((r) => r.source_ref)), new Set(['slide_1', 'slide_20']));
  await assertZeroSecretAcrossAllBoundaries(researcher, ['Denied confidential roadmap']);

  // Direct Researcher freeze with hidden slide + speaker_notes + script -> skips hidden slide and NEVER extracts notes/script!
  const directFreeze = await fetch(`${researcher.baseUrl}/api/v1/qa/corpus/freeze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
    body: JSON.stringify({
      qa_corpus_id: 'deck-direct-notes',
      corpus_version: 2,
      presentation: {
        slides: [
          {
            slide_id: 's1',
            content: { slide_title: 'Visible', rich_content: '<p>Visible revenue is $4.2M.</p>', script: 'CONTENT_SCRIPT_SECRET' },
            speaker_notes: 'SPEAKER_NOTES_SECRET_999',
            notes: 'TOP_NOTES_SECRET_888',
            script: 'SLIDE_SCRIPT_SECRET_777',
          },
          {
            slide_id: 's2',
            hidden: true,
            content: { slide_title: 'Hidden', rich_content: '<p>HIDDEN_SLIDE_SECRET_666</p>' },
          },
        ],
      },
    }),
  });
  assert.equal(directFreeze.status, 200);
  await assertZeroSecretAcrossAllBoundaries(researcher, [
    'SPEAKER_NOTES_SECRET_999',
    'TOP_NOTES_SECRET_888',
    'SLIDE_SCRIPT_SECRET_777',
    'CONTENT_SCRIPT_SECRET',
    'HIDDEN_SLIDE_SECRET_666',
  ]);
});

// (14) Ordinary settings during freeze + lifecycle clears (publish/rotate/revoke/Questions Off)
scenarioTest('14. Ordinary settings (PDF/PPTX) during and after freeze retain qaCorpusVersion; new deck defaults qaAutoAnswer=false; rotate/revoke/Off clear readiness', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  // Verify brand-new publish explicitly defaults qaAutoAnswer=false!
  world.db.chatSessions.set('chat-brand-new', {
    id: 'chat-brand-new', userId: deck.userId, title: 'New Deck', finalPresentationId: 'pres-new', geminiStoreId: null,
  });
  const newPub = await world.routes.publishRoute.POST(
    world.makeReq({ sessionId: 'chat-brand-new' })
  );
  assert.equal(newPub.status, 200);
  assert.equal(newPub.body.deck.qaEnabled, false);
  assert.equal(newPub.body.deck.qaAutoAnswer, false, 'new deck must explicitly default qaAutoAnswer=false');

  // Enabling Q&A via PATCH with omitted qaAutoAnswer keeps qaAutoAnswer=false and claims build at request time!
  const enableRes = await world.routes.deckRoute.PATCH(
    world.makeReq({ qaEnabled: true }),
    { params: Promise.resolve({ slug: newPub.body.deck.slug }) }
  );
  assert.equal(enableRes.status, 200);
  assert.equal(enableRes.body.deck.qaAutoAnswer, false);
  assert.equal(enableRes.body.deck.qaCorpusStatus, 'building');

  // Ordinary setting (allowPdf) during slow freeze of `deck`
  await researcher.configure({ freeze_delay_ms: 120 });
  const reb = await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(reb.status, 200);
  const claimedVersion = reb.body.corpusVersion;
  const freezePromise = world.drainAfter();
  await new Promise((r) => setTimeout(r, 25));

  // Toggle allowPdf mid-freeze -> version increments, qaCorpusVersion stays claimedVersion!
  const pdfRes = await world.routes.deckRoute.PATCH(
    world.makeReq({ allowPdf: false }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(pdfRes.status, 200);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'building');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, claimedVersion);

  await freezePromise;
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, claimedVersion);

  // Toggle allowPptx AFTER freeze -> version increments again, qaCorpusVersion STILL retained, /ask STILL answers!
  await world.routes.deckRoute.PATCH(
    world.makeReq({ allowPptx: false }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.ok(world.db.decks.get(deck.id).version > claimedVersion);
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, claimedVersion);

  const askRes = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(askRes.status, 200);
  assert.equal(askRes.body.status, 'answered');
  assert.ok(askRes.body.answer.includes('$4.2M'));

  // Rotate clears readiness & token atomically!
  const rotRes = await world.routes.rotateRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  assert.equal(rotRes.status, 200);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'needs_rebuild');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);

  // Questions Off clears qaAutoAnswer, readiness, and token atomically!
  const newSlug = rotRes.body.deck.slug;
  await world.routes.deckRoute.PATCH(
    world.makeReq({ qaEnabled: false }),
    { params: Promise.resolve({ slug: newSlug }) }
  );
  assert.equal(world.db.decks.get(deck.id).qaAutoAnswer, false);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'none');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);

  // Revoke clears readiness & token atomically!
  world.db.decks.get(deck.id).qaCorpusStatus = 'consent_ready';
  world.db.decks.get(deck.id).qaCorpusVersion = 99;
  await world.routes.deckRoute.DELETE(world.makeReq(), { params: Promise.resolve({ slug: newSlug }) });
  assert.ok(world.db.decks.get(deck.id).revokedAt !== null);
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'none');
  assert.equal(world.db.decks.get(deck.id).qaCorpusVersion, null);
});

// (15) Slow reads (>2s snapshot bound / >3s preflight budget)
scenarioTest('15. Slow reads: ask bounds getPresentationJson to 2s (background keeps 30s) and defers if preflight exceeds 3s', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.snapshotTimeoutSeen[0].timeoutMs, 30000, 'background freeze must keep 30s timeout');

  // Snapshot slower than 2s -> aborts in ask, defers with 0 model calls!
  world.db.snapshotDelayMs = 2500;
  const slowSnapRes = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(slowSnapRes.status, 200);
  assert.equal(slowSnapRes.body.status, 'deferred');
  assert.equal(slowSnapRes.body.deferReason, 'not_ready');
  assert.equal(world.db.snapshotTimeoutSeen.at(-1).timeoutMs, 2000, 'ask must bound getPresentationJson to 2s');
  assert.equal((await researcher.inspect()).model_calls, 0);

  // Snapshot completes within 2s (1.5s), but preflight DB reads push total preflight >3s -> defers BEFORE calling Researcher!
  world.db.snapshotDelayMs = 1500;
  world.db.sourceQueryDelayMs = 1700;
  const slowPreflightRes = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: randomUUID() }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(slowPreflightRes.status, 200);
  assert.equal(slowPreflightRes.body.status, 'deferred');
  assert.equal(slowPreflightRes.body.deferReason, 'not_ready');
  assert.equal((await researcher.inspect()).model_calls, 0);
  world.db.snapshotDelayMs = 0;
  world.db.sourceQueryDelayMs = 0;
});

// (16) Duplicate retry (409 Already submitted)
scenarioTest('16. Duplicate requestId returns 409 Already submitted with NO token, NO text, and AT MOST ONE call and charge', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();

  // Missing requestId asks older client to reload
  const noReqId = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?' }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(noReqId.status, 400);
  assert.match(noReqId.body.error, /reload/i);

  // Same requestId submitted twice (retry) -> first answers, second 409 Already submitted!
  const reqId = randomUUID();
  const first = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: reqId }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(first.status, 200);
  assert.equal(first.body.status, 'answered');

  const retry = await world.routes.askRoute.POST(
    world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: reqId }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(retry.status, 409);
  assert.equal(retry.body.error, 'Already submitted');
  assert.equal(retry.body.followUp, undefined);
  assert.equal(retry.body.answer, undefined);

  const inspected = await researcher.inspect();
  assert.equal(inspected.model_calls, 1, 'at most one model call');
  assert.equal(world.db.walletCharges.length, 1, 'at most one charge');
  assert.equal(world.db.walletCharges[0].sourceRef, `deck_qa:qa-req:${reqId}`);

  // Also exercise BOTH real client components (PublishedQaPanel & PresenterQuestion)
  // to verify one random request UUID per new submission, reused verbatim on retry,
  // and fresh UUID only when the user submits a different question.
  const sentIdsByComponent = [];
  for (const [label, modPath, exportName, makeProps, findSubmit] of [
    [
      'PublishedQaPanel',
      '@/components/published-qa-panel',
      'PublishedQaPanel',
      { slug: deck.slug, ownerName: 'Priya', initialFaq: [], qaEnabled: true, open: true, onClose: () => {}, onCiteSlide: () => {} },
      (nodes) => nodes.find((n) => n.type === 'button' && n.props?.type === 'submit' || (n.type === 'textarea' && typeof n.props?.onKeyDown === 'function')),
    ],
    [
      'PresenterQuestion',
      '@/components/presenter-question',
      'PresenterQuestion',
      { slug: deck.slug, open: true, onClose: () => {}, onQueueForPresenter: () => {}, onCiteSlide: () => {}, canSpeak: false, speakingAnswerId: null, spokenAnswerIds: [] },
      (nodes) => nodes.find((n) => n.type === 'textarea' && typeof n.props?.onKeyDown === 'function'),
    ],
  ]) {
    const states = [];
    const refs = [];
    let cIdx = 0;
    let rIdx = 0;
    const reactShim = {
      useState: (init) => {
        const i = cIdx++;
        if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
        return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
      },
      useRef: (init) => {
        const i = rIdx++;
        if (!(i in refs)) refs[i] = { current: init };
        return refs[i];
      },
      useCallback: (fn) => fn,
      useMemo: (fn) => fn(),
      useEffect: () => {},
    };
    const jsx = (type, props) => ({ type, props: props || {} });
    const uiProxy = new Proxy({}, { get: (_t, prop) => (p) => jsx(String(prop), p) });
    const sent = [];
    let attemptNum = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).endsWith('/ask')) {
        const parsed = JSON.parse(init.body);
        sent.push(parsed.requestId);
        attemptNum += 1;
        if (attemptNum === 1) {
          // Simulate timeout / network drop AFTER server accepted it
          throw new Error('simulated timeout');
        }
        return { ok: false, status: 409, json: async () => ({ error: 'Already submitted' }) };
      }
      return origFetch(url, init);
    };
    try {
      const mod = loadStudioModule(
        modPath,
        {
          react: reactShim,
          'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
          'lucide-react': uiProxy,
          'react-markdown': { default: (p) => jsx('md', p) },
          'remark-gfm': { default: {} },
          '@/lib/publish/qa-threads': { readThreads: () => [], rememberThread: () => {} },
          '@/lib/studio-p2-publish': { STUDIO_P2_PUBLISH_ENABLED: false },
          '@/components/published-qa-panel': { AnswerBody: (p) => jsx('AnswerBody', p) },
          './studio-published-viewer.css': {},
        },
        new Map()
      );
      const Comp = mod[exportName];
      const flatten = (n) => Array.isArray(n) ? n.flatMap(flatten) : (n && typeof n === 'object' ? [n, ...flatten(n.props?.children)] : []);
      const renderOnce = () => { cIdx = 0; rIdx = 0; return flatten(Comp(makeProps)); };

      let nodes = renderOnce();
      const ta = nodes.find((n) => n.type === 'textarea');
      ta.props.onChange({ target: { value: 'What is our payback period?' } });
      nodes = renderOnce();
      const trigger1 = findSubmit(nodes);
      // Submit #1 (network timeout)
      trigger1.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });
      await new Promise((r) => setTimeout(r, 15));
      nodes = renderOnce();
      // Retry #2 (same question -> MUST reuse exact requestId!)
      const trigger2 = findSubmit(nodes);
      trigger2.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });
      await new Promise((r) => setTimeout(r, 15));
      nodes = renderOnce();
      // Retry #3 after 409 (unedited question -> STILL reuses exact requestId!)
      const trigger3 = findSubmit(nodes);
      trigger3.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(sent.length, 3, `${label} must submit 3 times`);
      assert.match(sent[0], /^[0-9a-f-]{36}$/i);
      assert.equal(sent[1], sent[0], `${label} retry must reuse exact requestId`);
      assert.equal(sent[2], sent[0], `${label} post-409 click must keep reusing exact requestId`);
      // Edit text to a brand-new question -> MUST mint a new UUID!
      nodes.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'What is customer retention?' } });
      nodes = renderOnce();
      findSubmit(nodes).props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });
      await new Promise((r) => setTimeout(r, 15));
      assert.notEqual(sent[3], sent[0], `${label} new question must mint a new requestId`);
      sentIdsByComponent.push(label);
    } finally {
      globalThis.fetch = origFetch;
    }
  }
  assert.deepEqual(sentIdsByComponent, ['PublishedQaPanel', 'PresenterQuestion']);
});

// (17) Simultaneous last slot
scenarioTest('17. Simultaneous last slot: 4 concurrent asks at 1 remaining slot produce at most ONE call and ONE charge', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world, { qaDailyCap: 50 });

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();

  world.db.authSession = null;
  world.db.countsOverride = { blocked: 0, deckToday: 49 };

  const results = await Promise.all(
    Array.from({ length: 4 }, () =>
      world.routes.askRoute.POST(
        world.makeReq({ question: 'What did annual recurring revenue reach?', requestId: randomUUID() }),
        { params: Promise.resolve({ slug: deck.slug }) }
      )
    )
  );
  const answered = results.filter((r) => r.status === 200 && r.body.status === 'answered').length;
  const limited = results.filter((r) => r.status === 429).length;
  assert.equal(answered, 1);
  assert.equal(limited, 3);
  const inspected = await researcher.inspect();
  assert.equal(inspected.model_calls, 1, 'at most one Researcher model call');
  assert.equal(world.db.walletCharges.length, 1, 'at most one wallet charge');
});

// ---------------------------------------------------------------------------
// Real-entry Hidden Question Form Tests (REPAIR-GEMINI-C.md + CA2-2367 §C)
// ---------------------------------------------------------------------------

// (19) Fresh /p/[slug] page AND /api/narration/manifest gate qaEnabled by isQaBackendConfigured()
scenarioTest('19. Global PUBLIC_QA_ENABLED gates fresh /p/[slug] page and /api/narration/manifest for stored Yes/No while preserving passcode, revocation, FAQ, and playback', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world, {
    qaEnabled: true,
    qaAutoAnswer: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
    version: 3,
  });
  deck.narrationEnabled = true;

  // Seed playable narration segment so real buildManifest emits a playable slide
  const voicesMod = loadStudioModule('@/lib/narration/voices', {}, new Map());
  const segmentsMod = loadStudioModule('@/lib/narration/segments', { '@/lib/prisma': { prisma: {} } }, new Map());
  const { hashPasscode, unlockCookieName, unlockCookieValue } = loadStudioModule('@/lib/publish/passcode', {}, new Map());
  const voice = voicesMod.getVoice('');
  const slideScript = 'Annual recurring revenue reached $4.2M with 9 months payback.';
  world.db.presentations.set('pres-1', {
    slides: [{ slide_id: 'slide_1', script: slideScript }],
  });
  world.db.mediaSegments.push({
    id: 'seg-slide-1',
    presentationId: 'pres-1',
    slideId: 'slide_1',
    variant: 'full',
    kind: 'audio',
    status: 'ready',
    renderSpecHash: segmentsMod.renderSpecHash(voice),
    scriptHash: segmentsMod.scriptHash(slideScript),
    durationMs: 4200,
  });
  world.db.faqs.set('faq-pub-1', {
    id: 'faq-pub-1',
    publishedDeckId: deck.id,
    published: true,
    sortOrder: 0,
    question: 'What is our payback period?',
    answer: 'Owner-approved FAQ: Nine months on monthly billing.',
    citations: [{ source_kind: 'deck', source_label: 'Slide 1 — Quarterly Revenue', slide_number: 1 }],
    approvedByName: 'Priya',
    approvedAt: new Date('2026-12-12T00:00:00Z'),
  });

  const savedEnv = {
    PUBLIC_QA_ENABLED: process.env.PUBLIC_QA_ENABLED,
    RESEARCHER_SERVICE_URL: process.env.RESEARCHER_SERVICE_URL,
    KNOWLEDGE_SERVICE_URL: process.env.KNOWLEDGE_SERVICE_URL,
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL,
  };
  process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL = 'https://layout-public.example';
  world.db.authSession = null;

  const manifestReq = (slug) => ({
    url: `https://deckster-acceptance.example/api/narration/manifest?slug=${encodeURIComponent(slug)}`,
    headers: new Headers(),
  });

  try {
    // 1. Stored deck.qaEnabled = true: test missing, 'false', and 'true' (configured)
    for (const [label, flagVal, expected] of [
      ['missing', undefined, false],
      ['false', 'false', false],
      ['true (configured)', 'true', true],
    ]) {
      if (flagVal === undefined) delete process.env.PUBLIC_QA_ENABLED;
      else process.env.PUBLIC_QA_ENABLED = flagVal;
      process.env.RESEARCHER_SERVICE_URL = savedEnv.RESEARCHER_SERVICE_URL;

      const page = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
      assert.equal(page.type, 'PublishedViewer', `${label}: expected PublishedViewer`);
      assert.equal(page.props.qaEnabled, expected, `/p/[slug] qaEnabled with PUBLIC_QA_ENABLED=${label}`);
      assert.equal(page.props.initialFaq.length, 1, 'owner-published FAQ must remain readable');
      assert.equal(page.props.initialFaq[0].answer, 'Owner-approved FAQ: Nine months on monthly billing.');
      const propsBlob = JSON.stringify(page.props);
      assert.ok(!propsBlob.includes('PUBLIC_QA_ENABLED'), 'must never expose env var name to client');
      assert.ok(!propsBlob.includes(API_KEY), 'must never expose API key to client');
      assert.ok(!propsBlob.includes(savedEnv.RESEARCHER_SERVICE_URL), 'must never expose Researcher URL to client');

      const manifestRes = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
      assert.equal(manifestRes.status, 200, `${label}: manifest must stay available for playback`);
      assert.equal(manifestRes.body.slides[0].full, 'seg-slide-1', 'recorded playback segment must stay available');
      assert.equal(manifestRes.body.qaEnabled, expected, `/api/narration/manifest qaEnabled with PUBLIC_QA_ENABLED=${label}`);
    }

    // 2. PUBLIC_QA_ENABLED = 'true' but Researcher URL unconfigured -> BOTH emit false
    process.env.PUBLIC_QA_ENABLED = 'true';
    delete process.env.RESEARCHER_SERVICE_URL;
    delete process.env.KNOWLEDGE_SERVICE_URL;
    const uncfgPage = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
    assert.equal(uncfgPage.props.qaEnabled, false, 'unconfigured backend must emit qaEnabled=false on page');
    const uncfgManifest = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
    assert.equal(uncfgManifest.status, 200);
    assert.equal(uncfgManifest.body.qaEnabled, false, 'unconfigured backend must emit qaEnabled=false in manifest');

    // 3. Stored deck.qaEnabled = false ALWAYS emits false across missing, false, and true
    process.env.RESEARCHER_SERVICE_URL = savedEnv.RESEARCHER_SERVICE_URL;
    world.db.decks.get(deck.id).qaEnabled = false;
    for (const flagVal of [undefined, 'false', 'true']) {
      if (flagVal === undefined) delete process.env.PUBLIC_QA_ENABLED;
      else process.env.PUBLIC_QA_ENABLED = flagVal;
      const p = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
      assert.equal(p.props.qaEnabled, false, `stored No must stay false when flag=${String(flagVal)}`);
      const m = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
      assert.equal(m.status, 200);
      assert.equal(m.body.qaEnabled, false, `stored No manifest must stay false when flag=${String(flagVal)}`);
    }

    // 4. Passcode and revocation gates remain intact (and deck row is never mutated)
    world.db.decks.get(deck.id).qaEnabled = true;
    const passHash = hashPasscode('secret-pass-42');
    world.db.decks.get(deck.id).visibility = 'restricted';
    world.db.decks.get(deck.id).passcodeHash = passHash;
    process.env.PUBLIC_QA_ENABLED = 'false';

    const lockedPage = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
    assert.equal(lockedPage.type, 'PublishPasscodeGate', 'restricted deck without cookie must hit passcode gate');
    const lockedManifest = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
    assert.equal(lockedManifest.status, 404, 'restricted manifest without cookie must refuse');

    world.db.cookies[unlockCookieName(deck.slug)] = unlockCookieValue(deck.slug, passHash);
    const unlockedPageOff = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
    assert.equal(unlockedPageOff.type, 'PublishedViewer');
    assert.equal(unlockedPageOff.props.qaEnabled, false);
    const unlockedManifestOff = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
    assert.equal(unlockedManifestOff.status, 200);
    assert.equal(unlockedManifestOff.body.qaEnabled, false);

    process.env.PUBLIC_QA_ENABLED = 'true';
    const unlockedPageOn = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
    assert.equal(unlockedPageOn.props.qaEnabled, true);
    const unlockedManifestOn = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
    assert.equal(unlockedManifestOn.body.qaEnabled, true);

    // Revoked deck -> 404 on both page and manifest
    world.db.decks.get(deck.id).revokedAt = new Date();
    await assert.rejects(
      () => world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) }),
      /NEXT_NOT_FOUND/
    );
    const revokedManifest = await world.routes.narrationManifestRoute.GET(manifestReq(deck.slug));
    assert.equal(revokedManifest.status, 404);
    assert.equal(world.db.decks.get(deck.id).version, 3, 'read-only page/manifest checks must never edit deck version');
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

// (20) Viewer surfaces (PublishedViewer/PublishedQaPanel, PublishedPresenter/PresenterQuestion, CompanionQaHelper)
//      render ZERO submission controls when off (with/without FAQ, BOTH shells), keep FAQ & playback, and old tabs still get 503
scenarioTest('20. All public Q&A surfaces hide submission controls when off (with/without FAQ, both shells), preserve FAQ & playback, and old tabs get 503 with zero rows/billing', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world, {
    qaEnabled: true,
    qaAutoAnswer: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
    version: 3,
  });
  deck.narrationEnabled = true;

  const voicesMod = loadStudioModule('@/lib/narration/voices', {}, new Map());
  const segmentsMod = loadStudioModule('@/lib/narration/segments', { '@/lib/prisma': { prisma: {} } }, new Map());
  const voice = voicesMod.getVoice('');
  const slideScript = 'Annual recurring revenue reached $4.2M with 9 months payback.';
  world.db.presentations.set('pres-1', {
    slides: [{ slide_id: 'slide_1', script: slideScript }],
  });
  world.db.mediaSegments.push({
    id: 'seg-slide-1',
    presentationId: 'pres-1',
    slideId: 'slide_1',
    variant: 'full',
    kind: 'audio',
    status: 'ready',
    renderSpecHash: segmentsMod.renderSpecHash(voice),
    scriptHash: segmentsMod.scriptHash(slideScript),
    durationMs: 4200,
  });

  const faqRow = {
    id: 'faq-keep-1',
    publishedDeckId: deck.id,
    published: true,
    sortOrder: 0,
    question: 'What is our payback period?',
    answer: 'Owner-approved FAQ stays readable even when questions are off.',
    citations: [{ source_kind: 'deck', source_label: 'Slide 1 — Quarterly Revenue', slide_number: 1 }],
    approvedByName: 'Priya',
    approvedAt: new Date('2026-12-12T00:00:00Z'),
  };

  const savedEnv = {
    PUBLIC_QA_ENABLED: process.env.PUBLIC_QA_ENABLED,
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL,
    NEXT_PUBLIC_STUDIO_V4_SHELL: process.env.NEXT_PUBLIC_STUDIO_V4_SHELL,
    NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED,
  };
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origFetch = globalThis.fetch;

  const storageMap = new Map([
    ['deckster.comp3.deckOptIn.v1', JSON.stringify({ [deck.slug]: { helperEnabled: true } })],
  ]);
  globalThis.window = {
    localStorage: {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
    },
    location: { origin: 'https://deckster-acceptance.example' },
  };
  globalThis.document = {
    fullscreenElement: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    exitFullscreen: async () => {},
  };

  const jsxLocal = (type, props) => ({ type, props: props || {} });
  const flatten = (n) => Array.isArray(n) ? n.flatMap(flatten) : (n && typeof n === 'object' ? [n, ...flatten(n.props?.children)] : []);
  const textOf = (n) => {
    if (typeof n === 'string' || typeof n === 'number') return String(n);
    if (Array.isArray(n)) return n.map(textOf).join(' ');
    if (n && typeof n === 'object') return textOf(n.props?.children);
    return '';
  };

  function mountComponent(loadFn, initialProps) {
    const slots = [];
    const effects = [];
    let cursor = 0;
    const reactShim = {
      default: {},
      useState(init) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init };
        return [slots[i].value, (v) => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v; }];
      },
      useRef(init) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { current: init };
        return slots[i];
      },
      useMemo(fn, deps) {
        const i = cursor++;
        const prev = slots[i];
        if (!prev || !deps || deps.some((d, idx) => d !== prev.deps[idx])) {
          slots[i] = { deps, value: fn() };
        }
        return slots[i].value;
      },
      useCallback: (fn) => fn,
      useEffect(fn, deps) {
        const i = cursor++;
        const prev = slots[i];
        if (!prev || !deps || deps.some((d, idx) => d !== prev.deps[idx])) {
          effects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; });
        }
      },
    };
    const uiProxy = new Proxy({}, { get: (_t, prop) => String(prop) });
    const shims = {
      react: reactShim,
      'react/jsx-runtime': { jsx: jsxLocal, jsxs: jsxLocal, Fragment: 'Fragment' },
      'next/link': { default: 'a' },
      'lucide-react': uiProxy,
      'react-markdown': { default: (p) => jsxLocal('Markdown', p) },
      'remark-gfm': { default: {} },
      '@/components/ui/dropdown-menu': uiProxy,
      '@/components/publish/floating-presenter-tile': { FloatingPresenterTile: 'FloatingPresenterTile' },
      '@/lib/publish/qa-threads': { readThreads: () => [], rememberThread: () => {} },
    };
    const modCache = new Map();
    const Comp = loadFn(shims, modCache);
    let props = initialProps;
    const render = (nextProps = props) => {
      props = nextProps;
      cursor = 0;
      const tree = Comp(props);
      while (effects.length > 0) effects.shift()();
      return { tree, nodes: flatten(tree), text: textOf(tree) };
    };
    const first = render();
    return { ...first, render, modCache, shims };
  }

  try {
    process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL = 'https://layout-public.example';
    process.env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED = 'true';
    process.env.PUBLIC_QA_ENABLED = 'false';
    world.db.authSession = null;

    const manifestRes = await world.routes.narrationManifestRoute.GET({
      url: `https://deckster-acceptance.example/api/narration/manifest?slug=${encodeURIComponent(deck.slug)}`,
      headers: new Headers(),
    });
    assert.equal(manifestRes.status, 200);
    assert.equal(manifestRes.body.qaEnabled, false);

    globalThis.fetch = async (url, init = {}) => {
      if (String(url).startsWith('/api/narration/manifest')) {
        return { ok: true, status: 200, json: async () => manifestRes.body };
      }
      return origFetch(url, init);
    };

    for (const v4Shell of ['false', 'true']) {
      process.env.NEXT_PUBLIC_STUDIO_V4_SHELL = v4Shell;

      // Case A: WITHOUT FAQ
      world.db.faqs.clear();
      const pageNoFaq = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
      assert.equal(pageNoFaq.props.qaEnabled, false);
      assert.equal(pageNoFaq.props.initialFaq.length, 0);

      const viewerNoFaq = mountComponent(
        (shims, modCache) => loadStudioModule('@/components/published-viewer', shims, modCache).PublishedViewer,
        pageNoFaq.props
      );
      await new Promise((r) => setTimeout(r, 15));
      const snapNoFaq = viewerNoFaq.render();
      assert.equal(snapNoFaq.tree.props['data-studio-v4-shell'], v4Shell === 'true', `shell marker matches ${v4Shell}`);
      assert.equal(
        snapNoFaq.nodes.some((n) => n.type === 'button' && /Ask|Read answered/.test(String(n.props?.title || '') + textOf(n))),
        false,
        `shell=${v4Shell} no-FAQ must render zero Ask/Q&A header control`
      );
      assert.equal(
        snapNoFaq.nodes.some((n) => n.type === 'textarea' || n.type === 'input' || n.type === 'form'),
        false,
        `shell=${v4Shell} no-FAQ must render zero submission control`
      );
      // Recorded playback MUST stay available!
      const presentBtn = snapNoFaq.nodes.find((n) => n.type === 'button' && n.props?.title === 'Present this deck');
      assert.ok(presentBtn, `shell=${v4Shell}: recorded playback Present button must remain available`);

      // Exercise PublishedPresenter with real manifest (qaEnabled: false) -> ZERO PresenterQuestion / Ask button!
      const presenter = mountComponent(
        (shims, modCache) => loadStudioModule('@/components/published-presenter', shims, modCache).PublishedPresenter,
        { slug: deck.slug, manifest: manifestRes.body, onSlide: () => {}, onExit: () => {} }
      );
      const playBtn = presenter.nodes.find((n) => n.type === 'button' && textOf(n).includes('Play the presentation'));
      assert.ok(playBtn, 'presenter must still allow recorded playback');
      playBtn.props.onClick();
      const presenterPlaying = presenter.render();
      assert.equal(
        presenterPlaying.nodes.some((n) => n.type === 'button' && n.props?.title === 'Ask a question'),
        false,
        `shell=${v4Shell}: presenter must NOT render Ask button when manifest.qaEnabled=false`
      );
      assert.equal(
        presenterPlaying.nodes.some((n) => typeof n.type === 'function' && n.type.name === 'PresenterQuestion'),
        false,
        `shell=${v4Shell}: presenter must NOT mount PresenterQuestion when manifest.qaEnabled=false`
      );

      // Case B: WITH owner-published FAQ -> FAQ stays readable, ZERO submission controls in PublishedViewer/PublishedQaPanel AND CompanionQaHelper!
      world.db.faqs.set(faqRow.id, faqRow);
      const pageWithFaq = await world.routes.publicPageMod.default({ params: Promise.resolve({ slug: deck.slug }) });
      assert.equal(pageWithFaq.props.qaEnabled, false);
      assert.equal(pageWithFaq.props.initialFaq.length, 1);

      const viewerWithFaq = mountComponent(
        (shims, modCache) => loadStudioModule('@/components/published-viewer', shims, modCache).PublishedViewer,
        pageWithFaq.props
      );
      const readFaqBtn = viewerWithFaq.nodes.find((n) => n.type === 'button' && n.props?.title === 'Read answered questions');
      assert.ok(readFaqBtn, `shell=${v4Shell}: FAQ reader button must remain available when FAQ exists`);
      readFaqBtn.props.onClick();
      const viewerOpen = viewerWithFaq.render();
      const { PublishedQaPanel } = loadStudioModule('@/components/published-qa-panel', viewerWithFaq.shims, viewerWithFaq.modCache);
      const { CompanionQaHelper } = loadStudioModule('@/components/publish/companion-qa-helper', viewerWithFaq.shims, viewerWithFaq.modCache);
      assert.equal(
        viewerOpen.nodes.some((n) => n.type === CompanionQaHelper),
        false,
        `shell=${v4Shell}: CompanionQaHelper must NOT mount when qaEnabled=false even if opted in`
      );
      const panelNode = viewerOpen.nodes.find((n) => n.type === PublishedQaPanel);
      assert.ok(panelNode, `shell=${v4Shell}: PublishedQaPanel must mount read-only for FAQ`);
      assert.equal(panelNode.props.qaEnabled, false);

      const panelMounted = mountComponent(
        (shims, modCache) => loadStudioModule('@/components/published-qa-panel', shims, modCache).PublishedQaPanel,
        panelNode.props
      );
      assert.equal(panelMounted.nodes.some((n) => n.type === 'textarea' || n.type === 'input' || n.type === 'form'), false, `shell=${v4Shell}: PublishedQaPanel must have ZERO submission inputs when off`);
      assert.equal(panelMounted.nodes.some((n) => n.type === 'button' && textOf(n).trim() === 'Ask'), false, `shell=${v4Shell}: PublishedQaPanel must have ZERO Ask submit button when off`);
      assert.ok(panelMounted.text.includes('has turned off new questions on this deck.'));
      // Expand FAQ item and verify owner-published FAQ text is readable
      const faqToggle = panelMounted.nodes.find((n) => n.type === 'button' && textOf(n).includes('What is our payback period?'));
      assert.ok(faqToggle, 'FAQ item button must be present');
      faqToggle.props.onClick();
      const panelExpanded = panelMounted.render();
      assert.ok(JSON.stringify(panelExpanded.tree).includes('Owner-approved FAQ stays readable even when questions are off.'));

      // Direct CompanionQaHelper with groundedQaEnabled=false even with flagEnabledOverride=true & deckOptInOverride=true -> renders null!
      const companionOff = mountComponent(
        (shims, modCache) => loadStudioModule('@/components/publish/companion-qa-helper', shims, modCache).CompanionQaHelper,
        {
          slug: deck.slug,
          groundedQaEnabled: pageWithFaq.props.qaEnabled,
          open: true,
          onCiteSlide: () => {},
          flagEnabledOverride: true,
          deckOptInOverride: true,
        }
      );
      assert.equal(companionOff.tree, null, `shell=${v4Shell}: CompanionQaHelper must render null when groundedQaEnabled=false`);
    }

    // Old tabs posting directly to /ask while PUBLIC_QA_ENABLED is false or absent -> 503, ZERO question rows, ZERO billing, ZERO model calls!
    const qBefore = world.db.questions.size;
    const chargesBefore = world.db.walletCharges.length;
    const callsBefore = (await researcher.inspect()).model_calls;
    for (const flagVal of ['false', undefined]) {
      if (flagVal === undefined) delete process.env.PUBLIC_QA_ENABLED;
      else process.env.PUBLIC_QA_ENABLED = flagVal;
      const staleAsk = await world.routes.askRoute.POST(
        world.makeReq({ question: 'Old tab question while global Q&A is off?', requestId: randomUUID() }),
        { params: Promise.resolve({ slug: deck.slug }) }
      );
      assert.equal(staleAsk.status, 503, `old tab /ask must return 503 when PUBLIC_QA_ENABLED=${String(flagVal)}`);
    }
    assert.equal(world.db.questions.size, qBefore, '503 refusal must write ZERO DeckQuestion rows');
    assert.equal(world.db.walletCharges.length, chargesBefore, '503 refusal must record ZERO billing');
    assert.equal((await researcher.inspect()).model_calls, callsBefore, '503 refusal must make ZERO Researcher calls');
  } finally {
    globalThis.window = origWindow;
    globalThis.document = origDocument;
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

// ---------------------------------------------------------------------------
// CHIEF's 8 Studio UI/UX Fixes (CA2-2366 §B — each RED on 6a789e77, GREEN after fix)
// ---------------------------------------------------------------------------

// (B1) publish-qa-settings.tsx: clear rebuilding in finally after successful start
scenarioTest('B1. PublishQaSettings clears rebuilding in finally so toggling a file during build never leaves Rebuild button stuck on "Starting…"', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'needs_rebuild',
    qaCorpusVersion: null,
  });
  const doc1 = await researcher.docId(chatSessionId, 'job-b1');
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-b1', file_name: 'Alpha.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{ session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Alpha.pdf', chunk_index: 0, text: 'Alpha content.', page_number: 1, token_count: 4 }],
  });

  const panel = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  // Click Rebuild now -> POST /qa-corpus succeeds -> corpusStatus='building' (do NOT drainAfter yet!)
  const buildingSnap = await panel.clickRebuild();
  assert.equal(buildingSnap.record.qaCorpusStatus, 'building');

  // Toggle Alpha.pdf during build -> corpusStatus returns to 'needs_rebuild' and polling stops
  const afterToggle = await panel.clickSwitch('Alpha.pdf', true);
  assert.equal(afterToggle.record.qaCorpusStatus, 'needs_rebuild');

  const rebuildBtn = afterToggle.nodes.find((n) => n.type === 'button' && /Rebuild now|Starting…/.test(JSON.stringify(n)));
  assert.ok(rebuildBtn, 'Rebuild button must render in needs_rebuild banner');
  assert.ok(!JSON.stringify(rebuildBtn).includes('Starting…'), 'Rebuild button must NOT be stuck on "Starting…"');
  assert.ok(JSON.stringify(rebuildBtn).includes('Rebuild now'), 'Rebuild button must show "Rebuild now"');
  assert.equal(Boolean(rebuildBtn.props.disabled), false, 'Rebuild button must be clickable, not stuck disabled');
});

// (B2) lib/publish/serialize.ts + publish-qa-settings.tsx: return & store version on settings save
scenarioTest('B2. Saving any setting returns and stores deck version so the next file switch (including Off) never fails with "changed in another tab"', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
    version: 3,
  });
  const doc1 = await researcher.docId(chatSessionId, 'job-b2');
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-b2', file_name: 'Terms.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{ session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Terms.pdf', chunk_index: 0, text: 'Terms text.', page_number: 1, token_count: 4 }],
  });
  world.db.sources.set(`${deck.id}::${doc1.source_ref}`, {
    id: 'src-b2', publishedDeckId: deck.id, sourceRef: doc1.source_ref, sourceKind: 'document',
    sourceLabel: 'Terms.pdf', chunkCount: 1, allowedForQa: true, updatedAt: new Date(),
  });

  // 1. Direct PATCH /api/publish/[slug] reply must carry serialized deck.version
  const patchCheck = await world.routes.deckRoute.PATCH(
    world.makeReq({ allowPdf: false }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(patchCheck.status, 200);
  assert.equal(patchCheck.body.deck.version, 4, 'serializePublishedDeck must return updated version');

  // 2. Inside PublishQaSettings: save a setting (qaCiteWebSources -> version 5), then immediately turn Terms.pdf OFF!
  const panel = await world.renderQaSettingsPanel(patchCheck.body.deck);
  const afterSetting = await panel.clickSwitchById('publish-qa-cite-web', false);
  assert.equal(afterSetting.record.version, 5, 'PublishQaSettings must receive and store updated version');

  const afterTurnOff = await panel.clickSwitch('Terms.pdf', false);
  assert.equal(world.db.sources.get(`${deck.id}::${doc1.source_ref}`).allowedForQa, false, 'turning file Off immediately after saving a setting must succeed');
  assert.ok(!afterTurnOff.text.includes('changed') && !afterTurnOff.text.includes('Reloading'), `unexpected stale-version error: ${afterTurnOff.text}`);
  assert.equal(afterTurnOff.record.version, 6);

  // 3. Also verify parent-tab setting save (e.g. allowPptx in PublishDialog -> updated record.version prop) keeps next file switch working!
  const parentPatch = await world.routes.deckRoute.PATCH(
    world.makeReq({ allowPptx: false }),
    { params: Promise.resolve({ slug: deck.slug }) }
  );
  assert.equal(parentPatch.body.deck.version, 7);
  panel.setRecord(parentPatch.body.deck);
  const afterParentSave = await panel.clickSwitch('Terms.pdf', true);
  assert.equal(world.db.sources.get(`${deck.id}::${doc1.source_ref}`).allowedForQa, true);
  assert.equal(afterParentSave.record.version, 8);
  assert.ok(!afterParentSave.text.includes('changed') && !afterParentSave.text.includes('Reloading'));
});

// (B3) publish-qa-settings.tsx: clear stored list when build finishes while list is closed
scenarioTest('B3. When a rebuild completes while the source list is closed, reopening reloads fresh "On" state instead of stale "On after rebuild"', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'needs_rebuild',
    qaCorpusVersion: null,
  });
  const doc1 = await researcher.docId(chatSessionId, 'job-b3');
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: { [chatSessionId]: [{ job_id: 'job-b3', file_name: 'Policy.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' }] },
    text_chunks: [{ session_id: chatSessionId, document_id: doc1.document_id, document_filename: 'Policy.pdf', chunk_index: 0, text: 'Policy text.', page_number: 1, token_count: 4 }],
  });

  // Open list, turn Policy.pdf On -> "On after rebuild"
  const panel = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  const afterOn = await panel.clickSwitch('Policy.pdf', true);
  assert.equal(
    afterOn.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc1.source_ref)?.props['data-qa-source-state'],
    'On after rebuild'
  );

  // Close the list, start rebuild, finish background freeze, and poll completion while list is CLOSED!
  await panel.toggleSourcesAccordion();
  await panel.clickRebuild();
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');
  await panel.tickPoll();

  // Reopen the list -> MUST reload fresh "On" state, NOT stale "On after rebuild"!
  const reopened = await panel.toggleSourcesAccordion();
  const card = reopened.nodes.find((n) => n.props?.['data-qa-source-ref'] === doc1.source_ref);
  assert.ok(card, 'Policy.pdf card must render on reopen');
  assert.equal(card.props['data-qa-source-state'], 'On', 'reopened list must show fresh "On", not stale "On after rebuild"');
});

// (B4) publish-qa-settings.tsx: lock all other switches and Rebuild while saving; reload on lost network reply instead of reverting blindly
scenarioTest('B4. While one switch is saving, all other switches and Rebuild are locked; after a lost network reply, the list reloads server truth instead of reverting to Off', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, chatSessionId, deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'needs_rebuild',
    qaCorpusVersion: null,
  });
  const docA = await researcher.docId(chatSessionId, 'job-b4a');
  const docB = await researcher.docId(chatSessionId, 'job-b4b');
  await researcher.configure({
    bindings: { [chatSessionId]: { session_id: chatSessionId, user_id: ownerId, durable: true } },
    jobs: {
      [chatSessionId]: [
        { job_id: 'job-b4a', file_name: 'Alpha.pdf', status: 'ready', created_at: '2026-12-10T10:00:00Z' },
        { job_id: 'job-b4b', file_name: 'Beta.pdf', status: 'ready', created_at: '2026-12-11T10:00:00Z' },
      ],
    },
    text_chunks: [
      { session_id: chatSessionId, document_id: docA.document_id, document_filename: 'Alpha.pdf', chunk_index: 0, text: 'Alpha text.', page_number: 1, token_count: 4 },
      { session_id: chatSessionId, document_id: docB.document_id, document_filename: 'Beta.pdf', chunk_index: 0, text: 'Beta text.', page_number: 1, token_count: 4 },
    ],
  });
  // Seed a slide row so slide switch locking is also tested
  world.db.sources.set(`${deck.id}::slide_1`, {
    id: 'src-s1', publishedDeckId: deck.id, sourceRef: 'slide_1', sourceKind: 'deck',
    sourceLabel: 'Slide 1 — Quarterly Revenue', chunkCount: 1, allowedForQa: true, updatedAt: new Date(),
  });

  let releaseInFlight = null;
  let dropNextPatchReply = false;
  let getSourcesCount = 0;

  const panel = await world.renderQaSettingsPanel(world.db.decks.get(deck.id), {
    fetchWrapper: async (url, init, next) => {
      if (String(url).includes('/qa-sources') && (!init.method || init.method === 'GET')) {
        getSourcesCount += 1;
      }
      if (String(url).includes('/qa-sources') && init.method === 'PATCH') {
        if (releaseInFlight) {
          await new Promise((resolve) => {
            const prev = releaseInFlight;
            releaseInFlight = () => { prev(); resolve(); };
          });
        }
        const res = await next(url, init);
        if (dropNextPatchReply) {
          dropNextPatchReply = false;
          throw new Error('simulated lost network reply');
        }
        return res;
      }
      return next(url, init);
    },
  });

  // 4a. Start saving Alpha.pdf while holding PATCH in flight -> Beta.pdf, Slide 1, and Rebuild MUST all be disabled!
  let resumePatch = () => {};
  releaseInFlight = () => {};
  const saveHandle = panel.startSwitch('Alpha.pdf', true);
  const alphaSw = saveHandle.during.nodes.find((n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes('Alpha.pdf'));
  const betaSw = saveHandle.during.nodes.find((n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes('Beta.pdf'));
  const slideSw = saveHandle.during.nodes.find((n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes('Slide 1'));
  const rebuildBtn = saveHandle.during.nodes.find((n) => n.type === 'button' && JSON.stringify(n).includes('Rebuild now'));
  assert.equal(alphaSw?.props.disabled, true, 'active switch must be disabled while saving');
  assert.equal(betaSw?.props.disabled, true, 'sibling file switch must be disabled while another switch is saving');
  assert.equal(slideSw?.props.disabled, true, 'slide switch must be disabled while another switch is saving');
  assert.equal(rebuildBtn?.props.disabled, true, 'Rebuild button must be disabled while a switch is saving');

  resumePatch = releaseInFlight;
  releaseInFlight = null;
  resumePatch();
  await saveHandle.finish();

  // 4b. Lost network reply AFTER server commits Beta.pdf=true -> MUST reload server state and show Beta.pdf On after rebuild (never revert blindly to Off)!
  const getsBefore = getSourcesCount;
  dropNextPatchReply = true;
  const afterDrop = await panel.clickSwitch('Beta.pdf', true);
  assert.equal(world.db.sources.get(`${deck.id}::${docB.source_ref}`).allowedForQa, true, 'server committed Beta.pdf On');
  assert.ok(getSourcesCount > getsBefore, 'lost network reply must reload GET /qa-sources');
  const betaCard = afterDrop.nodes.find((n) => n.props?.['data-qa-source-ref'] === docB.source_ref);
  const betaSwAfter = afterDrop.nodes.find((n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes('Beta.pdf'));
  assert.equal(betaCard?.props['data-qa-source-state'], 'On after rebuild', 'UI must show server On state, never revert blindly to Off');
  assert.equal(betaSwAfter?.props.checked, true, 'Beta.pdf switch must stay checked=true after reload');
});

// (B5) presenter-question.tsx: ignore second Enter while sending and lock textarea
scenarioTest('B5. PresenterQuestion ignores rapid double-Enter while sending and disables input so it never shows "Already submitted"', async (researcher) => {
  const states = [];
  const refs = [];
  let cIdx = 0;
  let rIdx = 0;
  const reactShim = {
    useState: (init) => {
      const i = cIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
    },
    useRef: (init) => {
      const i = rIdx++;
      if (!(i in refs)) refs[i] = { current: init };
      return refs[i];
    },
    useCallback: (fn) => fn,
    useEffect: () => {},
  };
  const jsxLocal = (type, props) => ({ type, props: props || {} });
  const uiProxy = new Proxy({}, { get: (_t, prop) => (p) => jsxLocal(String(prop), p) });
  const flatten = (n) => Array.isArray(n) ? n.flatMap(flatten) : (n && typeof n === 'object' ? [n, ...flatten(n.props?.children)] : []);
  const textOf = (n) => typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join(' ') : n && typeof n === 'object' ? textOf(n.props?.children) : '';

  const origFetch = globalThis.fetch;
  let askCalls = 0;
  let resolveFirstAsk = null;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).endsWith('/ask')) {
      askCalls += 1;
      if (askCalls === 1) {
        return await new Promise((resolve) => {
          resolveFirstAsk = () => resolve({
            ok: true,
            status: 200,
            json: async () => ({ status: 'answered', answer: 'Nine months.', citations: [], followUp: { questionId: 'q-1', token: 'tok-1' } }),
          });
        });
      }
      return { ok: false, status: 409, json: async () => ({ error: 'Already submitted' }) };
    }
    return origFetch(url, init);
  };

  try {
    const { PresenterQuestion } = loadStudioModule(
      '@/components/presenter-question',
      {
        react: reactShim,
        'react/jsx-runtime': { jsx: jsxLocal, jsxs: jsxLocal, Fragment: 'Fragment' },
        'lucide-react': uiProxy,
        '@/components/published-qa-panel': { AnswerBody: (p) => jsxLocal('AnswerBody', p) },
        '@/lib/publish/qa-threads': { rememberThread: () => {} },
        '@/lib/studio-p2-publish': { STUDIO_P2_PUBLISH_ENABLED: false },
      },
      new Map()
    );
    const props = {
      slug: 'nw-q3-deck',
      open: true,
      onClose: () => {},
      onQueueForPresenter: () => {},
      onCiteSlide: () => {},
      canSpeak: false,
      speakingAnswerId: null,
      spokenAnswerIds: [],
    };
    const renderOnce = () => { cIdx = 0; rIdx = 0; return flatten(PresenterQuestion(props)); };

    let nodes = renderOnce();
    nodes.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'What is our payback period?' } });
    nodes = renderOnce();
    const taBefore = nodes.find((n) => n.type === 'textarea');
    // Rapid double-Enter before re-render!
    taBefore.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });
    taBefore.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });

    // Re-render while sending -> textarea MUST be disabled AND Enter must still be ignored!
    nodes = renderOnce();
    const taSending = nodes.find((n) => n.type === 'textarea');
    assert.equal(taSending.props.disabled, true, 'PresenterQuestion textarea must be disabled while sending');
    taSending.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} });

    assert.equal(askCalls, 1, 'rapid double-Enter must send at most ONE /ask request');
    resolveFirstAsk();
    await new Promise((r) => setTimeout(r, 15));
    nodes = renderOnce();
    assert.ok(!textOf(nodes).includes('Already submitted'), 'must never display "Already submitted" on rapid double-Enter');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// (B6) publish-qa-settings.tsx: "No supporting files uploaded for this deck." ONLY when list was read successfully
scenarioTest('B6. PublishQaSettings shows "No supporting files uploaded for this deck." only when inventory was read successfully', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  // 1. Inventory outage with 0 saved decisions -> amber warning shown, "No supporting files..." MUST NOT appear!
  await researcher.configure({ fail_inventory: true });
  const panelOutage = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  assert.ok(panelOutage.text.includes('Supporting files could not be verified right now.'));
  assert.equal(
    panelOutage.text.includes('No supporting files uploaded for this deck.'),
    false,
    'must NOT claim "No supporting files uploaded" when inventory failed'
  );

  // 2. Route HTTP 500 error (unloaded) -> "No supporting files..." MUST NOT appear!
  const panelRouteFail = await world.renderQaSettingsPanel(world.db.decks.get(deck.id), {
    fetchWrapper: async (url, init, next) => {
      if (String(url).includes('/qa-sources')) {
        return { ok: false, status: 500, json: async () => ({ error: 'Server error' }) };
      }
      return next(url, init);
    },
  });
  assert.equal(
    panelRouteFail.text.includes('No supporting files uploaded for this deck.'),
    false,
    'must NOT claim "No supporting files uploaded" when qa-sources request failed'
  );

  // 3. Positive control: inventory succeeds with 0 files -> DOES show "No supporting files uploaded for this deck."
  await researcher.configure({ fail_inventory: false });
  const panelEmpty = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  assert.equal(
    panelEmpty.text.includes('No supporting files uploaded for this deck.'),
    true,
    'must show empty message when inventory actually succeeded with zero files'
  );
});

// (B7) publish-qa-settings.tsx: remove "or republish" from empty slides copy
scenarioTest('B7. PublishQaSettings empty slide controls copy omits "or republish"', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world, {
    qaCorpusStatus: 'needs_rebuild',
    qaCorpusVersion: null,
  });

  const panel = await world.renderQaSettingsPanel(world.db.decks.get(deck.id));
  assert.equal(panel.text.includes('or republish'), false, 'must NOT say "or republish"');
  assert.ok(panel.text.includes('Rebuild the deck to list individual slide controls.'), 'must say "Rebuild the deck to list individual slide controls."');
});

// (B8) components/publish/companion-qa-helper.tsx: generate & reuse client requestId UUID
scenarioTest('B8. CompanionQaHelper generates and reuses a client requestId UUID so real /ask answers instead of returning "reload this page"', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { deck } = await seedStandardDeck(researcher, world);

  await world.routes.qaCorpusRoute.POST(world.makeReq({}), { params: Promise.resolve({ slug: deck.slug }) });
  await world.drainAfter();
  assert.equal(world.db.decks.get(deck.id).qaCorpusStatus, 'consent_ready');
  world.db.authSession = null;

  const states = [];
  const refs = [];
  const memos = [];
  let cIdx = 0;
  let rIdx = 0;
  let mIdx = 0;
  const reactShim = {
    default: {},
    useState: (init) => {
      const i = cIdx++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v; }];
    },
    useRef: (init) => {
      const i = rIdx++;
      if (!(i in refs)) refs[i] = { current: init };
      return refs[i];
    },
    useMemo: (fn) => {
      const i = mIdx++;
      memos[i] = fn();
      return memos[i];
    },
    useCallback: (fn) => fn,
    useEffect: () => {},
  };
  const jsxLocal = (type, props) => ({ type, props: props || {} });
  const uiProxy = new Proxy({}, { get: (_t, prop) => (p) => jsxLocal(String(prop), p) });
  const flatten = (n) => Array.isArray(n) ? n.flatMap(flatten) : (n && typeof n === 'object' ? [n, ...flatten(n.props?.children)] : []);
  const textOf = (n) => typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(textOf).join(' ') : n && typeof n === 'object' ? textOf(n.props?.children) : '';

  const origFetch = globalThis.fetch;
  const sentBodies = [];
  let mode = 'real';
  let lastAskPromise = Promise.resolve();
  globalThis.fetch = (url, init = {}) => {
    if (String(url).endsWith('/ask')) {
      const p = (async () => {
        const body = JSON.parse(init.body);
        sentBodies.push(body);
        if (mode === 'timeout') {
          throw new Error('simulated timeout');
        }
        const res = await world.routes.askRoute.POST(
          world.makeReq(body),
          { params: Promise.resolve({ slug: deck.slug }) }
        );
        return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body };
      })();
      lastAskPromise = p.then(() => {}, () => {});
      return p;
    }
    return origFetch(url, init);
  };
  const submitForm = async (formNode) => {
    formNode.props.onSubmit({ preventDefault: () => {} });
    await lastAskPromise;
    await new Promise((r) => setTimeout(r, 15));
  };

  try {
    const { CompanionQaHelper } = loadStudioModule(
      '@/components/publish/companion-qa-helper',
      {
        react: reactShim,
        'react/jsx-runtime': { jsx: jsxLocal, jsxs: jsxLocal, Fragment: 'Fragment' },
        'lucide-react': uiProxy,
      },
      new Map()
    );
    const props = {
      slug: deck.slug,
      groundedQaEnabled: true,
      open: true,
      onCiteSlide: () => {},
      flagEnabledOverride: true,
      deckOptInOverride: true,
    };
    const renderOnce = () => { cIdx = 0; rIdx = 0; mIdx = 0; return flatten(CompanionQaHelper(props)); };

    // 1. Live submission against REAL /ask -> must include valid UUID requestId and receive 200 grounded answer (NOT 400 "reload this page")!
    let nodes = renderOnce();
    nodes.find((n) => n.type === 'input').props.onChange({ target: { value: 'What did annual recurring revenue reach?' } });
    nodes = renderOnce();
    await submitForm(nodes.find((n) => n.type === 'form'));
    nodes = renderOnce();
    assert.equal(sentBodies.length, 1);
    assert.match(String(sentBodies[0].requestId || ''), /^[0-9a-f-]{36}$/i, 'CompanionQaHelper must send a UUID requestId');
    assert.ok(textOf(nodes).includes('$4.2M'), `CompanionQaHelper must render grounded answer from real /ask, got: ${textOf(nodes)}`);

    // 2. Retry reuse: timeout -> retry -> must reuse EXACT same requestId; editing text mints a NEW requestId!
    mode = 'timeout';
    nodes.find((n) => n.type === 'input').props.onChange({ target: { value: 'What was net dollar retention?' } });
    nodes = renderOnce();
    await submitForm(nodes.find((n) => n.type === 'form'));
    nodes = renderOnce();

    mode = 'real';
    await submitForm(nodes.find((n) => n.type === 'form'));
    nodes = renderOnce();
    assert.equal(sentBodies.length, 3);
    assert.match(String(sentBodies[1].requestId || ''), /^[0-9a-f-]{36}$/i);
    assert.equal(sentBodies[2].requestId, sentBodies[1].requestId, 'CompanionQaHelper retry must reuse exact requestId');
    assert.notEqual(sentBodies[1].requestId, sentBodies[0].requestId, 'new question after success must mint fresh requestId');

    // Editing question text before retry clears pending requestId and mints a fresh UUID
    mode = 'timeout';
    nodes.find((n) => n.type === 'input').props.onChange({ target: { value: 'Draft question one?' } });
    nodes = renderOnce();
    await submitForm(nodes.find((n) => n.type === 'form'));
    nodes = renderOnce();
    nodes.find((n) => n.type === 'input').props.onChange({ target: { value: 'Edited question two?' } });
    nodes = renderOnce();
    await submitForm(nodes.find((n) => n.type === 'form'));
    assert.notEqual(sentBodies[4].requestId, sentBodies[3].requestId, 'editing question must mint a fresh requestId');
  } finally {
    globalThis.fetch = origFetch;
  }
});

// (B9) Piece 002 + 004 join (CA2-2378 §A): unapproved owner is refused 403 on POST /api/publish and GET/POST /api/publish/[slug]/qa-corpus
scenarioTest('B9. Piece 002 approval guard refuses unapproved owner with 403 on publish and qa-corpus routes', async (researcher) => {
  const world = createStudioWorld(researcher);
  const { ownerId, ownerEmail, chatSessionId, deck } = await seedStandardDeck(researcher, world);
  world.db.users.set(ownerId, { id: ownerId, email: ownerEmail, name: 'Priya', tier: 'pro', approved: false });
  world.db.session = { user: { id: ownerId, email: ownerEmail } };

  const pubRes = await world.routes.publishRoute.POST(
    world.makeReq({ sessionId: chatSessionId, visibility: 'public' }),
  );
  assert.equal(pubRes.status, 403, 'unapproved user must be refused 403 on POST /api/publish');

  const corpusGet = await world.routes.qaCorpusRoute.GET(
    world.makeReq(),
    { params: Promise.resolve({ slug: deck.slug }) },
  );
  assert.equal(corpusGet.status, 403, 'unapproved user must be refused 403 on GET /api/publish/[slug]/qa-corpus');

  const corpusPost = await world.routes.qaCorpusRoute.POST(
    world.makeReq({ qaAutoAnswer: true }),
    { params: Promise.resolve({ slug: deck.slug }) },
  );
  assert.equal(corpusPost.status, 403, 'unapproved user must be refused 403 on POST /api/publish/[slug]/qa-corpus');
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------
const researcher = await startResearcherFixture();
let failed = 0;
try {
  for (const [name, fn] of scenarios) {
    try {
      await fn(researcher);
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`  ✗ ${name}\n    ${err.stack || err.message}`);
    }
  }
} finally {
  await researcher.stop();
}

console.log(`\nOffline acceptance (${scenarios.length} end-to-end tests): ${scenarios.length - failed}/${scenarios.length} passed`);
process.exit(failed ? 1 : 0);
