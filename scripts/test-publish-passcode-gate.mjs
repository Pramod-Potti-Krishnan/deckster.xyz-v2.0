/**
 * Component and route-to-gate proof for Piece 005 repair (Show the retry time).
 *
 * Mounts the REAL PublishPasscodeGate component in BOTH shells
 * (NEXT_PUBLIC_STUDIO_V4_SHELL='true' and 'false'/unset), via BOTH server page
 * callers (app/p/[slug]/page.tsx and app/p/[slug]/q/[token]/page.tsx), and
 * wired end-to-end to the REAL POST /api/publish/[slug]/unlock handler.
 *
 * Deterministic offline fixtures only — zero network, zero database, zero real names.
 *
 * Run: node scripts/test-publish-passcode-gate.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';

const root = path.resolve(new URL('..', import.meta.url).pathname);

const nodes = (tree) =>
  Array.isArray(tree)
    ? tree.flatMap(nodes)
    : !tree || typeof tree !== 'object'
      ? []
      : [tree, ...nodes(tree.props?.children)];

const textOf = (tree) =>
  Array.isArray(tree)
    ? tree.map(textOf).join(' ')
    : typeof tree === 'string' || typeof tree === 'number'
      ? String(tree)
      : tree && typeof tree === 'object'
        ? textOf(tree.props?.children)
        : '';

function createGateHarness({
  shell = 'true',
  fetcher = async () => ({ ok: true, status: 200, headers: new Headers() }),
  deck = null,
  cookie = undefined,
} = {}) {
  let active = null;
  let refreshes = 0;
  const fetchCalls = [];

  const react = {
    ...React,
    useState: (initial) => active.useState(initial),
    useRef: (initial) => active.useRef(initial),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useLayoutEffect: (fn, deps) => active.effect(fn, deps),
    useMemo: (fn, deps) => active.memo(fn, deps),
    useCallback: (fn, deps) => active.memo(() => fn, deps),
  };

  const env = { NEXTAUTH_SECRET: 'synthetic-passcode-gate-secret' };
  if (shell !== null) {
    env.NEXT_PUBLIC_STUDIO_V4_SHELL = shell;
  }

  const stubs = {
    react,
    'react/jsx-runtime': jsx,
    'node:crypto': crypto,
    'node:net': net,
    'lucide-react': new Proxy({}, { get: (_, name) => `icon-${String(name)}` }),
    'next/navigation': {
      useRouter: () => ({
        refresh() {
          refreshes += 1;
        },
      }),
      notFound: () => {
        throw new Error('SYNTHETIC_NOT_FOUND');
      },
    },
    'next/headers': {
      cookies: async () => ({
        get: () => (cookie ? { value: cookie } : undefined),
      }),
    },
    '@/components/ui/button': { Button: 'Button' },
    '@/components/ui/input': { Input: 'Input' },
    '@/components/published-viewer': { PublishedViewer: 'PublishedViewer' },
    '@/components/published-question-view': { PublishedQuestionView: 'PublishedQuestionView' },
    '@/lib/prisma': {
      prisma: {
        publishedDeck: {
          findUnique: async () => deck,
          update: async () => ({}),
        },
        deckFaqItem: { findMany: async () => [] },
        deckQuestion: { findUnique: async () => null, update: async () => ({}) },
      },
    },
  };

  const context = vm.createContext({
    console,
    URL,
    Date,
    Headers,
    Promise,
    Number,
    String,
    Math,
    JSON,
    Error,
    RegExp,
    Buffer,
    process: { env },
    fetch: async (url, options) => {
      fetchCalls.push({ url, options });
      return fetcher(url, options);
    },
    setTimeout: (fn) => {
      fn();
      return 0;
    },
    clearTimeout: () => {},
  });

  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const mod = { exports: {} };
    modules.set(file, mod);
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText;
    const localRequire = (name) => {
      if (name in stubs) return stubs[name];
      if (name.endsWith('.css')) return {};
      assert.ok(name.startsWith('@/'), `Unexpected dependency ${name} in ${file}`);
      const base = name.slice(2);
      const ref = fs.existsSync(path.join(root, `${base}.ts`)) ? `${base}.ts` : `${base}.tsx`;
      return load(ref);
    };
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`, context, { filename: file })(
      mod,
      mod.exports,
      localRequire
    );
    return mod.exports;
  }

  function mount(component, initialProps) {
    let cursor = 0;
    const slots = [];
    const pending = [];
    let dirty = false;
    let props = initialProps;
    let tree;
    let unmounted = false;

    const same = (a, b) => a?.length === b?.length && a?.every((v, n) => Object.is(v, b[n]));
    const scope = {
      useState(initial) {
        const i = cursor++;
        if (!slots[i]) slots[i] = { value: typeof initial === 'function' ? initial() : initial };
        return [
          slots[i].value,
          (update) => {
            if (unmounted) return;
            const value = typeof update === 'function' ? update(slots[i].value) : update;
            if (!Object.is(value, slots[i].value)) {
              slots[i].value = value;
              dirty = true;
            }
          },
        ];
      },
      useRef(initial) {
        const i = cursor++;
        return (slots[i] ??= { current: initial });
      },
      memo(fn, deps) {
        const i = cursor++;
        if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: fn(), deps };
        return slots[i].value;
      },
      effect(fn, deps) {
        const i = cursor++;
        const old = slots[i];
        if (!old || !same(old.deps, deps)) {
          const slot = { deps, cleanup: old?.cleanup };
          slots[i] = slot;
          pending.push(() => {
            slot.cleanup?.();
            slot.cleanup = fn();
          });
        }
      },
    };

    function render(next = props) {
      assert.ok(!unmounted, 'cannot render after unmount');
      props = next;
      let loops = 0;
      do {
        dirty = false;
        cursor = 0;
        active = scope;
        tree = component(props);
        while (pending.length) pending.shift()();
        active = null;
        assert.ok(++loops < 25, 'render/effect loop');
      } while (dirty || pending.length);
      return tree;
    }

    render();
    return {
      render,
      async settle() {
        for (let i = 0; i < 6; i += 1) {
          await new Promise((done) => setImmediate(done));
          if (dirty && !unmounted) render();
        }
      },
      unmount() {
        unmounted = true;
        for (const s of slots) s?.cleanup?.();
      },
      get tree() {
        return tree;
      },
      get text() {
        return textOf(tree);
      },
      find(fn) {
        return nodes(tree).find(fn);
      },
      findAll(fn) {
        return nodes(tree).filter(fn);
      },
    };
  }

  return {
    load,
    mount,
    fetchCalls,
    get refreshes() {
      return refreshes;
    },
  };
}

async function submitPasscode(view, passcode) {
  const input = view.find((n) => n.type === 'Input');
  assert.ok(input, 'Passcode Input missing');
  input.props.onChange({ target: { value: passcode } });
  view.render();

  const form = view.find((n) => n.type === 'form');
  assert.ok(form, 'Passcode form missing');
  let prevented = false;
  const submitPromise = form.props.onSubmit({
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true, 'form submit must preventDefault');
  view.render();
  await submitPromise;
  await view.settle();
}

function findErrorParagraph(view) {
  return view.find(
    (n) =>
      n.type === 'p' &&
      typeof n.props?.className === 'string' &&
      n.props.className.includes('text-red-600')
  );
}

function assertShellMarkers(view, expectedStudio) {
  assert.equal(view.tree.props['data-studio-v4-shell'], expectedStudio);
  assert.equal(view.tree.props['data-studio-published-passcode'], expectedStudio);
  const card = view.find(
    (n) => typeof n.props?.className === 'string' && n.props.className.includes('studio-published-lock-card')
  );
  assert.ok(card, 'studio-published-lock-card missing');
  const icon = view.find(
    (n) => typeof n.props?.className === 'string' && n.props.className.includes('studio-published-lock-icon')
  );
  assert.ok(icon, 'studio-published-lock-icon missing');
  const desc = view.find(
    (n) => typeof n.props?.className === 'string' && n.props.className.includes('studio-published-lock-description')
  );
  assert.ok(desc, 'studio-published-lock-description missing');
  const form = view.find((n) => n.type === 'form');
  assert.equal(form.props['aria-busy'], expectedStudio ? false : undefined);
}

function loadUnlockHandler({ validPasscode, events, getCountShouldFail }) {
  const makeResponse = (body, init = {}) => {
    const cookieJar = [];
    return {
      status: init.status ?? 200,
      ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
      headers: new Headers(init.headers ?? {}),
      body,
      json: async () => body,
      cookies: {
        set(name, value, options) {
          cookieJar.push({ name, value, options });
        },
        getAll() {
          return cookieJar;
        },
      },
    };
  };

  const loadTs = (relPath, stubs = {}) => {
    const source = fs.readFileSync(path.join(root, relPath), 'utf8');
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const mod = { exports: {} };
    vm.runInNewContext(compiled, {
      module: mod,
      exports: mod.exports,
      require: (name) => {
        if (name in stubs) return stubs[name];
        if (name === 'node:crypto') return crypto;
        if (name === 'node:net') return net;
        throw new Error(`Unexpected require ${name} in ${relPath}`);
      },
      process: { env: { NEXTAUTH_SECRET: 'synthetic-unlock-secret' } },
      Buffer,
      Headers,
      Date,
      Math,
      Number,
      String,
      JSON,
      Promise,
      setTimeout: (fn) => {
        fn();
        return 0;
      },
      console: { ...console, error: () => {} },
    });
    return mod.exports;
  };

  const passcodeMod = loadTs('lib/publish/passcode.ts');
  const qaLimitsMod = loadTs('lib/publish/qa-limits.ts');
  const hardeningCore = loadTs('lib/api-hardening-core.ts');

  const storedHash = passcodeMod.hashPasscode(validPasscode);
  const unlockRoute = loadTs('app/api/publish/[slug]/unlock/route.ts', {
    'next/server': { NextResponse: { json: makeResponse } },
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
    '@/lib/publish/passcode': passcodeMod,
    '@/lib/publish/qa-limits': qaLimitsMod,
    '@/lib/api-hardening': {
      ...hardeningCore,
      countRateEvents: async ({ bucket, scope, subject, since }) => {
        if (getCountShouldFail()) throw new Error('synthetic rate store unavailable');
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
  });

  return { unlockRoute, passcodeMod };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

for (const [shellLabel, shellEnv, expectedStudio] of [
  ['Studio V4 shell (NEXT_PUBLIC_STUDIO_V4_SHELL=true)', 'true', true],
  ['Classic shell (NEXT_PUBLIC_STUDIO_V4_SHELL=false)', 'false', false],
  ['Classic shell (NEXT_PUBLIC_STUDIO_V4_SHELL unset)', null, false],
]) {
  test(`${shellLabel}: handles 429 valid Retry-After (multi-minute & singular 1-minute), invalid/absent 429, 503, 401, and 200 refresh`, async () => {
    const queue = [];
    const h = createGateHarness({
      shell: shellEnv,
      fetcher: async () => {
        const next = queue.shift();
        if (typeof next === 'function') return next();
        return next;
      },
    });
    const { PublishPasscodeGate } = h.load('components/publish-passcode-gate.tsx');
    const view = h.mount(PublishPasscodeGate, {
      slug: 'northwind-q3',
      title: 'Northwind Q3 Review',
    });

    assertShellMarkers(view, expectedStudio);
    assert.equal(findErrorParagraph(view), undefined, 'no error before first submit');

    // 1. 429 with valid multi-minute and singular 1-minute Retry-After headers
    const valid429Cases = [
      [{ 'Retry-After': '900' }, 'Too many attempts. Try again in 15 minutes.'],
      [{ 'Retry-After': '61' }, 'Too many attempts. Try again in 2 minutes.'],
      [{ 'Retry-After': '120' }, 'Too many attempts. Try again in 2 minutes.'],
      [{ 'Retry-After': '121' }, 'Too many attempts. Try again in 3 minutes.'],
      [{ 'retry-after': '900' }, 'Too many attempts. Try again in 15 minutes.'],
      [{ 'Retry-After': ' 900 ' }, 'Too many attempts. Try again in 15 minutes.'],
      [{ 'Retry-After': '1' }, 'Too many attempts. Try again in 1 minute.'],
      [{ 'Retry-After': '30' }, 'Too many attempts. Try again in 1 minute.'],
      [{ 'Retry-After': '60' }, 'Too many attempts. Try again in 1 minute.'],
    ];

    for (const [hdrs, expectedMsg] of valid429Cases) {
      queue.push({ ok: false, status: 429, headers: new Headers(hdrs) });
      await submitPasscode(view, 'secret-pass');
      const errNode = findErrorParagraph(view);
      assert.ok(errNode, `missing error paragraph for 429 headers ${JSON.stringify(hdrs)}`);
      assert.equal(textOf(errNode), expectedMsg);
      assert.equal(errNode.props.role, expectedStudio ? 'alert' : undefined);
      assert.equal(h.refreshes, 0, '429 must never call router.refresh');
    }

    // 2. 429 with absent or invalid Retry-After values -> generic rate-limit fallback
    const invalid429Responses = [
      { label: 'absent header', headers: new Headers() },
      { label: 'missing headers object', headers: undefined },
      { label: 'empty string', headers: new Headers({ 'Retry-After': '' }) },
      { label: 'spaces only', headers: new Headers({ 'Retry-After': '   ' }) },
      { label: 'raw whitespace-only stub', headers: { get: () => '   \t  ' } },
      { label: 'zero', headers: new Headers({ 'Retry-After': '0' }) },
      { label: 'double zero', headers: new Headers({ 'Retry-After': '00' }) },
      { label: 'negative integer', headers: new Headers({ 'Retry-After': '-5' }) },
      { label: 'plus sign', headers: new Headers({ 'Retry-After': '+60' }) },
      { label: 'decimal', headers: new Headers({ 'Retry-After': '12.5' }) },
      { label: 'decimal .0', headers: new Headers({ 'Retry-After': '60.0' }) },
      { label: 'scientific notation', headers: new Headers({ 'Retry-After': '1e3' }) },
      { label: 'non-numeric', headers: new Headers({ 'Retry-After': 'abc' }) },
      { label: 'trailing unit', headers: new Headers({ 'Retry-After': '60s' }) },
      { label: 'internal whitespace', headers: new Headers({ 'Retry-After': '60 120' }) },
      { label: 'comma-separated values', headers: new Headers({ 'Retry-After': '900, 120' }) },
      { label: 'HTTP-date', headers: new Headers({ 'Retry-After': 'Wed, 21 Oct 2015 07:28:00 GMT' }) },
      { label: 'unsafe integer', headers: new Headers({ 'Retry-After': '9007199254740992' }) },
      { label: 'Infinity overflow', headers: new Headers({ 'Retry-After': '9'.repeat(400) }) },
      { label: 'non-breaking space stub', headers: { get: () => '\u00A060' } },
      { label: 'newline stub', headers: { get: () => '60\n' } },
    ];

    for (const { label, headers } of invalid429Responses) {
      queue.push({ ok: false, status: 429, headers });
      await submitPasscode(view, 'secret-pass');
      const errNode = findErrorParagraph(view);
      assert.ok(errNode, `missing error paragraph for invalid 429 (${label})`);
      assert.equal(
        textOf(errNode),
        'Too many attempts. Try again later.',
        `wrong message for invalid 429 (${label})`
      );
      assert.equal(errNode.props.role, expectedStudio ? 'alert' : undefined);
      assert.equal(h.refreshes, 0);
    }

    // 3. 503 service unavailable
    queue.push({ ok: false, status: 503, headers: new Headers() });
    await submitPasscode(view, 'secret-pass');
    let errNode = findErrorParagraph(view);
    assert.ok(errNode, 'missing error paragraph for 503');
    assert.equal(textOf(errNode), 'Passcode checks are temporarily unavailable. Try again later.');
    assert.equal(errNode.props.role, expectedStudio ? 'alert' : undefined);
    assert.equal(h.refreshes, 0);

    // 4. 401 wrong passcode (unchanged)
    queue.push({ ok: false, status: 401, headers: new Headers() });
    await submitPasscode(view, 'wrong-pass');
    errNode = findErrorParagraph(view);
    assert.ok(errNode, 'missing error paragraph for 401');
    assert.equal(textOf(errNode), 'Incorrect passcode. Please try again.');
    assert.equal(errNode.props.role, expectedStudio ? 'alert' : undefined);
    assert.equal(h.refreshes, 0);

    // 5. Other non-OK (500) and network failure keep existing generic message
    queue.push({ ok: false, status: 500, headers: new Headers() });
    await submitPasscode(view, 'secret-pass');
    assert.equal(textOf(findErrorParagraph(view)), 'Something went wrong. Please try again.');
    assert.equal(h.refreshes, 0);

    queue.push(async () => {
      throw new Error('synthetic network failure');
    });
    await submitPasscode(view, 'secret-pass');
    assert.equal(textOf(findErrorParagraph(view)), 'Something went wrong. Please try again.');
    assert.equal(h.refreshes, 0);

    // 6. 200 success clears error and triggers router.refresh() once
    queue.push({ ok: true, status: 200, headers: new Headers() });
    await submitPasscode(view, 'valid-passcode-123');
    assert.equal(findErrorParagraph(view), undefined, 'error must clear on 200 unlock');
    assert.equal(h.refreshes, 1, '200 unlock must call router.refresh() once');
    const lastCall = h.fetchCalls.at(-1);
    assert.equal(lastCall.url, '/api/publish/northwind-q3/unlock');
    assert.equal(lastCall.options.method, 'POST');
    assert.equal(lastCall.options.headers['Content-Type'], 'application/json');
    assert.equal(lastCall.options.body, JSON.stringify({ passcode: 'valid-passcode-123' }));

    view.unmount();
  });
}

test('both server page callers (/p/[slug] viewer and /p/[slug]/q/[token] thread) mount the real gate in both shells for all four outcomes', async () => {
  const restrictedDeck = {
    id: 'deck-northwind',
    slug: 'northwind-q3',
    title: 'Northwind Q3 Review',
    revokedAt: null,
    visibility: 'restricted',
    passcodeHash: 'synthetic-hash',
    snapshotPresentationId: 'snap-1',
    slideCount: 3,
    allowPdf: true,
    allowPptx: true,
    qaEnabled: true,
    qaCiteWebSources: false,
    user: { name: 'Synthetic Owner' },
  };

  for (const [shellEnv, expectedStudio] of [
    ['true', true],
    ['false', false],
  ]) {
    for (const caller of ['viewer', 'thread']) {
      const queue = [
        { ok: false, status: 401, headers: new Headers() },
        { ok: false, status: 429, headers: new Headers({ 'Retry-After': '900' }) },
        { ok: false, status: 429, headers: new Headers({ 'Retry-After': '45' }) },
        { ok: false, status: 429, headers: new Headers({ 'Retry-After': 'invalid' }) },
        { ok: false, status: 503, headers: new Headers() },
        { ok: true, status: 200, headers: new Headers() },
      ];

      const h = createGateHarness({
        shell: shellEnv,
        deck: restrictedDeck,
        cookie: undefined,
        fetcher: async () => queue.shift(),
      });

      const pageElement =
        caller === 'viewer'
          ? await h.load('app/p/[slug]/page.tsx').default({
              params: Promise.resolve({ slug: 'northwind-q3' }),
            })
          : await h.load('app/p/[slug]/q/[token]/page.tsx').default({
              params: Promise.resolve({ slug: 'northwind-q3', token: 'tok-synthetic-1' }),
            });

      const { PublishPasscodeGate } = h.load('components/publish-passcode-gate.tsx');
      assert.equal(pageElement.type, PublishPasscodeGate, `${caller} must render PublishPasscodeGate`);
      assert.deepEqual({ ...pageElement.props }, { slug: 'northwind-q3', title: 'Northwind Q3 Review' });

      const view = h.mount(pageElement.type, pageElement.props);
      assertShellMarkers(view, expectedStudio);

      await submitPasscode(view, 'wrong-pass');
      assert.equal(textOf(findErrorParagraph(view)), 'Incorrect passcode. Please try again.');
      assert.equal(findErrorParagraph(view).props.role, expectedStudio ? 'alert' : undefined);

      await submitPasscode(view, 'wrong-pass');
      assert.equal(textOf(findErrorParagraph(view)), 'Too many attempts. Try again in 15 minutes.');

      await submitPasscode(view, 'wrong-pass');
      assert.equal(textOf(findErrorParagraph(view)), 'Too many attempts. Try again in 1 minute.');

      await submitPasscode(view, 'wrong-pass');
      assert.equal(textOf(findErrorParagraph(view)), 'Too many attempts. Try again later.');

      await submitPasscode(view, 'wrong-pass');
      assert.equal(
        textOf(findErrorParagraph(view)),
        'Passcode checks are temporarily unavailable. Try again later.'
      );
      assert.equal(h.refreshes, 0);

      await submitPasscode(view, 'right-pass');
      assert.equal(findErrorParagraph(view), undefined);
      assert.equal(h.refreshes, 1);

      view.unmount();
    }
  }
});

test('real PublishPasscodeGate wired to real POST /api/publish/[slug]/unlock covers 401, 429 Retry-After, 503 fail-closed, and 200 refresh in both shells', async () => {
  for (const [shellEnv, expectedStudio] of [
    ['true', true],
    ['false', false],
  ]) {
    const events = [];
    let countShouldFail = false;
    let visitorIp = '203.0.113.10';
    let lastCookieCount = 0;

    const { unlockRoute } = loadUnlockHandler({
      validPasscode: 'northwind-2026',
      events,
      getCountShouldFail: () => countShouldFail,
    });

    const h = createGateHarness({
      shell: shellEnv,
      fetcher: async (url, options) => {
        assert.equal(url, '/api/publish/northwind-q3/unlock');
        assert.equal(options.method, 'POST');
        const parsed = JSON.parse(options.body);
        const res = await unlockRoute.POST(
          {
            headers: new Headers({ 'x-vercel-forwarded-for': visitorIp }),
            json: async () => parsed,
          },
          { params: Promise.resolve({ slug: 'northwind-q3' }) }
        );
        lastCookieCount = res.cookies.getAll().length;
        return res;
      },
    });

    const { PublishPasscodeGate } = h.load('components/publish-passcode-gate.tsx');
    const view = h.mount(PublishPasscodeGate, {
      slug: 'northwind-q3',
      title: 'Northwind Q3 Review',
    });
    assertShellMarkers(view, expectedStudio);

    // 5 failed attempts from visitor 1 -> 401 with unchanged copy
    for (let i = 0; i < 5; i += 1) {
      await submitPasscode(view, 'wrong-passcode');
      assert.equal(textOf(findErrorParagraph(view)), 'Incorrect passcode. Please try again.');
      assert.equal(h.refreshes, 0);
      assert.equal(lastCookieCount, 0);
    }

    // 6th attempt from visitor 1 -> real 429 with Retry-After: 900 -> 15 minutes
    await submitPasscode(view, 'northwind-2026');
    assert.equal(textOf(findErrorParagraph(view)), 'Too many attempts. Try again in 15 minutes.');
    assert.equal(h.refreshes, 0);
    assert.equal(lastCookieCount, 0);

    // Rate-limit store failure -> real 503 fail-closed
    countShouldFail = true;
    visitorIp = '198.51.100.42';
    await submitPasscode(view, 'northwind-2026');
    assert.equal(
      textOf(findErrorParagraph(view)),
      'Passcode checks are temporarily unavailable. Try again later.'
    );
    assert.equal(h.refreshes, 0);
    assert.equal(lastCookieCount, 0);

    // Store recovered, clean visitor 2 submits valid passcode -> real 200 + cookie + router.refresh()
    countShouldFail = false;
    await submitPasscode(view, 'northwind-2026');
    assert.equal(findErrorParagraph(view), undefined);
    assert.equal(h.refreshes, 1);
    assert.equal(lastCookieCount, 1);

    view.unmount();
  }
});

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
