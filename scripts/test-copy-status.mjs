// Piece 139 (E18-13): offline proof for clipboard failure fallback and honest copy status across
// PublishedQaPanel, Sv2KnowledgeScreen, and AdminCouponsPage.
// No network, no browser, no live DB, no build: loads the real TSX/TS sources in a Node vm.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import React from 'react'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const nodeRequire = createRequire(path.join(root, 'package.json'))
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const h = React.createElement

let passed = 0
const failed = []

async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (error) {
    failed.push(label)
    console.error(`FAIL ${label}:`, error?.stack || error)
  }
}

const defer = () => {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const nodes = (tree) => {
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  if (!tree || typeof tree !== 'object') return []
  return [tree, ...nodes(tree.props?.children)]
}

const textOf = (tree) => {
  if (Array.isArray(tree)) return tree.map(textOf).join('')
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
  if (tree && typeof tree === 'object') return textOf(tree.props?.children)
  return ''
}

const compileCache = new Map()
function compile(rel, source) {
  const key = `${rel}\0${source}`
  if (!compileCache.has(key)) {
    compileCache.set(
      key,
      ts.transpileModule(source, {
        fileName: rel,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      }).outputText
    )
  }
  return compileCache.get(key)
}

function resolveRepo(spec, fromRel) {
  const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
  for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const rel = base + ext
    if (/\.tsx?$/.test(rel) && fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isFile()) {
      return rel
    }
  }
  throw new Error(`Unresolved import ${spec} from ${fromRel}`)
}

/** Fake timer controller that tracks every setTimeout/clearTimeout and lets tests fire selectively. */
function makeTimerController() {
  let nextId = 0
  const active = new Map()
  const cleared = []
  const created = []
  return {
    setTimeout(fn, ms) {
      const id = ++nextId
      const entry = { id, fn, ms, cleared: false, fired: false }
      active.set(id, entry)
      created.push(entry)
      return id
    },
    clearTimeout(id) {
      if (active.has(id)) {
        const entry = active.get(id)
        entry.cleared = true
        active.delete(id)
        cleared.push(id)
      }
    },
    activeIds() {
      return [...active.keys()]
    },
    activeEntries() {
      return [...active.values()]
    },
    clearedIds() {
      return [...cleared]
    },
    createdEntries() {
      return [...created]
    },
    fire(id) {
      const entry = active.get(id)
      if (!entry) return false
      active.delete(id)
      entry.fired = true
      entry.fn()
      return true
    },
    fireAll() {
      for (const id of [...active.keys()]) this.fire(id)
    },
  }
}

/**
 * Lightweight deterministic React renderer with full hook support (useState, useRef, useEffect + cleanup,
 * useMemo, useCallback), nested functional component expansion, and ref spies for <input> focus()/select().
 */
function createHarness({ env = {}, stubs = {}, sandbox = {}, timers = makeTimerController() } = {}) {
  const modules = new Map()
  let activeScope = null
  const inputHandles = new Map()

  const reactApi = {
    ...React,
    useState: (initial) => activeScope.useState(initial),
    useRef: (initial) => activeScope.useRef(initial),
    useEffect: (fn, deps) => activeScope.useEffect(fn, deps),
    useLayoutEffect: (fn, deps) => activeScope.useEffect(fn, deps),
    useMemo: (fn, deps) => activeScope.useMemo(fn, deps),
    useCallback: (fn, deps) => activeScope.useMemo(() => fn, deps),
  }

  const lucideProxy = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === '__esModule') return true
        const Icon = (props) => h(`icon-${String(name)}`, props)
        Icon.displayName = `Icon(${String(name)})`
        return Icon
      },
    }
  )

  const builtinStubs = {
    react: reactApi,
    'react/jsx-runtime': jsx,
    'lucide-react': lucideProxy,
    'next/link': { __esModule: true, default: ({ href, children, ...rest }) => h('a', { href, ...rest }, children) },
    'react-markdown': { __esModule: true, default: ({ children }) => h('div', { 'data-markdown': true }, children) },
    'remark-gfm': { __esModule: true, default: () => {} },
    'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) },
    'date-fns': { format: () => 'Dec 31, 2026' },
    '@radix-ui/react-label': { Root: ({ children, ...rest }) => h('label', rest, children) },
    ...stubs,
  }

  const REAL_DEPS = new Set(['clsx', 'tailwind-merge', 'class-variance-authority', '@radix-ui/react-slot'])

  const context = vm.createContext({
    console,
    URL,
    URLSearchParams,
    Date,
    Error,
    Map,
    Set,
    Promise,
    JSON,
    Math,
    Object,
    Array,
    process: { env },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    ...sandbox,
  })

  function load(rel) {
    if (modules.has(rel)) return modules.get(rel).exports
    const mod = { exports: {} }
    modules.set(rel, mod)
    const req = (spec) => {
      if (spec in builtinStubs) return builtinStubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveRepo(spec, rel))
      if (REAL_DEPS.has(spec)) return nodeRequire(spec)
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    }
    const compiled = compile(rel, read(rel))
    vm.runInContext(`(function(module, exports, require){${compiled}\n})`, context, { filename: rel })(
      mod,
      mod.exports,
      req
    )
    return mod.exports
  }

  function expandStateless(node) {
    if (Array.isArray(node)) return node.map(expandStateless)
    if (!node || typeof node !== 'object') return node
    if (typeof node.type === 'function') {
      return expandStateless(node.type(node.props || {}))
    }
    if (node.type === React.Fragment) {
      return expandStateless(node.props?.children)
    }
    if (node.props && 'children' in node.props) {
      const nextChildren = expandStateless(node.props.children)
      return { ...node, props: { ...node.props, children: nextChildren } }
    }
    return node
  }

  function mount(Component, initialProps = {}) {
    let cursor = 0
    const slots = []
    let pendingEffects = []
    let dirty = false
    let props = initialProps
    let tree = null
    let unmounted = false
    let lateWrites = 0

    const sameDeps = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

    const scope = {
      useState(initial) {
        const i = cursor++
        if (!slots[i]) slots[i] = { kind: 'state', value: typeof initial === 'function' ? initial() : initial }
        const slot = slots[i]
        return [
          slot.value,
          (update) => {
            if (unmounted) {
              lateWrites++
              return
            }
            const next = typeof update === 'function' ? update(slot.value) : update
            if (!Object.is(next, slot.value)) {
              slot.value = next
              dirty = true
            }
          },
        ]
      },
      useRef(initial) {
        const i = cursor++
        if (!slots[i]) slots[i] = { kind: 'ref', current: initial }
        return slots[i]
      },
      useMemo(fn, deps) {
        const i = cursor++
        if (!slots[i] || !sameDeps(slots[i].deps, deps)) {
          slots[i] = { kind: 'memo', value: fn(), deps }
        }
        return slots[i].value
      },
      useEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || !sameDeps(prev.deps, deps)) {
          const slot = { kind: 'effect', deps, cleanup: prev?.cleanup }
          slots[i] = slot
          pendingEffects.push(() => {
            slot.cleanup?.()
            slot.cleanup = fn()
          })
        }
      },
    }

    function attachRefs(renderedTree) {
      const seenInputRefs = new Set()
      for (const n of nodes(renderedTree)) {
        const ref = n.props?.ref
        if (!ref || typeof ref !== 'object') continue
        if (n.type === 'input') {
          const id = n.props?.id || `input:${n.props?.value}`
          let handle = inputHandles.get(id)
          if (!handle) {
            handle = {
              id,
              tag: 'input',
              value: n.props?.value,
              readOnly: Boolean(n.props?.readOnly),
              focusCount: 0,
              selectCount: 0,
              focus() {
                this.focusCount++
              },
              select() {
                this.selectCount++
              },
            }
            inputHandles.set(id, handle)
          }
          handle.value = n.props?.value
          handle.readOnly = Boolean(n.props?.readOnly)
          ref.current = handle
          seenInputRefs.add(ref)
        } else if (!ref.current) {
          ref.current = { focus() {}, select() {} }
        }
      }
      // Clear stale input refs when no <input> carries them
      for (const slot of slots) {
        if (slot?.kind === 'ref' && slot.current?.tag === 'input' && !seenInputRefs.has(slot)) {
          slot.current = null
        }
      }
    }

    function render(nextProps = props) {
      assert.ok(!unmounted, 'Cannot render unmounted component')
      props = nextProps
      let guard = 0
      do {
        dirty = false
        cursor = 0
        activeScope = scope
        const raw = Component(props)
        tree = expandStateless(raw)
        attachRefs(tree)
        const effects = pendingEffects
        pendingEffects = []
        for (const runEffect of effects) runEffect()
        activeScope = null
        assert.ok(++guard < 30, 'Render/effect loop detected')
      } while (dirty || pendingEffects.length > 0)
      return tree
    }

    function preview(nextProps = props) {
      const saved = props
      props = nextProps
      cursor = 0
      activeScope = scope
      const raw = Component(props)
      const out = expandStateless(raw)
      activeScope = null
      props = saved
      pendingEffects = []
      return out
    }

    async function settle(ticks = 6) {
      for (let i = 0; i < ticks; i++) {
        await new Promise((r) => setImmediate(r))
        if (dirty && !unmounted) render()
      }
    }

    function unmount() {
      unmounted = true
      for (const slot of slots) {
        if (slot?.kind === 'effect') slot.cleanup?.()
      }
    }

    render(initialProps)
    return {
      render,
      preview,
      settle,
      unmount,
      get tree() {
        return tree
      },
      get lateWrites() {
        return lateWrites
      },
      allNodes() {
        return nodes(tree)
      },
      text() {
        return textOf(tree)
      },
      inputs() {
        return nodes(tree).filter((n) => n.type === 'input')
      },
      buttons() {
        return nodes(tree).filter((n) => n.type === 'button')
      },
      handleFor(id) {
        return inputHandles.get(id)
      },
    }
  }

  return { load, mount, timers, context }
}

// ============================================================================
// 1. Static / architectural invariants
// ============================================================================
await check('static: all three callers use existing useCopyToClipboard hook and never touch navigator.clipboard directly', () => {
  const hookSrc = read('hooks/use-copy-to-clipboard.ts')
  assert.match(hookSrc, /export function useCopyToClipboard\(/)

  for (const rel of [
    'components/published-qa-panel.tsx',
    'components/studio-sections-v2/knowledge/screen.tsx',
    'app/admin/coupons/page.tsx',
  ]) {
    const src = read(rel)
    assert.match(src, /from ['"]@\/hooks\/use-copy-to-clipboard['"]/, `${rel} imports useCopyToClipboard`)
    assert.match(src, /\buseCopyToClipboard\s*\(/, `${rel} calls useCopyToClipboard`)
    assert.doesNotMatch(src, /navigator\.clipboard/, `${rel} no longer calls navigator.clipboard directly`)
  }

  // Knowledge route gating stays untouched (hidden when deferred)
  const knowledgeLib = read('lib/studio-sections-v2.ts')
  assert.match(knowledgeLib, /STUDIO_SV2_KNOWLEDGE = process\.env\.NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE === 'true'/)
  const knowledgePage = read('app/(app)/knowledge/page.tsx')
  assert.match(knowledgePage, /if \(studioSv2On\("knowledge"\)\) return <Sv2KnowledgeRoute \/>/)
})

// ============================================================================
// 2. PublishedQaPanel (components/published-qa-panel.tsx)
// ============================================================================
function makeQaEnv({ clipboard, documentExtra = {}, slugThreads = {} }) {
  const timers = makeTimerController()
  const storage = new Map()
  const threadsBySlug = new Map(Object.entries(slugThreads))
  const windowObj = {
    location: { origin: 'https://viewer.synthetic.invalid' },
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => storage.set(k, v),
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  }
  const documentObj = { cookie: '', ...documentExtra }

  const harness = createHarness({
    timers,
    stubs: {
      '@/lib/publish/qa-threads': {
        readThreads: (slug) =>
          (threadsBySlug.get(slug) || []).map((t) => ({
            token: t.token,
            questionId: t.id,
            askedAt: '2026-12-31T10:00:00Z',
          })),
        rememberThread: () => {},
      },
    },
    sandbox: {
      window: windowObj,
      document: documentObj,
      navigator: clipboard === undefined ? {} : { clipboard },
      fetch: async (url) => {
        const m = String(url).match(/^\/api\/publish\/([^/]+)\/thread\/(.+)$/)
        if (!m) return { ok: false, status: 404, json: async () => ({}) }
        const [, slug, encodedToken] = m
        const token = decodeURIComponent(encodedToken)
        const found = (threadsBySlug.get(slug) || []).find((t) => t.token === token)
        if (!found) return { ok: false, status: 404, json: async () => ({}) }
        return { ok: true, status: 200, json: async () => ({ thread: found }) }
      },
    },
  })

  const { PublishedQaPanel } = harness.load('components/published-qa-panel.tsx')
  return { harness, timers, PublishedQaPanel, threadsBySlug }
}

const deferredThread = (id, token, question, awaitingOwner = true) => ({
  id,
  token,
  question,
  status: awaitingOwner ? 'deferred' : 'answered',
  answer: awaitingOwner ? null : 'Answered by owner.',
  answeredBy: awaitingOwner ? null : 'Jordan Avery',
  citations: [],
  provenanceLine: null,
  awaitingOwner,
  deferReason: awaitingOwner ? 'This one needs a person.' : null,
  askedAt: '2026-12-31T10:00:00Z',
  answeredAt: awaitingOwner ? null : '2026-12-31T10:05:00Z',
})

await check('PublishedQaPanel / copyRefused: shows selectable focused+selected input for matching thread only, zero "Copied", clears on thread/deck change', async () => {
  const rejectedCalls = []
  const { harness, PublishedQaPanel, threadsBySlug } = makeQaEnv({
    clipboard: {
      writeText: (text) => {
        rejectedCalls.push(text)
        return Promise.reject(Object.assign(new Error('Clipboard permission denied'), { name: 'NotAllowedError' }))
      },
    },
    slugThreads: {
      'deck-alpha': [
        deferredThread('q1', 'tok-one', 'What is the Q4 forecast?'),
        deferredThread('q2', 'tok-two', 'Who owns onboarding?'),
      ],
      'deck-beta': [deferredThread('q3', 'tok-three', 'Where are the benchmarks?')],
    },
  })

  const qa = harness.mount(PublishedQaPanel, {
    slug: 'deck-alpha',
    ownerName: 'Jordan Avery',
    initialFaq: [],
    qaEnabled: true,
    open: true,
    onClose: () => {},
    onCiteSlide: () => {},
  })
  await qa.settle()

  // Note: loadThreads reverses entries (newest first), so q2 is index 0 and q1 is index 1
  const copyButtons = () => qa.buttons().filter((b) => textOf(b).includes('Copy my link') || textOf(b).includes('Copied'))
  assert.equal(copyButtons().length, 2, 'two deferred thread copy buttons')

  // Click Copy on q2 (top row, tok-two)
  copyButtons()[0].props.onClick()
  await qa.settle()

  const expectedUrl2 = 'https://viewer.synthetic.invalid/p/deck-alpha/q/tok-two'
  assert.deepEqual(rejectedCalls, [expectedUrl2])
  assert.equal(qa.text().includes('Copied'), false, 'zero "Copied" on refusal')
  assert.ok(qa.text().includes('Copy this link manually'), 'shows manual copy instruction')
  assert.equal(qa.inputs().length, 1, 'shows fallback input for that matching thread only')
  const input2 = qa.inputs()[0]
  assert.equal(input2.props.readOnly, true)
  assert.equal(input2.props.value, expectedUrl2)
  assert.equal(input2.props.id, 'qa-manual-copy-q2')
  const handle2 = qa.handleFor('qa-manual-copy-q2')
  assert.equal(handle2.focusCount, 1, 'fallback input focused on refusal')
  assert.equal(handle2.selectCount, 1, 'fallback input selected on refusal')

  // Re-clicking same thread while still refused re-focuses & re-selects
  copyButtons()[0].props.onClick()
  await qa.settle()
  assert.equal(handle2.focusCount, 2, 're-click re-focuses fallback input')
  assert.equal(handle2.selectCount, 2, 're-click re-selects fallback input')

  // Switch to the other thread (q1, tok-one) -> clears q2 fallback, shows ONLY q1 fallback
  copyButtons()[1].props.onClick()
  await qa.settle()
  const expectedUrl1 = 'https://viewer.synthetic.invalid/p/deck-alpha/q/tok-one'
  assert.equal(qa.inputs().length, 1, 'still only one fallback input')
  assert.equal(qa.inputs()[0].props.id, 'qa-manual-copy-q1')
  assert.equal(qa.inputs()[0].props.value, expectedUrl1)
  assert.equal(qa.handleFor('qa-manual-copy-q1').focusCount, 1)
  assert.equal(qa.handleFor('qa-manual-copy-q1').selectCount, 1)

  // Deck/slug change -> immediately hidden even on preview before passive effects, and cleared after render
  const nextProps = {
    slug: 'deck-beta',
    ownerName: 'Jordan Avery',
    initialFaq: [],
    qaEnabled: true,
    open: true,
    onClose: () => {},
    onCiteSlide: () => {},
  }
  const previewNodes = nodes(qa.preview(nextProps))
  assert.equal(previewNodes.filter((n) => n.type === 'input').length, 0, 'slug change hides fallback immediately before effects')
  qa.render(nextProps)
  await qa.settle()
  assert.equal(qa.inputs().length, 0, 'slug change clears fallback input')
  assert.equal(qa.text().includes('Copy this link manually'), false)

  // Trigger refusal on deck-beta q3, then simulate thread becoming answered (thread change) -> clears fallback
  copyButtons()[0].props.onClick()
  await qa.settle()
  assert.equal(qa.inputs().length, 1)
  threadsBySlug.set('deck-beta', [deferredThread('q3', 'tok-three', 'Where are the benchmarks?', false)])
  qa.render({ ...nextProps, open: false })
  await qa.settle()
  qa.render({ ...nextProps, open: true })
  await qa.settle()
  assert.equal(qa.inputs().length, 0, 'thread change clears fallback input')

  qa.unmount()
})

await check('PublishedQaPanel / copyUnavailable: missing navigator.clipboard + failing execCommand shows selectable bookmark and zero "Copied"', async () => {
  const { harness, PublishedQaPanel } = makeQaEnv({
    clipboard: undefined,
    documentExtra: { execCommand: () => false },
    slugThreads: {
      'deck-unavail': [deferredThread('q1', 'tok-unavail', 'Can we see unit economics?')],
    },
  })

  const qa = harness.mount(PublishedQaPanel, {
    slug: 'deck-unavail',
    ownerName: 'Jordan Avery',
    initialFaq: [],
    qaEnabled: true,
    open: true,
    onClose: () => {},
    onCiteSlide: () => {},
  })
  await qa.settle()

  const btn = qa.buttons().find((b) => textOf(b).includes('Copy my link'))
  btn.props.onClick()
  await qa.settle()

  assert.equal(qa.text().includes('Copied'), false, 'zero "Copied" when clipboard is unavailable')
  assert.ok(qa.text().includes('Copy this link manually'))
  assert.equal(qa.inputs().length, 1)
  assert.equal(qa.inputs()[0].props.readOnly, true)
  assert.equal(qa.inputs()[0].props.value, 'https://viewer.synthetic.invalid/p/deck-unavail/q/tok-unavail')
  assert.equal(qa.handleFor('qa-manual-copy-q1').focusCount, 1)
  assert.equal(qa.handleFor('qa-manual-copy-q1').selectCount, 1)

  qa.unmount()
})

await check('PublishedQaPanel / copySuccess: confirms matching thread only AFTER promise resolves, cancels old reset timer on switch, clears fallback on later success, cleans up on unmount', async () => {
  let nextWrite = () => Promise.reject(new Error('refused'))
  const { harness, timers, PublishedQaPanel } = makeQaEnv({
    clipboard: { writeText: (text) => nextWrite(text) },
    slugThreads: {
      'deck-ok': [
        deferredThread('q1', 'tok-1', 'First deferred question'),
        deferredThread('q2', 'tok-2', 'Second deferred question'),
      ],
    },
  })

  const qa = harness.mount(PublishedQaPanel, {
    slug: 'deck-ok',
    ownerName: 'Jordan Avery',
    initialFaq: [],
    qaEnabled: true,
    open: true,
    onClose: () => {},
    onCiteSlide: () => {},
  })
  await qa.settle()

  const copyButtons = () => qa.buttons().filter((b) => textOf(b).includes('Copy my link') || textOf(b).includes('Copied'))

  // Step 1: First click fails -> fallback appears
  copyButtons()[0].props.onClick()
  await qa.settle()
  assert.equal(qa.inputs().length, 1)
  assert.equal(qa.text().includes('Copied'), false)

  // Step 2: Retry with pending promise -> NO "Copied" until promise resolves!
  const p1 = defer()
  nextWrite = () => p1.promise
  copyButtons()[0].props.onClick()
  await qa.settle()
  assert.equal(qa.text().includes('Copied'), false, 'no "Copied" before writeText resolves')

  // Resolve p1 -> fallback disappears, ONLY top thread (q2) shows "Copied", bottom thread (q1) stays "Copy my link"
  p1.resolve()
  await qa.settle()
  assert.equal(qa.inputs().length, 0, 'later success clears manual fallback input')
  assert.ok(textOf(copyButtons()[0]).includes('Copied'), 'matching row shows Copied')
  assert.equal(textOf(copyButtons()[1]).includes('Copied'), false, 'other row does not show Copied')
  const timersAfterFirst = timers.activeIds()
  assert.ok(timersAfterFirst.length >= 1, 'reset timer scheduled')

  // Step 3: Switch to q1 before timer fires -> old timer cancelled, ONLY q1 shows Copied after p2 resolves
  const p2 = defer()
  nextWrite = () => p2.promise
  copyButtons()[1].props.onClick()
  await qa.settle()
  assert.equal(qa.text().includes('Copied'), false, 'switching rows clears previous Copied before new promise resolves')
  p2.resolve()
  await qa.settle()
  for (const oldId of timersAfterFirst) {
    assert.ok(timers.clearedIds().includes(oldId), `old timer ${oldId} cancelled when switching rows`)
  }
  assert.equal(textOf(copyButtons()[0]).includes('Copied'), false)
  assert.ok(textOf(copyButtons()[1]).includes('Copied'))

  // Step 4: Fire current timers -> Copied resets cleanly
  timers.fireAll()
  qa.render()
  assert.equal(qa.text().includes('Copied'), false, 'reset timer clears Copied')

  // Step 5: Out-of-order race (slow rejection on q2 vs fast success on q1) + unmount cleanup
  const slowReject = defer()
  const fastResolve = defer()
  let callIdx = 0
  nextWrite = () => (++callIdx === 1 ? slowReject.promise : fastResolve.promise)
  copyButtons()[0].props.onClick()
  copyButtons()[1].props.onClick()
  fastResolve.resolve()
  await qa.settle()
  assert.ok(textOf(copyButtons()[1]).includes('Copied'))
  slowReject.reject(new Error('late refusal'))
  await qa.settle()
  assert.ok(textOf(copyButtons()[1]).includes('Copied'), 'stale out-of-order rejection must not clobber newer success')
  assert.equal(qa.inputs().length, 0)

  // Unmount cancels remaining timers and ignores late component writes/timers
  const pLate = defer()
  nextWrite = () => pLate.promise
  copyButtons()[0].props.onClick()
  qa.unmount()
  assert.equal(timers.activeIds().length, 0, 'all reset timers cleaned up on unmount')
  const createdBeforeLate = timers.createdEntries().length
  pLate.resolve()
  await new Promise((r) => setImmediate(r))
  // Hook itself may schedule its own internal timer; verify our component did NOT schedule a second timer or touch copiedState/manualCopy
  assert.ok(timers.createdEntries().length <= createdBeforeLate + 1, 'component schedules no timer after unmount')
})

// ============================================================================
// 3. Sv2KnowledgeScreen (components/studio-sections-v2/knowledge/screen.tsx)
// ============================================================================
function makeKnowledgeEnv({ clipboard, documentExtra = {} }) {
  const timers = makeTimerController()
  const harness = createHarness({
    timers,
    sandbox: {
      window: { location: { assign: () => {} } },
      document: { ...documentExtra },
      navigator: clipboard === undefined ? {} : { clipboard },
    },
  })
  const { Sv2KnowledgeScreen } = harness.load('components/studio-sections-v2/knowledge/screen.tsx')
  return { harness, timers, Sv2KnowledgeScreen }
}

const ADMIN_CONNS = {
  box: { st: 'admin', scope: { kind: 'all' } },
  ms: { st: 'admin', scope: { kind: 'all' } },
  drive: { st: 'on', scope: { kind: 'all' } },
}

await check('Sv2KnowledgeScreen / copyRefused: shows selectable focused+selected input for matching source only, zero "Copied" toast, clears on source/view switch', async () => {
  const rejected = []
  const { harness, Sv2KnowledgeScreen } = makeKnowledgeEnv({
    clipboard: {
      writeText: (text) => {
        rejected.push(text)
        return Promise.reject(Object.assign(new Error('NotAllowedError'), { name: 'NotAllowedError' }))
      },
    },
  })

  const kn = harness.mount(Sv2KnowledgeScreen, {
    preview: { view: 'source', src: 'box', conns: ADMIN_CONNS },
  })
  await kn.settle()

  const copyBtn = () => kn.buttons().find((b) => textOf(b).includes('Copy the request'))
  assert.ok(copyBtn(), 'Copy the request button is rendered on admin-blocked source')

  copyBtn().props.onClick()
  await kn.settle()

  const expectedBoxReq =
    'Please allow Deckster to read files in Box for me. Deckster can search and read only. It cannot change, move, share or delete anything.'
  assert.deepEqual(rejected, [expectedBoxReq])
  assert.equal(kn.text().includes('Copied.'), false, 'zero "Copied." toast on refusal')
  assert.ok(kn.text().includes('Copy this request manually'))
  assert.equal(kn.inputs().length, 1)
  assert.equal(kn.inputs()[0].props.readOnly, true)
  assert.equal(kn.inputs()[0].props.value, expectedBoxReq)
  assert.equal(kn.handleFor('kn-manual-copy-box').focusCount, 1)
  assert.equal(kn.handleFor('kn-manual-copy-box').selectCount, 1)

  // Switch back to All sources -> fallback cleared
  const backBtn = kn.buttons().find((b) => textOf(b).includes('All sources'))
  backBtn.props.onClick()
  kn.render()
  await kn.settle()
  assert.equal(kn.inputs().length, 0, 'switching back to All sources clears fallback')

  // Open another admin-blocked source (OneDrive & SharePoint) -> clean start, then refusal shows its own request text
  const msRow = kn.buttons().find((b) => textOf(b).includes('OneDrive & SharePoint'))
  msRow.props.onClick()
  kn.render()
  await kn.settle()
  assert.equal(kn.inputs().length, 0, 'no stale fallback from Box on OneDrive & SharePoint')

  copyBtn().props.onClick()
  await kn.settle()
  const expectedMsReq =
    'Please allow Deckster to read files in OneDrive & SharePoint for me. Deckster can search and read only. It cannot change, move, share or delete anything.'
  assert.equal(kn.inputs().length, 1)
  assert.equal(kn.inputs()[0].props.value, expectedMsReq)
  assert.equal(kn.handleFor('kn-manual-copy-ms').focusCount, 1)
  assert.equal(kn.handleFor('kn-manual-copy-ms').selectCount, 1)

  // Switch to Use tab -> clears fallback
  const useTab = kn.buttons().find((b) => textOf(b).trim() === 'Use')
  useTab.props.onClick()
  kn.render()
  await kn.settle()
  assert.equal(kn.inputs().length, 0, 'switching tab clears fallback')

  kn.unmount()
})

await check('Sv2KnowledgeScreen / copyUnavailable: missing navigator.clipboard + failing execCommand shows manual input and zero "Copied" toast', async () => {
  const { harness, Sv2KnowledgeScreen } = makeKnowledgeEnv({
    clipboard: undefined,
    documentExtra: { execCommand: () => false },
  })

  const kn = harness.mount(Sv2KnowledgeScreen, {
    preview: { view: 'source', src: 'box', conns: ADMIN_CONNS },
  })
  await kn.settle()

  kn.buttons().find((b) => textOf(b).includes('Copy the request')).props.onClick()
  await kn.settle()

  assert.equal(kn.text().includes('Copied.'), false, 'zero "Copied." toast when clipboard unavailable')
  assert.ok(kn.text().includes('Copy this request manually'))
  assert.equal(kn.inputs().length, 1)
  assert.equal(kn.inputs()[0].props.readOnly, true)
  assert.ok(kn.inputs()[0].props.value.includes('Please allow Deckster to read files in Box for me.'))
  assert.equal(kn.handleFor('kn-manual-copy-box').focusCount, 1)
  assert.equal(kn.handleFor('kn-manual-copy-box').selectCount, 1)

  kn.unmount()
})

await check('Sv2KnowledgeScreen / copySuccess: shows toast ONLY AFTER promise resolves, cancels old timer on source switch, clears fallback on later success, cleans up on unmount', async () => {
  let nextWrite = () => Promise.reject(new Error('refused'))
  const { harness, timers, Sv2KnowledgeScreen } = makeKnowledgeEnv({
    clipboard: { writeText: (text) => nextWrite(text) },
  })

  const kn = harness.mount(Sv2KnowledgeScreen, {
    preview: { view: 'source', src: 'box', conns: ADMIN_CONNS },
  })
  await kn.settle()

  const copyBtn = () => kn.buttons().find((b) => textOf(b).includes('Copy the request'))

  // Refusal first -> fallback shown
  copyBtn().props.onClick()
  await kn.settle()
  assert.equal(kn.inputs().length, 1)

  // Retry with deferred promise -> NO "Copied." toast before promise resolves!
  const p1 = defer()
  nextWrite = () => p1.promise
  copyBtn().props.onClick()
  await kn.settle()
  assert.equal(kn.text().includes('Copied.'), false, 'must not show "Copied." toast before clipboard promise resolves')

  // Resolve -> fallback clears, "Copied." toast appears
  p1.resolve()
  await kn.settle()
  assert.equal(kn.inputs().length, 0, 'later success clears manual fallback')
  assert.ok(kn.text().includes('Copied. Paste it in a message to your administrator.'))
  const timersForBox = timers.activeIds()
  assert.ok(timersForBox.length >= 1)

  // Switch source from Box -> All sources -> OneDrive & SharePoint -> Box's component timer cancelled and toast gone!
  const boxComponentTimerId = timersForBox[timersForBox.length - 1]
  kn.buttons().find((b) => textOf(b).includes('All sources')).props.onClick()
  kn.render()
  await kn.settle()
  assert.equal(kn.text().includes('Copied.'), false, 'toast cleared on leaving source')
  assert.ok(timers.clearedIds().includes(boxComponentTimerId), `box component reset timer ${boxComponentTimerId} explicitly cancelled on row switch`)

  // Open OneDrive & SharePoint, copy succeeds -> hook cancels prior timer too, then unmount cleans up remaining timers
  kn.buttons().find((b) => textOf(b).includes('OneDrive & SharePoint')).props.onClick()
  kn.render()
  await kn.settle()
  const p2 = defer()
  nextWrite = () => p2.promise
  copyBtn().props.onClick()
  p2.resolve()
  await kn.settle()
  for (const oldId of timersForBox) {
    assert.ok(timers.clearedIds().includes(oldId), `all prior timers (${oldId}) cancelled after switching and copying next source`)
  }
  assert.ok(kn.text().includes('Copied. Paste it in a message to your administrator.'))

  kn.unmount()
  assert.equal(timers.activeIds().length, 0, 'all timers cleaned up on unmount')
  assert.equal(kn.lateWrites, 0)
})

// ============================================================================
// 4. AdminCouponsPage (app/admin/coupons/page.tsx)
// ============================================================================
const FIXTURE_COUPONS = [
  {
    id: 'c1',
    code: 'INVITE25',
    valueCents: 2500,
    currency: 'usd',
    tier: 'pro',
    maxRedemptions: 10,
    timesRedeemed: 2,
    perUserLimit: 1,
    expiresAt: null,
    active: true,
    note: 'Cohort A',
    createdBy: 'admin@northwind-fixture.invalid',
    createdAt: '2026-12-30T12:00:00Z',
    _count: { redemptions: 2 },
  },
  {
    id: 'c2',
    code: 'BETA50',
    valueCents: 5000,
    currency: 'usd',
    tier: 'premium',
    maxRedemptions: null,
    timesRedeemed: 1,
    perUserLimit: 1,
    expiresAt: null,
    active: true,
    note: null,
    createdBy: 'admin@northwind-fixture.invalid',
    createdAt: '2026-12-31T12:00:00Z',
    _count: { redemptions: 1 },
  },
]

function makeCouponsEnv({ clipboard, documentExtra = {}, coupons = FIXTURE_COUPONS }) {
  const timers = makeTimerController()
  const harness = createHarness({
    timers,
    stubs: {
      'next-auth/react': {
        useSession: () => ({
          data: { user: { id: 'admin1', email: 'admin@northwind-fixture.invalid' } },
          status: 'authenticated',
        }),
      },
      'next/navigation': { useRouter: () => ({ push: () => {} }) },
    },
    sandbox: {
      document: { ...documentExtra },
      navigator: clipboard === undefined ? {} : { clipboard },
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ coupons }),
      }),
    },
  })
  const AdminCouponsPage = harness.load('app/admin/coupons/page.tsx').default
  return { harness, timers, AdminCouponsPage }
}

await check('AdminCouponsPage / copyRefused: shows selectable focused+selected input for matching row only, zero "Copied", switches cleanly between rows, keeps 074 credit-only labels', async () => {
  const rejected = []
  const { harness, AdminCouponsPage } = makeCouponsEnv({
    clipboard: {
      writeText: (text) => {
        rejected.push(text)
        return Promise.reject(Object.assign(new Error('NotAllowedError'), { name: 'NotAllowedError' }))
      },
    },
  })

  const page = harness.mount(AdminCouponsPage, {})
  await page.settle()

  // Preserve 074 credit-only labels
  assert.ok(page.text().includes('$25.00 credits') && page.text().includes('$50.00 credits'))
  assert.doesNotMatch(page.text(), /\b(?:Starter|Pro|Max|Plan tier)\b/)

  const codeBtn = (code) => page.buttons().find((b) => textOf(b).includes(code))
  assert.ok(codeBtn('INVITE25') && codeBtn('BETA50'))

  // Click INVITE25 -> refused -> NO Copied / Check, ONLY c1 shows read-only input focused & selected
  codeBtn('INVITE25').props.onClick()
  await page.settle()

  assert.deepEqual(rejected, ['INVITE25'])
  assert.equal(page.text().includes('Copied'), false, 'zero "Copied" on refusal')
  assert.equal(page.allNodes().some((n) => n.type === 'icon-Check'), false, 'zero Check icon on refusal')
  assert.ok(page.text().includes('Copy this code manually'))
  assert.equal(page.inputs().length, 1, 'fallback input shown for matching row only')
  assert.equal(page.inputs()[0].props.id, 'coupon-manual-copy-c1')
  assert.equal(page.inputs()[0].props.readOnly, true)
  assert.equal(page.inputs()[0].props.value, 'INVITE25')
  assert.equal(page.handleFor('coupon-manual-copy-c1').focusCount, 1)
  assert.equal(page.handleFor('coupon-manual-copy-c1').selectCount, 1)

  // Switch to BETA50 -> clears c1 fallback, shows ONLY c2 fallback focused & selected
  codeBtn('BETA50').props.onClick()
  await page.settle()

  assert.equal(page.inputs().length, 1)
  assert.equal(page.inputs()[0].props.id, 'coupon-manual-copy-c2')
  assert.equal(page.inputs()[0].props.value, 'BETA50')
  assert.equal(page.handleFor('coupon-manual-copy-c2').focusCount, 1)
  assert.equal(page.handleFor('coupon-manual-copy-c2').selectCount, 1)

  page.unmount()
})

await check('AdminCouponsPage / copyUnavailable: missing navigator.clipboard + failing execCommand does not throw, shows selectable code and zero "Copied"', async () => {
  const { harness, AdminCouponsPage } = makeCouponsEnv({
    clipboard: undefined,
    documentExtra: { execCommand: () => false },
  })

  const page = harness.mount(AdminCouponsPage, {})
  await page.settle()

  page.buttons().find((b) => textOf(b).includes('INVITE25')).props.onClick()
  await page.settle()

  assert.equal(page.text().includes('Copied'), false, 'zero "Copied" when clipboard unavailable')
  assert.equal(page.allNodes().some((n) => n.type === 'icon-Check'), false)
  assert.ok(page.text().includes('Copy this code manually'))
  assert.equal(page.inputs().length, 1)
  assert.equal(page.inputs()[0].props.readOnly, true)
  assert.equal(page.inputs()[0].props.value, 'INVITE25')
  assert.equal(page.handleFor('coupon-manual-copy-c1').focusCount, 1)
  assert.equal(page.handleFor('coupon-manual-copy-c1').selectCount, 1)

  page.unmount()
})

await check('AdminCouponsPage / copySuccess: confirms matching row ONLY AFTER promise resolves, cancels old reset timer on row switch, clears fallback on later success, cleans up on unmount', async () => {
  let nextWrite = () => Promise.reject(new Error('refused'))
  const { harness, timers, AdminCouponsPage } = makeCouponsEnv({
    clipboard: { writeText: (text) => nextWrite(text) },
  })

  const page = harness.mount(AdminCouponsPage, {})
  await page.settle()

  const codeBtn = (code) => page.buttons().find((b) => textOf(b).includes(code))

  // Step 1: Failure -> fallback shown on c1
  codeBtn('INVITE25').props.onClick()
  await page.settle()
  assert.equal(page.inputs().length, 1)

  // Step 2: Retry with pending promise -> NO "Copied" or Check before promise resolves!
  const p1 = defer()
  nextWrite = () => p1.promise
  codeBtn('INVITE25').props.onClick()
  await page.settle()
  assert.equal(page.text().includes('Copied'), false, 'must not show Copied before writeText resolves')
  assert.equal(page.allNodes().some((n) => n.type === 'icon-Check'), false)

  // Resolve p1 -> fallback cleared, ONLY INVITE25 row shows Copied
  p1.resolve()
  await page.settle()
  assert.equal(page.inputs().length, 0, 'later success clears manual fallback')
  assert.ok(textOf(codeBtn('INVITE25')).includes('Copied'), 'INVITE25 confirms Copied')
  assert.equal(textOf(codeBtn('BETA50')).includes('Copied'), false, 'BETA50 does not show Copied')
  const c1Timers = timers.activeIds()
  assert.ok(c1Timers.length >= 1)

  // Step 3: Switch to BETA50 -> cancels c1's old timer, sets Copied ONLY on BETA50 after p2 resolves
  const p2 = defer()
  nextWrite = () => p2.promise
  codeBtn('BETA50').props.onClick()
  await page.settle()
  assert.equal(page.text().includes('Copied'), false, 'previous Copied cleared while next row copy is pending')
  p2.resolve()
  await page.settle()
  for (const oldId of c1Timers) {
    assert.ok(timers.clearedIds().includes(oldId), `old timer ${oldId} cancelled on row switch`)
  }
  assert.equal(textOf(codeBtn('INVITE25')).includes('Copied'), false)
  assert.ok(textOf(codeBtn('BETA50')).includes('Copied'))

  // Step 4: Switch to INVITE25 and FAIL -> cancels BETA50 timer, zero Copied, shows INVITE25 fallback
  const c2Timers = timers.activeIds()
  nextWrite = () => Promise.reject(new Error('refused'))
  codeBtn('INVITE25').props.onClick()
  await page.settle()
  assert.ok(timers.clearedIds().some((id) => c2Timers.includes(id)), 'BETA50 reset timer cancelled on row failure')
  assert.equal(page.text().includes('Copied'), false)
  assert.equal(page.inputs().length, 1)
  assert.equal(page.inputs()[0].props.value, 'INVITE25')

  // Step 5: Succeed on BETA50, then unmount -> all timers cleaned up and zero post-unmount writes
  const p3 = defer()
  nextWrite = () => p3.promise
  codeBtn('BETA50').props.onClick()
  p3.resolve()
  await page.settle()
  assert.ok(textOf(codeBtn('BETA50')).includes('Copied'))

  const pLate = defer()
  nextWrite = () => pLate.promise
  codeBtn('INVITE25').props.onClick()
  page.unmount()
  assert.equal(timers.activeIds().length, 0, 'all timers cleaned up on unmount')
  const createdBeforeLate = timers.createdEntries().length
  pLate.resolve()
  await new Promise((r) => setImmediate(r))
  assert.ok(timers.createdEntries().length <= createdBeforeLate + 1, 'component schedules no timer after unmount')
})

console.log(`\n${passed} passed, ${failed.length} failed`)
if (failed.length > 0) {
  console.error('Failed checks:', failed)
  process.exit(1)
}
console.log('test-copy-status: all checks passed; no network.')
