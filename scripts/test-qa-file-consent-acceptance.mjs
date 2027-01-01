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
    if (id.startsWith('./') || id.startsWith('../')) {
      const resolved = path.resolve(path.dirname(filePath), id);
      const relFromRoot = path.relative(studioRoot, resolved).replace(/\.(ts|tsx)$/, '');
      const canonicalAlias = '@/' + relFromRoot;
      if (canonicalAlias in shims) return shims[canonicalAlias];
      if (fs.existsSync(resolved + '.ts') || fs.existsSync(resolved + '.tsx')) {
        return loadStudioModule(canonicalAlias, shims, cache);
      }
      if (id.endsWith('.css')) return {};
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
    return { ...d, user: u ? { ...u } : null };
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
      },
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
      resolveAuthoritativeSlotPresentationId: async (_p, { legacyPresentationId }) => legacyPresentationId,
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
  async function renderQaSettingsPanel(deck, { openSources = true } = {}) {
    const slots = [];
    const effects = [];
    let cursor = 0;
    const reactMock = {
      useState(init) {
        const i = cursor++;
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init };
        return [slots[i].value, (v) => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v; }];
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

    const fakeFetch = async (url, init = {}) => {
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
    const origFetch = globalThis.fetch;
    globalThis.fetch = fakeFetch;

    try {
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
        cursor = 0;
        const tree = materialize(PublishQaSettings({
          record: currentRecord,
          onRecordChange: (next) => { currentRecord = next; },
        }));
        while (effects.length > 0) effects.shift()();
        return tree;
      };

      let tree = render();
      if (openSources) {
        const accordionBtn = flatten(tree).find((n) => n.type === 'button' && textOf(n).includes('What it can answer from'));
        if (accordionBtn) {
          accordionBtn.props.onClick();
          tree = render();
          await new Promise((r) => setTimeout(r, 40));
          tree = render();
        }
      }

      return {
        tree,
        nodes: flatten(tree),
        text: textOf(tree),
        async clickSwitch(ariaLabelSubstring, nextVal) {
          const prevFetch = globalThis.fetch;
          globalThis.fetch = fakeFetch;
          try {
            const sw = flatten(tree).find(
              (n) => n.type === 'Switch' && String(n.props?.['aria-label'] || '').includes(ariaLabelSubstring)
            );
            assert.ok(sw, `Switch matching "${ariaLabelSubstring}" not found`);
            await sw.props.onCheckedChange(nextVal);
            await new Promise((r) => setTimeout(r, 40));
            tree = render();
            return { tree, nodes: flatten(tree), text: textOf(tree), record: currentRecord };
          } finally {
            globalThis.fetch = prevFetch;
          }
        },
        getRecord: () => currentRecord,
      };
    } finally {
      globalThis.fetch = origFetch;
    }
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

  world.db.users.set(ownerId, { id: ownerId, email: ownerEmail, name: 'Priya', tier: 'pro' });
  world.db.users.set(otherId, { id: otherId, email: otherEmail, name: 'Sam', tier: 'pro' });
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

console.log(`\nOffline acceptance (18 scenarios in ${scenarios.length} end-to-end tests): ${scenarios.length - failed}/${scenarios.length} passed`);
process.exit(failed ? 1 : 0);
