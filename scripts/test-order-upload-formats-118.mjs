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
  const React = nodeRequire('react')
  const { renderToStaticMarkup } = nodeRequire('react-dom/server')
  const uploadLib = loadTsModule(LIB, { env, sourceOverrides })
  const snippet = `
import React from 'react'
import { AlertCircle, X } from 'lucide-react'
import { STUDIO_UPLOAD_ACCEPT, acceptsUploadFile, uploadFormatRejectionMessage, LEGACY_UPLOAD_FORMAT_ERROR } from '@/lib/studio-upload-formats'
export function build(opts) {
  const { fileInputRef, onFilesSelected, features, setIsDraggingFiles, onRequestSession } = opts
  let dropRefusals = []
  const setDropRefusals = (next) => {
    dropRefusals = typeof next === 'function' ? next(dropRefusals) : next
  }
  const ${findDecl('studio')}
  const ${findDecl('hiddenFileInput')}
  const ${findDecl('handleDroppedFiles')}
  const renderDropRefusalNotice = () => {
    const ${findDecl('dropRefusalNotice')}
    return dropRefusalNotice
  }
  const ${findDecl('v2Drop')}
  const classicOnDrop = ${findAttr('onDrop')}
  return {
    hiddenFileInput,
    v2Drop,
    classicOnDrop,
    getDropRefusals: () => [...dropRefusals],
    renderNoticeHtml: () => {
      const node = renderDropRefusalNotice()
      return node ? renderToStaticMarkup(node) : ''
    },
    getNoticeNode: () => renderDropRefusalNotice(),
  }
}
`
  const out = transpile(CHAT, snippet)
  const exports = {}
  const lucideStub = {
    AlertCircle: () => React.createElement('svg', { 'data-icon': 'AlertCircle' }),
    X: () => React.createElement('svg', { 'data-icon': 'X' }),
  }
  new Function('exports', 'require', 'process', 'console', 'renderToStaticMarkup', out)(
    exports,
    id => {
      if (id === '@/lib/studio-upload-formats') return uploadLib
      if (id === 'lucide-react') return lucideStub
      if (id === 'react') return React
      return nodeRequire(id)
    },
    { env },
    { log() {}, warn() {}, error() {} },
    renderToStaticMarkup,
  )
  return { build: exports.build, renderToStaticMarkup }
}

function mountRealChatInput(env, sourceOverrides = {}) {
  const React = nodeRequire('react')
  const { renderToStaticMarkup } = nodeRequire('react-dom/server')
  const slots = []
  let cursor = 0
  const reactStub = {
    ...React,
    useState(initial) {
      const i = cursor++
      if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }
      return [
        slots[i].value,
        next => {
          slots[i].value = typeof next === 'function' ? next(slots[i].value) : next
        },
      ]
    },
    useRef(initial) {
      const i = cursor++
      return (slots[i] ??= { current: initial })
    },
    useCallback: fn => fn,
    useMemo: fn => fn(),
    useEffect() {},
    useLayoutEffect() {},
  }
  const passthrough = ({ children }) => React.createElement(React.Fragment, null, children)
  const nothing = () => null
  const uploadLib = loadTsModule(LIB, { env, sourceOverrides })
  const chatV2Lib = loadTsModule('lib/studio-chat-v2.ts', { env, sourceOverrides })
  let lastV2Props = null
  const stubs = {
    react: { ...reactStub, default: reactStub },
    'react/jsx-runtime': nodeRequire('react/jsx-runtime'),
    'lucide-react': new Proxy({}, {
      get: (_, name) => (name === '__esModule' ? false : function Icon() { return React.createElement('svg', { 'data-icon': String(name) }) }),
    }),
    '@/components/ui/button': { Button: ({ children }) => React.createElement('button', null, children) },
    '@/components/ui/textarea': { Textarea: p => React.createElement('textarea', { placeholder: p.placeholder }) },
    '@/components/ui/switch': { Switch: () => React.createElement('button', { role: 'switch' }) },
    '@/components/ui/dropdown-menu': { DropdownMenu: passthrough, DropdownMenuContent: passthrough, DropdownMenuTrigger: passthrough },
    '@/components/file-chip': { FileChip: () => React.createElement('span', { 'data-file-chip': 'true' }) },
    '@/components/builder/chat/mention-popover': { SlideMentionPopover: nothing },
    '@/lib/mdc-mentions': { filterMentionSlides: () => [], mentionToken: () => '' },
    '@/lib/mdc-flags': { CHAT_MENTIONS: false },
    '@/lib/config': { getThemeBuilderUrl: () => 'https://theme.test.invalid', features: { enableFileUploads: true } },
    '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
    '@/lib/theme-builder': { FALLBACK_THEME_PRESETS: [], isValidThemeHex: () => true, normalizeThemePresetId: v => v },
    '@/hooks/use-theme-profiles': { useThemeProfiles: () => ({ loading: false, error: null, listThemes: async () => null, saveTheme: async () => null, setStandardTheme: async () => null, clearStandardTheme: async () => true, deleteTheme: async () => true }) },
    '@/hooks/use-templates': { isTemplateGenerationReady: () => false, templateGenerationUnavailableReason: () => '' },
    './template-picker': { TemplatePicker: nothing },
    './studio-composer-hint': { StudioComposerHint: passthrough },
    './studio-theme-menu': { StudioThemeMenu: nothing },
    '@/lib/studio-composer-popups': { nextComposerPopup: () => null, keepPopupOpenForDropdownList: () => {} },
    '@/lib/studio-chat-clean': { STUDIO_CHAT_CLEAN_ENABLED: false, CHAT_CLEAN_TEXTAREA_MIN_HEIGHT: 44 },
    '@/components/builder/chat/studio-chat-clean': { StudioChatCleanSendSide: nothing },
    '@/components/builder/chat/studio-chat-commands': { useStudioChatCommands: () => ({ menu: null, onKeyDown: () => false, textareaProps: {}, templatePicker: {} }) },
    '@/lib/studio-chat-parity': { CHAT_PARITY_THEME_LIBRARY_EVENT: 'x', STUDIO_CHAT_PARITY_THEMES_ENABLED: false },
    './gdrive-composer': { GdriveAttachMenu: nothing, GdriveChipsBar: nothing },
    './voice-call/voice-call-buttons': { VoiceCallButtons: nothing },
    '@/lib/studio-voice-call-ui': { callEndFocusGoesToComposer: () => false },
    'next/dynamic': { default: () => nothing },
    '@/lib/studio-knowledge-search': { STUDIO_KNOWLEDGE_SEARCH_ON: false },
    '@/lib/studio-upload-formats': uploadLib,
    './chat-v2/studio-chat-v2-box': {
      StudioChatV2Box: props => {
        lastV2Props = props
        return React.createElement('div', { 'data-mock-chat-v2-box': 'true' }, props.above)
      },
    },
    './chat-v2/studio-chat-v2-template': { ChatV2TemplateBody: nothing, chatV2TemplateContentProps: () => ({}) },
    '@/lib/studio-chat-v2': chatV2Lib,
  }
  const source = sourceOverrides[CHAT] ?? readRaw(CHAT)
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', 'process', 'console', transpile(CHAT, source))(
    mod,
    mod.exports,
    spec => {
      assert.ok(spec in stubs, `unexpected ChatInput import ${spec}`)
      return stubs[spec]
    },
    { env },
    { log() {}, warn() {}, error() {} },
  )
  const { ChatInput } = mod.exports
  const render = props => {
    cursor = 0
    lastV2Props = null
    const tree = ChatInput({
      inputMessage: '',
      onInputChange() {},
      onSubmit() {},
      uploadedFiles: [],
      onFilesSelected() {},
      onRemoveFile() {},
      onClearAllFiles() {},
      pendingActionInput: null,
      onCancelAction() {},
      researchEnabled: false,
      onResearchEnabledChange() {},
      webSearchEnabled: false,
      onWebSearchEnabledChange() {},
      knowledgeGraphEnabled: false,
      onKnowledgeGraphEnabledChange() {},
      showKnowledgeGraphToggle: false,
      knowledgeGraphAccess: 'unavailable',
      onKnowledgeGraphAccessClick() {},
      isReady: true,
      isLoadingSession: false,
      connected: true,
      connecting: false,
      user: { id: 'u-118' },
      currentSessionId: 'chat-118',
      onRequestSession: async () => {},
      buildTheme: { mode: 'auto' },
      onBuildThemeChange() {},
      ...props,
    })
    const html = renderToStaticMarkup(tree)
    return { tree, html, v2Props: lastV2Props }
  }
  return { render }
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
    const { build: buildChat } = extractChatHandlers(envOn, sourceOverrides)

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

    // 3c. Drop on classic onDrop AND Studio v2Drop (CA2-2439 §B): visible refusal status lines, mixed continuation, zero session on all-invalid
    for (const dropKind of ['classicOnDrop', 'v2Drop']) {
      // (i) .doc alone -> 1 refusal, 0 sessions (in Studio shell), 0 storage calls
      {
        const hook = makeUploadHookHarness(envOn, sourceOverrides)
        const api = hook.render()
        let sessionRequests = 0
        const forwarded = []
        const handlers = buildChat({
          fileInputRef: { current: null },
          onFilesSelected: files => { forwarded.push(...files.map(f => f.name)); void api.handleFilesSelected(files) },
          features: { enableFileUploads: true },
          setIsDraggingFiles() {},
          onRequestSession: async () => { sessionRequests += 1 },
        })
        const onlyDoc = [makeFile('legacy.doc')]
        if (dropKind === 'classicOnDrop') {
          handlers.classicOnDrop({ preventDefault() {}, dataTransfer: { files: onlyDoc } })
        } else {
          handlers.v2Drop(onlyDoc)
        }
        await new Promise(r => setImmediate(r))
        assert.equal(hook.requests.length, 0, `${dropKind} (shell=${shell}): zero storage requests for .doc alone`)
        if (shell === 'true') {
          assert.equal(sessionRequests, 0, `${dropKind} (studio): 0 sessions requested when no dropped files are usable`)
          assert.deepEqual(forwarded, [], `${dropKind} (studio): 0 files forwarded`)
          assert.deepEqual(handlers.getDropRefusals(), [`legacy.doc: ${EXACT_LEGACY_MESSAGE}`], `${dropKind} (studio): 1 visible refusal line with exact picker message`)
          const html = handlers.renderNoticeHtml()
          assert.equal((html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 1, `${dropKind} (studio): 1 status line rendered`)
          assert.ok(html.includes('role="status"') && html.includes(EXACT_LEGACY_MESSAGE), `${dropKind} (studio): rendered status line carries exact message`)
        } else {
          assert.equal(handlers.getDropRefusals().length, 0, `${dropKind} (non-studio): ChatInput does not partition without studio shell`)
          assert.ok(hook.toasts.some(t => t.title === 'Invalid files' && t.description.includes(`legacy.doc: ${EXACT_LEGACY_MESSAGE}`)), `${dropKind} (non-studio): validateFile rejects .doc with exact message`)
        }
      }

      // (ii) .doc + .pdf + .rtf -> 2 refusals, 1 session, ONLY .pdf forwarded in order
      {
        const hook = makeUploadHookHarness(envOn, sourceOverrides)
        const api = hook.render()
        let sessionRequests = 0
        const forwarded = []
        const handlers = buildChat({
          fileInputRef: { current: null },
          onFilesSelected: files => { forwarded.push(...files.map(f => f.name)); void api.handleFilesSelected(files) },
          features: { enableFileUploads: true },
          setIsDraggingFiles() {},
          onRequestSession: async () => { sessionRequests += 1 },
        })
        const mixedBatch = [makeFile('legacy.doc'), makeFile('report.pdf'), makeFile('memo.rtf')]
        if (dropKind === 'classicOnDrop') {
          handlers.classicOnDrop({ preventDefault() {}, dataTransfer: { files: mixedBatch } })
        } else {
          handlers.v2Drop(mixedBatch)
        }
        await new Promise(r => setTimeout(r, 10))
        const prepared = hook.requests.filter(r => r.stage === 'prepare').map(r => r.body.filename)
        assert.deepEqual(prepared, ['report.pdf'], `${dropKind} (shell=${shell}): only PDF reaches storage`)
        assert.equal(sessionRequests, 1, `${dropKind} (shell=${shell}): exactly 1 session requested for mixed drop`)
        if (shell === 'true') {
          assert.deepEqual(forwarded, ['report.pdf'], `${dropKind} (studio): only PDF forwarded to onFilesSelected`)
          assert.deepEqual(handlers.getDropRefusals(), [
            `legacy.doc: ${EXACT_LEGACY_MESSAGE}`,
            `memo.rtf: ${EXACT_LEGACY_MESSAGE}`,
          ], `${dropKind} (studio): 2 visible refusal lines for .doc and .rtf`)
          const html = handlers.renderNoticeHtml()
          assert.equal((html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 2, `${dropKind} (studio): 2 status lines rendered`)
        } else {
          assert.ok(hook.toasts.some(t => t.title === 'Invalid files' && t.description.includes(`legacy.doc: ${EXACT_LEGACY_MESSAGE}`) && t.description.includes(`memo.rtf: ${EXACT_LEGACY_MESSAGE}`)), `${dropKind} (non-studio): validateFile rejects both .doc and .rtf`)
        }
      }

      // (iii) all 4 legacy formats (.doc, .ppt, .xls, .rtf) -> 4 refusals, 0 sessions in Studio shell, 0 storage calls
      {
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
        assert.equal(hook.requests.length, 0, `${dropKind} (shell=${shell}): zero storage requests for all-legacy batch`)
        if (shell === 'true') {
          assert.equal(sessionRequests, 0, `${dropKind} (studio): 0 sessions for all-legacy batch`)
          assert.deepEqual(handlers.getDropRefusals(), legacyBatch.map(f => `${f.name}: ${EXACT_LEGACY_MESSAGE}`))
        }
      }
    }
  }

  // 3d. Real mounted ChatInput render proof for BOTH Studio composer shells (Classic Studio & Chat V2 Studio)
  for (const chatV2 of ['false', 'true']) {
    const envStudio = { [SHELL_ENV]: 'true', [NARROW_ENV]: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: chatV2 }
    const mounted = mountRealChatInput(envStudio, sourceOverrides)
    const hook = makeUploadHookHarness(envStudio, sourceOverrides)
    const hookApi = hook.render()
    let sessions = 0
    const forwardedBatches = []
    const props = {
      onRequestSession: async () => { sessions += 1 },
      onFilesSelected: files => {
        forwardedBatches.push(files.map(f => f.name))
        void hookApi.handleFilesSelected(files)
      },
    }
    const triggerDrop = (rendered, files) => {
      if (chatV2 === 'true') {
        assert.ok(rendered.v2Props?.drop?.onFiles, 'Chat V2 mounts StudioChatV2Box with drop.onFiles')
        rendered.v2Props.drop.onFiles(files)
      } else {
        assert.equal(typeof rendered.tree.props.onDrop, 'function', 'Classic Studio mounts root div with onDrop')
        rendered.tree.props.onDrop({ preventDefault() {}, dataTransfer: { files } })
      }
    }

    // Initial render: 0 refusal status lines
    const r0 = mounted.render(props)
    assert.equal((r0.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 0, `mounted chatV2=${chatV2}: clean initial render`)

    // Drop .doc alone -> 1 visible status line, 0 sessions, 0 forwarded
    triggerDrop(r0, [makeFile('legacy.doc')])
    await new Promise(r => setImmediate(r))
    const r1 = mounted.render(props)
    assert.equal(sessions, 0, `mounted chatV2=${chatV2}: .doc alone -> 0 sessions`)
    assert.deepEqual(forwardedBatches, [], `mounted chatV2=${chatV2}: .doc alone -> 0 forwarded`)
    assert.equal((r1.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 1, `mounted chatV2=${chatV2}: .doc alone -> 1 visible status line`)
    assert.ok(r1.html.includes(`legacy.doc: ${EXACT_LEGACY_MESSAGE}`), `mounted chatV2=${chatV2}: .doc alone shows exact message`)

    // Drop .doc + .pdf + .rtf -> 2 visible status lines, 1 session, ONLY .pdf forwarded
    triggerDrop(r1, [makeFile('legacy.doc'), makeFile('report.pdf'), makeFile('memo.rtf')])
    await new Promise(r => setTimeout(r, 10))
    const r2 = mounted.render(props)
    assert.equal(sessions, 1, `mounted chatV2=${chatV2}: mixed drop -> 1 session`)
    assert.deepEqual(forwardedBatches, [['report.pdf']], `mounted chatV2=${chatV2}: mixed drop -> only report.pdf forwarded`)
    assert.equal((r2.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 2, `mounted chatV2=${chatV2}: mixed drop -> 2 visible status lines`)
    assert.ok(r2.html.includes(`legacy.doc: ${EXACT_LEGACY_MESSAGE}`) && r2.html.includes(`memo.rtf: ${EXACT_LEGACY_MESSAGE}`), `mounted chatV2=${chatV2}: mixed drop shows both refusals`)

    // Preserves order + image/size/count checks: drop .ppt + valid photo.png + empty.pdf + huge.docx
    const preToasts = hook.toasts.length
    triggerDrop(r2, [makeFile('deck.ppt'), makeFile('photo.png', 2048), makeFile('empty.pdf', 0), makeFile('huge.docx', 101 * 1024 * 1024)])
    await new Promise(r => setTimeout(r, 10))
    const r3 = mounted.render(props)
    assert.equal(sessions, 2, `mounted chatV2=${chatV2}: mixed with image/size -> 1 additional session`)
    assert.deepEqual(forwardedBatches.at(-1), ['photo.png', 'empty.pdf', 'huge.docx'], `mounted chatV2=${chatV2}: accepted files keep exact drop order`)
    assert.equal((r3.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 1, `mounted chatV2=${chatV2}: 1 refusal for deck.ppt`)
    assert.ok(hook.toasts.slice(preToasts).some(t => t.title === 'Invalid files' && t.description.includes('File is empty') && t.description.includes('exceeds 100 MB limit')), `mounted chatV2=${chatV2}: empty/size checks preserved`)

    // Count check (>5 files) preserved; clean valid drop clears previous refusal status lines
    const preCountToasts = hook.toasts.length
    triggerDrop(r3, Array.from({ length: 6 }, (_, i) => makeFile(`f${i}.pdf`)))
    await new Promise(r => setImmediate(r))
    const r4 = mounted.render(props)
    assert.equal((r4.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 0, `mounted chatV2=${chatV2}: clean drop clears prior refusal lines`)
    assert.ok(hook.toasts.slice(preCountToasts).some(t => t.title === 'Too many files'), `mounted chatV2=${chatV2}: max-file count check preserved`)

    // Switch OFF parity on mounted ChatInput: .doc + .pdf + .rtf passes all 3 through with 0 refusal lines
    for (const offVal of [undefined, 'false', 'True', '1']) {
      const envOff = offVal === undefined
        ? { [SHELL_ENV]: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: chatV2 }
        : { [SHELL_ENV]: 'true', [NARROW_ENV]: offVal, NEXT_PUBLIC_STUDIO_CHAT_V2: chatV2 }
      const offMounted = mountRealChatInput(envOff, sourceOverrides)
      let offSessions = 0
      const offForwarded = []
      const offProps = {
        onRequestSession: async () => { offSessions += 1 },
        onFilesSelected: files => { offForwarded.push(files.map(f => f.name)) },
      }
      const o0 = offMounted.render(offProps)
      triggerDrop(o0, [makeFile('legacy.doc'), makeFile('report.pdf'), makeFile('memo.rtf')])
      await new Promise(r => setImmediate(r))
      const o1 = offMounted.render(offProps)
      assert.equal(offSessions, 1, `mounted off (${JSON.stringify(offVal)}, chatV2=${chatV2}): 1 session`)
      assert.deepEqual(offForwarded, [['legacy.doc', 'report.pdf', 'memo.rtf']], `mounted off (${JSON.stringify(offVal)}, chatV2=${chatV2}): passes all dropped files through in order`)
      assert.equal((o1.html.match(/data-studio-upload-drop-refusal="true"/g) || []).length, 0, `mounted off (${JSON.stringify(offVal)}, chatV2=${chatV2}): 0 refusal status lines`)
    }
  }

  // 3e. Picker switch-OFF parity: legacy.doc still reaches upload pipeline as before
  {
    const envOff = { [SHELL_ENV]: 'true' }
    const hook = makeUploadHookHarness(envOff, sourceOverrides)
    const api = hook.render()
    const { build: buildChat } = extractChatHandlers(envOff, sourceOverrides)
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

  await check('3. negative-control mutants (10/10 caught)', async () => {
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
      ['chat-input drop silently drops without refusal notice', { [CHAT]: swap(readRaw(CHAT), 'setDropRefusals(refusals)', 'setDropRefusals([])') }],
      ['chat-input v2Drop bypasses shared handleDroppedFiles', { [CHAT]: swap(readRaw(CHAT), 'const v2Drop = (files: File[]) => { handleDroppedFiles(files) }', 'const v2Drop = (files: File[]) => { const u = studio && STUDIO_UPLOAD_ACCEPT ? files.filter(f => acceptsUploadFile(f.name)) : files; if (u.length > 0) onRequestSession().then(() => onFilesSelected(u)) }') }],
      ['chat-input drop requests session even when 0 accepted remain', { [CHAT]: swap(readRaw(CHAT), 'if (usable.length === 0) return', 'if (false) return') }],
      ['chat-input drop filters even when switch is OFF', { [CHAT]: swap(readRaw(CHAT), 'if (studio && STUDIO_UPLOAD_ACCEPT) {', 'if (studio) {') }],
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
    const { stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
    const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')
    const { PIECE_118_BASE_COMMIT, PIECE_118_STRIP_FILES, undo118UploadFormats } = stripMod
    assert.equal(PIECE_118_BASE_COMMIT, 'e4938f6b7091a06ad99a1bacec2de95a9f21d956')
    assert.ok(PIECE_118_STRIP_FILES.includes(CHAT), 'strip helper covers components/builder/chat-input.tsx')
    for (const rel of PIECE_118_STRIP_FILES) {
      const current = stripStopCapability057Later(rel, readRaw(rel))
      const base = git('show', `${PIECE_118_BASE_COMMIT}:${rel}`)
      const stripped = undo118UploadFormats(rel, current)
      assert.equal(stripped, base, `${rel}: strip restores exact e4938f6b bytes`)
      assert.equal(undo118UploadFormats(rel, stripped), base, `${rel}: idempotent 2nd pass`)
      // Unrelated edit survives
      const withExtra = `${current}\n// unrelated-marker-118\n`
      assert.equal(undo118UploadFormats(rel, withExtra), `${base}\n// unrelated-marker-118\n`, `${rel}: unrelated edit survives`)
    }
    // Commutes cleanly with stripChatV2 on components/builder/chat-input.tsx (required when registered in LATER_STRIPS)
    const rawChat = stripStopCapability057Later(CHAT, readRaw(CHAT))
    const baseChat = git('show', `${PIECE_118_BASE_COMMIT}:${CHAT}`)
    assert.equal(
      undo118UploadFormats(CHAT, stripChatV2(CHAT, rawChat)),
      stripChatV2(CHAT, undo118UploadFormats(CHAT, rawChat)),
      'undo118UploadFormats commutes with stripChatV2 on chat-input.tsx',
    )
    assert.equal(
      undo118UploadFormats(CHAT, stripChatV2(CHAT, rawChat)),
      stripChatV2(CHAT, baseChat),
      'stripChatV2 -> undo118UploadFormats matches stripChatV2(e4938f6b)',
    )
    // Unowned file returns untouched
    assert.equal(undo118UploadFormats('lib/other.ts', 'hello'), 'hello')
    // Drift traps (signature present, hunk mutated) throw on file-validation AND chat-input (both non-CHAT-V2 and CHAT-V2 hunks)
    const driftedFv = readRaw(VALIDATION).replace('LEGACY_UPLOAD_FORMAT_ERROR,', 'LEGACY_UPLOAD_FORMAT_ERROR ,')
    assert.throws(() => undo118UploadFormats(VALIDATION, driftedFv), /drifted|partial match|expected exact 1/i)
    const driftedChat = readRaw(CHAT).replace('setDropRefusals(refusals)', 'setDropRefusals( refusals )')
    assert.throws(() => undo118UploadFormats(CHAT, driftedChat), /drifted|partial match|expected exact 1/i)
    const driftedChatV2 = readRaw(CHAT).replace('const v2Drop = (files: File[]) => { handleDroppedFiles(files) }', 'const v2Drop = (files: File[]) => { handleDroppedFiles( files ) }')
    assert.throws(() => undo118UploadFormats(CHAT, driftedChatV2), /drifted|partial match|expected exact 1/i)
    // Duplicate trap throws
    const dup = readRaw(LIB) + '\n' + readRaw(LIB)
    assert.throws(() => undo118UploadFormats(LIB, dup), /appeared 2 times|expected exact 1/i)
  })

  console.log(`\nPASS — ${passed}/${passed} Piece 118 Studio checks passed (0 external sockets)`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runStandalone()
}
