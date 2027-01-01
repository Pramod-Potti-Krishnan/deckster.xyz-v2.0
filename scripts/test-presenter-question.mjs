/**
 * Presenter component proof for Piece 005 (Show visitor replies as text immediately).
 *
 * Mounts the REAL PublishedPresenter and PresenterQuestion components with
 * deterministic offline fixtures — zero network, zero database, zero real names.
 *
 * Run: node scripts/test-presenter-question.mjs
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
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

function createHarness({ fetcher = async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({}) }) } = {}) {
  let active = null;
  const fetchCalls = [];
  const rememberedThreads = [];
  const audioCreated = [];
  const timers = new Map();
  let timerId = 0;

  const react = {
    ...React,
    useState: (initial) => active.useState(initial),
    useRef: (initial) => active.useRef(initial),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useLayoutEffect: (fn, deps) => active.effect(fn, deps),
    useMemo: (fn, deps) => active.memo(fn, deps),
    useCallback: (fn, deps) => active.memo(() => fn, deps),
  };

  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.listeners = new Map();
      this.paused = false;
      audioCreated.push(this);
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    emit(type) {
      for (const fn of this.listeners.get(type) ?? []) fn();
    }
    play() {
      return Promise.resolve();
    }
    pause() {
      this.paused = true;
    }
  }

  const stubs = {
    react,
    'react/jsx-runtime': jsx,
    'lucide-react': new Proxy({}, { get: (_, name) => `icon-${String(name)}` }),
    '@/components/published-qa-panel': {
      AnswerBody: ({ text }) => jsx.jsx('div', { 'data-answer-body': 'true', children: text }),
    },
    '@/lib/publish/qa-threads': {
      rememberThread: (slug, entry) => rememberedThreads.push({ slug, entry }),
    },
    '@/lib/studio-p2-publish': {
      STUDIO_P2_PUBLISH_ENABLED: false,
    },
  };

  const revokedUrls = [];
  let blobSeq = 0;
  const FakeURL = Object.assign(function (...args) { return new URL(...args); }, {
    createObjectURL: () => `blob:synthetic-${++blobSeq}`,
    revokeObjectURL: (u) => revokedUrls.push(u),
  });

  const context = vm.createContext({
    console,
    crypto: crypto.webcrypto ?? globalThis.crypto,
    Uint8Array,
    URL: FakeURL,
    Date,
    Headers,
    Promise,
    Number,
    String,
    Math,
    JSON,
    Error,
    Audio: FakeAudio,
    process: { env: {} },
    fetch: async (url, options) => {
      fetchCalls.push({ url, options });
      return fetcher(url, options);
    },
    setTimeout: (fn, ms) => {
      const id = ++timerId;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (id) => timers.delete(id),
    setInterval: (fn, ms) => {
      const id = ++timerId;
      timers.set(id, { fn, ms });
      return id;
    },
    clearInterval: (id) => timers.delete(id),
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

  function expandCustom(node) {
    if (Array.isArray(node)) return node.map(expandCustom);
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function' && node.props && 'text' in node.props) {
      return expandCustom(node.type(node.props));
    }
    if (node.props && 'children' in node.props) {
      return { ...node, props: { ...node.props, children: expandCustom(node.props.children) } };
    }
    return node;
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
        for (const n of nodes(tree)) {
          if (n.props?.ref && typeof n.props.ref === 'object' && !n.props.ref.current) {
            n.props.ref.current = { focus() {} };
          }
        }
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
        return expandCustom(tree);
      },
      get rawTree() {
        return tree;
      },
      get text() {
        return textOf(this.tree);
      },
      find(fn) {
        return nodes(this.tree).find(fn);
      },
      findAll(fn) {
        return nodes(this.tree).filter(fn);
      },
    };
  }

  return { load, mount, fetchCalls, rememberedThreads, audioCreated, revokedUrls };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('FAQ hit with no question ID renders answer, citations, provenance, and follow-up immediately with zero speech requests', async () => {
  const h = createHarness({
    fetcher: async (url) => {
      assert.equal(url, '/api/publish/northwind-q3/ask');
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          status: 'answered',
          source: 'faq',
          answer: 'Gross margin improved to **64%** in Q3.',
          citations: [{ label: 'Slide 2 — Q3 Margin Drivers', slideNumber: 2 }],
          provenanceLine: 'Approved FAQ from Northwind Labs.',
          // Deliberately NO followUp and NO questionId (FAQ/cached hit shape — E05-9).
        }),
      };
    },
  });

  const { PresenterQuestion } = h.load('components/presenter-question.tsx');
  const queued = [];
  const cited = [];
  const view = h.mount(PresenterQuestion, {
    slug: 'northwind-q3',
    open: true,
    onClose: () => {},
    onQueueForPresenter: (q) => queued.push(q),
    onCiteSlide: (n) => cited.push(n),
    // Even if a caller passes canSpeak=true, PresenterQuestion stays strictly in text mode.
    canSpeak: true,
    speakingAnswerId: null,
    spokenAnswerIds: [],
    questionTime: false,
  });

  // No spoken-mode toggle is ever offered.
  assert.equal(view.text.includes('Ask the presenter'), false, 'presenter speech toggle must not render');
  assert.ok(view.text.includes('Answered here. The presentation keeps going.'));

  // Submit the question.
  view.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'What drove Q3 gross margin?' } });
  view.render();
  view.find((n) => n.type === 'button' && n.props['aria-label'] === 'Send').props.onClick();
  await view.settle();

  // Answer, citation, provenance, and "Ask something else" are visible INSTANTLY.
  assert.ok(view.text.includes('Gross margin improved to **64%** in Q3.'), 'FAQ answer was hidden');
  assert.ok(view.text.includes('Slide 2 — Q3 Margin Drivers'), 'citation was hidden');
  assert.ok(view.text.includes('Approved FAQ from Northwind Labs.'), 'provenance was hidden');
  assert.equal(view.text.includes('The presenter is answering this now'), false, 'stuck speaking banner appeared');
  assert.equal(view.text.includes('the presenter answers at the end of this slide'), false, 'queued banner appeared');

  // Citation click navigates to slide 2.
  const citeBtn = view.find((n) => n.type === 'button' && textOf(n).includes('Slide 2 — Q3 Margin Drivers'));
  assert.ok(citeBtn, 'citation button missing');
  citeBtn.props.onClick();
  assert.deepEqual(cited, [2]);

  // "Ask something else" immediately unlocks the composer for another question.
  const askAgainBtn = view.find((n) => n.type === 'button' && textOf(n).includes('Ask something else'));
  assert.ok(askAgainBtn, 'Ask something else button missing');
  askAgainBtn.props.onClick();
  view.render();
  assert.ok(view.find((n) => n.type === 'textarea'), 'composer did not return after Ask something else');

  // Zero queuing and zero speech requests occurred; /ask carried a client requestId UUID (004+005 join, CA2-2366 §D.4).
  assert.equal(queued.length, 0, 'answer was queued for speech');
  assert.equal(h.fetchCalls.some((c) => c.url.includes('/api/narration/speak')), false, 'speech fetch occurred');
  assert.deepEqual(h.fetchCalls.map((c) => c.url), ['/api/publish/northwind-q3/ask']);
  const sentBody = JSON.parse(h.fetchCalls[0].options.body);
  assert.equal(sentBody.question, 'What drove Q3 gross margin?');
  assert.match(sentBody.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'PresenterQuestion must send a UUID requestId');
  view.unmount();
});

test('questionTime renders AI answer, citations, and follow-up link immediately without queuing or speech', async () => {
  const h = createHarness({
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        status: 'answered',
        source: 'ai',
        answer: 'Net retention rose to 118% across enterprise cohorts.',
        citations: [{ label: 'Slide 4 — Retention', slideNumber: 4 }],
        provenanceLine: null,
        followUp: {
          questionId: 'q-42',
          token: 'tok-synthetic-42',
          url: '/p/northwind-q3/q/tok-synthetic-42',
        },
      }),
    }),
  });

  const { PresenterQuestion } = h.load('components/presenter-question.tsx');
  const queued = [];
  const view = h.mount(PresenterQuestion, {
    slug: 'northwind-q3',
    open: true,
    onClose: () => {},
    onQueueForPresenter: (q) => queued.push(q),
    onCiteSlide: () => {},
    canSpeak: false,
    speakingAnswerId: null,
    spokenAnswerIds: [],
    questionTime: true,
  });

  view.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'How did net retention trend?' } });
  view.render();
  view.find((n) => n.type === 'textarea').props.onKeyDown({
    key: 'Enter',
    shiftKey: false,
    preventDefault() {},
  });
  await view.settle();

  assert.ok(view.text.includes('Net retention rose to 118%'));
  assert.ok(view.text.includes('Slide 4 — Retention'));
  const followUpLink = view.find((n) => n.type === 'a' && n.props.href === '/p/northwind-q3/q/tok-synthetic-42');
  assert.ok(followUpLink, 'follow-up thread link must render immediately');
  assert.equal(h.rememberedThreads.length, 1);
  assert.equal(h.rememberedThreads[0].entry.questionId, 'q-42');
  assert.equal(queued.length, 0, 'questionTime must never queue answers for speech');
  assert.equal(h.fetchCalls.some((c) => c.url.includes('/api/narration/speak')), false);
  view.unmount();
});

test('a rate-limited visitor sees a retry time and stays unblocked in the composer', async () => {
  const responses = [
    {
      ok: false,
      status: 429,
      headers: new Headers({ 'Retry-After': '300' }),
      json: async () => ({ error: 'Too many questions from this connection. Try again shortly.' }),
    },
    {
      ok: false,
      status: 429,
      headers: new Headers({ 'Retry-After': '45' }),
      json: async () => ({ error: 'Too many questions from this connection.' }),
    },
  ];
  const h = createHarness({ fetcher: async () => responses.shift() });
  const { PresenterQuestion } = h.load('components/presenter-question.tsx');

  const view = h.mount(PresenterQuestion, {
    slug: 'northwind-q3',
    open: true,
    onClose: () => {},
    onQueueForPresenter: () => {},
    onCiteSlide: () => {},
    canSpeak: false,
    speakingAnswerId: null,
    spokenAnswerIds: [],
  });

  // 300s Retry-After -> 5 minutes
  view.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'First limited question?' } });
  view.render();
  view.find((n) => n.type === 'button' && n.props['aria-label'] === 'Send').props.onClick();
  await view.settle();
  assert.ok(view.text.includes('5 minutes'), `expected retry time in minutes, got: ${view.text}`);
  assert.ok(view.find((n) => n.type === 'textarea'), 'composer must stay open on 429');

  // 45s Retry-After -> 45 seconds
  view.find((n) => n.type === 'textarea').props.onChange({ target: { value: 'Second limited question?' } });
  view.render();
  view.find((n) => n.type === 'button' && n.props['aria-label'] === 'Send').props.onClick();
  await view.settle();
  assert.ok(view.text.includes('45 seconds'), `expected retry time in seconds, got: ${view.text}`);
  assert.equal(h.fetchCalls.some((c) => c.url.includes('/api/narration/speak')), false);
  view.unmount();
});

test('PublishedPresenter passes canSpeak false, keeps the visual time notice, keeps slide navigation, and makes zero speech fetches', async () => {
  const h = createHarness({
    fetcher: async (url) => {
      assert.ok(
        url.startsWith('/api/narration/segment/'),
        `unexpected fetch URL from PublishedPresenter: ${url}`
      );
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        blob: async () => new Blob(['audio']),
      };
    },
  });

  const { PublishedPresenter } = h.load('components/published-presenter.tsx');
  const { PresenterQuestion } = h.load('components/presenter-question.tsx');
  const slidesMovedTo = [];

  // Remaining full duration (300_000 ms = 5 min) exceeds budget (4 min = 240_000 ms),
  // immediately triggering shouldCompress -> visual time notice with ZERO speech fetch.
  const manifest = {
    voiceName: 'Synthetic Voice',
    speaksAnswers: true,
    qaEnabled: true,
    missing: 0,
    totalDurationMs: 300_000,
    closing: null,
    closingDurationMs: null,
    budget: { totalMinutes: 5, qaReserveMinutes: 1, narrationMinutes: 4, compressedMinutes: 2 },
    slides: [
      {
        slideId: 's1',
        index: 0,
        full: 'seg-1-full',
        compressed: 'seg-1-short',
        fullDurationMs: 180_000,
        compressedDurationMs: 60_000,
        stale: false,
      },
      {
        slideId: 's2',
        index: 1,
        full: 'seg-2-full',
        compressed: 'seg-2-short',
        fullDurationMs: 120_000,
        compressedDurationMs: 60_000,
        stale: false,
      },
    ],
  };

  const view = h.mount(PublishedPresenter, {
    slug: 'northwind-q3',
    manifest,
    onSlide: (n) => slidesMovedTo.push(n),
    onExit: () => {},
  });
  await view.settle();

  // PresenterQuestion receives canSpeak={false} even though manifest.speaksAnswers is true.
  const pqNode = nodes(view.rawTree).find((n) => n.type === PresenterQuestion);
  assert.ok(pqNode, 'PresenterQuestion not mounted');
  assert.equal(pqNode.props.canSpeak, false, 'PublishedPresenter must pass canSpeak={false}');
  assert.equal(pqNode.props.speakingAnswerId, null);

  // Press Play -> starts slide 1, shows visual time notice, fetches compressed segment only (never /speak).
  const playBtn = view.find((n) => n.type === 'button' && textOf(n).includes('Play the presentation'));
  assert.ok(playBtn, 'Play button missing');
  playBtn.props.onClick();
  view.render();
  await view.settle();

  assert.ok(
    view.text.includes('Running long — switching to the short version so we finish.'),
    'visual time notice must stay visible when running long'
  );
  assert.equal(h.fetchCalls.some((c) => c.url.includes('/api/narration/speak')), false, 'announcement speech fetch occurred');
  assert.deepEqual(slidesMovedTo, [1], 'normal slide navigation on start');

  // Finishing slide 1 audio advances directly to slide 2 (no pause/queuing for spoken answers).
  assert.ok(h.audioCreated.length >= 1, 'slide narration audio was not created');
  h.audioCreated[0].emit('ended');
  view.render();
  await view.settle();
  assert.deepEqual(slidesMovedTo, [1, 2], 'normal slide advance to slide 2');
  assert.equal(h.fetchCalls.some((c) => c.url.includes('/api/narration/speak')), false, 'answer speech fetch occurred');

  view.unmount();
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
