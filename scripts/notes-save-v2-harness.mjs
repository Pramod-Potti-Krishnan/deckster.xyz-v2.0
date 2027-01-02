// Repo-relative Piece 055 V2 proof harness (ported from tools/notes-cases/harness.mjs).
// Uses the repository's own mini-react, module-loader, real lib/studio-notes-save-v2.ts,
// real hooks/use-slide-notes-v2.ts, real components/slide-notes-panel-v2.tsx,
// real lib/layout-service-client.ts, real lib/studio-native-slide-order.ts, and
// real AST-extracted structural handlers from components/presentation-viewer.tsx.
// Zero Chrome, zero Playwright, zero external network (127.0.0.1 loopback only).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import { createModuleLoader } from './studio-chat-harness/module-loader.mjs'

const require = createRequire(import.meta.url)
const React = require('react')
const ts = require('typescript')

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const readRepoFile = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
export const plain = (v) => JSON.parse(JSON.stringify(v))

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])

/**
 * Blocks ALL non-loopback network connections, DNS lookups, and fetch calls
 * while permitting local 127.0.0.1 loopback HTTP servers for offline tests.
 */
export function installLoopbackOnlyNetworkGuard(netMod, dnsMod) {
  const origConnect = netMod.Socket.prototype.connect
  const origLookup = dnsMod.lookup
  const origFetch = globalThis.fetch

  netMod.Socket.prototype.connect = function guardedConnect(...args) {
    const first = args[0]
    let host = null
    if (first && typeof first === 'object') {
      host = first.host ?? first.hostname ?? (Array.isArray(first) ? first[0]?.host : null) ?? '127.0.0.1'
    } else if (typeof args[1] === 'string') {
      host = args[1]
    } else {
      host = '127.0.0.1'
    }
    if (host && !LOOPBACK_HOSTS.has(String(host))) {
      throw new Error(`055-v2 offline guard: blocked non-loopback socket connect to ${host}`)
    }
    return origConnect.apply(this, args)
  }

  dnsMod.lookup = function guardedLookup(hostname, options, callback) {
    if (!LOOPBACK_HOSTS.has(String(hostname))) {
      const cb = typeof options === 'function' ? options : callback
      const err = new Error(`055-v2 offline guard: blocked non-loopback dns.lookup(${hostname})`)
      if (typeof cb === 'function') {
        process.nextTick(() => cb(err))
        return
      }
      throw err
    }
    return origLookup.call(this, hostname, options, callback)
  }

  globalThis.fetch = function guardedFetch(input, init) {
    const u = new URL(String(input))
    if (!LOOPBACK_HOSTS.has(u.hostname)) {
      throw new Error(`055-v2 offline guard: blocked non-loopback fetch(${u})`)
    }
    return origFetch.call(this, input, init)
  }

  return () => {
    netMod.Socket.prototype.connect = origConnect
    dnsMod.lookup = origLookup
    globalThis.fetch = origFetch
  }
}

const lucideIcons = new Proxy(
  {},
  { get: (_t, name) => (props) => React.createElement('span', { 'data-icon': String(name), ...props }) },
)

const activeRoots = new Set()
export const tick = () => new Promise((r) => setImmediate(r))
export async function settle(rounds = 24) {
  for (let i = 0; i < rounds; i += 1) {
    await tick()
    for (const r of [...activeRoots]) {
      try {
        r.flush()
      } catch {
        /* ignore unmounted */
      }
    }
  }
}

export function makeFakeClock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  return {
    now: () => now,
    setTimeout(fn, ms = 0) {
      const id = ++seq
      timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0) })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    async advance(ms) {
      const target = now + ms
      for (let guard = 0; guard < 100; guard += 1) {
        let nextAt = Infinity
        for (const t of timers.values()) {
          if (t.at <= target && t.at < nextAt) nextAt = t.at
        }
        if (nextAt === Infinity) break
        now = nextAt
        for (const [id, t] of [...timers]) {
          if (t.at <= now) {
            timers.delete(id)
            t.fn()
          }
        }
        await settle(16)
      }
      now = target
      await settle(16)
    },
    count: () => timers.size,
  }
}

export function makeComposeReceipt(slideIds, currentVisualIndex) {
  return {
    success: true,
    action: 'composeGetState',
    real_slide_count: slideIds.length,
    visual_section_count: slideIds.length,
    total_visual_sections: slideIds.length,
    placeholders: [],
    current_placeholder_job_id: null,
    current_visual_index: currentVisualIndex,
    slides: slideIds.map((slide_id, index) => ({
      slide_id,
      visual_index: index,
      layout_index: index,
    })),
  }
}

export function threeSlides() {
  return ['a', 'b', 'c'].map((x) => ({
    slide_id: `slide_${x}`,
    script: `Script ${x.toUpperCase()}`,
    speaker_notes: `Note ${x.toUpperCase()}`,
    references: [`Ref ${x.toUpperCase()}1`],
  }))
}

export function threeSimpleSlides() {
  return ['a', 'b', 'c'].map((x) => ({
    slide_id: `slide_${x}`,
    script: '',
    speaker_notes: `Note ${x.toUpperCase()}`,
    references: [],
  }))
}

export function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(JSON.stringify(body)),
  }
}

/**
 * Real loopback HTTP Layout server on 127.0.0.1 (no external network).
 */
export async function createLoopbackLayoutServer({
  decks = {},
  onRequest = null,
} = {}) {
  const store = new Map()
  for (const [id, deck] of Object.entries(decks)) {
    store.set(id, plain(deck))
  }
  let versionSeq = 0
  const nextVersion = () => {
    versionSeq += 1
    return `2027-01-01T12:00:${String(versionSeq).padStart(2, '0')}.000Z`
  }
  const requests = []

  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const ch of req) chunks.push(ch)
    const rawBody = Buffer.concat(chunks).toString('utf8')
    const body = rawBody ? JSON.parse(rawBody) : null
    const urlPath = new URL(req.url, 'http://127.0.0.1').pathname
    const record = {
      method: req.method,
      path: urlPath,
      body,
      rawBody,
      rawBytes: Buffer.byteLength(rawBody, 'utf8'),
      headers: { ...req.headers },
    }
    requests.push(record)

    const send = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(payload))
    }

    if (onRequest) {
      const handled = await onRequest(record, { store, nextVersion, send, req, res })
      if (handled === true) return
    }

    const getMatch = urlPath.match(/^\/api\/presentations\/([^/]+)$/)
    if (req.method === 'GET' && getMatch) {
      const deckId = decodeURIComponent(getMatch[1])
      const deck = store.get(deckId)
      if (!deck) return send(404, { detail: 'Presentation not found' })
      return send(200, deck)
    }

    const patchMatch = urlPath.match(/^\/api\/presentations\/([^/]+)\/slides\/([^/]+)\/narration$/)
    if (req.method === 'PATCH' && patchMatch) {
      const deckId = decodeURIComponent(patchMatch[1])
      const slideId = decodeURIComponent(patchMatch[2])
      const deck = store.get(deckId)
      if (!deck) return send(404, { detail: 'Presentation not found' })
      const slide = deck.slides.find((s) => s.slide_id === slideId)
      if (!slide) return send(404, { detail: 'Slide not found' })
      if (!body || body.expected_updated_at !== deck.updated_at) {
        return send(409, {
          detail: 'Presentation changed since read',
          current_updated_at: deck.updated_at,
        })
      }
      if ('script' in body) slide.script = body.script
      if ('speaker_notes' in body) slide.speaker_notes = body.speaker_notes
      if ('references' in body) slide.references = body.references
      const after = nextVersion()
      deck.updated_at = after
      return send(200, { ok: true, slide_id: slideId, updated_at: after })
    }

    return send(404, { detail: 'Not found' })
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const baseUrl = `http://127.0.0.1:${port}`

  return {
    baseUrl,
    store,
    requests,
    nextVersion,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

function parseTsx(source, fileName = 'file.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
}

function transpile(code, fileName = 'snippet.tsx') {
  return ts.transpileModule(code, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
}

function findVarDecl(ast, name) {
  let found = null
  const visit = (node) => {
    if (found) return
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(found, `expected variable declaration ${name}`)
  return found
}

function findFnDecl(ast, name) {
  let found = null
  const visit = (node) => {
    if (found) return
    if (ts.isFunctionDeclaration(node) && node.name && node.name.text === name) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(found, `expected function declaration ${name}`)
  return found
}

/**
 * Faithful mirror of Layout's verified note-step receiver (auto-save.js + presentation-viewer.html)
 * for proving notesThenCanvas, foreignStepRejected, and pictureRaceRejected end-to-end.
 */
export function createCanvasVersionReceiver(deckId, initialVersion) {
  let baseVersion = initialVersion
  const deckVersionSteps = new Map()
  const verifiedLocalSuccessors = new Map()
  const deckVersionsPassed = new Set()
  const pendingExternalSteps = new Map()
  let ownDeckWritesInFlight = 0
  let canvasHasPending = false
  let deckChangedError = null
  let savedCanvasTitle = 'Initial Canvas Title'
  let savedPictureUrl = 'https://cdn.example/old-picture.png'
  let putCount = 0
  let lastStatus = 'saved'

  const currentDeckVersion = () => {
    let cursor = baseVersion
    const seen = new Set([cursor])
    while (deckVersionSteps.has(cursor)) {
      const next = deckVersionSteps.get(cursor)
      if (!next || seen.has(next)) break
      deckVersionsPassed.add(cursor)
      seen.add(next)
      cursor = next
    }
    return cursor
  }

  const flushPendingExternalSteps = () => {
    let cursor = currentDeckVersion()
    while (cursor && pendingExternalSteps.has(cursor)) {
      const next = pendingExternalSteps.get(cursor)
      pendingExternalSteps.delete(cursor)
      if (next && next !== cursor && !deckVersionsPassed.has(next)) {
        deckVersionSteps.set(cursor, next)
        verifiedLocalSuccessors.set(cursor, next)
        cursor = currentDeckVersion()
      } else {
        break
      }
    }
    if (ownDeckWritesInFlight === 0) pendingExternalSteps.clear()
  }

  const resolveVerifiedLocalSuccessor = (fromVersion) => {
    currentDeckVersion()
    flushPendingExternalSteps()
    const latest = currentDeckVersion()
    if (!latest || latest === fromVersion) return null
    let cursor = fromVersion
    const seen = new Set([cursor])
    while (verifiedLocalSuccessors.has(cursor)) {
      const next = verifiedLocalSuccessors.get(cursor)
      if (!next || seen.has(next)) break
      seen.add(next)
      cursor = next
    }
    return cursor !== fromVersion && cursor === latest ? cursor : null
  }

  return {
    get currentVersion() { return currentDeckVersion() },
    get savedCanvasTitle() { return savedCanvasTitle },
    get savedPictureUrl() { return savedPictureUrl },
    get putCount() { return putCount },
    get lastStatus() { return lastStatus },
    get deckChangedError() { return deckChangedError },
    get hasPending() { return canvasHasPending },
    recordDeckVersionStep({ deckId: d, before, after }) {
      if (d !== deckId) return false
      if (!before || !after || before === after) return false
      if (deckVersionsPassed.has(before) || deckVersionsPassed.has(after)) return false
      const cur = currentDeckVersion()
      if (before === cur) {
        deckVersionSteps.set(before, after)
        verifiedLocalSuccessors.set(before, after)
        currentDeckVersion()
        flushPendingExternalSteps()
        return true
      }
      if (ownDeckWritesInFlight > 0 && !pendingExternalSteps.has(before)) {
        pendingExternalSteps.set(before, after)
      }
      return false
    },
    /** Own picture write advances deckVersionSteps ONLY (NEVER verifiedLocalSuccessors — CA2-2444 §A.2). */
    applyOwnPictureWrite(serverDeck, newUrl, nextVersion) {
      const before = serverDeck.updated_at
      const after = nextVersion()
      serverDeck.updated_at = after
      savedPictureUrl = newUrl
      if (before === currentDeckVersion()) {
        deckVersionSteps.set(before, after)
        currentDeckVersion()
      }
      return { before, after }
    },
    /** Simulates a canvas PUT against serverDeck; allows 1 version-only retry ONLY across verified note chain. */
    async saveCanvas(serverDeck, newTitle, nextVersion, { racingBeforeSend = null } = {}) {
      canvasHasPending = true
      const submittedExpected = currentDeckVersion()
      const stalePictureInBody = savedPictureUrl
      ownDeckWritesInFlight += 1
      try {
        if (racingBeforeSend) await racingBeforeSend()
        const attempt = (expected) => {
          putCount += 1
          if (serverDeck.updated_at !== expected) {
            return { ok: false, status: 409, reason: 'version', current: serverDeck.updated_at }
          }
          const after = nextVersion()
          serverDeck.updated_at = after
          savedCanvasTitle = newTitle
          savedPictureUrl = stalePictureInBody
          deckVersionSteps.set(expected, after)
          currentDeckVersion()
          return { ok: true, status: 200, updated_at: after }
        }
        let res = attempt(submittedExpected)
        if (!res.ok && res.status === 409 && res.reason === 'version') {
          const successor = resolveVerifiedLocalSuccessor(submittedExpected)
          if (successor) {
            res = attempt(successor)
          }
        }
        if (res.ok) {
          canvasHasPending = false
          deckChangedError = null
          lastStatus = 'saved'
          return { ok: true, updatedAt: res.updated_at }
        }
        deckChangedError = { code: 'DECK_CHANGED', current: res.current }
        lastStatus = 'error'
        return { ok: false, status: 409 }
      } finally {
        ownDeckWritesInFlight -= 1
        flushPendingExternalSteps()
      }
    },
  }
}

/**
 * Mounts REAL useSlideNotesV2 (above the panel!) + REAL SlideNotesPanelV2 + REAL AST-extracted
 * PresentationViewer structural handlers (handleReorderSlides, handleAddSlide, handleDuplicateSlide,
 * handleConfirmDelete, handleGoToSlide) on a deterministic fake clock or loopback HTTP server.
 */
export function createMountedNotesV2Harness({
  presentationId = 'deck-055',
  initialUpdatedAt = '2027-01-01T12:00:00.000Z',
  slides = threeSimpleSlides(),
  extraDecks = {},
  customFetch = null,
  layoutBaseUrl = null,
  viewerOrigin = 'https://layout.example',
  envOverrides = {},
  onSendCommand = null,
  initialReady = true,
  initialExpanded = true,
  initialTab = 'notes',
  initialSlideIndex = 0,
  viewerSource = readRepoFile('components/presentation-viewer.tsx'),
  sourceOverrides = null,
} = {}) {
  const effectiveOrigin = layoutBaseUrl || viewerOrigin
  const hostFetch = globalThis.fetch.bind(globalThis)
  let versionSeq = 0
  const nextVersion = () => {
    versionSeq += 1
    return `2027-01-01T12:00:${String(versionSeq).padStart(2, '0')}.000Z`
  }

  const decksMap = new Map()
  decksMap.set(presentationId, {
    id: presentationId,
    updated_at: initialUpdatedAt,
    slides: plain(slides),
  })
  for (const [id, d] of Object.entries(extraDecks)) {
    decksMap.set(id, plain(d))
  }

  const clock = makeFakeClock()
  const docListeners = new Map()
  const winListeners = new Map()
  let visibilityState = 'visible'
  const toasts = []
  const stableToast = (t) => toasts.push(t)
  const fetchCalls = []
  const postedCommands = []
  const sentCommands = []
  const deckConflictNotices = []
  const storageMap = new Map([
    ['deckster.notesPanel.collapsed', initialExpanded ? 'false' : 'true'],
    ['deckster.notesPanel.tab', initialTab],
  ])

  const defaultFetch = async (url, init = {}) => {
    const method = String(init.method || 'GET').toUpperCase()
    const body = init.body ? JSON.parse(init.body) : null
    const rawBody = typeof init.body === 'string' ? init.body : ''
    const call = {
      url: String(url),
      method,
      keepalive: init.keepalive === true,
      hasKeepaliveKey: Object.prototype.hasOwnProperty.call(init, 'keepalive'),
      body,
      rawBody,
      rawBytes: new TextEncoder().encode(rawBody).length,
      signal: init.signal,
    }
    fetchCalls.push(call)

    if (layoutBaseUrl) {
      const u = new URL(String(url))
      if (u.hostname !== '127.0.0.1') throw new Error(`blocked non-loopback fetch ${u}`)
      return hostFetch(url, init)
    }

    for (let i = 0; i < 2; i += 1) await tick()
    if (customFetch) {
      const stored = decksMap.get(presentationId)
      const custom = await customFetch(call, { stored, decks: decksMap, nextVersion })
      if (custom !== undefined) return custom
    }

    const getMatch = call.url.match(/\/api\/presentations\/([^/?#]+)$/)
    if (method === 'GET' && getMatch) {
      const deckId = decodeURIComponent(getMatch[1])
      const deck = decksMap.get(deckId)
      if (!deck) return jsonResponse(404, { detail: 'Presentation not found' })
      return jsonResponse(200, deck)
    }

    const patchMatch = call.url.match(/\/api\/presentations\/([^/]+)\/slides\/([^/]+)\/narration$/)
    if (method === 'PATCH' && patchMatch) {
      const deckId = decodeURIComponent(patchMatch[1])
      const slideId = decodeURIComponent(patchMatch[2])
      const deck = decksMap.get(deckId)
      if (!deck) return jsonResponse(404, { detail: 'Presentation not found' })
      const slide = deck.slides.find((s) => s.slide_id === slideId)
      if (!slide) return jsonResponse(404, { detail: 'Slide not found' })
      if (!body || body.expected_updated_at !== deck.updated_at) {
        return jsonResponse(409, {
          detail: 'Presentation changed since read',
          current_updated_at: deck.updated_at,
        })
      }
      if ('script' in body) slide.script = body.script
      if ('speaker_notes' in body) slide.speaker_notes = body.speaker_notes
      if ('references' in body) slide.references = body.references
      const after = nextVersion()
      deck.updated_at = after
      return jsonResponse(200, { ok: true, slide_id: slideId, updated_at: after })
    }

    return jsonResponse(404, { detail: 'Not found' })
  }

  const fakeWindow = {
    localStorage: {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn)
    },
    dispatchEvent(ev) {
      for (const fn of [...(winListeners.get(ev.type) || [])]) fn(ev)
    },
  }
  const fakeDocument = {
    get visibilityState() { return visibilityState },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn)
    },
  }

  const env = {
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: effectiveOrigin,
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED: 'true',
    ...envOverrides,
  }

  const loader = createModuleLoader({
    root: REPO_ROOT,
    globals: {
      process: { env },
      window: fakeWindow,
      document: fakeDocument,
      fetch: defaultFetch,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      AbortController: globalThis.AbortController,
      TextEncoder,
      URL,
      console: { log() {}, warn() {}, error() {} },
    },
    stubs: {
      react: React,
      'lucide-react': lucideIcons,
      '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
      '@/components/ui/tabs': {
        Tabs: ({ children, value, onValueChange }) =>
          React.createElement('div', { 'data-tabs-value': value, 'data-tabs-onchange': onValueChange }, children),
        TabsList: ({ children }) => React.createElement('div', null, children),
        TabsTrigger: ({ children, value }) => React.createElement('button', { 'data-tab-trigger': value }, children),
        TabsContent: ({ children, value, className }) => React.createElement('div', { 'data-tab-content': value, className }, children),
      },
      '@/components/ui/textarea': {
        Textarea: (props) => React.createElement('textarea', props),
      },
      '@/hooks/use-toast': {
        useToast: () => ({ toast: stableToast }),
      },
      '@/components/deck-qa-inbox': { DeckQaInbox: () => null },
      '@/components/slide-script-preview': { SlideScriptPreview: () => null },
      '@/lib/chat-element-edit-wire': {
        CHAT_ELEMENT_EDIT_ENABLED: false,
        NOTES_UPDATED_EVENT: 'deckster:notes-updated',
      },
    },
  })

  // Support compiling overridden TS files inside the same loader context
  const overriddenCache = new Map()
  const loadOverridden = (rel) => {
    if (overriddenCache.has(rel)) return overriddenCache.get(rel)
    const shouldRecompile =
      sourceOverrides
      && (Object.prototype.hasOwnProperty.call(sourceOverrides, rel)
        || (rel === 'lib/studio-notes-save-v2.ts' && Object.prototype.hasOwnProperty.call(sourceOverrides, 'lib/layout-service-client.ts')))
    if (!shouldRecompile) {
      return loader.load(rel)
    }
    const src = Object.prototype.hasOwnProperty.call(sourceOverrides, rel) ? sourceOverrides[rel] : readRepoFile(rel)
    const compiled = ts.transpileModule(src, {
      fileName: rel,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const mod = { exports: {} }
    overriddenCache.set(rel, mod.exports)
    const req = (spec) => {
      if (spec === '@/lib/layout-service-client') return loadOverridden('lib/layout-service-client.ts')
      if (spec === '@/lib/studio-notes-save-v2') return loadOverridden('lib/studio-notes-save-v2.ts')
      if (spec === '@/lib/studio-native-slide-order') return loader.load('lib/studio-native-slide-order')
      if (spec === '@/lib/service-url') return loader.load('lib/service-url')
      if (spec === '@/lib/layout-server-auth') return loader.load('lib/layout-server-auth')
      if (spec === '@/lib/layout-viewer-url-policy') return loader.load('lib/layout-viewer-url-policy')
      if (spec === '@/types/elements') return loader.load('types/elements')
      if (spec === 'react') return React
      if (spec === '@/lib/chat-element-edit-wire') {
        return { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'deckster:notes-updated' }
      }
      throw new Error(`unexpected mutant require: ${spec}`)
    }
    const fn = vm.runInContext(`(function(module, exports, require){${compiled.outputText}\n})`, loader.context)
    fn(mod, mod.exports, req)
    overriddenCache.set(rel, mod.exports)
    return mod.exports
  }

  let useSlideNotesV2
  let SlideNotesPanelV2
  if (sourceOverrides) {
    // Re-evaluate hook with overridden modules
    const hookSrc = Object.prototype.hasOwnProperty.call(sourceOverrides, 'hooks/use-slide-notes-v2.ts')
      ? sourceOverrides['hooks/use-slide-notes-v2.ts']
      : readRepoFile('hooks/use-slide-notes-v2.ts')
    const clientMod = loadOverridden('lib/layout-service-client.ts')
    const coreMod = loadOverridden('lib/studio-notes-save-v2.ts')
    const compiled = ts.transpileModule(hookSrc, {
      fileName: 'hooks/use-slide-notes-v2.ts',
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    })
    const mod = { exports: {} }
    const fn = vm.runInContext(`(function(module, exports, require){${compiled.outputText}\n})`, loader.context)
    fn(mod, mod.exports, (spec) => {
      if (spec === 'react') return React
      if (spec === '@/lib/layout-service-client') return clientMod
      if (spec === '@/lib/studio-notes-save-v2') return coreMod
      if (spec === '@/lib/chat-element-edit-wire') return { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'deckster:notes-updated' }
      throw new Error(`unexpected hook mutant require: ${spec}`)
    })
    useSlideNotesV2 = mod.exports.useSlideNotesV2
    if (Object.prototype.hasOwnProperty.call(sourceOverrides, 'components/slide-notes-panel-v2.tsx')) {
      const panelSrc = sourceOverrides['components/slide-notes-panel-v2.tsx']
      const panelCompiled = ts.transpileModule(panelSrc, {
        fileName: 'components/slide-notes-panel-v2.tsx',
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      })
      const panelMod = { exports: {} }
      const panelFn = vm.runInContext(`(function(module, exports, require){${panelCompiled.outputText}\n})`, loader.context)
      panelFn(panelMod, panelMod.exports, (spec) => {
        if (spec === 'react') return React
        if (spec === 'react/jsx-runtime') return require('react/jsx-runtime')
        if (spec === 'lucide-react') return lucideIcons
        if (spec === '@/lib/utils') return { cn: (...args) => args.filter(Boolean).join(' ') }
        if (spec === '@/components/ui/tabs') return {
          Tabs: ({ children, value, onValueChange }) =>
            React.createElement('div', { 'data-tabs-value': value, 'data-tabs-onchange': onValueChange }, children),
          TabsList: ({ children }) => React.createElement('div', null, children),
          TabsTrigger: ({ children, value }) => React.createElement('button', { 'data-tab-trigger': value }, children),
          TabsContent: ({ children, value, className }) => React.createElement('div', { 'data-tab-content': value, className }, children),
        }
        if (spec === '@/components/ui/textarea') return { Textarea: (props) => React.createElement('textarea', props) }
        if (spec === '@/components/deck-qa-inbox') return { DeckQaInbox: () => null }
        if (spec === '@/components/slide-script-preview') return { SlideScriptPreview: () => null }
        if (spec === '@/lib/studio-notes-save-v2') return coreMod
        if (spec.endsWith('.css')) return {}
        throw new Error(`unexpected panel mutant require: ${spec}`)
      })
      SlideNotesPanelV2 = panelMod.exports.SlideNotesPanelV2
    } else {
      SlideNotesPanelV2 = loader.load('components/slide-notes-panel-v2').SlideNotesPanelV2
    }
  } else {
    useSlideNotesV2 = loader.load('hooks/use-slide-notes-v2').useSlideNotesV2
    SlideNotesPanelV2 = loader.load('components/slide-notes-panel-v2').SlideNotesPanelV2
  }
  const { SlideNotesPanel } = loader.load('components/slide-notes-panel')
  const nativeOrderMod = loader.load('lib/studio-native-slide-order')
  const layoutCommandResult = loader.load('lib/layout-command-result')

  // Live frame picture state (source of truth for Rule 1!)
  const frame = {
    ids: slides.map((s) => s.slide_id),
    idx: initialSlideIndex,
    composeOk: true,
    composeFailError: 'Command timeout',
    refuseStructural: false,
    nextAddedSlideId: 'slide_x',
  }

  let iframeObj = { src: `${effectiveOrigin}/p/${presentationId}`, contentWindow: {} }
  const iframeRef = { current: iframeObj }
  const notesV2BridgeRef = { current: null }

  const sendCommand = async (_iframe, action, params = {}, options) => {
    sentCommands.push({ action, params: plain(params), options })
    await tick()
    if (onSendCommand) {
      const custom = await onSendCommand(action, params, { frame, decks: decksMap, nextVersion })
      if (custom !== undefined) return custom
    }
    if (action === 'composeGetState') {
      if (!frame.composeOk) throw new Error(frame.composeFailError)
      return makeComposeReceipt(frame.ids, frame.idx)
    }
    if (action === 'goToSlide') {
      if (typeof params.index === 'number' && params.index >= 0 && params.index < frame.ids.length) {
        frame.idx = params.index
      }
      return { success: true }
    }
    if (action === 'reorderSlides') {
      if (frame.refuseStructural) {
        const err = new Error('This deck was updated (DECK_CHANGED)')
        err.code = 'DECK_CHANGED'
        err.deckChanged = true
        throw err
      }
      const deck = decksMap.get(currentProps.presentationId)
      const selectedId = frame.ids[frame.idx]
      const [moved] = deck.slides.splice(params.from_index, 1)
      deck.slides.splice(params.to_index, 0, moved)
      deck.updated_at = nextVersion()
      frame.ids = deck.slides.map((s) => s.slide_id)
      frame.idx = Math.max(0, frame.ids.indexOf(selectedId))
      return { success: true }
    }
    if (action === 'addSlide') {
      if (frame.refuseStructural) {
        const err = new Error('This deck was updated (DECK_CHANGED)')
        err.code = 'DECK_CHANGED'
        err.deckChanged = true
        throw err
      }
      const deck = decksMap.get(currentProps.presentationId)
      const pos = typeof params.position === 'number' ? params.position : deck.slides.length
      const newId = frame.nextAddedSlideId
      deck.slides.splice(pos, 0, {
        slide_id: newId,
        script: '',
        speaker_notes: '',
        references: [],
      })
      deck.updated_at = nextVersion()
      frame.ids = deck.slides.map((s) => s.slide_id)
      frame.idx = pos
      return { success: true, slide_index: pos, slide_count: deck.slides.length }
    }
    if (action === 'duplicateSlide') {
      if (frame.refuseStructural) {
        const err = new Error('This deck was updated (DECK_CHANGED)')
        err.code = 'DECK_CHANGED'
        err.deckChanged = true
        throw err
      }
      const deck = decksMap.get(currentProps.presentationId)
      const srcSlide = deck.slides[params.index]
      const copyId = `${srcSlide.slide_id}_copy`
      const pos = params.index + 1
      deck.slides.splice(pos, 0, {
        ...plain(srcSlide),
        slide_id: copyId,
      })
      deck.updated_at = nextVersion()
      frame.ids = deck.slides.map((s) => s.slide_id)
      frame.idx = pos
      return { success: true, new_slide_index: pos, slide_count: deck.slides.length }
    }
    if (action === 'deleteSlides') {
      if (frame.refuseStructural) {
        const err = new Error('This deck was updated (DECK_CHANGED)')
        err.code = 'DECK_CHANGED'
        err.deckChanged = true
        throw err
      }
      const deck = decksMap.get(currentProps.presentationId)
      const toRemove = new Set(params.indices || [])
      deck.slides = deck.slides.filter((_, i) => !toRemove.has(i))
      deck.updated_at = nextVersion()
      frame.ids = deck.slides.map((s) => s.slide_id)
      frame.idx = Math.min(frame.idx, Math.max(0, frame.ids.length - 1))
      return { success: true, deleted_count: toRemove.size, remaining_slide_count: deck.slides.length }
    }
    return { success: true }
  }

  const postCommand = (iframe, action, params) => {
    postedCommands.push({ iframe, action, params: plain(params) })
  }

  // Extract REAL structural & navigation handlers from components/presentation-viewer.tsx!
  const ast = parseTsx(viewerSource, 'components/presentation-viewer.tsx')
  const ownerObj = { id: 'o1', source: iframeObj.src }
  const viewerCtx = {
    Array, Boolean, Error, Number, Promise, Set, Math, Object, String,
    console: { log() {}, warn() {}, error() {} },
    studioShell: true,
    READ_LAYOUT_COMMAND_TIMEOUT_MS: 8000,
    MUTATING_LAYOUT_COMMAND_TIMEOUT_MS: 30000,
    STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
    STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED: false,
    iframeRef,
    notesV2BridgeRef,
    isBuildMutatingRef: { current: false },
    slideMutationMountRef: { current: { active: true, generation: 1 } },
    slideMutationOwnerRef: { current: ownerObj },
    renderSlideMutationOwner: ownerObj,
    studioSlideNavigationRevisionRef: { current: 1 },
    studioNativeMutationIntentRef: { current: null },
    studioManualSlideNavigationRef: { current: null },
    nativeSnapshotStructureEditedRef: { current: false },
    thumbnailNativeRevisionRef: { current: 0 },
    thumbnailMetadataRef: { current: { revision: 0 } },
    slideMutationPendingRef: { current: false },
    slideMutationRequestRef: { current: null },
    studioNativeMutationPublicationRef: { current: null },
    studioComposeLoadRevisionRef: { current: 1 },
    snapshotSelectionRef: { current: null },
    onSlideChangeRef: { current: null },
    slideRailRefreshRef: { current: () => {} },
    slideTotalsRef: { current: { total: slides.length, visual: slides.length } },
    studioDeleteDialogRef: { current: { open: true, submitted: false, indices: [1], isCurrent: () => true } },
    slidesToDelete: [1],
    get presentationId() { return currentProps.presentationId },
    get currentSlide() { return currentProps.currentSlideIndex + 1 },
    get totalSlides() { return frame.ids.length },
    get slideStructure() { return currentProps.slideStructure },
    slidesModifiedByCrud: false,
    studioCanonicalThumbnails: null,
    onThumbnailMutationCapture: undefined,
    setCurrentSlide(v) {
      const next = typeof v === 'function' ? v(currentProps.currentSlideIndex + 1) : v
      currentProps.currentSlideIndex = Math.max(0, next - 1)
    },
    setTotalSlides() {},
    setVisualTotalSlides() {},
    setSlidesModifiedByCrud() {},
    setSelectedSlideIndices() {},
    setStudioCanonicalThumbnails() {},
    setIsSlideMutationPending() {},
    setIsDeleting() {},
    setShowDeleteDialog() {},
    setSlidesToDelete(v) { viewerCtx.slidesToDelete = v },
    ensureEditMode: async () => true,
    toast: stableToast,
    debugLog() {},
    viewerSrcMatchesApproved: () => true,
    recordValue: (v) => (v && typeof v === 'object' ? v : null),
    createLayoutMutationId: layoutCommandResult.createLayoutMutationId,
    layoutMutationStateIsAmbiguous: layoutCommandResult.layoutMutationStateIsAmbiguous,
    sendLayoutMutationWithReconciliation: layoutCommandResult.sendLayoutMutationWithReconciliation,
    parseStudioNativeSlideOrder: nativeOrderMod.parseStudioNativeSlideOrder,
    matchStudioNativeAddSlideOrder: nativeOrderMod.matchStudioNativeAddSlideOrder,
    beginStudioManualSlideNavigation: () => ({ cancel() {}, capture() {} }),
    beginStudioViewerInteraction: () => ({ iframe: iframeRef.current, isCurrent: () => true }),
    captureStudioNativeSlideFrame: () => ({
      iframe: iframeRef.current,
      isCurrent: () => true,
      isLogicalCurrent: () => true,
    }),
    captureThumbnailInvalidation: () => () => {},
    beginStudioNativeSlideMutation: () => ({
      iframe: iframeRef.current,
      isCurrent: () => true,
      isLogicalCurrent: () => true,
      commit: (setter, val) => setter(val),
      commitSelection: (setter, val) => setter(val),
      reportUnconfirmed() {},
      release() {},
    }),
    surfaceDeckCommandConflict: (showToast) => {
      deckConflictNotices.push({ showToast })
      if (showToast) {
        stableToast({
          title: 'This deck was updated',
          description: "Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck.",
          variant: 'destructive',
        })
      }
    },
    sendCommand,
    postCommand,
  }
  const isDeckChangedFn = findFnDecl(ast, 'isDeckChangedError').getText(ast)
  viewerCtx.isDeckChangedError = vm.runInNewContext(transpile(`(${isDeckChangedFn})`, 'isDeckChangedError.ts'), viewerCtx)
  for (const name of [
    'handleGoToSlide',
    'handleAddSlide',
    'handleDuplicateSlide',
    'handleConfirmDelete',
    'handleReorderSlides',
  ]) {
    const decl = findVarDecl(ast, name)
    viewerCtx[name] = vm.runInNewContext(
      transpile(`(${decl.initializer.arguments[0].getText(ast)})`, `${name}.ts`),
      viewerCtx,
    )
  }

  let latestHookResult = null
  const enabledFlag = env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'

  function ViewerNotesHost(props) {
    const v2 = useSlideNotesV2({
      enabled: enabledFlag,
      presentationId: props.presentationId,
      approvedIframeNavigationUrl: props.approvedIframeNavigationUrl,
      iframeRef,
      viewerIsReady: props.viewerIsReady,
      currentSlideIndex: props.currentSlideIndex,
      slideStructure: props.slideStructure,
      canvasDirtyOrInFlight: props.canvasDirtyOrInFlight,
      viewerOrigin: effectiveOrigin,
      layoutUrlConfigError: null,
      sendCommand,
      postCommand,
      onGoToSlide: async (idx) => {
        await viewerCtx.handleGoToSlide(idx)
        render({ currentSlideIndex: idx })
      },
      toast: stableToast,
    })
    notesV2BridgeRef.current = v2?.bridge ?? null
    latestHookResult = v2

    if (props.isFullscreen) return null
    if (enabledFlag && v2) {
      return React.createElement(SlideNotesPanelV2, {
        controller: v2.controller,
        snapshot: v2.snapshot,
        presentationId: props.presentationId,
        sessionId: 'sess-055',
        onRequestDeckReload: props.onRequestDeckReload,
      })
    }
    return React.createElement(SlideNotesPanel, {
      presentationId: props.presentationId,
      currentSlideIndex: props.currentSlideIndex,
      slideStructure: props.slideStructure,
      sessionId: 'sess-055',
    })
  }

  const root = new Root()
  activeRoots.add(root)
  let currentProps = {
    presentationId,
    approvedIframeNavigationUrl: `${effectiveOrigin}/p/${presentationId}`,
    viewerIsReady: initialReady,
    currentSlideIndex: initialSlideIndex,
    slideStructure: { slides: slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) },
    canvasDirtyOrInFlight: false,
    isFullscreen: false,
    onRequestDeckReload: undefined,
  }

  function render(overrides = {}) {
    currentProps = { ...currentProps, ...overrides }
    root.setElement(React.createElement(ViewerNotesHost, currentProps))
    root.flush()
  }

  function textareaByLabel(label) {
    const node = hostNodes(root.tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === label)
    assert.ok(node, `expected textarea "${label}"`)
    return node
  }

  function typeIn(label, value) {
    const node = textareaByLabel(label)
    if (node.props.disabled || node.props.readOnly) return false
    node.props.onChange({ target: { value } })
    root.flush()
    return true
  }

  const findHost = (pred) => hostNodes(root.tree).find(pred) ?? null
  const findAllHosts = (pred) => hostNodes(root.tree).filter(pred)

  return {
    root,
    clock,
    frame,
    decks: decksMap,
    get stored() { return decksMap.get(currentProps.presentationId) },
    nextVersion,
    toasts,
    fetchCalls,
    postedCommands,
    sentCommands,
    deckConflictNotices,
    storageMap,
    iframeRef,
    viewerCtx,
    get v2() { return latestHookResult },
    get controller() { return latestHookResult?.controller ?? null },
    get snapshot() { return latestHookResult?.snapshot ?? null },
    patches: () => fetchCalls.filter((c) => c.method === 'PATCH'),
    gets: () => fetchCalls.filter((c) => c.method === 'GET'),
    versionSteps: () => postedCommands.filter((c) => c.action === 'recordDeckVersionStep').map((c) => c.params),
    composeCalls: () => sentCommands.filter((c) => c.action === 'composeGetState'),
    render,
    textareaByLabel,
    typeIn,
    statusText: () => {
      const node = findHost((n) => n.props?.['data-studio-notes-status'] === 'true')
      return node ? textOf(node) : ''
    },
    fieldConflictNode: (tab) => findHost((n) => n.props?.['data-studio-notes-field-conflict'] === tab),
    statusConflictNode: (slideId) => findHost((n) => n.props?.['data-studio-notes-status-conflict'] === slideId),
    conflictButton: (action, tab, slideId = null) =>
      findHost(
        (n) => n.type === 'button'
          && n.props?.['data-studio-notes-conflict-action'] === action
          && n.props?.['data-studio-notes-conflict-field'] === tab
          && (slideId === null || n.props?.['data-studio-notes-conflict-slide'] === slideId),
      ),
    conflictGotoButton: (slideId) =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-conflict-goto'] === slideId),
    orderRetryButton: () =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-order-retry'] === 'true'),
    syncRetryButton: () =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-retry'] === 'true'),
    placeholderStatusNode: () =>
      findHost((n) => n.props?.['data-studio-notes-placeholder-status'] === 'true'),
    simulateStrictModeDoubleMount: () => {
      // Simulate React 18/19 StrictMode: run all effect cleanups while preserving every fiber's
      // useRef/useState slots, then re-run all effect setups on the second mount.
      for (const fiber of root.fibers.values()) {
        for (const hook of fiber.hooks) {
          if (hook.kind === 'layout' || hook.kind === 'effect') {
            const cleanup = hook.cleanup
            hook.cleanup = undefined
            hook.ran = false
            if (typeof cleanup === 'function') cleanup()
          }
        }
      }
      render()
    },
    removedNoticeNode: (slideId) =>
      findHost((n) => n.props?.['data-studio-notes-removed-notice'] === slideId),
    removedNoticeText: (slideId) => {
      const n = findHost((x) => x.props?.['data-studio-notes-removed-notice'] === slideId)
      return n ? textOf(n) : ''
    },
    removedDismissButton: (slideId) =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-removed-dismiss'] === slideId),
    deckMissingNode: () => findHost((n) => n.props?.['data-studio-notes-deck-missing'] === 'true'),
    copyableDraftNodes: () => findAllHosts((n) => Boolean(n.props?.['data-studio-notes-copyable-draft'])),
    reloadTriggerButton: () =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-reload-trigger'] === 'true'),
    reloadConfirmButton: () =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-reload-confirm'] === 'true'),
    reloadCancelButton: () =>
      findHost((n) => n.type === 'button' && n.props?.['data-studio-notes-reload-cancel'] === 'true'),
    handleButton: () => {
      const wrapper = findHost((n) => n.props?.['data-studio-notes-handle'] === 'true')
      return wrapper ? hostNodes(wrapper).find((n) => n.type === 'button') ?? null : null
    },
    panelNode: () => findHost((n) => n.props?.['data-studio-slide-notes'] === 'true'),
    notesBodyNode: () => findHost((n) => n.props?.['data-studio-notes-body'] === 'true'),
    tabContentNode: (tab) => findHost((n) => n.props?.['data-tab-content'] === tab),
    hasBeforeUnloadListener: () => (winListeners.get('beforeunload')?.size ?? 0) > 0,
    hasVisibilityListener: () => (docListeners.get('visibilitychange')?.size ?? 0) > 0,
    hasMessageListener: () => (winListeners.get('message')?.size ?? 0) > 0,
    postSaveStatus: (status, hasPendingChanges, options = {}) => {
      const ev = {
        type: 'message',
        origin: options.origin ?? effectiveOrigin,
        source: options.source !== undefined ? options.source : iframeRef.current?.contentWindow,
        data: {
          type: 'saveStatusChanged',
          status,
          ...(hasPendingChanges !== undefined ? { hasPendingChanges } : {}),
        },
      }
      fakeWindow.dispatchEvent(ev)
      root.flush()
    },
    triggerBeforeUnload: () => {
      const ev = { type: 'beforeunload', defaultPrevented: false, returnValue: undefined, preventDefault() { this.defaultPrevented = true } }
      for (const fn of [...(winListeners.get('beforeunload') || [])]) fn(ev)
      return ev
    },
    triggerHidden: () => {
      visibilityState = 'hidden'
      for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn()
      root.flush()
    },
    triggerVisible: () => {
      visibilityState = 'visible'
      for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn()
      root.flush()
    },
    replaceIframeInstance: (nextUrl) => {
      iframeObj = { src: nextUrl, contentWindow: {} }
      iframeRef.current = iframeObj
      render({ approvedIframeNavigationUrl: nextUrl })
    },
    deleteSlideInViewer: async (index) => {
      viewerCtx.slidesToDelete = [index]
      viewerCtx.studioDeleteDialogRef.current = {
        open: true,
        submitted: false,
        indices: viewerCtx.slidesToDelete,
        isCurrent: () => true,
      }
      await viewerCtx.handleConfirmDelete()
      render({ currentSlideIndex: frame.idx })
    },
    unmount: () => {
      root.unmount()
      activeRoots.delete(root)
    },
  }
}
