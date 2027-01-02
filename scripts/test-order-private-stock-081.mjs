// Piece 081: Only stock companions in the first release (E04-2, E04-5, E04-8, E04-13).
// Plain-Node offline proof: transpile + vm + real React hooks/markup + real server handlers + negative mutants.
// ZERO Chrome/Playwright, ZERO next build, ZERO network, ZERO DB, ZERO secrets.
// Run: node scripts/test-order-private-stock-081.mjs

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { PIECE_052_BASE_COMMIT, strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'
import { strip081PublishDialog } from './studio-join3-strip.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

// Fail closed if anything attempts an unstubbed outbound network call.
globalThis.fetch = () => {
  throw new Error('network is forbidden in offline proof 081')
}

const FLAG = 'NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED'
const BASE_COMMIT = process.env.PIECE_081_BASE_COMMIT || 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'

const FILES = {
  companionsPage: 'app/(app)/studio/companions/page.tsx',
  companionsCreate: 'app/(app)/studio/companions/create/page.tsx',
  profileSection: 'components/settings/profile-companions-section.tsx',
  profileLib: 'lib/studio-profile-companions.ts',
  companionLib: 'lib/studio-companion.ts',
  companionHook: 'hooks/use-studio-companion.ts',
  voiceCallHook: 'hooks/use-studio-voice-call.ts',
  publishDialog: 'components/publish-dialog.tsx',
  publishedViewer: 'components/published-viewer.tsx',
  chatHeader: 'components/builder/chat-v2/studio-chat-v2-header.tsx',
  chatThread: 'components/builder/chat-v2/studio-chat-v2-thread.tsx',
  chatWelcome: 'components/builder/chat-v2/studio-chat-v2-welcome.tsx',
  chatNotes: 'components/builder/chat-v2/studio-chat-v2-mid-c.tsx',
  chatBox: 'components/builder/chat-v2/studio-chat-v2-box.tsx',
  chatBackLib: 'lib/studio-chat-v2-fix-v.ts',
  chatBackComp: 'components/builder/chat-v2/studio-chat-v2-fix-v.tsx',
  paymentStore: 'lib/server/companion-generation-payment-store.ts',
  spawnProxy: 'lib/server/avatar-spawn-proxy.ts',
  playbackAccess: 'lib/server/avatar-playback-access.ts',
  packAccess: 'lib/server/avatar-pack-access.ts',
}

const OWN = 'u-0123456789abcdefghijklmnop'
const OWN2 = 'u-zyxwvutsrqponmlkjihgfedcba'
const USER_A = 'owner-alpha-081'
const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ZkAAAAASUVORK5CYII=',
  'base64',
)

const UAT_BASE_ENV = Object.freeze({
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_PARITY_IDENTITY: 'true',
  NEXT_PUBLIC_STUDIO_P2_PUBLISH: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true',
})

const ALL_COMPANION_FLAGS_ON = Object.freeze({
  ...UAT_BASE_ENV,
  NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_COMPANION_PAYMENT_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
})

const OFF_FLAG_VALUES = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const git = (args) =>
  execFileSync('git', args, {
    cwd: ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

function baseSource(rel) {
  try {
    git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`])
    return git(['show', `${BASE_COMMIT}:${rel}`])
  } catch {
    return null
  }
}

const HAVE_BASE = baseSource(FILES.companionLib) !== null

const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const macro = () => new Promise((resolve) => setImmediate(resolve))
const jsonRes = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

// ---------------------------------------------------------------------------
// Assertion & runner accounting
// ---------------------------------------------------------------------------

let assertions = 0
let sectionsPassed = 0
const sectionsFailed = []
let mutantsCaught = 0
const mutantsMissed = []

const countAssert =
  (fn) =>
  (...args) => {
    assertions += 1
    return fn(...args)
  }

const eq = countAssert(assert.equal)
const deepEq = countAssert(assert.deepEqual)
const ok = countAssert(assert.ok)
const match = countAssert(assert.match)
const nomatch = countAssert(assert.doesNotMatch)

async function section(label, fn) {
  try {
    await fn()
    sectionsPassed += 1
    console.log(`PASS [${sectionsPassed}] ${label}`)
  } catch (err) {
    sectionsFailed.push(label)
    console.error(`FAIL ${label}\n     ${String(err?.stack ?? err).split('\n').slice(0, 8).join('\n     ')}`)
  }
}

class SwapError extends Error {}

function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) {
    throw new SwapError(
      `expected exactly 1 occurrence of ${JSON.stringify(target.slice(0, 80))}, found ${parts.length - 1}`,
    )
  }
  return parts[0] + replacement + parts[1]
}

async function mutant(label, fn) {
  try {
    await fn()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (err) {
    if (err instanceof SwapError || err?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(`MISSED mutant ${label} (non-assertion error): ${String(err?.message ?? err).slice(0, 180)}`)
    } else {
      mutantsCaught += 1
      console.log(`CAUGHT mutant ${label}`)
    }
  }
}

// ---------------------------------------------------------------------------
// Transpile, bare-VM, module loader, and deterministic React hook harness
// ---------------------------------------------------------------------------

const compileCache = new Map()
function compileTs(source, fileName) {
  const key = `${fileName}\0${crypto.createHash('sha1').update(source).digest('hex')}`
  const hit = compileCache.get(key)
  if (hit) return hit
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  if (errs.length > 0) {
    throw new Error(
      `TS diagnostics in ${fileName}: ${errs.map((e) => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`,
    )
  }
  compileCache.set(key, out.outputText)
  return out.outputText
}

function loadBareVm(rel, { env = {}, source = read(rel), extraGlobals = {} } = {}) {
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      throw new Error(`${rel} must stay import-free, got require(${id})`)
    },
    process: { env: { ...env } },
    URL,
    URLSearchParams,
    Response,
    Request,
    Headers,
    FormData,
    Blob,
    TextEncoder,
    AbortSignal,
    ...extraGlobals,
  }
  vm.runInNewContext(compileTs(source, rel), sandbox, { filename: rel })
  return mod.exports
}

const iconCache = {}
const lucideStub = new Proxy(
  {},
  {
    get(_, name) {
      if (name === '__esModule') return true
      if (typeof name !== 'string') return undefined
      return (iconCache[name] ??= Object.assign(
        function Icon(props) {
          return jsxRuntime.jsx('svg', { 'data-icon': name, 'aria-hidden': props['aria-hidden'] })
        },
        { displayName: name },
      ))
    },
  },
)

const radixPassthrough = { __esModule: true }
for (const part of ['Root', 'Trigger', 'Content', 'Portal', 'Anchor']) {
  radixPassthrough[part] = function RadixPart({ children }) {
    return part === 'Content' || part === 'Portal'
      ? null
      : React.isValidElement(children)
        ? children
        : jsxRuntime.jsx(React.Fragment, { children })
  }
}

const DEFAULT_STUBS = {
  'lucide-react': lucideStub,
  '@radix-ui/react-popover': radixPassthrough,
  'react-dom': { createPortal: () => null },
  '@/components/ui/dropdown-menu': {
    __esModule: true,
    DropdownMenu: ({ children }) => jsxRuntime.jsx(React.Fragment, { children }),
    DropdownMenuTrigger: ({ children }) => children,
    DropdownMenuContent: () => null,
    DropdownMenuItem: () => null,
    DropdownMenuSeparator: () => null,
  },
  'components/builder/chat/studio-stage-show-canvas': {
    STUDIO_STAGE_OPEN_GATE_ENABLED: false,
    StudioStageShowCanvas: () => null,
  },
  '@/components/builder/template-picker': {
    ComposerTemplatePopupBody: () => null,
    TemplatePickerContent: () => null,
  },
  '@/lib/studio-composer-popups': { keepPopupOpenForDropdownList: () => {} },
}

function resolveFile(fromRel, spec) {
  const base = spec.startsWith('@/')
    ? path.join(ROOT, spec.slice(2))
    : path.resolve(path.dirname(path.join(ROOT, fromRel)), spec)
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.relative(ROOT, candidate).split(path.sep).join('/')
    }
  }
  throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
}

function makeLoader({ env = {}, overrides = {}, stubs = {}, reactImpl = React, globals = {} } = {}) {
  const cache = new Map()
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const req = (spec) => {
      if (spec === 'react') return reactImpl
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (spec in stubs) return stubs[spec]
      if (spec in DEFAULT_STUBS) return DEFAULT_STUBS[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const target = resolveFile(rel, spec)
        if (target in stubs) return stubs[target]
        if (target in DEFAULT_STUBS) return DEFAULT_STUBS[target]
        return load(target)
      }
      return nodeRequire(spec)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    const code = compileTs(text, rel)
    const extraNames = Object.keys(globals)
    const extraVals = extraNames.map((k) => globals[k])
    new Function('module', 'exports', 'require', 'process', ...extraNames, code)(
      mod,
      mod.exports,
      req,
      { env: { ...env } },
      ...extraVals,
    )
    return mod.exports
  }
  return { load }
}

// Deterministic React hook runner (state, refs, memo, callback, effect, useSyncExternalStore)
function createHookRuntime() {
  const HC = { inst: null, effects: null, dirty: false, ids: 0 }
  const slot = (init) => {
    const inst = HC.inst
    const s = (inst.slots[inst.cursor] ??= init())
    inst.cursor += 1
    return s
  }
  const fakeReact = {
    ...React,
    default: null,
    useState(initial) {
      const s = slot(() => ({ value: typeof initial === 'function' ? initial() : initial }))
      return [
        s.value,
        (value) => {
          const next = typeof value === 'function' ? value(s.value) : value
          if (!Object.is(next, s.value)) {
            s.value = next
            HC.dirty = true
          }
        },
      ]
    },
    useReducer(reducer, initial) {
      const s = slot(() => ({ value: initial }))
      return [
        s.value,
        (action) => {
          const next = reducer(s.value, action)
          if (!Object.is(next, s.value)) {
            s.value = next
            HC.dirty = true
          }
        },
      ]
    },
    useRef(initial) {
      return slot(() => ({ current: initial }))
    },
    useMemo(fn, deps) {
      const s = slot(() => ({ deps: null, value: undefined }))
      if (!s.deps || !deps || deps.some((v, i) => !Object.is(v, s.deps[i]))) {
        s.value = fn()
        s.deps = deps
      }
      return s.value
    },
    useCallback(fn, deps) {
      return fakeReact.useMemo(() => fn, deps)
    },
    useEffect(fn, deps) {
      const s = slot(() => ({ deps: null, cleanup: undefined }))
      if (!s.deps || !deps || deps.some((v, i) => !Object.is(v, s.deps[i]))) {
        s.deps = deps
        HC.effects?.push(() => {
          if (typeof s.cleanup === 'function') s.cleanup()
          s.cleanup = fn()
        })
      }
    },
    useLayoutEffect(fn, deps) {
      return fakeReact.useEffect(fn, deps)
    },
    useInsertionEffect() {},
    useImperativeHandle() {},
    useId() {
      const s = slot(() => ({ id: `:p81-${HC.ids++}:` }))
      return s.id
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const s = slot(() => ({ sub: null, unsub: null }))
      if (s.sub !== subscribe) {
        if (typeof s.unsub === 'function') s.unsub()
        s.sub = subscribe
        s.unsub = subscribe(() => {
          HC.dirty = true
        })
      }
      return getSnapshot()
    },
    useContext(context) {
      return context?._currentValue
    },
    useTransition() {
      return [false, (fn) => fn()]
    },
    useDeferredValue(value) {
      return value
    },
  }
  fakeReact.default = fakeReact

  const MEMO = Symbol.for('react.memo')
  const FORWARD = Symbol.for('react.forward_ref')

  function mount(element, { effects = true } = {}) {
    const instances = new Map()
    let lastExpanded = null
    function expand(node, key) {
      if (Array.isArray(node)) return node.map((child, idx) => expand(child, `${key}/${child?.key ?? idx}`))
      if (node === null || node === undefined || typeof node === 'boolean' || typeof node !== 'object') return node
      let type = node.type
      if (typeof type === 'object' && type !== null && type.$$typeof === MEMO) type = type.type
      if (typeof type === 'object' && type !== null && type.$$typeof === FORWARD) {
        const render = type.render
        type = (props) => render(props, null)
      }
      if (typeof type === 'function') {
        const id = `${key}/${type.name || 'anon'}#${node.key ?? ''}`
        const inst = instances.get(id) ?? { slots: [], cursor: 0 }
        instances.set(id, inst)
        inst.cursor = 0
        const prev = HC.inst
        HC.inst = inst
        try {
          return expand(type(node.props), id)
        } finally {
          HC.inst = prev
        }
      }
      const { children, ...props } = node.props || {}
      const kids = children === undefined ? [] : [expand(children, `${key}/c`)].flat(Infinity)
      return React.createElement(type, props, ...kids)
    }
    let html = ''
    let currentElement = element
    const draw = (nextElement = currentElement) => {
      currentElement = nextElement
      for (let round = 0; round < 12; round++) {
        HC.effects = effects ? [] : null
        HC.dirty = false
        lastExpanded = expand(currentElement, 'r')
        html = renderToStaticMarkup(lastExpanded).replace(/<link rel="preload"[^>]*\/>/g, '')
        const run = HC.effects || []
        HC.effects = null
        for (const eff of run) eff()
        if (!HC.dirty) return html
      }
      throw new Error('mounted tree did not settle within 12 passes')
    }
    draw()
    return {
      html: () => html,
      tree: () => lastExpanded,
      draw,
      unmount() {
        for (const inst of instances.values()) {
          for (const s of inst.slots) {
            if (s && typeof s.cleanup === 'function') {
              s.cleanup()
              s.cleanup = undefined
            }
            if (s && typeof s.unsub === 'function') {
              s.unsub()
              s.unsub = undefined
            }
          }
        }
      },
    }
  }

  return { fakeReact, mount }
}

function findElements(node, pred, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findElements(child, pred, out)
    return out
  }
  if (pred(node)) out.push(node)
  if (node.props && node.props.children !== undefined) {
    findElements(node.props.children, pred, out)
  }
  return out
}

function memoryStorage(init = {}) {
  const map = new Map(Object.entries(init))
  const writes = []
  return {
    map,
    writes,
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      writes.push([key, String(value)])
      map.set(key, String(value))
    },
    removeItem(key) {
      writes.push(['REMOVE:' + key, null])
      map.delete(key)
    },
    snapshot() {
      return JSON.stringify(Object.fromEntries([...map.entries()].sort()))
    },
  }
}

function fakeRoot() {
  const root = { attrs: {}, styles: {} }
  root.setAttribute = (k, v) => {
    root.attrs[k] = String(v)
  }
  root.removeAttribute = (k) => {
    delete root.attrs[k]
  }
  root.style = {
    setProperty: (k, v) => {
      root.styles[k] = v
    },
    removeProperty: (k) => {
      delete root.styles[k]
    },
  }
  return root
}

function makeFakeDocument({ fullscreen = false } = {}) {
  const listeners = new Map()
  const root = fakeRoot()
  const doc = {
    documentElement: root,
    fullscreenElement: fullscreen ? { tagName: 'DIV' } : null,
    addEventListener(type, fn) {
      const set = listeners.get(type) ?? new Set()
      set.add(fn)
      listeners.set(type, set)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    setFullscreen(next) {
      doc.fullscreenElement = next ? { tagName: 'DIV' } : null
      for (const fn of [...(listeners.get('fullscreenchange') ?? [])]) fn()
    },
  }
  return doc
}

// ---------------------------------------------------------------------------
// Reusable sub-suites (also invoked by negative mutants)
// ---------------------------------------------------------------------------

async function verifyDirectRoutes(overrides = {}) {
  // 1. /studio/companions with stock-only ON + Profile ON -> retains Profile redirect
  {
    const calls = []
    class RedirectSignal extends Error {}
    class NotFoundSignal extends Error {}
    const { load } = makeLoader({
      env: { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' },
      overrides,
      stubs: {
        'next/navigation': {
          redirect: (href) => {
            calls.push(['redirect', href])
            throw new RedirectSignal(href)
          },
          notFound: () => {
            calls.push(['notFound'])
            throw new NotFoundSignal()
          },
        },
        '@/hooks/use-auth': {
          useAuth: () => {
            calls.push(['useAuth'])
            return { user: { id: USER_A } }
          },
        },
        '@/components/studio-avatar-spawn/creation-access-context': {
          useAvatarCreationAccess: () => true,
        },
        '@/components/studio-avatar-spawn/studio-avatar-spawn-app': {
          StudioAvatarSpawnApp: () => {
            calls.push(['StudioAvatarSpawnApp'])
            return null
          },
        },
        '@/components/studio-avatar-spawn/my-companions-page': {
          MyCompanionsPage: () => {
            calls.push(['MyCompanionsPage'])
            return null
          },
        },
      },
    })
    const Page = load(FILES.companionsPage).default
    let caught = null
    try {
      Page()
    } catch (e) {
      caught = e
    }
    ok(caught instanceof RedirectSignal, 'companions/page with Profile ON + stock-only ON must redirect to Profile')
    deepEq(calls, [['redirect', '/settings/profile#companions']], 'exact Profile redirect target')
  }

  // 2. /studio/companions with stock-only ON + Profile OFF (even when MY_COMPANIONS & AVATAR_SPAWN are ON) -> notFound()
  {
    const calls = []
    class NotFoundSignal extends Error {}
    const { load } = makeLoader({
      env: {
        ...ALL_COMPANION_FLAGS_ON,
        NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'false',
        [FLAG]: 'true',
      },
      overrides,
      stubs: {
        'next/navigation': {
          redirect: (href) => {
            calls.push(['redirect', href])
            throw new Error('unexpected redirect')
          },
          notFound: () => {
            calls.push(['notFound'])
            throw new NotFoundSignal()
          },
        },
        '@/hooks/use-auth': {
          useAuth: () => {
            calls.push(['useAuth'])
            return { user: { id: USER_A } }
          },
        },
        '@/components/studio-avatar-spawn/creation-access-context': {
          useAvatarCreationAccess: () => {
            calls.push(['useAvatarCreationAccess'])
            return true
          },
        },
        '@/components/studio-avatar-spawn/studio-avatar-spawn-app': {
          StudioAvatarSpawnApp: () => {
            calls.push(['StudioAvatarSpawnApp'])
            return null
          },
        },
        '@/components/studio-avatar-spawn/my-companions-page': {
          MyCompanionsPage: () => {
            calls.push(['MyCompanionsPage'])
            return null
          },
        },
      },
    })
    const Page = load(FILES.companionsPage).default
    let caught = null
    try {
      Page()
    } catch (e) {
      caught = e
    }
    ok(caught instanceof NotFoundSignal, 'companions/page without Profile in stock-only ON must call notFound()')
    deepEq(calls, [['notFound']], 'companions/page must not mount MyCompanionsPage or StudioAvatarSpawnApp or call useAuth')
  }

  // 3. /studio/companions/create with stock-only ON -> notFound() BEFORE owner lookup or form or payment gate
  {
    const calls = []
    class NotFoundSignal extends Error {}
    const { load } = makeLoader({
      env: { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' },
      overrides,
      stubs: {
        'next/link': { __esModule: true, default: 'a' },
        'next/navigation': {
          notFound: () => {
            calls.push(['notFound'])
            throw new NotFoundSignal()
          },
        },
        'app/(app)/studio/companions/creation-access.ts': {
          avatarCreationOwner: async () => {
            calls.push(['avatarCreationOwner'])
            return USER_A
          },
        },
        '@/components/studio-avatar-spawn/creation-access-context': {
          StudioAvatarCreationForm: () => {
            calls.push(['StudioAvatarCreationForm'])
            return null
          },
        },
        '@/components/studio-companion-payment/companion-payment-gate': {
          CompanionPaymentGate: () => {
            calls.push(['CompanionPaymentGate'])
            return null
          },
        },
      },
    })
    const CreatePage = load(FILES.companionsCreate).default
    let caught = null
    try {
      await CreatePage()
    } catch (e) {
      caught = e
    }
    ok(caught instanceof NotFoundSignal, 'companions/create in stock-only ON must call notFound()')
    deepEq(calls, [['notFound']], 'companions/create must call notFound() BEFORE avatarCreationOwner or form/payment gate')
  }
}

async function verifyProfileStockOnly(overrides = {}) {
  const { fakeReact, mount } = createHookRuntime()
  const requests = []
  const fetchImpl = async (url, init = {}) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    requests.push({ url: String(url), method, body: init?.body ?? null })
    if (String(url) === '/api/avatar/companions' && method === 'GET') {
      return jsonRes(200, {
        companions: [
          {
            id: OWN,
            displayName: 'Coach Aria',
            packBaseUrl: `/api/avatar/pack/${OWN}`,
            presenter_profile: { presenter_type: 'man', voice_id: 'andrew', pace: 'normal' },
          },
          {
            id: OWN2,
            displayName: 'Custom Two',
            packBaseUrl: `/api/avatar/pack/${OWN2}`,
            presenter_profile: { presenter_type: 'woman', voice_id: 'ava', pace: 'normal' },
          },
        ],
        primary_companion_id: OWN,
      })
    }
    if (String(url) === '/api/avatar/companion-choice' && method === 'GET') {
      return jsonRes(200, { chosen: true, primary_companion_id: OWN })
    }
    if (String(url) === '/api/avatar/companions' && method === 'PATCH') {
      const parsed = JSON.parse(String(init.body))
      return jsonRes(200, { primary_companion_id: parsed.primary_companion_id })
    }
    throw new Error(`unexpected profile fetch: ${method} ${url}`)
  }

  const { load } = makeLoader({
    env: { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' },
    overrides,
    reactImpl: fakeReact,
    stubs: {
      '@/hooks/use-auth': {
        useAuth: () => ({ user: { id: USER_A }, isLoading: false, isAuthenticated: true }),
      },
    },
  })
  const { ProfileCompanionsSection } = load(FILES.profileSection)
  const mounted = mount(React.createElement(ProfileCompanionsSection, { variant: 'studio', fetchImpl }))
  await macro()
  await tick()
  mounted.draw()

  const html = mounted.html()
  nomatch(html, /data-companion-kind="private"/, 'Profile in stock-only mode must render zero private cards')
  nomatch(html, new RegExp(OWN), 'Profile must not render private companion ID')
  nomatch(html, /Coach Aria|Custom Two/, 'Profile must not render private companion display names')
  nomatch(html, /\/api\/avatar\/pack\//, 'Profile must emit zero private pack portrait URLs')
  nomatch(html, /data-companion-edit-profile/, 'Profile must omit private Edit profile buttons')
  match(html, /data-companion-card="maya" data-companion-kind="stock" data-companion-primary="true"/, 'Maya is primary fallback when saved primary is private')
  match(html, /data-companion-card="felix" data-companion-kind="stock" data-companion-primary="false"/, 'Felix stock card rendered')
  match(html, /data-companion-card="bob" data-companion-kind="stock" data-companion-primary="false"/, 'Bob stock card rendered')
  eq(
    requests.filter((r) => r.method !== 'GET').length,
    0,
    'Profile must NEVER automatically save a replacement or delete private records',
  )
  mounted.unmount()

  // Also test Profile when /api/avatar/companion-choice fails (500) AND server returned private primary
  const requests500 = []
  const fetch500 = async (url, init = {}) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    requests500.push({ url: String(url), method })
    if (String(url) === '/api/avatar/companions') {
      return jsonRes(200, {
        companions: [{ id: OWN, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${OWN}` }],
        primary_companion_id: OWN,
      })
    }
    return jsonRes(500, { error: 'boom' })
  }
  const rt500 = createHookRuntime()
  const loader500 = makeLoader({
    env: { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' },
    overrides,
    reactImpl: rt500.fakeReact,
    stubs: {
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: USER_A }, isLoading: false, isAuthenticated: true }) },
    },
  })
  const m500 = rt500.mount(
    React.createElement(loader500.load(FILES.profileSection).ProfileCompanionsSection, { fetchImpl: fetch500 }),
  )
  await macro()
  await tick()
  m500.draw()
  nomatch(m500.html(), /data-companion-kind="private"|\/api\/avatar\/pack\/|Coach Aria/, 'Profile fails closed on choice 500')
  match(m500.html(), /data-companion-card="maya" data-companion-kind="stock" data-companion-primary="true"/, 'Maya primary fallback on choice 500')
  eq(requests500.filter((r) => r.method !== 'GET').length, 0, 'zero writes on choice 500')
  m500.unmount()

  // Also test Profile preserving an existing stock selection ('bob') while hiding owned private companions
  const stockRequests = []
  const fetchStock = async (url, init = {}) => {
    const method = (init?.method ?? 'GET').toUpperCase()
    stockRequests.push({ url: String(url), method, body: init?.body ?? null })
    if (String(url) === '/api/avatar/companions' && method === 'GET') {
      return jsonRes(200, {
        companions: [{ id: OWN, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${OWN}` }],
        primary_companion_id: 'bob',
      })
    }
    if (String(url) === '/api/avatar/companion-choice' && method === 'GET') {
      return jsonRes(200, { chosen: true, primary_companion_id: 'bob' })
    }
    if (String(url) === '/api/avatar/companions' && method === 'PATCH') {
      const parsed = JSON.parse(String(init.body))
      return jsonRes(200, { primary_companion_id: parsed.primary_companion_id })
    }
    throw new Error(`unexpected stock profile fetch: ${method} ${url}`)
  }
  const rtStock = createHookRuntime()
  const loaderStock = makeLoader({
    env: { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' },
    overrides,
    reactImpl: rtStock.fakeReact,
    stubs: {
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: USER_A }, isLoading: false, isAuthenticated: true }) },
    },
  })
  const mStock = rtStock.mount(
    React.createElement(loaderStock.load(FILES.profileSection).ProfileCompanionsSection, { fetchImpl: fetchStock }),
  )
  await macro()
  await tick()
  mStock.draw()
  match(mStock.html(), /data-companion-card="bob" data-companion-kind="stock" data-companion-primary="true"/, 'existing stock choice Bob is preserved')
  nomatch(mStock.html(), /data-companion-kind="private"|Coach Aria|\/api\/avatar\/pack\//, 'private cards still omitted when stock choice is active')
  eq(stockRequests.filter((r) => r.method !== 'GET').length, 0, 'zero automatic saves when stock choice is preserved')

  // Clicking "Make primary" on Felix works for stock choices
  const felixBtn = findElements(
    mStock.tree(),
    (n) => n.type === 'button' && n.props?.['data-companion-make-primary'] === 'felix',
  )[0]
  ok(Boolean(felixBtn), 'Make primary button rendered for stock companion Felix')
  await felixBtn.props.onClick()
  await tick()
  mStock.draw()
  match(mStock.html(), /data-companion-card="felix" data-companion-kind="stock" data-companion-primary="true"/, 'explicit user stock switch saves Felix')
  eq(stockRequests.filter((r) => r.method === 'PATCH').length, 1, 'exactly 1 explicit user PATCH for Felix')
  mStock.unmount()
}

async function verifyCompanionAndVoiceStockOnly(overrides = {}) {
  const onEnv = { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' }
  const L = loadBareVm(FILES.companionLib, {
    env: onEnv,
    source: overrides[FILES.companionLib] ?? read(FILES.companionLib),
  })

  // 1. Flag exactness
  eq(L.studioStockOnlyOn(), true, 'studioStockOnlyOn() true for exact "true"')
  for (const val of OFF_FLAG_VALUES) {
    const modOff = loadBareVm(FILES.companionLib, {
      env: val === undefined ? { ...UAT_BASE_ENV } : { ...UAT_BASE_ENV, [FLAG]: val },
      source: overrides[FILES.companionLib] ?? read(FILES.companionLib),
    })
    eq(modOff.studioStockOnlyOn(), false, `studioStockOnlyOn() false for ${JSON.stringify(val)}`)
  }

  // 2. companionPhoto never returns /api/avatar/pack/... in stock-only mode
  eq(L.companionPhoto(OWN), '/companions/maya/icon-96.webp', 'companionPhoto(OWN) resolves to Maya 96px icon')
  eq(L.companionPhoto(OWN, true), '/companions/maya/icon-64.webp', 'companionPhoto(OWN, true) resolves to Maya 64px icon')
  eq(L.companionPhoto('bob'), '/companions/bob/icon-96.webp', 'companionPhoto(bob) preserved')

  // 3. readCompanionChoice & readAccountCompanion
  deepEq(
    plain(L.readCompanionChoice(200, { chosen: true, primary_companion_id: OWN })),
    { answered: true, id: null },
    'readCompanionChoice treats private primary as no choice',
  )
  deepEq(
    plain(L.readCompanionChoice(200, { chosen: true, primary_companion_id: 'bob' })),
    { answered: true, id: 'bob' },
    'readCompanionChoice preserves valid stock choice',
  )
  const accountPayload = {
    companions: [
      { id: OWN, displayName: 'Coach Aria', presenter_profile: { voice_id: 'andrew', label: 'man' } },
      { id: OWN2, displayName: 'Second Private', presenter_profile: { voice_id: 'alloy', label: 'neutral' } },
    ],
    primary_companion_id: OWN,
  }
  deepEq(
    plain(L.readAccountCompanion(200, accountPayload, { answered: true, id: OWN })),
    { settled: true, choice: null, owned: [] },
    'readAccountCompanion returns no private companions and treats private choice as no choice',
  )
  deepEq(
    plain(L.readAccountCompanion(200, { ...accountPayload, primary_companion_id: 'bob' }, { answered: true, id: 'bob' })),
    { settled: true, choice: { id: 'bob', name: 'Bob', voiceId: null }, owned: [] },
    'readAccountCompanion preserves valid stock choice while returning no private companions',
  )
  deepEq(
    plain(L.readAccountCompanion(404, null)),
    { settled: true, choice: null, owned: [] },
    'readAccountCompanion 404 preserves Maya default',
  )

  // 4. resolveCompanion & companionHandshake on private lock, private echo, and private account choice
  const syntheticPrivateAccount = {
    settled: true,
    choice: { id: OWN, name: 'Coach Aria', voiceId: 'andrew' },
    owned: [OWN],
  }
  for (const [label, input, expectedFrom] of [
    ['private lock before account settles', { lock: { id: OWN, name: 'Coach Aria' }, account: L.ACCOUNT_UNREAD }, 'lock'],
    ['private lock after account settles', { lock: { id: OWN, name: 'Coach Aria' }, account: syntheticPrivateAccount }, 'lock'],
    ['private lock with stock account choice', { lock: { id: OWN, name: 'Coach Aria' }, account: { settled: true, choice: { id: 'bob', name: 'Bob', voiceId: null }, owned: [] } }, 'lock'],
    ['private Director echo', { echo: { id: OWN, name: 'Coach Aria' }, lock: { id: 'bob', name: 'Bob' }, account: syntheticPrivateAccount }, 'director'],
    ['private Settings choice (no lock/echo)', { account: syntheticPrivateAccount }, 'default'],
  ]) {
    const resolved = L.resolveCompanion(input)
    eq(resolved.id, 'maya', `${label}: resolves id to maya`)
    eq(resolved.name, 'Maya', `${label}: resolves name to Maya`)
    eq(resolved.photo, '/companions/maya/icon-96.webp', `${label}: resolves photo to Maya 96px`)
    eq(resolved.photoSmall, '/companions/maya/icon-64.webp', `${label}: resolves photoSmall to Maya 64px`)
    eq(resolved.voiceId, null, `${label}: clears private voiceId`)
    eq(resolved.from, expectedFrom, `${label}: preserves expected from="${expectedFrom}"`)
  }
  deepEq(
    plain(L.companionHandshake({ id: OWN, name: 'Coach Aria' })),
    { companion_id: 'maya', companion_name: 'Maya' },
    'companionHandshake maps private lock to Maya',
  )
  deepEq(
    plain(L.companionHandshake({ id: 'bob', name: 'Bob' })),
    { companion_id: 'bob', companion_name: 'Bob' },
    'companionHandshake preserves valid stock lock',
  )
  eq(L.companionHandshake({ id: OWN, name: '' }), null, 'companionHandshake still rejects invalid empty name')

  // 5. Store + Chat V2 UI + Voice Call hook end-to-end:
  //    (a) New conversation with private primary -> Maya picture, Maya voice ('ava'), Maya handshake, 0 saves, 0 private pack fetches
  //    (b) Old conversation locked to private companion + later Director echo -> Maya picture, Maya voice ('ava'), Maya handshake,
  //        0 storage writes on fallback, stored private lock untouched, 0 saves, 0 private pack fetches!
  const preExistingLocks = {
    v: 1,
    by: {
      's-old-priv': { id: OWN, name: 'Coach Aria' },
      's-old-stock': { id: 'felix', name: 'Felix' },
    },
    order: ['s-old-priv', 's-old-stock'],
  }
  const mem = memoryStorage({
    [L.COMPANION_LOCK_KEY]: JSON.stringify(preExistingLocks),
    'deckster.studio.voiceCompanion': OWN,
    [`deckster:studio:voice-profile:v1:${OWN}`]: 'andrew',
  })
  const fetchedUrls = []
  const fakeDoc = makeFakeDocument()
  const fakeWin = {
    localStorage: mem,
    location: { protocol: 'https:', host: 'deckster.xyz', hostname: 'deckster.xyz', origin: 'https://deckster.xyz' },
    addEventListener() {},
    removeEventListener() {},
    fetch: async (url, init = {}) => {
      const method = (init?.method ?? 'GET').toUpperCase()
      fetchedUrls.push({ url: String(url), method })
      if (String(url).startsWith('/api/avatar/pack/')) {
        throw new Error(`private pack request MUST NOT happen: ${url}`)
      }
      if (method !== 'GET') {
        throw new Error(`write request MUST NOT happen: ${method} ${url}`)
      }
      if (String(url) === '/api/avatar/companions') return jsonRes(200, accountPayload)
      if (String(url) === '/api/avatar/companion-choice') return jsonRes(200, { chosen: true, primary_companion_id: OWN })
      throw new Error(`unexpected fetch: ${method} ${url}`)
    },
  }
  const prevWin = globalThis.window
  const prevDoc = globalThis.document
  globalThis.window = fakeWin
  globalThis.document = fakeDoc
  try {
    const rt = createHookRuntime()
    let capturedVoiceIdProvider = null
    let capturedStageProps = null
    class FakeVoiceController {
      constructor(opts) {
        capturedVoiceIdProvider = opts.getVoiceId ?? null
      }
      setVoiceIdProvider(fn) {
        capturedVoiceIdProvider = fn
      }
      subscribe() {
        return () => {}
      }
      getSnapshot() {
        return {
          active: true,
          starting: false,
          mode: 'audio',
          muted: false,
          scene: 'idle',
          chip: 'Your turn',
          dance: false,
          holding: false,
          latched: false,
          reducedMotion: false,
          caption: null,
          progress: null,
          notice: null,
          transcript: [],
          controls: { talk: true, stop: false, mute: true, end: true },
        }
      }
      getLevel() {
        return 0
      }
      getTimingSignal() {
        return null
      }
      getHumanCallBehavior() {
        return null
      }
      onFrame() {}
      onSent() {}
      endCall() {}
      dispose() {}
    }
    const loader = makeLoader({
      env: onEnv,
      overrides,
      reactImpl: rt.fakeReact,
      stubs: {
        '@/lib/studio-voice-call-controller': { VoiceCallController: FakeVoiceController },
        '@/lib/studio-voice-call-browser': { browserVoiceEnv: () => ({}), browserVoicePort: () => ({}) },
        '@/components/builder/voice-call/voice-call-stage': {
          VoiceCallStage: (props) => {
            capturedStageProps = props
            return jsxRuntime.jsx('div', {
              'data-stage-pack': props.pack,
              'data-stage-name': props.names?.[props.pack] ?? '',
              'data-stage-voice': props.voiceId ?? '',
              'data-stage-choices': props.choices.join(','),
            })
          },
        },
        '@/components/builder/voice-call/companion-call-menu': { CompanionCallMenu: () => null },
        '@/components/builder/voice-call/voice-call-question-sheet': { VoiceCallQuestionSheet: () => null },
      },
    })

    const compLib = loader.load(FILES.companionLib)
    const compStore = compLib.studioCompanionStore
    compStore.reset()
    compStore.useStorage(() => mem)
    const { useStudioVoiceCall } = loader.load(FILES.voiceCallHook)
    const { StudioChatV2Header } = loader.load(FILES.chatHeader)
    const { StudioChatV2Thread } = loader.load(FILES.chatThread)
    const { StudioChatV2Welcome } = loader.load(FILES.chatWelcome)
    const { StudioChatV2Box } = loader.load(FILES.chatBox)
    const { chatV2BackCompanion } = loader.load(FILES.chatBackLib)

    // --- 5b: Old conversation locked to private companion BEFORE & AFTER account settles + AFTER later echo ---
    const beforeOldWrites = mem.writes.length
    const beforeOldSnapshot = mem.snapshot()
    let callResult = null
    const Probe = ({ sessionKey }) => {
      callResult = useStudioVoiceCall({
        enabled: true,
        sendTurn: () => {},
        sendAction: () => {},
        sessionKey,
        connected: true,
      })
      return jsxRuntime.jsxs('div', {
        children: [
          jsxRuntime.jsx(StudioChatV2Header, {
            connectionState: 'connected',
            reconnectStatus: 'idle',
            hasDeck: true,
            deckName: 'Q1 Deck',
            slideCount: 5,
            onHistory: () => {},
            onNewChat: () => {},
            voiceCall: { active: false, busy: false, disabled: false, onStart: () => {}, buttons: 'c' },
          }),
          jsxRuntime.jsx(StudioChatV2Thread, {
            rows: [
              {
                message_id: 'm1',
                session_id: sessionKey,
                timestamp: '2027-01-01T00:00:00Z',
                type: 'chat_message',
                payload: { text: 'Ready.' },
              },
            ],
            sessionId: sessionKey,
            removedIds: new Set(),
            fadingIds: new Set(),
            historicalActions: new Map(),
            activeBeforeLock: new Set(),
            building: false,
            messagesEndRef: { current: null },
            now: () => Date.UTC(2027, 0, 1, 0, 1),
            formatClock: () => '00:00',
            storage: mem,
            renderAsk: () => null,
            renderOutline: () => null,
            renderBulk: () => undefined,
            renderUndo: () => null,
          }),
          jsxRuntime.jsx(StudioChatV2Welcome, {
            onDraftPrompt: () => {},
            starters: [],
            continuationStarters: [],
          }),
          jsxRuntime.jsx(StudioChatV2Box, {
            rootProps: { 'data-studio-v4-composer': 'true' },
            text: '',
            onText: () => {},
            textareaRef: () => {},
            placeholder: 'Ask',
            textareaDisabled: false,
            onKeyDown: () => {},
            onSubmit: () => {},
            sendDisabled: true,
            loading: false,
            files: [],
            onRemoveFile: () => {},
            attach: { full: false, onFiles: () => {}, prepare: async () => {}, onPictures: () => {}, picturesAccept: '.png' },
            themePicker: { label: 'Auto', open: false, onOpenChange: () => {}, disabled: false, body: null },
            templatePicker: { label: 'None', disabled: false, body: () => null },
            levels: { value: 'balanced', plan: 'pro', disabled: false, onChange: () => {} },
            sources: { web: true, deep: true, knowledge: true, onWeb: () => {}, onDeep: () => {}, onKnowledge: () => {}, locked: false, showKnowledge: false, knowledgeAccess: 'ready', onKnowledgeAccess: () => {} },
            voiceCall: { active: false, busy: false, disabled: false, onStart: () => {}, buttons: 'c' },
            account: null,
            deck: null,
            ready: false,
          }),
          callResult.dock,
        ],
      })
    }

    const m = rt.mount(React.createElement(Probe, { sessionKey: 's-old-priv' }))
    await macro()
    await tick()
    m.draw()

    // Assert old private-locked conversation uses Maya everywhere (display, voice, handshake) with ZERO storage writes!
    const assertMayaEverywhere = (phase) => {
      const html = m.html()
      match(html, /aria-label="Chat with Maya"/, `${phase}: header shows Maya`)
      match(html, /src="\/companions\/maya\/icon-96\.webp"/, `${phase}: header/thread/welcome show Maya 96px icon`)
      match(html, /aria-label="Talk to Maya"/, `${phase}: box talks to Maya`)
      nomatch(html, /Coach Aria|\/api\/avatar\/pack\/|u-0123456789/, `${phase}: zero private identity or pack URL in chat/call markup`)
      eq(fakeDoc.documentElement.attrs['data-studio-chat-v2-companion'], 'maya', `${phase}: page root attr is maya`)
      eq(fakeDoc.documentElement.styles['--cv2-companion-photo'], 'url("/companions/maya/icon-64.webp")', `${phase}: root CSS photo is Maya 64px`)
      deepEq(chatV2BackCompanion(), { name: 'Maya', photo: '/companions/maya/icon-96.webp' }, `${phase}: back pill is Maya`)
      ok(Boolean(capturedStageProps), `${phase}: VoiceCallStage mounted`)
      eq(capturedStageProps.pack, 'maya', `${phase}: call pack is maya`)
      eq(capturedStageProps.names?.maya, 'Maya', `${phase}: call display name is Maya`)
      deepEq(capturedStageProps.choices, ['maya'], `${phase}: call choices is ['maya']`)
      eq(capturedStageProps.voiceId, 'ava', `${phase}: call voiceId is Maya's stock voice 'ava' (not private 'andrew')`)
      eq(capturedVoiceIdProvider?.(), 'ava', `${phase}: VoiceCallController getVoiceId() returns 'ava'`)
      const params = new URLSearchParams()
      compStore.handshake(params, 's-old-priv')
      eq(params.get('companion_id'), 'maya', `${phase}: handshake companion_id is maya`)
      eq(params.get('companion_name'), 'Maya', `${phase}: handshake companion_name is Maya`)
      eq(compStore.hasCurrentLock('s-old-priv', 'maya'), true, `${phase}: hasCurrentLock('s-old-priv', 'maya') keeps private stock call enabled`)
    }

    assertMayaEverywhere('old private-locked conversation')
    eq(mem.writes.length, beforeOldWrites, 'old private-locked conversation must perform ZERO storage writes')
    eq(mem.snapshot(), beforeOldSnapshot, 'stored private lock and voice prefs stay byte-for-byte untouched')

    // Later Director echo of the private companion arrives on s-old-priv
    compStore.echo('s-old-priv', { id: OWN, name: 'Coach Aria Renamed' })
    m.draw()
    assertMayaEverywhere('after later private Director echo')
    eq(mem.writes.length, beforeOldWrites, 'later private Director echo must perform ZERO storage writes')
    eq(mem.snapshot(), beforeOldSnapshot, 'later private Director echo keeps stored private lock untouched')

    // --- 5c: New conversation with private primary -> Maya everywhere, 0 server saves, 0 private pack fetches, old lock intact ---
    m.draw(React.createElement(Probe, { sessionKey: 's-new-from-priv' }))
    await macro()
    await tick()
    m.draw()
    const newHtml = m.html()
    match(newHtml, /aria-label="Chat with Maya"/, 'new chat with private primary shows Maya')
    nomatch(newHtml, /Coach Aria|\/api\/avatar\/pack\/|u-0123456789/, 'new chat with private primary renders no private identity')
    eq(capturedStageProps.pack, 'maya', 'new chat call pack is maya')
    eq(capturedStageProps.voiceId, 'ava', 'new chat call voiceId is ava')
    eq(capturedVoiceIdProvider?.(), 'ava', 'new chat controller voiceId is ava')
    const newParams = new URLSearchParams()
    compStore.handshake(newParams, 's-new-from-priv')
    eq(newParams.get('companion_id'), 'maya', 'new chat handshake companion_id is maya')
    eq(newParams.get('companion_name'), 'Maya', 'new chat handshake companion_name is Maya')
    // Crucially: locking s-new-from-priv did NOT delete s-old-priv's stored private lock!
    deepEq(
      compLib.readCompanionLock(mem, 's-old-priv'),
      { id: OWN, name: 'Coach Aria' },
      's-old-priv private lock remains preserved in storage after s-new-from-priv locks',
    )

    // --- 5d: Valid stock choice ('bob') in new conversation & old stock lock ('felix') ---
    compStore.setAccount(
      compLib.readAccountCompanion(200, { ...accountPayload, primary_companion_id: 'bob' }, { answered: true, id: 'bob' }),
    )
    m.draw(React.createElement(Probe, { sessionKey: 's-new-stock-bob' }))
    await macro()
    await tick()
    m.draw()
    match(m.html(), /aria-label="Chat with Bob"/, 'valid stock choice Bob preserved in new chat')
    eq(capturedStageProps.pack, 'bob', 'valid stock choice Bob preserved in call')
    eq(capturedStageProps.voiceId, 'alloy', 'valid stock choice Bob uses alloy voice')
    const bobParams = new URLSearchParams()
    compStore.handshake(bobParams, 's-new-stock-bob')
    eq(bobParams.get('companion_id'), 'bob', 'Bob handshake companion_id')
    eq(bobParams.get('companion_name'), 'Bob', 'Bob handshake companion_name')

    // Old stock-locked conversation ('s-old-stock' -> felix)
    m.draw(React.createElement(Probe, { sessionKey: 's-old-stock' }))
    await macro()
    await tick()
    m.draw()
    match(m.html(), /aria-label="Chat with Felix"/, 'old stock lock Felix preserved')
    eq(capturedStageProps.pack, 'felix', 'old stock lock Felix preserved in call')
    eq(capturedStageProps.voiceId, 'andrew', 'old stock lock Felix uses andrew voice')

    // Zero private pack requests & zero mutation fetches across all steps!
    eq(
      fetchedUrls.filter((f) => f.url.startsWith('/api/avatar/pack/')).length,
      0,
      'ZERO /api/avatar/pack/* requests across chats and calls',
    )
    eq(
      fetchedUrls.filter((f) => f.method !== 'GET').length,
      0,
      'ZERO write/save/delete requests to server across chats and calls',
    )
    m.unmount()

    // --- 5e: Voice call with CHAT_V2 OFF + MY_COMPANIONS ON + STOCK_ONLY ON -> skips reachableCompanions & stays stock ---
    const voiceOnlyUrls = []
    fakeWin.fetch = async (url, init = {}) => {
      voiceOnlyUrls.push({ url: String(url), method: (init?.method ?? 'GET').toUpperCase() })
      if (String(url) === '/api/avatar/companions') return jsonRes(200, accountPayload)
      if (String(url).startsWith('/api/avatar/pack/')) return jsonRes(200, { clips: {}, frames: {} })
      return jsonRes(404, null)
    }
    const voiceMem = memoryStorage({ 'deckster.studio.voiceCompanion': OWN })
    fakeWin.localStorage = voiceMem
    const rtVoiceOnly = createHookRuntime()
    let voiceOnlyStageProps = null
    const voiceOnlyLoader = makeLoader({
      env: {
        ...ALL_COMPANION_FLAGS_ON,
        NEXT_PUBLIC_STUDIO_CHAT_V2: 'false',
        [FLAG]: 'true',
      },
      overrides,
      reactImpl: rtVoiceOnly.fakeReact,
      stubs: {
        '@/lib/studio-voice-call-controller': { VoiceCallController: FakeVoiceController },
        '@/lib/studio-voice-call-browser': { browserVoiceEnv: () => ({}), browserVoicePort: () => ({}) },
        '@/components/builder/voice-call/voice-call-stage': {
          VoiceCallStage: (props) => {
            voiceOnlyStageProps = props
            return jsxRuntime.jsx('div', { 'data-voice-only-pack': props.pack })
          },
        },
        '@/components/builder/voice-call/companion-call-menu': { CompanionCallMenu: () => null },
        '@/components/builder/voice-call/voice-call-question-sheet': { VoiceCallQuestionSheet: () => null },
      },
    })
    const { useStudioVoiceCall: useVoiceOnly } = voiceOnlyLoader.load(FILES.voiceCallHook)
    const mVoiceOnly = rtVoiceOnly.mount(
      React.createElement(() => {
        const res = useVoiceOnly({
          enabled: true,
          sendTurn: () => {},
          sendAction: () => {},
          sessionKey: 's-voice-only',
          connected: true,
        })
        return res.dock
      }),
    )
    await macro()
    await tick()
    mVoiceOnly.draw()
    eq(voiceOnlyUrls.length, 0, 'voice call with CHAT_V2 OFF + STOCK_ONLY ON must NOT call reachableCompanions or fetch private packs')
    eq(voiceOnlyStageProps.pack, 'felix', 'voice call falls back to stock cast default when stored device choice is private')
    deepEq(voiceOnlyStageProps.choices, ['felix', 'bob', 'maya'], 'voice call choices are stock-only')
    eq(voiceMem.writes.length, 0, 'voice call does not overwrite stored voiceCompanion on fallback')
    mVoiceOnly.unmount()
  } finally {
    if (prevWin === undefined) delete globalThis.window
    else globalThis.window = prevWin
    if (prevDoc === undefined) delete globalThis.document
    else globalThis.document = prevDoc
  }
}

async function verifyPublishAndViewerStockOnly(overrides = {}) {
  const onEnv = { ...ALL_COMPANION_FLAGS_ON, [FLAG]: 'true' }

  // 1. PublishDialog omits PublishCompanionOptInSwitches while preserving NarrationVoicePicker, QA, and 052 rotate/cleanup
  {
    const rt = createHookRuntime()
    const pubFetches = []
    let optInMounted = 0
    const liveDeck = {
      id: 'pub-081',
      slug: 'old-link-081',
      sessionId: 'sess-081',
      title: 'Board Deck',
      visibility: 'unlisted',
      hasPasscode: false,
      allowPdf: true,
      allowPptx: true,
      slideCount: 4,
      sourceUpdatedAt: '2027-01-01T00:00:00Z',
      publishedAt: '2027-01-01T00:00:00Z',
      republishedAt: null,
      revokedAt: null,
      viewCount: 3,
      publicUrl: 'https://deckster.xyz/p/old-link-081',
      snapshotPresentationId: 'snap-081',
      qaEnabled: true,
      qaAutoAnswer: true,
      narrationEnabled: true,
      narrationBudgetMinutes: 10,
      qaReserveMinutes: 5,
    }
    const loader = makeLoader({
      env: onEnv,
      overrides,
      reactImpl: rt.fakeReact,
      globals: {
        fetch: async (url, init = {}) => {
          pubFetches.push({ url: String(url), method: (init?.method ?? 'GET').toUpperCase() })
          if (String(url).includes('?checkStale=1')) {
            return jsonRes(200, { deck: liveDeck, staleness: 'current', currentSlideCount: 4 })
          }
          if (String(url).includes('/by-session/')) {
            return jsonRes(200, { deck: liveDeck })
          }
          return jsonRes(200, { deck: liveDeck })
        },
      },
      stubs: {
        '@/components/ui/dialog': {
          Dialog: ({ children }) => jsxRuntime.jsx('div', { 'data-dialog': 'true', children }),
          DialogContent: ({ children }) => jsxRuntime.jsx('div', { children }),
          DialogDescription: ({ children }) => jsxRuntime.jsx('p', { children }),
          DialogFooter: ({ children }) => jsxRuntime.jsx('footer', { children }),
          DialogHeader: ({ children }) => jsxRuntime.jsx('header', { children }),
          DialogTitle: ({ children }) => jsxRuntime.jsx('h2', { children }),
        },
        '@/components/ui/select': {
          Select: ({ children }) => jsxRuntime.jsx('div', { children }),
          SelectContent: ({ children }) => jsxRuntime.jsx('div', { children }),
          SelectItem: ({ children }) => jsxRuntime.jsx('div', { children }),
          SelectTrigger: ({ children }) => jsxRuntime.jsx('div', { children }),
          SelectValue: () => null,
        },
        '@/components/ui/button': { Button: ({ children, asChild: _asChild, ...p }) => jsxRuntime.jsx('button', { ...p, children }) },
        '@/components/ui/input': { Input: (p) => jsxRuntime.jsx('input', p) },
        '@/components/ui/label': { Label: ({ children, ...p }) => jsxRuntime.jsx('label', { ...p, children }) },
        '@/components/ui/switch': { Switch: (p) => jsxRuntime.jsx('input', { type: 'checkbox', checked: p.checked, readOnly: true }) },
        '@/components/ui/tabs': {
          Tabs: ({ children }) => jsxRuntime.jsx('div', { 'data-tabs': 'true', children }),
          TabsContent: ({ value, children }) => jsxRuntime.jsx('div', { 'data-tab-content': value, children }),
          TabsList: ({ children }) => jsxRuntime.jsx('div', { children }),
          TabsTrigger: ({ value, children }) => jsxRuntime.jsx('button', { 'data-tab-trigger': value, children }),
        },
        '@/components/publish-qa-settings': { PublishQaSettings: () => jsxRuntime.jsx('div', { 'data-qa-settings': 'true' }) },
        '@/components/publish-session-controls': { PublishSessionControls: () => jsxRuntime.jsx('div', { 'data-session-controls': 'true' }) },
        '@/components/publish-wizard': { PublishWizard: () => jsxRuntime.jsx('div', { 'data-publish-wizard': 'true' }) },
        '@/components/narration-voice-picker': { NarrationVoicePicker: () => jsxRuntime.jsx('div', { 'data-narration-voice-picker': 'true' }) },
        '@/components/studio-publish-viewer-summary': { StudioPublishViewerSummary: () => jsxRuntime.jsx('div', { 'data-viewer-summary': 'true' }) },
        '@/components/publish-p2': {
          PublishManageDock: ({ children }) => children,
          PublishPasscodeCounter: () => null,
          PublishPasscodeInput: () => jsxRuntime.jsx('input', { type: 'password' }),
          PublishQuestionsBadge: () => null,
          publishedLink: (r) => r.publicUrl,
          useP2ManageFacts: () => ({ questions: null, narration: null }),
        },
        '@/components/publish/floating-presenter-tile': {
          PublishCompanionOptInSwitches: () => {
            optInMounted += 1
            return jsxRuntime.jsx('div', { 'data-comp3-optin-switches': 'true' })
          },
        },
        '@/hooks/use-toast': { useToast: () => ({ toast: () => {} }) },
        '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
      },
    })
    const { PublishDialog } = loader.load(FILES.publishDialog)
    const m = rt.mount(
      React.createElement(PublishDialog, {
        open: true,
        onOpenChange: () => {},
        sessionId: 'sess-081',
        deckTitle: 'Board Deck',
        slideCount: 4,
      }),
    )
    await macro()
    await tick()
    m.draw()
    const html = m.html()
    eq(optInMounted, 0, 'PublishDialog in stock-only ON must NOT mount PublishCompanionOptInSwitches')
    nomatch(html, /data-comp3-optin-switches/, 'companion opt-in switches omitted from PublishDialog markup')
    match(html, /data-narration-voice-picker="true"/, 'NarrationVoicePicker preserved in Voice tab')
    match(html, /data-qa-settings="true"/, 'PublishQaSettings preserved')
    match(html, /Mint a new link/, 'link rotation control preserved')
    // Trigger link rotation in stock-only ON mode to confirm 052 frozen rotation & cleanup warning stay intact
    const armRotateBtn = findElements(
      m.tree(),
      (n) => n.type === 'button' && String(n.props?.title ?? '').includes('Mint a new link'),
    )[0]
    ok(Boolean(armRotateBtn), 'Mint a new link trigger is clickable in stock-only ON')
    armRotateBtn.props.onClick()
    m.draw()
    match(m.html(), /Mint new link/, 'rotation confirmation appears in stock-only ON')
    eq(
      pubFetches.filter((f) => f.url.includes('/api/avatar/')).length,
      0,
      'PublishDialog emits ZERO /api/avatar/* requests',
    )
    m.unmount()
  }

  // 2. PublishedViewer omits FloatingPresenterTile & CompanionQaHelper even on old/new links with saved localStorage opt-ins,
  //    keeps normal PublishedQaPanel under existing conditions (including fullscreen check), and makes ZERO companion/media/playback requests!
  for (const slug of ['old-opted-in-link', 'new-link-081']) {
    const rt = createHookRuntime()
    let tileMounts = 0
    let helperMounts = 0
    let qaPanelProps = null
    const viewerFetches = []
    const optInStorage = memoryStorage({
      'deckster.comp3.deckOptIn.v1': JSON.stringify({
        [slug]: { presenterEnabled: true, helperEnabled: true },
      }),
      'deckster.comp3.deckPresenter.v1': JSON.stringify({
        [slug]: { presenterEnabled: true, helperEnabled: true },
      }),
    })
    const fakeDoc = makeFakeDocument({ fullscreen: false })
    const prevWin = globalThis.window
    const prevDoc = globalThis.document
    globalThis.window = { localStorage: optInStorage }
    globalThis.document = fakeDoc
    try {
      const loader = makeLoader({
        env: onEnv,
        overrides,
        reactImpl: rt.fakeReact,
        globals: {
          fetch: async (url, init = {}) => {
            viewerFetches.push({ url: String(url), method: (init?.method ?? 'GET').toUpperCase() })
            if (String(url).startsWith('/api/narration/manifest')) {
              return jsonRes(404, { error: 'Not found' })
            }
            throw new Error(`unexpected PublishedViewer fetch: ${url}`)
          },
        },
        stubs: {
          'next/link': { __esModule: true, default: ({ href, children, ...p }) => jsxRuntime.jsx('a', { href, ...p, children }) },
          '@/components/published-presenter': { PublishedPresenter: () => jsxRuntime.jsx('div', { 'data-published-presenter': 'true' }) },
          '@/components/published-qa-panel': {
            PublishedQaPanel: (props) => {
              qaPanelProps = props
              return jsxRuntime.jsx('aside', { 'data-normal-qa-panel': 'true', 'data-qa-slug': props.slug })
            },
            useUnreadThreadCount: () => 0,
          },
          '@/components/publish/floating-presenter-tile': {
            FloatingPresenterTile: () => {
              tileMounts += 1
              return jsxRuntime.jsx('div', { 'data-floating-tile': 'true' })
            },
          },
          '@/components/publish/companion-qa-helper': {
            CompanionQaHelper: () => {
              helperMounts += 1
              return jsxRuntime.jsx('aside', { 'data-companion-qa-helper': 'true' })
            },
          },
        },
      })

      const { PublishedViewer } = loader.load(FILES.publishedViewer)
      const baseProps = {
        title: 'Quarterly Review',
        slug,
        layoutBaseUrl: 'https://layout.example.test',
        snapshotPresentationId: 'snap-081-frozen',
        slideCount: 6,
        allowPdf: true,
        allowPptx: true,
        ownerName: 'Alex',
        qaEnabled: true,
        initialFaq: [{ id: 'faq-1', question: 'What is Q4 target?', answer: 'Slide 3 shows 18%.', slideNumbers: [3] }],
      }
      const m = rt.mount(React.createElement(PublishedViewer, baseProps))
      await macro()
      await tick()
      m.draw()

      const html = m.html()
      eq(tileMounts, 0, `${slug}: FloatingPresenterTile must NOT mount in stock-only ON even with saved opt-ins`)
      eq(helperMounts, 0, `${slug}: CompanionQaHelper must NOT mount in stock-only ON even with saved opt-ins`)
      match(html, /data-normal-qa-panel="true"/, `${slug}: normal PublishedQaPanel mounts when qaAvailable && !isFullscreen`)
      match(html, /src="https:\/\/layout\.example\.test\/p\/snap-081-frozen\?viewOnly=true"/, `${slug}: plain published slide iframe preserved`)
      ok(qaPanelProps && qaPanelProps.slug === slug && qaPanelProps.qaEnabled === true, `${slug}: PublishedQaPanel receives exact props`)

      // Fullscreen check preserved: entering fullscreen unmounts PublishedQaPanel, leaving fullscreen restores it
      fakeDoc.setFullscreen(true)
      m.draw()
      nomatch(m.html(), /data-normal-qa-panel="true"/, `${slug}: PublishedQaPanel hidden in fullscreen`)
      eq(tileMounts, 0, `${slug}: tile still unmounted in fullscreen`)
      eq(helperMounts, 0, `${slug}: helper still unmounted in fullscreen`)

      fakeDoc.setFullscreen(false)
      m.draw()
      match(m.html(), /data-normal-qa-panel="true"/, `${slug}: PublishedQaPanel restored after exiting fullscreen`)

      // qaAvailable false -> neither panel mounts
      m.draw(React.createElement(PublishedViewer, { ...baseProps, qaEnabled: false, initialFaq: [] }))
      nomatch(m.html(), /data-normal-qa-panel|data-companion-qa-helper|data-floating-tile/, `${slug}: no Q&A/tile/helper when qaAvailable is false`)

      // Zero avatar/creation/order/media/playback requests
      eq(
        viewerFetches.filter((f) => /\/api\/avatar\/|\/payment|\/spawn|\/playback/.test(f.url)).length,
        0,
        `${slug}: ZERO creation, order, media, or playback requests`,
      )
      m.unmount()
    } finally {
      if (prevWin === undefined) delete globalThis.window
      else globalThis.window = prevWin
      if (prevDoc === undefined) delete globalThis.document
      else globalThis.document = prevDoc
    }
  }
}

// ===========================================================================
// 1. Scope hygiene, strict switch parsing & bare-VM import-free invariants
// ===========================================================================
await section('1. Scope hygiene, strict NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED parsing & import-free lib', async () => {
  const libSrc = read(FILES.companionLib)
  nomatch(libSrc, /^import /m, 'lib/studio-companion.ts stays import-free')
  match(
    libSrc,
    /process\.env\.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'/,
    'lib/studio-companion.ts reads NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED with exact literal === "true"',
  )
  nomatch(libSrc, /console\./, 'lib/studio-companion.ts logs nothing')

  // Every modified file uses strict === 'true' / "true"
  for (const rel of [FILES.companionsPage, FILES.companionsCreate, FILES.profileSection, FILES.publishDialog, FILES.publishedViewer]) {
    match(
      read(rel),
      /process\.env\.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === ['"]true['"]/,
      `${rel} uses strict === 'true' check for NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED`,
    )
  }

  // Verify no excluded files were modified in Piece 081 (original e3b918cf..b842a39f scope on joined trees)
  if (HAVE_BASE) {
    const allowedEdited = new Set([
      FILES.companionsPage,
      FILES.companionsCreate,
      FILES.profileSection,
      FILES.companionLib,
      FILES.voiceCallHook,
      FILES.publishDialog,
      FILES.publishedViewer,
      'scripts/test-order-private-stock-081.mjs',
    ])
    const PIECE_081_COMMIT = 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'
    let hasPiece081Commit = false
    try {
      git(['cat-file', '-e', `${PIECE_081_COMMIT}^{commit}`])
      hasPiece081Commit = true
    } catch {
      hasPiece081Commit = false
    }
    const changed = git(hasPiece081Commit ? ['diff', '--name-only', `${BASE_COMMIT}..${PIECE_081_COMMIT}`] : ['diff', '--name-only', BASE_COMMIT])
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    for (const file of changed) {
      ok(allowedEdited.has(file), `modified file within 081 scope (no server/payment/page.tsx/viewer edits): ${file}`)
      ok(!file.startsWith('app/api/'), `no server API route edited: ${file}`)
      ok(!file.startsWith('lib/server/'), `no server lib edited: ${file}`)
      ok(file !== 'app/builder/page.tsx', 'builder page.tsx untouched')
      ok(file !== 'components/presentation-viewer.tsx', 'presentation-viewer.tsx untouched')
    }
    if (hasPiece081Commit) {
      for (const rel of [
        FILES.companionsPage,
        FILES.companionsCreate,
        FILES.profileSection,
        FILES.companionLib,
        FILES.voiceCallHook,
        FILES.publishDialog,
        FILES.publishedViewer,
      ]) {
        eq(read(rel), git(['show', `${PIECE_081_COMMIT}:${rel}`]), `${rel} on HEAD stays byte-identical to Piece 081 (${PIECE_081_COMMIT.slice(0, 8)})`)
      }
    }
    // Verify Piece 052 hunks in components/publish-dialog.tsx are 100% intact (peeling only 081's 2 exact unique lines restores e3b918cf and b326b86e byte-for-byte)
    const pd081Peeled = strip081PublishDialog(read(FILES.publishDialog))
    eq(pd081Peeled, baseSource(FILES.publishDialog), 'peeling 081 lines from publish-dialog.tsx matches exact base e3b918cf byte-for-byte')
    eq(
      strip052FrozenLink(FILES.publishDialog, pd081Peeled),
      git(['show', `${PIECE_052_BASE_COMMIT}:${FILES.publishDialog}`]),
      'all Piece 052 hunks in publish-dialog.tsx remain 100% intact against b326b86e',
    )
    assert.throws(
      () => strip081PublishDialog(read(FILES.publishDialog).replace("const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n", '')),
      /partial match|drifted/i,
      'missing an expected 081 hunk in publish-dialog.tsx must fail strip081PublishDialog',
    )
  }
})

// ===========================================================================
// 2. CA2-2427 OFF parity vs base e3b918cf5fc26acd66b5efd8baeff7a604bec53a
// ===========================================================================
await section('2. CA2-2427 OFF parity vs base e3b918cf (new switch OFF, UAT-ON & all companion flags ON/OFF)', async () => {
  ok(HAVE_BASE, `base commit ${BASE_COMMIT} must be available for OFF parity comparison`)
  const baseOverrides = Object.fromEntries(
    [
      FILES.companionsPage,
      FILES.companionsCreate,
      FILES.profileSection,
      FILES.companionLib,
      FILES.voiceCallHook,
      FILES.publishDialog,
      FILES.publishedViewer,
    ].map((rel) => [rel, baseSource(rel)]),
  )

  for (const [envLabel, env] of [
    ['UAT-ON + new switch unset', { ...UAT_BASE_ENV }],
    ['UAT-ON + new switch "false"', { ...UAT_BASE_ENV, [FLAG]: 'false' }],
    ['UAT-ON + new switch "TRUE"', { ...UAT_BASE_ENV, [FLAG]: 'TRUE' }],
    ['All companion flags ON + new switch unset', { ...ALL_COMPANION_FLAGS_ON }],
  ]) {
    // 2a. lib/studio-companion.ts parity: private primary, private lock, private echo, stock choice, handshake
    const runCompanionTranscript = (overrides) => {
      const L = loadBareVm(FILES.companionLib, { env, source: overrides[FILES.companionLib] ?? read(FILES.companionLib) })
      const mem = memoryStorage({
        [L.COMPANION_LOCK_KEY]: JSON.stringify({
          v: 1,
          by: { 's-old': { id: OWN, name: 'Coach Aria' } },
          order: ['s-old'],
        }),
      })
      const S = L.studioCompanionStore
      S.reset()
      S.useStorage(() => mem)
      const acct = L.readAccountCompanion(
        200,
        {
          companions: [{ id: OWN, displayName: 'Coach Aria', presenter_profile: { voice_id: 'andrew', label: 'man' } }],
          primary_companion_id: OWN,
        },
        L.readCompanionChoice(200, { chosen: true, primary_companion_id: OWN }),
      )
      S.setAccount(acct)
      S.setSession('s-new')
      const pNew = new URLSearchParams()
      S.handshake(pNew, 's-new')
      const gotNew = plain(S.get())

      S.setSession('s-old')
      const pOld = new URLSearchParams()
      S.handshake(pOld, 's-old')
      const gotOld = plain(S.get())

      S.echo('s-old', { id: OWN, name: 'Coach Aria Echo' })
      const pEcho = new URLSearchParams()
      S.handshake(pEcho, 's-old')
      const gotEcho = plain(S.get())

      return {
        acct: plain(acct),
        photoOwn: L.companionPhoto(OWN),
        gotNew,
        pNew: pNew.toString(),
        gotOld,
        pOld: pOld.toString(),
        gotEcho,
        pEcho: pEcho.toString(),
        directHandshake: plain(L.companionHandshake({ id: OWN, name: 'Coach Aria' })),
        storage: mem.snapshot(),
      }
    }
    const curComp = runCompanionTranscript({})
    const baseComp = runCompanionTranscript(baseOverrides)
    deepEq(curComp, baseComp, `OFF parity lib/studio-companion.ts (${envLabel})`)
    // Require original private companion behavior when OFF!
    eq(curComp.gotNew.id, OWN, `OFF keeps original private primary in new chat (${envLabel})`)
    eq(curComp.gotNew.voiceId, 'andrew', `OFF keeps original private voiceId (${envLabel})`)
    eq(curComp.pNew, `companion_id=${OWN}&companion_name=Coach+Aria`, `OFF keeps original private handshake (${envLabel})`)
    eq(curComp.gotEcho.id, OWN, `OFF keeps original private echo (${envLabel})`)
    eq(curComp.gotEcho.name, 'Coach Aria Echo', `OFF keeps original private echo name (${envLabel})`)

    // 2b. ProfileCompanionsSection parity
    const renderProfile = async (overrides) => {
      const rt = createHookRuntime()
      const calls = []
      const fetchImpl = async (url) => {
        calls.push(String(url))
        if (String(url) === '/api/avatar/companions') {
          return jsonRes(200, {
            companions: [{ id: OWN, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${OWN}` }],
            primary_companion_id: OWN,
          })
        }
        return jsonRes(200, { chosen: true, primary_companion_id: OWN })
      }
      const loader = makeLoader({
        env,
        overrides,
        reactImpl: rt.fakeReact,
        stubs: {
          '@/hooks/use-auth': { useAuth: () => ({ user: { id: USER_A }, isLoading: false, isAuthenticated: true }) },
        },
      })
      const m = rt.mount(React.createElement(loader.load(FILES.profileSection).ProfileCompanionsSection, { fetchImpl }))
      await macro()
      await tick()
      m.draw()
      const out = { html: m.html(), calls }
      m.unmount()
      return out
    }
    const curProf = await renderProfile({})
    const baseProf = await renderProfile(baseOverrides)
    deepEq(curProf, baseProf, `OFF parity ProfileCompanionsSection (${envLabel})`)
    match(curProf.html, /data-companion-kind="private"/, `OFF still renders private card in Profile (${envLabel})`)

    // 2c. Direct routes parity (companions/page.tsx & companions/create/page.tsx)
    const runDirectRoutes = async (overrides) => {
      const out = {}
      const testEnv = { ...env, NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'false' }
      class NF extends Error {}
      const { load } = makeLoader({
        env: testEnv,
        overrides,
        stubs: {
          'next/link': { __esModule: true, default: 'a' },
          'next/navigation': {
            redirect: (h) => {
              out.redirect = h
              throw new Error('redirect')
            },
            notFound: () => {
              throw new NF()
            },
          },
          '@/hooks/use-auth': { useAuth: () => ({ user: { id: USER_A } }) },
          '@/components/studio-avatar-spawn/creation-access-context': {
            useAvatarCreationAccess: () => true,
            StudioAvatarCreationForm: () => jsxRuntime.jsx('form', { 'data-create-form': 'true' }),
          },
          '@/components/studio-avatar-spawn/studio-avatar-spawn-app': {
            StudioAvatarSpawnApp: () => jsxRuntime.jsx('div', { 'data-spawn-app': 'true' }),
          },
          '@/components/studio-avatar-spawn/my-companions-page': {
            MyCompanionsPage: () => jsxRuntime.jsx('div', { 'data-my-companions': 'true' }),
          },
          'app/(app)/studio/companions/creation-access.ts': {
            avatarCreationOwner: async () => USER_A,
          },
          '@/components/studio-companion-payment/companion-payment-gate': {
            CompanionPaymentGate: () => jsxRuntime.jsx('div', { 'data-payment-gate': 'true' }),
          },
        },
      })
      try {
        out.companions = renderToStaticMarkup(load(FILES.companionsPage).default())
      } catch (e) {
        out.companions = e instanceof NF ? 'NOT_FOUND' : String(e)
      }
      try {
        out.create = renderToStaticMarkup(await load(FILES.companionsCreate).default())
      } catch (e) {
        out.create = e instanceof NF ? 'NOT_FOUND' : String(e)
      }
      return out
    }
    deepEq(await runDirectRoutes({}), await runDirectRoutes(baseOverrides), `OFF parity direct routes (${envLabel})`)

    // 2d. PublishDialog & PublishedViewer parity
    const renderPublishAndViewer = async (overrides) => {
      const rt = createHookRuntime()
      const liveDeck = {
        id: 'pub-p',
        slug: 'parity-slug',
        sessionId: 'sess-p',
        title: 'Deck',
        visibility: 'unlisted',
        hasPasscode: false,
        allowPdf: true,
        allowPptx: true,
        slideCount: 4,
        sourceUpdatedAt: '2027-01-01T00:00:00Z',
        publishedAt: '2027-01-01T00:00:00Z',
        republishedAt: null,
        revokedAt: null,
        viewCount: 0,
        publicUrl: 'https://deckster.xyz/p/parity-slug',
        snapshotPresentationId: 'snap-p',
        qaEnabled: true,
        qaAutoAnswer: true,
        narrationEnabled: true,
        narrationBudgetMinutes: 10,
        qaReserveMinutes: 5,
      }
      const optStorage = memoryStorage({
        'deckster.comp3.deckOptIn.v1': JSON.stringify({
          'parity-slug': { presenterEnabled: true, helperEnabled: true },
        }),
      })
      const fakeDoc = makeFakeDocument()
      const prevW = globalThis.window
      const prevD = globalThis.document
      globalThis.window = { localStorage: optStorage }
      globalThis.document = fakeDoc
      try {
        const loader = makeLoader({
          env,
          overrides,
          reactImpl: rt.fakeReact,
          globals: {
            fetch: async (url) => {
              if (String(url).includes('?checkStale=1')) return jsonRes(200, { deck: liveDeck, staleness: 'current', currentSlideCount: 4 })
              if (String(url).includes('/by-session/')) return jsonRes(200, { deck: liveDeck })
              return jsonRes(404, {})
            },
          },
          stubs: {
            'next/link': { __esModule: true, default: ({ href, children, ...p }) => jsxRuntime.jsx('a', { href, ...p, children }) },
            '@/components/ui/dialog': {
              Dialog: ({ children }) => jsxRuntime.jsx('div', { children }),
              DialogContent: ({ children }) => jsxRuntime.jsx('div', { children }),
              DialogDescription: ({ children }) => jsxRuntime.jsx('p', { children }),
              DialogFooter: ({ children }) => jsxRuntime.jsx('footer', { children }),
              DialogHeader: ({ children }) => jsxRuntime.jsx('header', { children }),
              DialogTitle: ({ children }) => jsxRuntime.jsx('h2', { children }),
            },
            '@/components/ui/select': {
              Select: ({ children }) => jsxRuntime.jsx('div', { children }),
              SelectContent: ({ children }) => jsxRuntime.jsx('div', { children }),
              SelectItem: ({ children }) => jsxRuntime.jsx('div', { children }),
              SelectTrigger: ({ children }) => jsxRuntime.jsx('div', { children }),
              SelectValue: () => null,
            },
            '@/components/ui/button': { Button: ({ children }) => jsxRuntime.jsx('button', { children }) },
            '@/components/ui/input': { Input: () => jsxRuntime.jsx('input', {}) },
            '@/components/ui/label': { Label: ({ children }) => jsxRuntime.jsx('label', { children }) },
            '@/components/ui/switch': { Switch: () => jsxRuntime.jsx('input', { type: 'checkbox' }) },
            '@/components/ui/tabs': {
              Tabs: ({ children }) => jsxRuntime.jsx('div', { children }),
              TabsContent: ({ value, children }) => jsxRuntime.jsx('div', { 'data-tab': value, children }),
              TabsList: ({ children }) => jsxRuntime.jsx('div', { children }),
              TabsTrigger: ({ value, children }) => jsxRuntime.jsx('button', { 'data-trigger': value, children }),
            },
            '@/components/publish-qa-settings': { PublishQaSettings: () => jsxRuntime.jsx('div', { 'data-qa': '1' }) },
            '@/components/publish-session-controls': { PublishSessionControls: () => jsxRuntime.jsx('div', { 'data-sc': '1' }) },
            '@/components/publish-wizard': { PublishWizard: () => jsxRuntime.jsx('div', { 'data-wiz': '1' }) },
            '@/components/narration-voice-picker': { NarrationVoicePicker: () => jsxRuntime.jsx('div', { 'data-nvp': '1' }) },
            '@/components/studio-publish-viewer-summary': { StudioPublishViewerSummary: () => jsxRuntime.jsx('div', { 'data-vs': '1' }) },
            '@/components/publish-p2': {
              PublishManageDock: ({ children }) => children,
              PublishPasscodeCounter: () => null,
              PublishPasscodeInput: () => null,
              PublishQuestionsBadge: () => null,
              publishedLink: (r) => r.publicUrl,
              useP2ManageFacts: () => ({ questions: null, narration: null }),
            },
            '@/components/published-presenter': { PublishedPresenter: () => null },
            '@/components/published-qa-panel': {
              PublishedQaPanel: () => jsxRuntime.jsx('aside', { 'data-normal-qa': '1' }),
              useUnreadThreadCount: () => 0,
            },
            '@/components/publish/floating-presenter-tile': {
              PublishCompanionOptInSwitches: () => jsxRuntime.jsx('div', { 'data-optin': '1' }),
              FloatingPresenterTile: () => jsxRuntime.jsx('div', { 'data-tile': '1' }),
            },
            '@/components/publish/companion-qa-helper': {
              CompanionQaHelper: () => jsxRuntime.jsx('aside', { 'data-helper': '1' }),
            },
            '@/hooks/use-toast': { useToast: () => ({ toast: () => {} }) },
            '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
          },
        })
        const md = rt.mount(
          React.createElement(loader.load(FILES.publishDialog).PublishDialog, {
            open: true,
            onOpenChange: () => {},
            sessionId: 'sess-p',
            deckTitle: 'Deck',
            slideCount: 4,
          }),
        )
        const mv = rt.mount(
          React.createElement(loader.load(FILES.publishedViewer).PublishedViewer, {
            title: 'Deck',
            slug: 'parity-slug',
            layoutBaseUrl: 'https://layout.example.test',
            snapshotPresentationId: 'snap-p',
            slideCount: 4,
            allowPdf: true,
            allowPptx: true,
            ownerName: 'Alex',
            qaEnabled: true,
            initialFaq: [],
          }),
        )
        await macro()
        await tick()
        md.draw()
        mv.draw()
        const out = { dialog: md.html(), viewer: mv.html() }
        md.unmount()
        mv.unmount()
        return out
      } finally {
        if (prevW === undefined) delete globalThis.window
        else globalThis.window = prevW
        if (prevD === undefined) delete globalThis.document
        else globalThis.document = prevD
      }
    }
    deepEq(
      await renderPublishAndViewer({}),
      await renderPublishAndViewer(baseOverrides),
      `OFF parity PublishDialog & PublishedViewer (${envLabel})`,
    )
  }
})

// ===========================================================================
// 3. Direct routes in stock-only mode
// ===========================================================================
await section('3. Direct routes (/studio/companions & /studio/companions/create) in stock-only ON', async () => {
  await verifyDirectRoutes()
})

// ===========================================================================
// 4. Profile Companions section in stock-only mode
// ===========================================================================
await section('4. Profile Companions section shows stock only, preserves stock choice, 0 auto-saves, 0 deletions', async () => {
  await verifyProfileStockOnly()
})

// ===========================================================================
// 5. Chats, Calls, Voice & Director Handshake in stock-only mode
// ===========================================================================
await section('5. Chats, Calls, Voice & companionHandshake resolve private primary/lock/echo to Maya with 0 writes & 0 private pack fetches', async () => {
  await verifyCompanionAndVoiceStockOnly()
})

// ===========================================================================
// 6. PublishDialog & PublishedViewer in stock-only mode
// ===========================================================================
await section('6. PublishDialog omits companion switches; PublishedViewer unmounts tile/helper & preserves PublishedQaPanel + fullscreen check', async () => {
  await verifyPublishAndViewerStockOnly()
})

// ===========================================================================
// 7. Stale-client server-fixture audit (synthetic disabled server fixtures)
// ===========================================================================
await section('7. Stale-client server-fixture audit: disabled server blocks payment, spawn, public playback & private pack routes', async () => {
  // 7a. Payment endpoints (GET quote, POST confirm, POST refund, POST webhook) with STUDIO_COMPANION_PAYMENT_ENABLED OFF
  {
    const { load } = makeLoader({
      env: {},
      stubs: {
        stripe: { __esModule: true, default: class FakeStripe { constructor() { throw new Error('Stripe must never be instantiated') } } },
        '@/lib/wallet': {
          getBalance: async () => { throw new Error('wallet.getBalance must never run when disabled') },
          debitWallet: async () => { throw new Error('wallet.debitWallet must never run when disabled') },
          creditWallet: async () => { throw new Error('wallet.creditWallet must never run when disabled') },
        },
      },
    })
    const payMod = load(FILES.paymentStore)
    for (const val of [undefined, '', 'false', 'TRUE', '1', ' true']) {
      let userLookups = 0
      let serviceCalls = 0
      const env = val === undefined ? {} : { STUDIO_COMPANION_PAYMENT_ENABLED: val }
      const deps = {
        env,
        getUserId: async () => {
          userLookups += 1
          return USER_A
        },
        getService: () => {
          serviceCalls += 1
          throw new Error('payment service must never be invoked when disabled')
        },
      }
      const rGet = await payMod.handleCompanionPaymentGet(deps)
      eq(rGet.status, 404, `payment GET returns 404 for ${JSON.stringify(val)}`)
      deepEq(rGet.body, { error: 'Not found' })

      const rConfirm = await payMod.handleCompanionPaymentPost(
        { action: 'confirm', generationIntentId: 'intent_stale_081', confirmed: true },
        { ...deps, originUrl: 'https://deckster.xyz' },
      )
      eq(rConfirm.status, 404, `payment POST confirm returns 404 for ${JSON.stringify(val)}`)
      deepEq(rConfirm.body, { error: 'Not found' })

      const rRefund = await payMod.handleCompanionPaymentPost(
        { action: 'refund', generationIntentId: 'intent_stale_081', reason: 'user_cancelled' },
        deps,
      )
      eq(rRefund.status, 404, `payment POST refund returns 404 for ${JSON.stringify(val)}`)
      deepEq(rRefund.body, { error: 'Not found' })

      const rHook = await payMod.handleCompanionPaymentWebhookPost(
        { rawBody: '{"id":"evt_1","type":"checkout.session.completed"}', signature: 't=1,v1=sig' },
        { env, getService: deps.getService },
      )
      eq(rHook.status, 404, `payment webhook returns 404 for ${JSON.stringify(val)}`)
      deepEq(rHook.body, { error: 'Not found' })

      eq(userLookups, 0, `payment disabled (${JSON.stringify(val)}) performs 0 session lookups`)
      eq(serviceCalls, 0, `payment disabled (${JSON.stringify(val)}) creates 0 orders/wallet/Stripe calls`)
    }
  }

  // 7b. Spawn endpoints (POST create, GET status, GET candidate, POST pick, POST cancel, DELETE job, DELETE pack, list/mint helpers)
  {
    const spawnMod = loadBareVm(FILES.spawnProxy, { env: {} })
    const makeCreateReq = () => {
      const form = new FormData()
      form.set(
        'consent',
        JSON.stringify({
          version: 'placeholder-2',
          acceptedAt: '2027-01-01T00:00:00Z',
          items: ['photo_use', 'cartoon_result', 'adult', 'own_face'],
        }),
      )
      form.set('photo', new Blob([PIXEL_PNG], { type: 'image/png' }), 'selfie.png')
      return new Request('https://deckster.xyz/api/avatar/spawn', { method: 'POST', body: form })
    }
    const base404 = await spawnMod.refuse().text()

    for (const val of [undefined, '', 'false', 'TRUE', '1', ' true']) {
      let userLookups = 0
      let upstreamCalls = 0
      const env = {
        ...(val === undefined ? {} : { STUDIO_AVATAR_SPAWN_LIVE_ENABLED: val }),
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
        NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'true',
        NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'true',
        AVATAR_SPAWN_ALLOWED_USERS: JSON.stringify([USER_A]),
        AVATAR_SPAWN_SERVICE_URL: 'https://spawn.example.invalid',
        AVATAR_SPAWN_APP_KEY: 'synthetic-disabled-test-key',
      }
      const deps = {
        env,
        userId: async () => {
          userLookups += 1
          return USER_A
        },
        fetch: async () => {
          upstreamCalls += 1
          throw new Error('upstream spawn provider must never be contacted when disabled')
        },
      }
      const responses = [
        await spawnMod.handleCreateSpawn(makeCreateReq(), deps),
        await spawnMod.handleGetSpawn(new Request('https://deckster.xyz/api/avatar/spawn/job_081'), 'job_081', deps),
        await spawnMod.handleGetSpawnCandidate(
          new Request('https://deckster.xyz/api/avatar/spawn/job_081/candidates/c1'),
          'job_081',
          'c1',
          deps,
        ),
        await spawnMod.handlePickSpawn(
          new Request('https://deckster.xyz/api/avatar/spawn/job_081/pick', {
            method: 'POST',
            body: JSON.stringify({ candidate: 'c1' }),
          }),
          'job_081',
          deps,
        ),
        await spawnMod.handleCancelSpawn(
          new Request('https://deckster.xyz/api/avatar/spawn/job_081/cancel', { method: 'POST' }),
          'job_081',
          deps,
        ),
        await spawnMod.handleDeleteSpawn(
          new Request('https://deckster.xyz/api/avatar/spawn/job_081', { method: 'DELETE' }),
          'job_081',
          deps,
        ),
        await spawnMod.handleDeleteGeneratedPack(
          new Request(`https://deckster.xyz/api/avatar/spawn/packs/${OWN}`, { method: 'DELETE' }),
          OWN,
          { ...deps, isRegistered: () => false },
        ),
        spawnMod.handleMethodNotAllowed(env),
      ]
      for (const res of responses) {
        eq(res.status, 404, `spawn disabled (${JSON.stringify(val)}) returns uniform 404`)
        eq(await res.text(), base404, 'spawn disabled body is uniform 404')
      }
      eq(await spawnMod.listGeneratedSpawnPacks(USER_A, { env, fetch: deps.fetch }), null, 'listGeneratedSpawnPacks returns null when disabled')
      eq(
        await spawnMod.mintGeneratedSpawnPack(USER_A, OWN, 'portrait-512.webp', { env, fetch: deps.fetch }),
        null,
        'mintGeneratedSpawnPack returns null when disabled',
      )
      eq(userLookups, 0, `spawn disabled (${JSON.stringify(val)}) performs 0 session lookups`)
      eq(upstreamCalls, 0, `spawn disabled (${JSON.stringify(val)}) performs 0 upstream calls`)
    }
  }

  // 7c. Public playback route with disabled flag (even if grants populated) AND with empty AVATAR_PLAYBACK_DECK_GRANTS (even if flag ON)
  {
    const { load } = makeLoader({ env: {} })
    const playbackMod = load(FILES.playbackAccess)
    const grantsJson = JSON.stringify({
      'old-opted-in-link': {
        optIn: true,
        companionId: OWN,
        assets: { 'frame/neutral.webp': 'https://cdn.example.invalid/neutral.webp' },
      },
    })

    for (const val of [undefined, '', 'false', 'TRUE', '1', ' true']) {
      let grantLookups = 0
      const env = {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        ...(val === undefined ? {} : { NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: val }),
        AVATAR_PLAYBACK_DECK_GRANTS: grantsJson,
      }
      for (const method of ['GET', 'HEAD', 'POST']) {
        const res = await playbackMod.handleAvatarPlayback(
          { method, url: 'https://deckster.xyz/api/avatar/playback/old-opted-in-link/frame/neutral.webp' },
          { deckSlug: 'old-opted-in-link', assetKind: 'frame', assetKey: ['neutral.webp'] },
          {
            env,
            resolveDeckGrant: async (slug) => {
              grantLookups += 1
              return playbackMod.resolvePlaybackGrantFromEnv(env, slug)
            },
          },
        )
        eq(res.status, 404, `playback disabled (${JSON.stringify(val)}, ${method}) returns 404`)
        eq(await res.text(), '{"error":"Not found"}')
        eq(res.headers.get('location'), null, 'zero redirects when playback disabled')
      }
      eq(grantLookups, 0, `playback disabled (${JSON.stringify(val)}) never touches resolveDeckGrant`)
    }

    // Empty AVATAR_PLAYBACK_DECK_GRANTS fails closed even if playback flag were ON
    for (const grantsVal of [undefined, '', '{}']) {
      const env = {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
        ...(grantsVal === undefined ? {} : { AVATAR_PLAYBACK_DECK_GRANTS: grantsVal }),
      }
      const res = await playbackMod.handleAvatarPlayback(
        { method: 'GET', url: 'https://deckster.xyz/api/avatar/playback/old-opted-in-link/frame/neutral.webp' },
        { deckSlug: 'old-opted-in-link', assetKind: 'frame', assetKey: ['neutral.webp'] },
        { env, resolveDeckGrant: (slug) => playbackMod.resolvePlaybackGrantFromEnv(env, slug) },
      )
      eq(res.status, 404, `empty AVATAR_PLAYBACK_DECK_GRANTS (${JSON.stringify(grantsVal)}) returns 404`)
      eq(res.headers.get('location'), null, 'empty grants produce zero redirects')
    }
  }

  // 7d. Private pack route (/api/avatar/pack) & companions route with NEXT_PUBLIC_STUDIO_MY_COMPANIONS OFF
  {
    const packMod = loadBareVm(FILES.packAccess, { env: {} })
    let userLookups = 0
    let mintCalls = 0
    const env = {
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'false',
      AVATAR_COMPANIONS_REGISTRY: JSON.stringify([
        { id: OWN, displayName: 'Coach Aria', owner: { userId: USER_A } },
      ]),
    }
    const deps = {
      env,
      userId: async () => {
        userLookups += 1
        return USER_A
      },
      minter: {
        mint: async () => {
          mintCalls += 1
          return 'https://storage.example.invalid/signed'
        },
      },
    }
    const rList = await packMod.handleCompanions(new Request('https://deckster.xyz/api/avatar/companions'), deps)
    const rPack = await packMod.handlePack(
      new Request(`https://deckster.xyz/api/avatar/pack/${OWN}/portrait-512.webp`),
      OWN,
      ['portrait-512.webp'],
      deps,
    )
    eq(rList.status, 404, 'companions route disabled returns 404')
    eq(rPack.status, 404, 'private pack route disabled returns 404')
    eq(userLookups, 0, 'disabled pack/companions routes perform 0 session lookups')
    eq(mintCalls, 0, 'disabled pack route performs 0 minter calls')
  }
})

// ===========================================================================
// 8. Negative mutants (15 exact-once mutants across all 7 modified files)
// ===========================================================================
await section('8. Negative mutants (16/16 exact-once mutants caught RED)', async () => {
  const srcCompanionsPage = read(FILES.companionsPage)
  const srcCompanionsCreate = read(FILES.companionsCreate)
  const srcProfile = read(FILES.profileSection)
  const srcLib = read(FILES.companionLib)
  const srcVoice = read(FILES.voiceCallHook)
  const srcPublish = read(FILES.publishDialog)
  const srcViewer = read(FILES.publishedViewer)

  await mutant('M1 companions/page.tsx drops stock-only notFound() guard', async () => {
    await verifyDirectRoutes({
      [FILES.companionsPage]: swapOnce(
        srcCompanionsPage,
        '  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()',
        '  // mutant: dropped notFound guard',
      ),
    })
  })

  await mutant('M2 companions/page.tsx runs notFound() before Profile redirect', async () => {
    await verifyDirectRoutes({
      [FILES.companionsPage]: swapOnce(
        srcCompanionsPage,
        '  if (STUDIO_PROFILE_COMPANIONS_ENABLED) redirect("/settings/profile#companions") // PROFILE-COMPANIONS\n  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()',
        '  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()\n  if (STUDIO_PROFILE_COMPANIONS_ENABLED) redirect("/settings/profile#companions") // PROFILE-COMPANIONS',
      ),
    })
  })

  await mutant('M3 companions/create/page.tsx drops stock-only notFound() before owner lookup', async () => {
    await verifyDirectRoutes({
      [FILES.companionsCreate]: swapOnce(
        srcCompanionsCreate,
        '  if (STUDIO_STOCK_ONLY_ENABLED) return notFound()',
        '  // mutant: dropped create notFound guard',
      ),
    })
  })

  await mutant('M4 profile-companions-section.tsx leaks ownedCompanions in stock-only mode', async () => {
    await verifyProfileStockOnly({
      [FILES.profileSection]: swapOnce(
        srcProfile,
        'ownedCompanions: STUDIO_STOCK_ONLY_ENABLED ? [] : result.ownedCompanions,',
        'ownedCompanions: result.ownedCompanions,',
      ).replace(
        '!STUDIO_STOCK_ONLY_ENABLED && sessionToken !== null && accountState?.session === sessionToken',
        'sessionToken !== null && accountState?.session === sessionToken',
      ),
    })
  })

  await mutant('M5 lib/studio-companion.ts readCompanionChoice still accepts private primary_companion_id', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '  const ownAllowed = !studioStockOnlyOn() && isOwnCompanion(id)',
        '  const ownAllowed = isOwnCompanion(id)',
      ),
    })
  })

  await mutant('M16 lib/studio-companion.ts settle still returns private lock for handshake', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        swapOnce(
          srcLib,
          '  if (studioStockOnlyOn() && isOwnCompanion(clean.id)) return { companion_id: MAYA_LOCK.id, companion_name: MAYA_LOCK.name }',
          '  // mutant: allow raw lock from settle',
        ),
        '  const stockLock = (lock: CompanionLock): CompanionLock =>\n    studioStockOnlyOn() && isOwnCompanion(lock.id) ? MAYA_LOCK : lock',
        '  const stockLock = (lock: CompanionLock): CompanionLock => lock',
      ),
    })
  })

  await mutant('M6 lib/studio-companion.ts loosens studioStockOnlyOn() from strict === "true"', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        "export const studioStockOnlyOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'",
        'export const studioStockOnlyOn = (): boolean => Boolean(process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED)',
      ),
    })
  })

  await mutant('M7 lib/studio-companion.ts readAccountCompanion still lists private companions & private choice', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '  if (!stockOnly) {\n    for (const item of json.companions) {',
        '  if (true) {\n    for (const item of json.companions) {',
      ),
    })
  })

  await mutant('M8 lib/studio-companion.ts resolveCompanion still draws locked private companion', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '    if (stockOnly && isOwnCompanion(locked.lock.id)) return view(MAYA_LOCK, locked.from, null)',
        '    // mutant: allow locked private companion through',
      ).replace(
        '(!stockOnly || !isOwnCompanion(lock.id)) &&',
        'true &&',
      ),
    })
  })

  await mutant('M9 lib/studio-companion.ts companionHandshake still sends private companion_id', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '  if (studioStockOnlyOn() && isOwnCompanion(clean.id)) return { companion_id: MAYA_LOCK.id, companion_name: MAYA_LOCK.name }',
        '  // mutant: send private id on handshake',
      ),
    })
  })

  await mutant('M10 lib/studio-companion.ts echo writes to storage on private echo fallback', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '      if (!(studioStockOnlyOn() && isOwnCompanion(lock.id))) writeCompanionLock(storageOf(), id, lock, true)',
        '      writeCompanionLock(storageOf(), id, lock, true)',
      ),
    })
  })

  await mutant('M11 lib/studio-companion.ts companionPhoto still returns /api/avatar/pack/... for private id', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.companionLib]: swapOnce(
        srcLib,
        '  if (studioStockOnlyOn() && isOwnCompanion(id)) return `/companions/${DEFAULT_COMPANION_ID}/icon-${small ? 64 : 96}.webp`',
        '  // mutant: allow private pack portrait URL',
      ),
    })
  })

  await mutant('M12 hooks/use-studio-voice-call.ts still calls reachableCompanions in stock-only mode', async () => {
    await verifyCompanionAndVoiceStockOnly({
      [FILES.voiceCallHook]: swapOnce(
        srcVoice,
        '    if (!enabled || !STUDIO_MY_COMPANIONS_ENABLED || studioStockOnlyOn()) return // MY-COMPANIONS',
        '    if (!enabled || !STUDIO_MY_COMPANIONS_ENABLED) return // MY-COMPANIONS',
      ),
    })
  })

  await mutant('M13 components/publish-dialog.tsx still mounts PublishCompanionOptInSwitches in stock-only mode', async () => {
    await verifyPublishAndViewerStockOnly({
      [FILES.publishDialog]: swapOnce(
        srcPublish,
        '{!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
        '{STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
      ),
    })
  })

  await mutant('M14 components/published-viewer.tsx still mounts FloatingPresenterTile in stock-only mode', async () => {
    await verifyPublishAndViewerStockOnly({
      [FILES.publishedViewer]: swapOnce(
        srcViewer,
        '{!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
        '{STUDIO_COMP3_FLOATING_TILE_ENABLED && (',
      ),
    })
  })

  await mutant('M15 components/published-viewer.tsx still mounts CompanionQaHelper in stock-only mode', async () => {
    await verifyPublishAndViewerStockOnly({
      [FILES.publishedViewer]: swapOnce(
        srcViewer,
        '{qaAvailable && !isFullscreen && (!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP4_HELPER_QA_ENABLED && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug) ? (',
        '{qaAvailable && !isFullscreen && (STUDIO_COMP4_HELPER_QA_ENABLED && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug) ? (',
      ),
    })
  })
})

console.log(
  `\nSUMMARY: ${sectionsPassed} sections passed, ${sectionsFailed.length} failed; ${assertions} assertions; ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed`,
)
if (sectionsFailed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
