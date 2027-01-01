/**
 * Piece 118 · Accept readable files and include tables in summaries (E09-11) — Studio offline proof.
 *
 * Plain Node (zero Chrome, zero `next build`, zero external sockets).
 * Exports `uploadFormatMatrix` for `scripts/test-studio-upload-formats.mjs` and runs full standalone
 * verification (matrix, switch strictness, 002 approval parity, negative-control mutants, and exact-once
 * strip verification against `e4938f6b`) when executed directly.
 */
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const origReadFileSync = fs.readFileSync
const readRaw = rel => origReadFileSync.call(fs, path.join(ROOT, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] })

const LIB = 'lib/studio-upload-formats.ts'
const VALIDATION = 'lib/file-validation.ts'
const HOOK = 'hooks/use-file-upload.ts'
const CHAT = 'components/builder/chat-input.tsx'
const ROUTE = 'app/api/researcher/upload/[step]/route.ts'

const NARROW_ENV = 'NEXT_PUBLIC_STUDIO_UPLOAD_FORMATS_NARROW'
const TEXT_ENV = 'NEXT_PUBLIC_STUDIO_UPLOAD_TEXT_FORMATS'
const SHELL_ENV = 'NEXT_PUBLIC_STUDIO_V4_SHELL'

const EXACT_LEGACY_MESSAGE = 'Save as DOCX, PPTX, XLSX or PDF first.'
const NOT_TRUE = [undefined, '', 'false', 'True', 'TRUE', '1', 'yes', 'on', ' true', 'true ']
const LEGACY_FILES = [
  'legacy.doc', 'LEGACY.DOC', 'deck.ppt', 'DECK.PPT', 'sheet.xls', 'SHEET.XLS',
  'memo.rtf', 'MEMO.RTF', 'report.pdf.doc', 'slides.pptx.ppt', 'budget.xlsx.xls',
  'notes.txt.rtf', 'folder/old.doc', ' trailing.rtf ',
]
const VALID_DOCS = [
  'report.docx', 'deck.pptx', 'sheet.xlsx', 'paper.pdf', 'notes.txt', 'readme.md', 'data.csv',
  'REPORT.PDF', 'Deck.PPTX', 'Sheet.XLSX', 'Memo.DOCX', 'report.doc.pdf',
]
const VALID_IMAGES = ['photo.png', 'pic.jpg', 'img.jpeg', 'anim.gif', 'hero.webp', 'PHOTO.PNG', 'SCAN.JPG']
const UNSUPPORTED_OTHER = ['app.exe', 'archive.zip', 'page.html', 'README', 'icon.svg', '']
const TEXT_CODE_FILES = ['data.json', 'script.py', 'config.yaml', 'app.ts']

const transpile = (rel, source) => {
  const out = ts.transpileModule(source, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errs = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${rel} transpiles cleanly`)
  return out.outputText
}

function makeFakeNextResponse() {
  return class FakeNextResponse extends Response {
    static json(body, init = {}) {
      const headers = new Headers(init?.headers)
      if (!headers.has('content-type')) headers.set('content-type', 'application/json')
      return new FakeNextResponse(JSON.stringify(body), { status: init?.status ?? 200, headers })
    }
  }
}

function loadTsModule(rel, { env = {}, deps = {}, globals = {}, sourceOverrides = {} } = {}) {
  const cache = new Map()
  const NextResponse = makeFakeNextResponse()
  const loadOne = (file) => {
    if (cache.has(file)) return cache.get(file).exports
    const mod = { exports: {} }
    cache.set(file, mod)
    const source = file in sourceOverrides ? sourceOverrides[file] : readRaw(file)
    const req = (spec) => {
      if (spec in deps) return deps[spec]
      if (spec === 'next/server') return { NextResponse, NextRequest: class {} }
      if (spec === 'crypto' || spec === 'node:crypto') return { ...crypto, default: crypto }
      if (spec.startsWith('@/')) {
        const base = spec.slice(2)
        for (const ext of ['.ts', '.tsx']) {
          if (fs.existsSync(path.join(ROOT, base + ext))) return loadOne(base + ext)
        }
      }
      if (spec.startsWith('./')) {
        const dir = file.split('/').slice(0, -1).join('/')
        const base = dir ? `${dir}/${spec.slice(2)}` : spec.slice(2)
        for (const ext of ['.ts', '.tsx']) {
          if (fs.existsSync(path.join(ROOT, base + ext))) return loadOne(base + ext)
        }
      }
      throw new Error(`Unexpected import ${spec} in ${file}`)
    }
    vm.runInNewContext(transpile(file, source), {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env },
      console: { log() {}, info() {}, warn() {}, error() {} },
      Buffer, URL, URLSearchParams, Headers, Request, Response, FormData, Blob,
      AbortController, AbortSignal, TextEncoder, TextDecoder, Promise, Date, Math, JSON,
      Object, Array, Map, Set, Number, String, Boolean, Error, TypeError, RegExp,
      setTimeout, clearTimeout,
      ...globals,
    }, { filename: file })
    return mod.exports
  }
  return loadOne(rel)
}

function makeFile(name, size = 1024, type = 'application/octet-stream') {
  return { name, size, type }
}

function extractChatHandlers(env, sourceOverrides = {}) {
  const source = sourceOverrides[CHAT] ?? readRaw(CHAT)
  const ast = ts.createSourceFile(CHAT, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const findDecl = name => {
    let found
    ;(function visit(n) {
      if (!found && ts.isVariableDeclaration(n) && n.name.getText(ast) === name) found = n
      ts.forEachChild(n, visit)
    })(ast)
    assert.ok(found, `ChatInput declares ${name}`)
    return found.getText(ast)
  }
  const findAttr = name => {
    const hits = []
    ;(function visit(n) {
      if (ts.isJsxAttribute(n) && n.name.getText(ast) === name && n.initializer && ts.isJsxExpression(n.initializer) && n.initializer.expression) {
        hits.push(n.initializer.expression.getText(ast))
      }
      ts.forEachChild(n, visit)
    })(ast)
    assert.equal(hits.length, 1, `ChatInput has one ${name} attribute`)
    return hits[0]
  }
  const uploadLib = loadTsModule(LIB, { env, sourceOverrides })
  const snippet = `
import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile } from '@/lib/studio-upload-formats'
export function build(opts) {
  const { fileInputRef, onFilesSelected, features, setIsDraggingFiles, onRequestSession } = opts
  const ${findDecl('studio')}
  const ${findDecl('hiddenFileInput')}
  const ${findDecl('v2Drop')}
  const classicOnDrop = ${findAttr('onDrop')}
  return { hiddenFileInput, v2Drop, classicOnDrop }
}
`
  const out = transpile(CHAT, snippet)
  const exports = {}
  new Function('exports', 'require', 'process', 'console', out)(
    exports,
    id => (id === '@/lib/studio-upload-formats' ? uploadLib : nodeRequire(id)),
    { env },
    { log() {}, warn() {}, error() {} },
  )
  return exports.build
}

function makeUploadHookHarness(env, sourceOverrides = {}) {
  const slots = []
  const effects = []
  const toasts = []
  const requests = []
  let cursor = 0
  let serial = 0
  const react = {
    useState(initial) {
      const i = cursor++
      if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }
      return [slots[i].value, next => { slots[i].value = typeof next === 'function' ? next(slots[i].value) : next }]
    },
    useRef(initial) {
      const i = cursor++
      return (slots[i] ??= { current: initial })
    },
    useCallback(fn) { cursor++; return fn },
    useEffect(fn, deps) {
      const i = cursor++
      const prev = slots[i]
      if (!prev || deps.some((v, j) => v !== prev.deps[j])) {
        effects.push(() => { prev?.cleanup?.(); slots[i] = { deps, cleanup: fn() } })
      }
    },
  }
  const validationMod = loadTsModule(VALIDATION, { env, sourceOverrides })
  const statusMod = loadTsModule('lib/upload-status.ts', { env, sourceOverrides })
  const proxyMod = loadTsModule('lib/researcher-upload-proxy.ts', { env, sourceOverrides })
  const ingestAuthMod = loadTsModule('lib/researcher-ingest-status-auth.ts', { env, sourceOverrides })
  const hookMod = loadTsModule(HOOK, {
    env,
    sourceOverrides,
    deps: {
      react,
      '@/hooks/use-toast': { useToast: () => ({ toast: value => toasts.push(JSON.parse(JSON.stringify(value))) }) },
      '@/lib/file-validation': validationMod,
      '@/lib/config': { getKnowledgeServiceUrl: () => 'https://researcher.test.invalid', uploadConfig: { maxFiles: 5 } },
      '@/lib/upload-status': statusMod,
      '@/lib/researcher-upload-proxy': proxyMod,
      '@/lib/researcher-ingest-status-auth': ingestAuthMod,
      '@/lib/upload-session-token': {
        researcherUploadFetch: f => f,
        researcherUploadPollFetch: f => f,
      },
    },
    globals: {
      crypto: { randomUUID: () => `file-${++serial}` },
      fetch: async (url, init = {}) => {
        const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
        const stage = String(url).endsWith('/sessions/create') ? 'create'
          : String(url).endsWith('/storage-upload-url') ? 'prepare'
            : init.method === 'PUT' ? 'put'
              : String(url).startsWith('/api/sessions/') ? 'link'
                : 'process'
        requests.push({ url: String(url), stage, body })
        const reply = stage === 'create'
          ? { session_id: `rs-${body.session_id}` }
          : stage === 'prepare'
            ? { signed_url: `https://storage.test.invalid/${body.filename}`, storage_path: `${body.session_id}/${body.filename}` }
            : stage === 'process'
              ? { status: 'ready', readiness: { fully_ready: true, semantic_query_verified: true } }
              : {}
        return { ok: true, status: 200, text: async () => JSON.stringify(reply) }
      },
    },
  })
  const render = () => {
    cursor = 0
    const api = hookMod.useFileUpload({ sessionId: 'chat-118', userId: 'user-118', onUploadComplete() {} })
    while (effects.length) effects.shift()()
    return api
  }
  return { render, toasts, requests }
}

function makeUploadRouteHarness(env, { approved = true, session = { user: { id: 'u-118', email: 'owner@example.test' } }, sourceOverrides = {} } = {}) {
  const counters = { dbReads: 0, bodyReads: 0, minted: 0, fetches: 0 }
  const upstreamCalls = []
  const logs = []
  const realToken = loadTsModule('lib/researcher-session-token.ts', { env, sourceOverrides })
  const routeMod = loadTsModule(ROUTE, {
    env,
    sourceOverrides,
    deps: {
      'next-auth': { getServerSession: async () => session },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': {
        requireApprovedUser: async () => {
          if (!session?.user?.id) {
            return makeFakeNextResponse().json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
          }
          if (!approved) {
            return makeFakeNextResponse().json({ error: 'account_pending_approval' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
          }
          return null
        },
      },
      '@/lib/config': { getKnowledgeServiceUrl: () => 'https://researcher.test.invalid' },
      '@/lib/prisma': {
        prisma: {
          chatSession: {
            findUnique: async () => { counters.dbReads += 1; return { userId: 'u-118', status: 'active' } },
          },
        },
      },
      '@/lib/researcher-session-token': {
        ...realToken,
        mintResearcherSessionToken: args => { counters.minted += 1; return realToken.mintResearcherSessionToken(args) },
      },
    },
    globals: {
      console: {
        log: (...a) => logs.push(a.join(' ')),
        warn: (...a) => logs.push(a.join(' ')),
        error: (...a) => logs.push(a.join(' ')),
      },
      fetch: async (url, init = {}) => {
        counters.fetches += 1
        upstreamCalls.push({ url: String(url), body: JSON.parse(init.body) })
        return new Response(JSON.stringify({ signed_url: 'https://storage.test.invalid/u', storage_path: 'rs-1/ok.pdf' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
    },
  })
  const post = async (step, body, query = 'session_id=chat-118&owner=id') => {
    const req = {
      nextUrl: new URL(`https://studio.test/api/researcher/upload/${step}?${query}`),
      json: async () => { counters.bodyReads += 1; return body },
    }
    return routeMod.POST(req, { params: Promise.resolve({ step }) })
  }
  return { post, counters, upstreamCalls, logs }
}

/**
 * Core Piece 118 proof matrix (also invoked directly from `scripts/test-studio-upload-formats.mjs`).
 */
export async function uploadFormatMatrix(sourceOverrides = {}) {
  // 1. lib/file-validation.ts: switch OFF strictness (all non-"true" spellings allow legacy files)
  for (const val of NOT_TRUE) {
    const env = val === undefined ? { [TEXT_ENV]: 'true' } : { [NARROW_ENV]: val, [TEXT_ENV]: 'true' }
    const fv = loadTsModule(VALIDATION, { env, sourceOverrides })
    for (const name of LEGACY_FILES) {
      assert.equal(fv.validateFile(makeFile(name)), null, `switch OFF (${JSON.stringify(val)}): ${name} allowed`)
    }
    // Size checks stay active even when narrow switch is OFF
    assert.equal(fv.validateFile(makeFile('paper.pdf', 0))?.code, 'EMPTY_FILE')
    assert.equal(fv.validateFile(makeFile('paper.pdf', 100 * 1024 * 1024 + 1))?.code, 'SIZE_EXCEEDED')
  }

  // 2. lib/file-validation.ts: switch ON rejects .doc/.ppt/.xls/.rtf with EXACT message, accepts docs & images
  {
    const fvNarrow = loadTsModule(VALIDATION, { env: { [NARROW_ENV]: 'true' }, sourceOverrides })
    for (const name of LEGACY_FILES) {
      const err = fvNarrow.validateFile(makeFile(name))
      assert.ok(err, `NARROW ON rejects ${name}`)
      assert.equal(err.code, 'INVALID_TYPE', `${name}: code is INVALID_TYPE`)
      assert.equal(err.message, EXACT_LEGACY_MESSAGE, `${name}: exact legacy error message`)
      assert.equal(err.fileName, name)
    }
    const listErrs = fvNarrow.validateFileList(
      [makeFile('legacy.doc'), makeFile('report.docx'), makeFile('memo.rtf'), makeFile('photo.png')],
      0,
    )
    assert.equal(listErrs.length, 2, 'validateFileList rejects both legacy files and keeps valid docx & png')
    assert.deepEqual(Array.from(listErrs, e => [e.fileName, e.code, e.message]), [
      ['legacy.doc', 'INVALID_TYPE', EXACT_LEGACY_MESSAGE],
      ['memo.rtf', 'INVALID_TYPE', EXACT_LEGACY_MESSAGE],
    ])
    for (const name of [...VALID_DOCS, ...VALID_IMAGES]) {
      assert.equal(fvNarrow.validateFile(makeFile(name)), null, `NARROW ON accepts ${name}`)
    }
    for (const name of UNSUPPORTED_OTHER) {
      const err = fvNarrow.validateFile(makeFile(name))
      assert.equal(err?.code, 'INVALID_TYPE', `NARROW ON rejects unsupported ${JSON.stringify(name)}`)
      assert.ok(err.message.length > 0)
    }
    for (const name of TEXT_CODE_FILES) {
      assert.equal(fvNarrow.validateFile(makeFile(name))?.code, 'INVALID_TYPE', `NARROW ON / TEXT OFF rejects ${name}`)
    }
    // Image & size checks preserved with NARROW ON
    assert.equal(fvNarrow.validateFile(makeFile('photo.png', 0))?.code, 'EMPTY_FILE')
    assert.equal(fvNarrow.validateFile(makeFile('photo.png', 100 * 1024 * 1024 + 1))?.code, 'SIZE_EXCEEDED')
    assert.equal(fvNarrow.validateFile(makeFile('report.docx', 0))?.code, 'EMPTY_FILE')
    assert.equal(fvNarrow.validateFile(makeFile('report.docx', 100 * 1024 * 1024 + 1))?.code, 'SIZE_EXCEEDED')
    assert.equal(fvNarrow.validateFileList(Array.from({ length: 6 }, (_, i) => makeFile(`f${i}.pdf`)), 0)[0]?.code, 'TOO_MANY_FILES')

    // NARROW ON + TEXT ON: text/code accepted, legacy still rejected with exact message
    const fvText = loadTsModule(VALIDATION, { env: { [NARROW_ENV]: 'true', [TEXT_ENV]: 'true' }, sourceOverrides })
    for (const name of TEXT_CODE_FILES) {
      assert.equal(fvText.validateFile(makeFile(name)), null, `NARROW+TEXT ON accepts ${name}`)
    }
    for (const name of ['legacy.doc', 'deck.ppt', 'sheet.xls', 'memo.rtf']) {
      assert.equal(fvText.validateFile(makeFile(name))?.message, EXACT_LEGACY_MESSAGE)
    }
  }

  // 3. Picker (selection) & Drop through real ChatInput + real useFileUpload: 0 storage calls on refusal
  for (const shell of ['true', 'false']) {
    const envOn = { [SHELL_ENV]: shell, [NARROW_ENV]: 'true' }
    const buildChat = extractChatHandlers(envOn, sourceOverrides)

    // 3a. Picker selection of legacy files (.doc, .ppt, .xls, .rtf) -> rejected before any storage request
    {
      const hook = makeUploadHookHarness(envOn, sourceOverrides)
      const api = hook.render()
      const fileInputRef = { current: { value: 'fakepath' } }
      const { hiddenFileInput } = buildChat({
        fileInputRef,
        onFilesSelected: files => { void api.handleFilesSelected(files) },
        features: { enableFileUploads: true },
        setIsDraggingFiles() {},
        onRequestSession: async () => {},
      })
      if (shell === 'true') {
        assert.ok(!hiddenFileInput.props.accept.includes('.doc,'), 'Studio picker accept excludes .doc')
        assert.ok(!hiddenFileInput.props.accept.includes('.ppt,'), 'Studio picker accept excludes .ppt')
        assert.ok(!hiddenFileInput.props.accept.includes('.xls,'), 'Studio picker accept excludes .xls')
        assert.ok(!hiddenFileInput.props.accept.includes('.rtf'), 'Studio picker accept excludes .rtf')
      }
      hiddenFileInput.props.onChange({
        target: { files: [makeFile('legacy.doc'), makeFile('deck.ppt'), makeFile('sheet.xls'), makeFile('memo.rtf')] },
      })
      await new Promise(r => setImmediate(r))
      assert.equal(hook.requests.length, 0, `picker (shell=${shell}): zero storage/session requests for legacy files`)
      assert.equal(hook.toasts.length, 1)
      assert.equal(hook.toasts[0].title, 'Invalid files')
      for (const name of ['legacy.doc', 'deck.ppt', 'sheet.xls', 'memo.rtf']) {
        assert.ok(hook.toasts[0].description.includes(`${name}: ${EXACT_LEGACY_MESSAGE}`), `picker toast names ${name} with exact message`)
      }
    }

    // 3b. Picker mixed batch: legacy files refused, valid docx & png uploaded
    {
      const hook = makeUploadHookHarness(envOn, sourceOverrides)
      const api = hook.render()
      const { hiddenFileInput } = buildChat({
        fileInputRef: { current: { value: '' } },
        onFilesSelected: files => { void api.handleFilesSelected(files) },
        features: { enableFileUploads: true },
        setIsDraggingFiles() {},
        onRequestSession: async () => {},
      })
      hiddenFileInput.props.onChange({
        target: { files: [makeFile('legacy.doc'), makeFile('report.docx'), makeFile('memo.rtf'), makeFile('photo.png')] },
      })
      await new Promise(r => setTimeout(r, 10))
      const prepared = hook.requests.filter(r => r.stage === 'prepare').map(r => r.body.filename).sort()
      assert.deepEqual(prepared, ['photo.png', 'report.docx'], `picker mixed (shell=${shell}): only valid files reach storage`)
      assert.ok(hook.toasts.some(t => t.title === 'Invalid files' && t.description.includes(EXACT_LEGACY_MESSAGE)))
    }

    // 3c. Drop of legacy files on classic onDrop AND Studio v2Drop -> zero storage calls
    for (const dropKind of ['classicOnDrop', 'v2Drop']) {
      const hook = makeUploadHookHarness(envOn, sourceOverrides)
      const api = hook.render()
      let sessionRequests = 0
      const handlers = buildChat({
        fileInputRef: { current: null },
        onFilesSelected: files => { void api.handleFilesSelected(files) },
        features: { enableFileUploads: true },
        setIsDraggingFiles() {},
        onRequestSession: async () => { sessionRequests += 1 },
      })
      const legacyBatch = [makeFile('legacy.doc'), makeFile('deck.ppt'), makeFile('sheet.xls'), makeFile('memo.rtf')]
      if (dropKind === 'classicOnDrop') {
        handlers.classicOnDrop({ preventDefault() {}, dataTransfer: { files: legacyBatch } })
      } else {
        handlers.v2Drop(legacyBatch)
      }
      await new Promise(r => setImmediate(r))
      assert.equal(hook.requests.length, 0, `${dropKind} (shell=${shell}): zero storage requests for legacy drop`)
      if (shell === 'true') {
        assert.equal(sessionRequests, 0, `${dropKind} (studio): filtered before session request`)
      } else {
        assert.ok(hook.toasts.some(t => t.title === 'Invalid files' && t.description.includes(EXACT_LEGACY_MESSAGE)), `${dropKind} (classic): rejected in validateFile with exact message`)
      }
    }
  }

  // 3d. Picker & Drop switch-OFF parity: legacy.doc still reaches upload pipeline as before
  {
    const envOff = { [SHELL_ENV]: 'true' }
    const hook = makeUploadHookHarness(envOff, sourceOverrides)
    const api = hook.render()
    const buildChat = extractChatHandlers(envOff, sourceOverrides)
    const { hiddenFileInput } = buildChat({
      fileInputRef: { current: { value: '' } },
      onFilesSelected: files => { void api.handleFilesSelected(files) },
      features: { enableFileUploads: true },
      setIsDraggingFiles() {},
      onRequestSession: async () => {},
    })
    hiddenFileInput.props.onChange({ target: { files: [makeFile('legacy.doc')] } })
    await new Promise(r => setTimeout(r, 10))
    assert.deepEqual(
      hook.requests.filter(r => r.stage === 'prepare').map(r => r.body.filename),
      ['legacy.doc'],
      'switch OFF: picker preserves baseline upload behavior',
    )
  }

  // 4. Server upload admission: POST /api/researcher/upload/[step]
  const baseProxyEnv = {
    STUDIO_RESEARCHER_PROXY_ENABLED: 'true',
    KNOWLEDGE_API_KEY: 'test-knowledge-key',
    RESEARCHER_SESSION_TOKEN_SECRET: 's'.repeat(40),
  }

  // 4a. Narrow ON: rejects legacy & unsupported files BEFORE token mint or storage/Researcher request
  {
    const h = makeUploadRouteHarness({ ...baseProxyEnv, [NARROW_ENV]: 'true' }, { sourceOverrides })
    for (const name of LEGACY_FILES) {
      h.counters.minted = 0
      h.counters.fetches = 0
      h.logs.length = 0
      const res = await h.post('storage-upload-url', { session_id: 'rs-1', filename: name, content_type: 'application/octet-stream' })
      assert.equal(res.status, 400, `server storage-upload-url refuses ${name} with 400`)
      assert.equal(res.headers.get('cache-control'), 'no-store')
      const payload = await res.json()
      assert.equal(payload.error, EXACT_LEGACY_MESSAGE, `server error message for ${name}`)
      assert.equal(payload.code, 'unsupported_file_type')
      assert.equal(h.counters.minted, 0, `${name}: zero token mints on refusal`)
      assert.equal(h.counters.fetches, 0, `${name}: zero upstream/storage calls on refusal`)
      assert.ok(h.logs.every(l => !l.includes(name.trim())), `${name}: filename never logged`)
    }
    for (const name of UNSUPPORTED_OTHER) {
      h.counters.minted = 0
      h.counters.fetches = 0
      const res = await h.post('storage-upload-url', { session_id: 'rs-1', filename: name })
      assert.equal(res.status, 400, `server refuses unsupported ${JSON.stringify(name)}`)
      assert.equal((await res.json()).code, 'unsupported_file_type')
      assert.equal(h.counters.minted, 0)
      assert.equal(h.counters.fetches, 0)
    }
    // process-uploaded rejects legacy original_filename AND spoofed storage_path
    for (const body of [
      { session_id: 'rs-1', storage_path: 'rs-1/123_legacy.doc', original_filename: 'legacy.doc' },
      { session_id: 'rs-1', storage_path: 'rs-1/123_memo.rtf', original_filename: 'memo.rtf' },
      { session_id: 'rs-1', storage_path: 'rs-1/123_legacy.xls', original_filename: 'spoofed.pdf' },
    ]) {
      h.counters.minted = 0
      h.counters.fetches = 0
      const res = await h.post('process-uploaded', body)
      assert.equal(res.status, 400, `process-uploaded refuses ${JSON.stringify(body)}`)
      assert.equal((await res.json()).error, EXACT_LEGACY_MESSAGE)
      assert.equal(h.counters.minted, 0)
      assert.equal(h.counters.fetches, 0)
    }
    // Valid docs & images succeed on both storage-upload-url and process-uploaded
    for (const name of [...VALID_DOCS, ...VALID_IMAGES]) {
      h.counters.fetches = 0
      const prep = await h.post('storage-upload-url', { session_id: 'rs-1', filename: name })
      assert.equal(prep.status, 200, `server accepts storage-upload-url for ${name}`)
      assert.equal(h.counters.fetches, 1)
      h.counters.fetches = 0
      const proc = await h.post('process-uploaded', { session_id: 'rs-1', storage_path: `rs-1/1_${name}`, original_filename: name })
      assert.equal(proc.status, 200, `server accepts process-uploaded for ${name}`)
      assert.equal(h.counters.fetches, 1)
    }
    // create-session still succeeds with NARROW ON
    h.counters.fetches = 0
    const createRes = await h.post('create-session', { session_id: 'chat-118' })
    assert.equal(createRes.status, 200, 'create-session unaffected by narrow upload switch')
    assert.equal(h.counters.fetches, 1)
  }

  // 4b. Piece 002 approval gate stays ahead of body read & format check even with NARROW ON
  {
    const h = makeUploadRouteHarness({ ...baseProxyEnv, [NARROW_ENV]: 'true' }, { approved: false, sourceOverrides })
    const res = await h.post('storage-upload-url', { session_id: 'rs-1', filename: 'legacy.doc' })
    assert.equal(res.status, 403, 'unapproved user still gets 403 before format check')
    assert.equal((await res.json()).error, 'account_pending_approval')
    assert.equal(h.counters.bodyReads, 0)
    assert.equal(h.counters.dbReads, 0)
    assert.equal(h.counters.fetches, 0)
  }

  // 4c. Narrow OFF (missing and all non-"true" spellings): server proxy preserves baseline parity
  for (const val of NOT_TRUE) {
    const env = val === undefined ? { ...baseProxyEnv } : { ...baseProxyEnv, [NARROW_ENV]: val }
    const h = makeUploadRouteHarness(env, { sourceOverrides })
    const res = await h.post('storage-upload-url', { session_id: 'rs-1', filename: 'legacy.doc' })
    assert.equal(res.status, 200, `server switch OFF (${JSON.stringify(val)}): forwards baseline request`)
    assert.equal(h.counters.fetches, 1)
  }
}

async function runStandalone() {
  let passed = 0
  const check = async (name, fn) => {
    await fn()
    passed += 1
    console.log(`PASS [${passed}] ${name}`)
  }

  await check('1. static hygiene: exact 2 literal env reads in studio-upload-formats, zero in file-validation/upload route', () => {
    const lib = readRaw(LIB)
    const fv = readRaw(VALIDATION)
    const route = readRaw(ROUTE)
    assert.equal((lib.match(/process\.env\./g) || []).length, 2)
    assert.equal((lib.match(new RegExp(`process\\.env\\.${NARROW_ENV} === 'true'`, 'g')) || []).length, 1)
    assert.equal((lib.match(new RegExp(`process\\.env\\.${TEXT_ENV} === 'true'`, 'g')) || []).length, 1)
    assert.equal(fv.includes('process.env'), false)
    assert.equal(route.includes(NARROW_ENV), false)
    assert.equal(fv.includes(NARROW_ENV), false)
    assert.equal(fv.includes('STUDIO_UPLOAD_FORMATS_NARROW'), false)
    assert.equal(route.includes('STUDIO_UPLOAD_FORMATS_NARROW'), false)
  })

  await check('2. uploadFormatMatrix: picker, drop, validateFile, useFileUpload, and server upload admission', async () => {
    await uploadFormatMatrix()
  })

  await check('3. negative-control mutants (6/6 caught)', async () => {
    const swap = (text, from, to) => {
      assert.equal(text.split(from).length, 2, `unique swap target: ${from.slice(0, 60)}`)
      return text.replace(from, () => to)
    }
    const mutants = [
      ['validator always off', { [VALIDATION]: swap(readRaw(VALIDATION), 'if (isUploadFormatsNarrow()) {', 'if (false) {') }],
      ['validator always on', { [VALIDATION]: swap(readRaw(VALIDATION), 'if (isUploadFormatsNarrow()) {', 'if (true) {') }],
      ['wrong legacy message', { [LIB]: swap(readRaw(LIB), EXACT_LEGACY_MESSAGE, 'Unsupported legacy file.') }],
      ['.rtf omitted from legacy list', { [LIB]: swap(readRaw(LIB), "['.doc', '.ppt', '.xls', '.rtf']", "['.doc', '.ppt', '.xls']") }],
      ['server admission bypassed', { [ROUTE]: swap(readRaw(ROUTE), 'if (!isUploadFormatsNarrow()) return null', 'return null') }],
      ['server admission ignores storage_path spoof', { [ROUTE]: swap(readRaw(ROUTE), 'const pathRejection = uploadFormatRejectionMessage(body.storage_path, textFormats)', 'const pathRejection = null') }],
    ]
    for (const [label, overrides] of mutants) {
      let caught = false
      try {
        await uploadFormatMatrix(overrides)
      } catch (err) {
        assert.equal(err?.code, 'ERR_ASSERTION', `mutant ${label} failed by assertion`)
        caught = true
      }
      assert.ok(caught, `mutant caught: ${label}`)
    }
  })

  await check('4. strict exact-once strip helper (scripts/studio-118-upload-formats-strip.mjs) matches e4938f6b byte-for-byte', async () => {
    const stripMod = await import('./studio-118-upload-formats-strip.mjs')
    const { PIECE_118_BASE_COMMIT, PIECE_118_STRIP_FILES, undo118UploadFormats } = stripMod
    assert.equal(PIECE_118_BASE_COMMIT, 'e4938f6b7091a06ad99a1bacec2de95a9f21d956')
    for (const rel of PIECE_118_STRIP_FILES) {
      const current = readRaw(rel)
      const base = git('show', `${PIECE_118_BASE_COMMIT}:${rel}`)
      const stripped = undo118UploadFormats(rel, current)
      assert.equal(stripped, base, `${rel}: strip restores exact e4938f6b bytes`)
      assert.equal(undo118UploadFormats(rel, stripped), base, `${rel}: idempotent 2nd pass`)
      // Unrelated edit survives
      const withExtra = `${current}\n// unrelated-marker-118\n`
      assert.equal(undo118UploadFormats(rel, withExtra), `${base}\n// unrelated-marker-118\n`, `${rel}: unrelated edit survives`)
    }
    // Unowned file returns untouched
    assert.equal(undo118UploadFormats('lib/other.ts', 'hello'), 'hello')
    // Drift trap (signature present, hunk mutated) throws
    const drifted = readRaw(VALIDATION).replace('LEGACY_UPLOAD_FORMAT_ERROR,', 'LEGACY_UPLOAD_FORMAT_ERROR ,')
    assert.throws(() => undo118UploadFormats(VALIDATION, drifted), /drifted|partial match|expected exact 1/i)
    // Duplicate trap throws
    const dup = readRaw(LIB) + '\n' + readRaw(LIB)
    assert.throws(() => undo118UploadFormats(LIB, dup), /appeared 2 times|expected exact 1/i)
  })

  console.log(`\nPASS — ${passed}/${passed} Piece 118 Studio checks passed (0 external sockets)`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runStandalone()
}
