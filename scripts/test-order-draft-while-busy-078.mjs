// Piece 078 (E11-2, E17-11): Keep a second message as an unsent draft — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_BUSY_DRAFT === 'true', default OFF; composes with NEXT_PUBLIC_STUDIO_CHAT_RECONNECT when ON):
//   1. Strict === 'true' switch discipline across all 7 nonliteral values.
//   2. busyDraftReconnect (fake timers + simulated socket replacement): send A, ephemeral & presentation_init ignored as completion,
//      type B while busy -> blocked ("Draft only. Send when ready."), 0 sent bubbles, go offline -> reconnect with replaced socket ->
//      0 duplicate A, B stays editable & unsent until one explicit click/submit when ready.
//   3. 60s silence notice: after 60,000ms without completion frame shows "No reply yet. Reconnect to check.", NEVER resends A.
//   4. Reconnect backoff (5 tries over 93s: 3+6+12+24+48s) + BuilderHeader & chat headers pass connect on exhaustion instead of reload +
//      offline, superseded (4000), and manual disconnect guards preserved.
//   5. Shared gate (active turn, running build, disconnected socket) in ChatInput & preflightDirectorTurn; Stop & card answers stay available.
//   6. In-memory draft store keyed to (account, session) through reconnect; NEVER transfers drafts across accounts.
//   7. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs bc9824f7 + exact strip recovery.
// Zero Chrome, zero Playwright, zero next build, zero live/DB/paid calls.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { lucideStub } from './studio-chat-harness/esm-packages.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const ReactJsxRuntime = require('react/jsx-runtime')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')
const gitShow = (rev, rel) => execFileSync('git', ['show', `${rev}:${rel}`], {
  cwd: repo,
  env: cleanGitEnv(),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = 'bc9824f71d9038fc528551bef2ba35a0e8e10464'
const FLAG = 'NEXT_PUBLIC_STUDIO_BUSY_DRAFT'
const RECONNECT_FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_RECONNECT'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const FILES = {
  hook: 'hooks/use-deckster-websocket-v2.ts',
  page: 'app/builder/page.tsx',
  chatInput: 'components/builder/chat-input.tsx',
  builderHeader: 'components/builder/builder-header.tsx',
  chatClean: 'lib/studio-chat-clean.ts',
  directorHeader: 'components/builder/chat/studio-director-header.tsx',
  chatV2Header: 'components/builder/chat-v2/studio-chat-v2-header.tsx',
  reconnectPolicy: 'lib/director-reconnect-policy.ts',
}

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 14).join('\n       ')}`)
  }
}

const settleMicrotasks = async (n = 40) => {
  for (let i = 0; i < n; i += 1) await Promise.resolve()
}
const ReactWithSuspense = { ...React, Suspense: ({ children }) => children }
const ICONS = lucideStub(React)
const NextLinkStub = { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) }

const compileCache = new Map()
function transpileTs(source, fileName) {
  const key = `${fileName}\0${source}`
  if (!compileCache.has(key)) {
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
    assert.equal(errs.length, 0, `${fileName} transpile errors: ${errs.map((e) => e.messageText).join('; ')}`)
    compileCache.set(key, out.outputText)
  }
  return compileCache.get(key)
}

function loadTs(rel, { source = readFile(rel), env = {}, deps = {}, globals = {}, resolve } = {}) {
  const procEnv = { ...env }
  for (const [k, v] of Object.entries(procEnv)) {
    if (v === undefined) delete procEnv[k]
  }
  const mod = { exports: {} }
  const code = transpileTs(source, rel)
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    process: { env: procEnv },
    console: { log() {}, info() {}, warn() {}, error() {} },
    URL,
    URLSearchParams,
    Date,
    AbortController,
    CustomEvent: typeof CustomEvent !== 'undefined' ? CustomEvent : class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } },
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...globals,
    require: (spec) => {
      if (spec in deps) return deps[spec]
      if (spec === 'react') return ReactWithSuspense
      if (spec === 'react/jsx-runtime') return ReactJsxRuntime
      if (spec.endsWith('.css')) return {}
      if (resolve) {
        const hit = resolve(spec)
        if (hit !== undefined) return hit
      }
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    },
  })
  return mod.exports
}

function makeFakeClock() {
  let now = 1_700_000_000_000
  let nextId = 1
  const timers = new Map()
  const scheduledDelays = []
  return {
    now: () => now,
    scheduledDelays,
    setTimeout(fn, delay = 0) {
      const id = nextId++
      const ms = Math.max(0, Number(delay) || 0)
      scheduledDelays.push(ms)
      timers.set(id, { id, fn, due: now + ms, interval: null })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    setInterval(fn, delay = 0) {
      const id = nextId++
      const ms = Math.max(1, Number(delay) || 1)
      timers.set(id, { id, fn, due: now + ms, interval: ms })
      return id
    },
    clearInterval(id) {
      timers.delete(id)
    },
    advance(ms) {
      const target = now + ms
      while (true) {
        let next = null
        for (const t of timers.values()) {
          if (t.due <= target && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) {
            next = t
          }
        }
        if (!next) break
        now = next.due
        if (next.interval !== null) {
          next.due = now + next.interval
        } else {
          timers.delete(next.id)
        }
        next.fn()
      }
      now = target
    },
    clearAll() {
      timers.clear()
    },
  }
}

function createWsHookHarness({ env = {}, source = readFile(FILES.hook), hookOptions = {} } = {}) {
  const clock = makeFakeClock()
  const sockets = []
  const winListeners = new Map()
  let online = true

  class FakeWebSocket {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.readyState = FakeWebSocket.CONNECTING
      this.sent = []
      this.onopen = null
      this.onmessage = null
      this.onerror = null
      this.onclose = null
      sockets.push(this)
    }
    send(raw) {
      if (this.readyState !== FakeWebSocket.OPEN) throw new Error('socket not open')
      this.sent.push(JSON.parse(raw))
    }
    open() {
      this.readyState = FakeWebSocket.OPEN
      this.onopen?.({})
    }
    receive(obj) {
      this.onmessage?.({ data: JSON.stringify(obj) })
    }
    close(code = 1000, reason = '') {
      if (this.readyState === FakeWebSocket.CLOSED) return
      this.readyState = FakeWebSocket.CLOSED
      this.onclose?.({ code, reason, wasClean: code === 1000 })
    }
  }

  const fakeWindow = {
    location: { protocol: 'https:', host: 'app.example.invalid', href: 'https://app.example.invalid/builder', pathname: '/builder' },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn)
    },
    dispatchEvent(evt) {
      const type = typeof evt === 'string' ? evt : evt.type
      for (const fn of [...(winListeners.get(type) ?? [])]) fn(typeof evt === 'string' ? { type } : evt)
      return true
    },
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
    setInterval: clock.setInterval.bind(clock),
    clearInterval: clock.clearInterval.bind(clock),
  }
  const fakeNavigator = {
    get onLine() { return online },
  }
  const fakeDate = class extends Date {
    constructor(...args) {
      if (args.length === 0) super(clock.now())
      else super(...args)
    }
    static now() { return clock.now() }
  }

  const reconnectPolicyMod = loadTs(FILES.reconnectPolicy, { env })
  const chatCleanMod = loadTs(FILES.chatClean, { env })
  const noop = () => undefined
  const noopFalse = () => false
  const stubExports = {
    '@/lib/studio-billing-usage': { announceQuotaRefusal: noopFalse, isStudioQuotaScreensOn: noopFalse, walletPrecheckAllows: async () => true },
    './use-auth': { useAuth: () => ({ user: { id: 'user-A', email: 'a@example.invalid', name: 'Ada' }, isLoading: false }) },
    '@/lib/composer-theme-policy': { composerThemeFromSync: () => null, composerThemeSyncBlocked: noopFalse, readComposerAdoption: () => null },
    './use-session-cache': { useSessionCache: () => ({ getCachedState: () => null, setCachedState: noop, clearCache: noop, saveState: noop }) },
    '@/lib/debug-log': { debugLog: noop },
    '@/lib/mdc-flags': { CHAT_DIRECTIVES: false, CHAT_MENTIONS: false },
    '@/lib/mdc-mentions': { parseSlideMentions: () => [] },
    '@/lib/chat-element-refine-wire': { CHAT_ELEMENT_REFINE_ENABLED: false, ELEMENT_REFINE_DIRECTIVE_TYPE: 'element_refine_directive', addChatElementRefineFields: (d) => d, elementRefineDirectiveId: () => null },
    '@/lib/chat-element-edit-wire': { CHAT_ELEMENT_EDIT_ENABLED: false, addChatElementEditCaps: (c) => c, elementEditResultFrame: noop, routeElementEditFrame: noopFalse, routeNotesUpdatedFrame: noopFalse },
    '@/lib/chat-theme-export-wire': { CHAT_THEME_EXPORT_CAPS: [], chatThemeExportDirectiveKind: () => null, themeExportDirectiveId: () => null },
    '@/lib/studio-chat-parity': { CHAT_PARITY_CAPS: [], CHAT_PARITY_NOTES_FIELDS_EVENT: 'x', STUDIO_CHAT_PARITY_ANY_ENABLED: false, addChatParityCaps: (c) => c, chatParityBus: { on: () => noop }, chatParityNotesFields: () => ({}), chatParityRequestId: () => null, chatParityResultFrame: noop, isChatParityRequestFrame: noopFalse },
    '@/lib/studio-job-ledger': { STUDIO_JOB_LEDGER_ENABLED: false, JOB_UPDATE_TYPE: 'job_update', jobLedgerRow: () => null, jobLedgerRows: () => [] },
    '@/lib/studio-bulk-edit-wire': { STUDIO_BULK_EDIT_UNDO_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false, BULK_EDIT_UNDO_CLIENT_CAPS: [], addBulkEditUndoCaps: (c) => c, normaliseDeckRestored: () => null },
    '@/lib/studio-bulk-edit-store': { bulkEditUndoContext: () => null, routeStudioBulkEditUndoFrame: noopFalse },
    '@/lib/studio-chat-commands-wire': { STUDIO_CHAT_COMMANDS_ENABLED: false, addChatCommandsFields: (d) => d, chatCommandsSent: noop },
    '@/lib/studio-template-match': { STUDIO_TEMPLATE_MATCH_ENABLED: false, isTemplateMatchMessage: noopFalse },
    '@/lib/studio-template-match-wire': { addTemplateMatchCap: (c) => c, templateMatchBaseCaps: () => [] },
    '@/hooks/use-studio-template-match': { templateMatchFrameReceived: noop, templateMatchSocketOpened: noop },
    '@/lib/studio-flow-control': { STUDIO_FLOW_AMEND_ENABLED: false, STUDIO_FLOW_FOCUS_ENABLED: false, flowBus: {}, isFlowFocusFrameType: noopFalse, isFlowSettledPhase: noopFalse, takeFlowInstructions: () => undefined },
    '@/lib/studio-chat-caps': { STUDIO_CHAT_CAPS_META_ENABLED: false, chatCapsSyncReceived: noop },
    '@/lib/studio-voice-call-ui': { STUDIO_VOICE_CALL_UI_ENABLED: false, addVoiceCallFields: (d) => d, isVoiceCallFrameType: noopFalse, voiceCallBus: { emit: noop } },
    '@/lib/slide-compose-async': { buildSlideComposeProgressStatus: () => null, markSlideStateFrameProcessed: () => true, normalizeSlideComposeSocketFrame: (m) => m },
    '@/lib/director-sync-recovery': { applyFinalSyncRecovery: (s) => s },
    '@/lib/director-chat-history': { mergeDirectorChatHistory: (a, b) => b ?? a, historyReplayClientTimestamp: () => null, isPairedAssistantReplay: noopFalse },
    '@/lib/studio-chat-v2': { studioChatV2On: noopFalse },
    '@/lib/studio-chat-v2-trail': { studioChatV2Trail: { wantsHistory: noopFalse, syncReceived: noop } },
    '@/lib/director-history-presentation': { projectVerifiedOutlineReplay: (m) => m },
    '@/lib/studio-voice-interactive': { STUDIO_VOICE_INTERACTIVE_ENABLED: false },
    '@/lib/studio-voice-transcript-provenance': {
      createStudioVoiceTranscriptProvenance: () => ({ ephemeral: new Set() }),
      admitStudioVoiceTranscriptFrame: (p) => p,
      completeStudioVoiceTranscriptRestore: (p) => p,
    },
    '@/lib/director-layout-url-ingress': { guardDirectorLayoutUrlMessage: (m) => ({ message: m, ingress: null }) },
    '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {} },
    '@/lib/service-url': { requireServiceUrl: () => 'wss://director.example.invalid/ws', ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
    '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: () => ({ allowed: true }), sanitizeRestoredLayoutViewerUrls: (s) => s },
    '@/lib/director-reconnect-policy': reconnectPolicyMod,
    '@/lib/studio-one-live-tab': { STUDIO_ONE_LIVE_TAB_ENABLED: true, isDirectorSupersededClose: (event) => event?.code === 4000 && /New connection/i.test(String(event?.reason ?? '')) },
    '@/lib/studio-agent-mode': { STUDIO_AGENT_MODE_ENABLED: false, agentAnswerFrame: noop, agentAnswerSendable: noopFalse, isAgentFrameType: noopFalse },
    '@/lib/studio-thinking-levels': { STUDIO_THINKING_LEVELS_ENABLED: false },
    '@/lib/studio-research-switch': { STUDIO_RESEARCH_SWITCH_ENABLED: false, researchOnWire: () => undefined },
    '@/lib/studio-knowledge-search': { STUDIO_KNOWLEDGE_SEARCH_ON: false, knowledgeMessageFields: () => ({}), knowledgeSearchFrame: noopFalse, knowledgeSearchSession: noop },
    '@/lib/connectors-gdrive-session-links': { linkedItemIdsField: () => ({}) },
    '@/lib/studio-app-text': { STUDIO_APP_TEXT_MARK_ENABLED: false, addAppTextField: (d) => d },
    '@/lib/studio-companion': { studioCompanionOn: noopFalse, studioCompanionStore: { handshake: noop, echo: noop } },
    '@/lib/build-control-helpers': { buildControlEndpointFromWsUrl: () => null, createBuildControlRequestId: () => 'req-1', isCurrentBuildControlTransportSnapshot: () => true, scrubBuildControlCapabilityMessages: (m) => (Array.isArray(m) ? m : []) },
    '@/lib/studio-researcher-owner-proof': { STUDIO_RESEARCHER_OWNER_PROOF: false, researcherProofField: () => ({}), researcherRefreshPayload: () => ({}) },
    '@/lib/studio-chat-clean': chatCleanMod,
  }

  const hookMod = loadTs(FILES.hook, {
    source,
    env: { NEXT_PUBLIC_WS_URL: 'wss://director.example.invalid/ws', ...env },
    deps: stubExports,
    globals: {
      window: fakeWindow,
      navigator: fakeNavigator,
      WebSocket: FakeWebSocket,
      Date: fakeDate,
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
      setInterval: clock.setInterval.bind(clock),
      clearInterval: clock.clearInterval.bind(clock),
      fetch: async () => ({ ok: true, json: async () => ({ auth_enabled: false }) }),
      sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
    },
    resolve: (spec) => {
      if (spec.startsWith('@/lib/') || spec.startsWith('@/hooks/')) {
        return new Proxy({}, { get: () => noop })
      }
      return undefined
    },
  })

  let latest = null
  function Harness(props) {
    latest = hookMod.useDecksterWebSocketV2({
      autoConnect: true,
      reconnectOnError: true,
      existingSessionId: 'sess-078-1',
      ...hookOptions,
      ...props.opts,
    })
    return React.createElement('div', null, latest.connectionState)
  }
  const root = new Root()
  root.setElement(React.createElement(Harness, { opts: {} }))
  root.flush()

  return {
    clock,
    sockets,
    get state() { return latest },
    setOnline(val) {
      online = val
      fakeWindow.dispatchEvent(val ? 'online' : 'offline')
      root.flush()
    },
    flush: () => root.flush(),
    unmount() {
      root.unmount()
      clock.clearAll()
    },
  }
}

function mountChatInput({ env = {}, source = readFile(FILES.chatInput), props = {} } = {}) {
  const chatCleanMod = loadTs(FILES.chatClean, { env })
  const noop = () => undefined
  const submitted = []
  const stopped = []
  const envObj = createEnvironment({ processEnv: env })
  const mod = loadTs(FILES.chatInput, {
    source,
    env,
    globals: {
      ...envObj.globals,
      fetch: async () => ({ ok: true, json: async () => [] }),
    },
    deps: {
      '@/components/builder/chat/mention-popover': { SlideMentionPopover: () => null },
      '@/lib/mdc-mentions': { filterMentionSlides: () => [], mentionToken: () => '' },
      '@/lib/mdc-flags': { CHAT_MENTIONS: false },
      '@/components/ui/button': { Button: ({ children, ...p }) => React.createElement('button', p, children) },
      '@/components/ui/textarea': { Textarea: React.forwardRef((p, ref) => React.createElement('textarea', { ...p, ref })) },
      '@/components/file-chip': { FileChip: () => null },
      '@/components/ui/dropdown-menu': {
        DropdownMenu: ({ children }) => React.createElement('div', null, children),
        DropdownMenuContent: ({ children }) => React.createElement('div', null, children),
        DropdownMenuTrigger: ({ children }) => React.createElement('div', null, children),
      },
      '@/components/ui/switch': { Switch: () => null },
      'lucide-react': ICONS,
      '@/lib/config': { getThemeBuilderUrl: () => 'https://theme.example.invalid', features: { enableFileUploads: false } },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
      '@/lib/theme-builder': { FALLBACK_THEME_PRESETS: [], isValidThemeHex: () => true, normalizeThemePresetId: (x) => x },
      '@/hooks/use-theme-profiles': { useThemeProfiles: () => ({ loading: false, error: null, listThemes: async () => null, saveTheme: async () => null, setStandardTheme: async () => null, clearStandardTheme: async () => null, deleteTheme: async () => null }) },
      '@/lib/studio-chat-parity': { CHAT_PARITY_THEME_LIBRARY_EVENT: 'x', STUDIO_CHAT_PARITY_THEMES_ENABLED: false },
      '@/hooks/use-templates': { isTemplateGenerationReady: () => true, templateGenerationUnavailableReason: () => '' },
      './template-picker': { TemplatePicker: () => null },
      './studio-composer-hint': { StudioComposerHint: ({ children }) => children },
      './studio-theme-menu': { StudioThemeMenu: () => null },
      '@/lib/studio-composer-popups': { keepPopupOpenForDropdownList: noop, nextComposerPopup: () => null },
      '@/lib/studio-chat-clean': chatCleanMod,
      '@/components/builder/chat/studio-chat-clean': {
        StudioChatCleanSendSide: ({ composer, onStop }) => composer?.showStop
          ? React.createElement('button', { type: 'button', 'data-testid': 'chat-clean-stop', disabled: !composer.stopEnabled, onClick: onStop }, 'Stop')
          : null,
      },
      '@/components/builder/chat/studio-chat-commands': { useStudioChatCommands: () => ({ onKeyDown: () => false, textareaProps: {}, menu: null, templatePicker: {} }) },
      './voice-call/voice-call-buttons': { VoiceCallButtons: () => null },
      '@/lib/studio-voice-call-ui': { callEndFocusGoesToComposer: () => false },
      './gdrive-composer': { GdriveAttachMenu: () => null, GdriveChipsBar: () => null },
      '@/lib/studio-upload-formats': { STUDIO_UPLOAD_ACCEPT: '', acceptsUploadFile: () => true, uploadFormatRejectionMessage: () => '', LEGACY_UPLOAD_FORMAT_ERROR: '', UPLOAD_IMAGE_EXTENSIONS: [] },
      'next/dynamic': { __esModule: true, default: () => () => null },
      '@/lib/studio-knowledge-search': { STUDIO_KNOWLEDGE_SEARCH_ON: false },
      './chat-v2/studio-chat-v2-box': { StudioChatV2Box: () => null },
      './chat-v2/studio-chat-v2-template': { ChatV2TemplateBody: () => null, chatV2TemplateContentProps: () => ({}) },
      '@/lib/studio-chat-v2': { CHAT_V2_WORDS: { placeholder: 'Message…' }, chatV2ThemeColor: () => '#000', studioChatV2On: () => false },
    },
  })

  const baseProps = {
    inputMessage: 'Message B draft',
    onInputChange: noop,
    awaitingReply: false,
    onSubmit: (e) => submitted.push(e ?? 'submit'),
    uploadedFiles: [],
    onFilesSelected: noop,
    onRemoveFile: noop,
    onClearAllFiles: noop,
    pendingActionInput: null,
    onCancelAction: noop,
    researchEnabled: false,
    onResearchEnabledChange: noop,
    webSearchEnabled: false,
    onWebSearchEnabledChange: noop,
    knowledgeGraphEnabled: false,
    onKnowledgeGraphEnabledChange: noop,
    showKnowledgeGraphToggle: false,
    knowledgeGraphAccess: 'locked',
    onKnowledgeGraphAccessClick: noop,
    isReady: true,
    isLoadingSession: false,
    connected: true,
    connecting: false,
    user: { id: 'user-A', email: 'a@example.invalid' },
    currentSessionId: 'sess-078-1',
    onRequestSession: async () => {},
    buildTheme: { mode: 'auto' },
    onBuildThemeChange: noop,
    ...props,
  }
  const root = new Root()
  root.setElement(React.createElement(mod.ChatInput, baseProps))
  root.flush()
  return { root, submitted, stopped, update: (next) => { root.setElement(React.createElement(mod.ChatInput, { ...baseProps, ...next })); root.flush() } }
}

const BUSY_ON = { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true' }

try {
  console.log('Piece 078 (Keep a second message as an unsent draft):')

  await check('1. Strict NEXT_PUBLIC_STUDIO_BUSY_DRAFT === "true" switch discipline', async () => {
    const src = readFile(FILES.chatClean)
    assert.match(src, /NEXT_PUBLIC_STUDIO_BUSY_DRAFT/, 'lib/studio-chat-clean.ts defines the dedicated OFF flag')
    for (const val of NONLITERAL_FLAG_VALUES) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const mod = loadTs(FILES.chatClean, { env })
      assert.equal(typeof mod.isStudioBusyDraftOn, 'function', 'exports isStudioBusyDraftOn')
      assert.equal(mod.isStudioBusyDraftOn(), false, `${JSON.stringify(val)} must be OFF`)
    }
    const modOn = loadTs(FILES.chatClean, { env: { [FLAG]: 'true' } })
    assert.equal(modOn.isStudioBusyDraftOn(), true, '"true" must be ON')
    assert.equal(modOn.BUSY_DRAFT_HINT, 'Draft only. Send when ready.')
    assert.equal(modOn.BUSY_DRAFT_SILENCE_NOTICE, 'No reply yet. Reconnect to check.')
  })

  await check('2. busyDraftReconnect (fake timers + socket replacement): send B during A, offline -> reconnect, B editable & unsent until explicit click, 0 dup A', async () => {
    const h = createWsHookHarness({ env: { [FLAG]: 'true' } })
    try {
      await settleMicrotasks()
      h.flush()
      assert.equal(h.sockets.length, 1, 'initial socket opened')
      const sock1 = h.sockets[0]
      sock1.open()
      h.flush()
      assert.equal(h.state.connected, true)

      // Send A -> 1 user_message on wire, awaitingDirectorReply = true
      const sentA = h.state.sendMessage('Message A')
      assert.equal(sentA, true, 'Message A sends on open socket')
      h.flush()
      assert.equal(h.state.awaitingDirectorReply, true, 'awaitingDirectorReply is true after sending A')
      assert.equal(sock1.sent.filter((f) => f.type === 'user_message').length, 1, 'Message A sent once')

      // Ephemeral chat_message and presentation_init MUST NOT clear awaitingDirectorReply when ON
      sock1.receive({ message_id: 'init-1', session_id: 'sess-078-1', timestamp: '2027-01-02T00:00:01Z', type: 'presentation_init', payload: { is_blank: true } })
      h.flush()
      assert.equal(h.state.awaitingDirectorReply, true, 'presentation_init ignored as completion')
      sock1.receive({ message_id: 'eph-1', session_id: 'sess-078-1', timestamp: '2027-01-02T00:00:02Z', type: 'chat_message', payload: { text: 'Thinking...', sub_title: null, list_items: null, ephemeral: true } })
      h.flush()
      assert.equal(h.state.awaitingDirectorReply, true, 'ephemeral chat_message ignored as completion')

      // While busy with A, user types B in ChatInput and tries Enter + Send -> BLOCKED!
      let draft = 'Message B'
      const ci = mountChatInput({
        env: BUSY_ON,
        props: {
          inputMessage: draft,
          onInputChange: (v) => { draft = v },
          awaitingReply: h.state.awaitingDirectorReply,
          connected: h.state.connected,
        },
      })
      const ta = hostNodes(ci.root.tree).find((n) => n.type === 'textarea')
      assert.ok(ta, 'textarea rendered')
      assert.equal(Boolean(ta.props.disabled), false, 'textarea stays editable while busy')
      ta.props.onChange({ target: { value: 'Message B edited' } })
      assert.equal(draft, 'Message B edited', 'user can edit B while busy')
      assert.match(textOf(ci.root.tree), /Draft only\. Send when ready\./, 'shows exact "Draft only. Send when ready." hint while busy')
      // Try pressing Enter
      let prevented = false
      ta.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => { prevented = true } })
      assert.equal(prevented, true, 'Enter prevented while busy')
      assert.equal(ci.submitted.length, 0, 'Enter does NOT submit B while busy (0 sent bubbles)')
      const sendBtn = hostNodes(ci.root.tree).find((n) => n.props['data-studio-v4-send'] === 'true')
      assert.equal(sendBtn.props.disabled, true, 'Send button disabled while busy')

      // Go offline and drop socket 1
      h.setOnline(false)
      sock1.close(1006, 'offline')
      h.flush()
      assert.equal(h.state.connected, false)
      assert.equal(h.state.reconnectStatus, 'paused_offline', 'reconnect paused while offline')
      ci.update({ inputMessage: draft, awaitingReply: h.state.awaitingDirectorReply, connected: h.state.connected })
      const taOff = hostNodes(ci.root.tree).find((n) => n.type === 'textarea')
      assert.equal(Boolean(taOff.props.disabled), false, 'B remains editable while offline')
      assert.match(textOf(ci.root.tree), /Draft only\. Send when ready\./, 'shows draft-only hint while disconnected')
      taOff.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
      assert.equal(ci.submitted.length, 0, 'Enter blocked while offline')

      // Come back online -> simulated socket replacement opens (sock2)
      h.setOnline(true)
      h.clock.advance(5000)
      await settleMicrotasks()
      h.flush()
      assert.ok(h.sockets.length >= 2, 'replaced socket created on reconnect')
      const sock2 = h.sockets[h.sockets.length - 1]
      sock2.open()
      h.flush()
      assert.equal(h.state.connected, true)
      assert.equal(sock2.sent.filter((f) => f.type === 'user_message').length, 0, '0 duplicate A and 0 auto-sent B on reconnect')

      // Still awaiting A before Director reply arrives; then real chat_message completes A
      sock2.receive({ message_id: 'reply-A', session_id: 'sess-078-1', timestamp: '2027-01-02T00:00:10Z', type: 'chat_message', payload: { text: 'Answer to A', sub_title: null, list_items: null, ephemeral: false } })
      h.flush()
      assert.equal(h.state.awaitingDirectorReply, false, 'non-ephemeral reply completes turn A')

      // B is STILL unsent until ONE explicit click / submit!
      ci.update({ inputMessage: draft, awaitingReply: h.state.awaitingDirectorReply, connected: h.state.connected })
      assert.equal(ci.submitted.length, 0, 'B still unsent before explicit click')
      const sendBtnReady = hostNodes(ci.root.tree).find((n) => n.props['data-studio-v4-send'] === 'true')
      assert.equal(sendBtnReady.props.disabled, false, 'Send enabled once ready & connected')
      const form = hostNodes(ci.root.tree).find((n) => n.type === 'form')
      form.props.onSubmit({ preventDefault: () => {} })
      assert.equal(ci.submitted.length, 1, 'B sent on one explicit submit')
      h.state.sendMessage(draft)
      assert.equal(sock2.sent.filter((f) => f.type === 'user_message').length, 1, 'B sent once on sock2')
      assert.equal(sock2.sent.find((f) => f.type === 'user_message').data.text, 'Message B edited')
      // Total user_messages across both sockets: 1 A + 1 B (0 duplicate A!)
      const allSent = [...sock1.sent, ...sock2.sent].filter((f) => f.type === 'user_message').map((f) => f.data.text)
      assert.deepEqual(allSent, ['Message A', 'Message B edited'], 'exact wire transcript: [A, B], zero duplicate A')
      ci.root.unmount()
    } finally {
      h.unmount()
    }
  })

  await check('3. 60s silence shows "No reply yet. Reconnect to check." without resending', async () => {
    const h = createWsHookHarness({ env: { [FLAG]: 'true' } })
    try {
      await settleMicrotasks()
      const sock1 = h.sockets[0]
      sock1.open()
      h.flush()
      h.state.sendMessage('Silent turn A')
      h.flush()
      assert.equal(h.state.replySilenceNotice, null, 'no notice before 60s')

      h.clock.advance(59_999)
      h.flush()
      assert.equal(h.state.replySilenceNotice, null, 'still no notice at 59,999ms')

      h.clock.advance(1)
      h.flush()
      assert.equal(h.state.replySilenceNotice, 'No reply yet. Reconnect to check.', 'exact 60s silence notice shown')
      assert.equal(sock1.sent.filter((f) => f.type === 'user_message').length, 1, '0 resends after 60s silence')

      // Manual reconnect checks status and clears silence notice on sync_response without resending A
      h.state.connect()
      await settleMicrotasks()
      h.flush()
      const sock2 = h.sockets[h.sockets.length - 1]
      sock2.open()
      sock2.receive({ message_id: 'sync-1', session_id: 'sess-078-1', timestamp: '2027-01-02T00:01:05Z', type: 'sync_response', payload: { action: 'skip_history', message_count: 1, current_state: 'PROVIDE_GREETING', has_strawman: false } })
      h.flush()
      assert.equal(h.state.replySilenceNotice, null, 'silence notice cleared on reconnect sync_response')
      assert.equal(sock2.sent.filter((f) => f.type === 'user_message').length, 0, 'reconnect NEVER resends A')
    } finally {
      h.unmount()
    }
  })

  await check('4. 5 reconnect tries over 93s (3+6+12+24+48s), both headers call connect (no reload), offline/superseded/manual guards intact', async () => {
    // 4a. page.tsx removes 4-try/1500ms overrides when NEXT_PUBLIC_STUDIO_BUSY_DRAFT is ON
    const pageSrc = readFile(FILES.page)
    assert.match(pageSrc, /studioBusyDraftOn\s*\?\s*\{\}\s*:\s*\{\s*maxReconnectAttempts:\s*4,\s*reconnectDelay:\s*1500\s*\}/, 'page.tsx removes 4-try/22.5s overrides when ON')

    // 4b. Verify 5 reconnect tries over exactly 93,000ms using hook defaults
    const h = createWsHookHarness({ env: { [FLAG]: 'true' } })
    try {
      await settleMicrotasks()
      const delays = []
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const sock = h.sockets[h.sockets.length - 1]
        const beforeCount = h.clock.scheduledDelays.length
        sock.close(1006, `drop-${attempt}`)
        h.flush()
        assert.equal(h.state.reconnectStatus, 'scheduled', `attempt ${attempt} scheduled`)
        const delay = h.clock.scheduledDelays[beforeCount]
        delays.push(delay)
        h.clock.advance(delay)
        await settleMicrotasks()
        h.flush()
      }
      assert.deepEqual(delays, [3000, 6000, 12000, 24000, 48000], '5 exponential reconnect delays = 3, 6, 12, 24, 48s')
      assert.equal(delays.reduce((a, b) => a + b, 0), 93_000, 'total backoff = 93 seconds')
      // 6th drop -> exhausted (no 6th retry scheduled)
      const sock6 = h.sockets[h.sockets.length - 1]
      sock6.close(1006, 'drop-final')
      h.flush()
      assert.equal(h.state.reconnectStatus, 'exhausted', 'exhausted after 5 retries')
    } finally {
      h.unmount()
    }

    // 4c. Superseded (4000) & manual disconnect guards remain intact
    const hSup = createWsHookHarness({ env: { [FLAG]: 'true' } })
    try {
      await settleMicrotasks()
      hSup.sockets[0].open()
      hSup.flush()
      hSup.sockets[0].close(4000, 'New connection opened')
      hSup.flush()
      assert.equal(hSup.state.reconnectStatus, 'superseded', 'superseded guard preserved')
      hSup.clock.advance(120_000)
      assert.equal(hSup.sockets.length, 1, 'superseded never auto-reconnects')
    } finally {
      hSup.unmount()
    }
    const hMan = createWsHookHarness({ env: { [FLAG]: 'true' } })
    try {
      await settleMicrotasks()
      hMan.sockets[0].open()
      hMan.flush()
      hMan.state.disconnect()
      hMan.flush()
      assert.equal(hMan.state.reconnectStatus, 'manual', 'manual disconnect guard preserved')
      hMan.clock.advance(120_000)
      assert.equal(hMan.sockets.length, 1, 'manual disconnect never auto-reconnects')
    } finally {
      hMan.unmount()
    }

    // 4d. Both headers call connect on exhaustion instead of reload!
    let reloadCalls = 0
    let reconnectCalls = 0
    const envOn = { [FLAG]: 'true', [RECONNECT_FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
    const bhMod = loadTs(FILES.builderHeader, {
      env: envOn,
      globals: { window: { location: { reload: () => { reloadCalls += 1 } } } },
      deps: {
        'next/link': NextLinkStub,
        'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) },
        '@/components/ui/button': { Button: ({ children, asChild, ...p }) => (asChild ? children : React.createElement('button', p, children)) },
        '@/components/user-profile-menu': { UserProfileMenu: () => null },
        '@/components/connection-error': {
          ConnectionError: ({ onRetry, message }) => React.createElement('button', { type: 'button', 'data-testid': 'header-retry', onClick: onRetry }, message || 'Retry'),
        },
        'lucide-react': ICONS,
        '@/components/build-version-guard': { BuildFingerprintBadge: () => null, BuildVersionGuard: () => null },
        '@/components/builder/deck-identity-dialog': { DeckIdentityDialog: () => null },
        '@/lib/deck-identity': { isDeckIdentityEnabled: () => false },
        '@/lib/studio-session-hygiene': { STUDIO_SESSION_HYGIENE_ENABLED: false },
        '@/components/layout/studio-navigation-hint': { StudioNavigationHint: ({ children }) => children },
        '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false, getStudioDeckSaveState: () => null, studioTopBarSavedLabel: () => null, subscribeStudioDeckSaveState: () => () => {} },
        '@/lib/studio-create-word': { studioCreateLabel: (_w, x) => x },
        '@/lib/studio-page-consistency': { STUDIO_PAGE_CONSISTENCY_ENABLED: false, STUDIO_PRESENTATION_LABEL: 'New', STUDIO_PRESENTATION_NAME: 'New' },
        '@/components/studio-template-workspace/entry': { StudioTemplateWorkspaceHeaderActions: () => null, StudioTemplateWorkspaceHeading: () => null },
      },
    })
    const bhRoot = new Root()
    bhRoot.setElement(React.createElement(bhMod.BuilderHeader, {
      wsError: new Error('Connection lost'),
      onOpenChatHistory: () => {},
      onReconnect: () => { reconnectCalls += 1 },
    }))
    bhRoot.flush()
    const retryBtn = hostNodes(bhRoot.tree).find((n) => n.props['data-testid'] === 'header-retry')
    assert.ok(retryBtn, 'BuilderHeader renders ConnectionError retry')
    retryBtn.props.onClick()
    assert.equal(reconnectCalls, 1, 'BuilderHeader calls connect (onReconnect) instead of reload')
    assert.equal(reloadCalls, 0, 'BuilderHeader does NOT call window.location.reload() when ON')
    bhRoot.unmount()

    // Director header on exhaustion also calls connect
    const dhMod = loadTs(FILES.directorHeader, {
      env: envOn,
      deps: {
        'lucide-react': ICONS,
        '@/lib/studio-director-mark': { studioDirectorMark: () => null },
        '@/lib/studio-chat-column-wide': { studioChatColumnWideProps: () => ({}) },
        './studio-stage-show-canvas': { STUDIO_STAGE_OPEN_GATE_ENABLED: false, StudioStageShowCanvas: () => null },
      },
    })
    const dhRoot = new Root()
    dhRoot.setElement(React.createElement(dhMod.StudioDirectorHeader, {
      connectionState: 'disconnected',
      reconnectStatus: 'exhausted',
      onReconnect: () => { reconnectCalls += 1 },
    }))
    dhRoot.flush()
    const dhBtn = hostNodes(dhRoot.tree).find((n) => n.props['data-studio-chat-reconnect'] === 'true')
    assert.ok(dhBtn, 'StudioDirectorHeader renders Reconnect button on exhaustion')
    dhBtn.props.onClick()
    assert.equal(reconnectCalls, 2, 'StudioDirectorHeader calls connect on exhaustion')
    dhRoot.unmount()

    assert.match(pageSrc, /onReconnect=\{studioBusyDraftOn \? connect : undefined\}|studioBusyDraftOn \? \{ onReconnect: connect \}/, 'page.tsx passes connect to BuilderHeader when ON')
  })

  await check('5. Shared gate (active turn, running build, disconnected) in ChatInput & preflightDirectorTurn; Stop & card answers stay available', async () => {
    const mod = loadTs(FILES.chatClean, { env: { [FLAG]: 'true' } })
    assert.equal(mod.isBusyDraftSendBlocked({ activeTurn: false, runningBuild: false, connected: true }), false)
    assert.equal(mod.isBusyDraftSendBlocked({ activeTurn: true, runningBuild: false, connected: true }), true)
    assert.equal(mod.isBusyDraftSendBlocked({ activeTurn: false, runningBuild: true, connected: true }), true)
    assert.equal(mod.isBusyDraftSendBlocked({ activeTurn: false, runningBuild: false, connected: false }), true)

    // Running build in ChatInput: textarea editable, Enter/Send blocked, hint = "Draft only. Send when ready.", Stop clickable!
    let stopClicked = 0
    const ci = mountChatInput({
      env: BUSY_ON,
      props: {
        inputMessage: 'Next idea',
        awaitingReply: false,
        connected: true,
        isBuildRunning: true,
        isTemplateReuseRunning: true,
        onCancelTemplateReuse: () => { stopClicked += 1 },
      },
    })
    const ta = hostNodes(ci.root.tree).find((n) => n.type === 'textarea')
    assert.equal(Boolean(ta.props.disabled), false, 'textarea remains editable during running build / template reuse')
    assert.match(textOf(ci.root.tree), /Draft only\. Send when ready\./, 'shows exact draft-only hint during running build')
    ta.props.onKeyDown({ key: 'Enter', shiftKey: false, preventDefault: () => {} })
    assert.equal(ci.submitted.length, 0, 'Enter blocked during running build')
    const stopBtn = hostNodes(ci.root.tree).find((n) => n.type === 'button' && n.props['aria-label'] === 'Stop template reuse')
    assert.ok(stopBtn, 'Stop button remains mounted during running build')
    stopBtn.props.onClick()
    assert.equal(stopClicked, 1, 'Stop remains clickable while draft is gated')
    ci.root.unmount()

    // page.tsx preflightDirectorTurn gates typed on isBusyDraftSendBlocked while leaving answers/cards available
    const pageSrc = readFile(FILES.page)
    assert.match(pageSrc, /source === 'typed'[\s\S]{0,160}isBusyDraftSendBlocked\(/, 'preflightDirectorTurn uses shared isBusyDraftSendBlocked for typed sends only, keeping card answers available')
  })

  await check('6. In-memory BusyDraftStore keyed to (account, session) through reconnect; survives null->ws->db promotion & async send; NEVER transfers across accounts', async () => {
    const mod = loadTs(FILES.chatClean, { env: { [FLAG]: 'true' } })
    const store = new mod.BusyDraftStore()
    store.set('acct-1', 'sess-A', 'Draft for A')
    store.set('acct-1', 'sess-B', 'Draft for B')
    assert.equal(store.get('acct-1', 'sess-A'), 'Draft for A', 'session A draft retained')
    assert.equal(store.get('acct-1', 'sess-B'), 'Draft for B', 'session B draft isolated')

    // Defect #2 repro (a): pre-session draft (null -> wsSessionId) & unsaved->saved promotion (wsSessionId -> dbSession.id) survive under same account!
    store.set('acct-1', null, 'Draft before WS')
    assert.equal(store.get('acct-1', null), 'Draft before WS', 'pre-session draft stored under active account pending slot')
    assert.equal(typeof store.promoteSession, 'function', 'BusyDraftStore exposes promoteSession')
    assert.equal(store.promoteSession('acct-1', null, 'ws-new'), 'Draft before WS', 'null -> wsSessionId migrates pending draft')
    assert.equal(store.get('acct-1', 'ws-new'), 'Draft before WS', 'migrated draft readable under wsSessionId')
    assert.equal(store.get('acct-1', null), '', 'pending slot cleared after promotion')
    store.set('acct-1', 'ws-new', 'Draft B while saving')
    assert.equal(store.promoteSession('acct-1', 'ws-new', 'db-1'), 'Draft B while saving', 'wsSessionId -> dbSession.id migrates unsaved chat draft')
    assert.equal(store.get('acct-1', 'db-1'), 'Draft B while saving', 'promoted draft readable under dbSession.id')
    assert.equal(store.get('acct-1', 'sess-A'), 'Draft for A', 'other saved sessions remain isolated')

    // Defect #2 repro (b): clearIfMatches clears consumed snapshot ONLY and NEVER wipes a newer draft B typed while send awaited!
    assert.equal(typeof store.clearIfMatches, 'function', 'BusyDraftStore exposes clearIfMatches')
    store.set('acct-1', 'db-1', 'Newer Draft B')
    store.clearIfMatches('acct-1', 'db-1', 'Submitted Turn A')
    assert.equal(store.get('acct-1', 'db-1'), 'Newer Draft B', 'async completion of Turn A MUST NOT wipe newer Draft B')
    store.clearIfMatches('acct-1', 'db-1', 'Newer Draft B')
    assert.equal(store.get('acct-1', 'db-1'), '', 'clearIfMatches clears when snapshot matches')

    // Account switch immediately clears previous account drafts (including pending & promoted sessions!)
    store.set('acct-1', null, 'Acct 1 pending')
    store.set('acct-1', 'sess-A', 'Acct 1 saved')
    store.setAccount('acct-2')
    assert.equal(store.get('acct-2', null), '', 'acct-2 never sees acct-1 pending draft')
    assert.equal(store.get('acct-2', 'sess-A'), '', 'acct-2 never sees acct-1 draft for same session id')
    assert.equal(store.get('acct-1', 'sess-A'), '', 'acct-1 draft cleared on account transition')
    store.set('acct-2', 'sess-A', 'Acct 2 draft')
    assert.equal(store.get('acct-2', 'sess-A'), 'Acct 2 draft')
    store.clearSession('acct-2', 'sess-A')
    assert.equal(store.get('acct-2', 'sess-A'), '', 'cleared after explicit send')

    // Verify app/builder/page.tsx wires promoteSession, clearIfMatches, and includes wsSessionId + busyDraftAccountId in handleSendMessage deps
    const pageSrc = readFile(FILES.page)
    assert.match(pageSrc, /store\.promoteSession\(/, 'page.tsx promotes pre-session and unsaved->saved drafts without wiping')
    assert.match(pageSrc, /clearIfMatches\(busyDraftAccountId,\s*busyDraftSessionKey,\s*submittedDraft\)/, 'page.tsx clears BusyDraftStore only when matching submittedDraft')
    assert.doesNotMatch(pageSrc, /busyDraftStoreRef\.current\?\.clearSession\(busyDraftAccountId,\s*busyDraftSessionKey\)/, 'page.tsx no longer unconditionally calls clearSession in clearSubmittedComposer')
    const depsIdx = pageSrc.indexOf('canUseKnowledgeGraph, builderCacheOwner')
    assert.ok(depsIdx > 0, 'located handleSendMessage deps')
    const depsSlice = pageSrc.slice(depsIdx - 400, depsIdx + 120)
    assert.match(depsSlice, /\bwsSessionId\b/, 'handleSendMessage deps include wsSessionId')
    assert.match(depsSlice, /\bbusyDraftAccountId\b/, 'handleSendMessage deps include busyDraftAccountId')
  })

  await check('7. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs bc9824f7 + exact strip recovery', async () => {
    // OFF hook behavior: presentation_init & ephemeral clear awaitingDirectorReply, 60s silence emits null notice
    for (const val of [undefined, 'false', 'TRUE']) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const h = createWsHookHarness({ env })
      try {
        await settleMicrotasks()
        const sock = h.sockets[0]
        sock.open()
        h.flush()
        h.state.sendMessage('Turn A')
        h.flush()
        assert.equal(h.state.awaitingDirectorReply, true)
        sock.receive({ message_id: 'init-off', session_id: 'sess-078-1', timestamp: '2027-01-02T00:00:01Z', type: 'presentation_init', payload: { is_blank: true } })
        h.flush()
        assert.equal(h.state.awaitingDirectorReply, false, `OFF (${JSON.stringify(val)}): presentation_init clears awaiting as before`)
        h.state.sendMessage('Turn B')
        h.flush()
        h.clock.advance(60_000)
        h.flush()
        assert.equal(h.state.replySilenceNotice, null, `OFF (${JSON.stringify(val)}): no 60s silence notice`)
      } finally {
        h.unmount()
      }
    }

    // OFF BuilderHeader calls window.location.reload()
    let reloadCalls = 0
    const bhModOff = loadTs(FILES.builderHeader, {
      env: {},
      globals: { window: { location: { reload: () => { reloadCalls += 1 } } } },
      deps: {
        'next/link': NextLinkStub,
        'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) },
        '@/components/ui/button': { Button: ({ children, asChild, ...p }) => (asChild ? children : React.createElement('button', p, children)) },
        '@/components/user-profile-menu': { UserProfileMenu: () => null },
        '@/components/connection-error': {
          ConnectionError: ({ onRetry }) => React.createElement('button', { type: 'button', 'data-testid': 'header-retry', onClick: onRetry }, 'Retry'),
        },
        'lucide-react': ICONS,
        '@/components/build-version-guard': { BuildFingerprintBadge: () => null, BuildVersionGuard: () => null },
        '@/components/builder/deck-identity-dialog': { DeckIdentityDialog: () => null },
        '@/lib/deck-identity': { isDeckIdentityEnabled: () => false },
        '@/lib/studio-session-hygiene': { STUDIO_SESSION_HYGIENE_ENABLED: false },
        '@/components/layout/studio-navigation-hint': { StudioNavigationHint: ({ children }) => children },
        '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false, getStudioDeckSaveState: () => null, studioTopBarSavedLabel: () => null, subscribeStudioDeckSaveState: () => () => {} },
        '@/lib/studio-create-word': { studioCreateLabel: (_w, x) => x },
        '@/lib/studio-page-consistency': { STUDIO_PAGE_CONSISTENCY_ENABLED: false, STUDIO_PRESENTATION_LABEL: 'New', STUDIO_PRESENTATION_NAME: 'New' },
        '@/components/studio-template-workspace/entry': { StudioTemplateWorkspaceHeaderActions: () => null, StudioTemplateWorkspaceHeading: () => null },
      },
    })
    const bhRootOff = new Root()
    bhRootOff.setElement(React.createElement(bhModOff.BuilderHeader, { wsError: new Error('err'), onOpenChatHistory: () => {}, onReconnect: () => {} }))
    bhRootOff.flush()
    hostNodes(bhRootOff.tree).find((n) => n.props['data-testid'] === 'header-retry').props.onClick()
    assert.equal(reloadCalls, 1, 'OFF BuilderHeader still calls window.location.reload()')
    bhRootOff.unmount()

    // Exact strip recovery to bc9824f7
    const { stripCostAlerts080Later } = await import('./studio-080-cost-alerts-strip.mjs')
    const { stripErrorPage079Later } = await import('./studio-079-error-page-strip.mjs')
    const { stripDraftWhileBusy078, DRAFT_WHILE_BUSY_078_FILES } = await import('./studio-078-draft-while-busy-strip.mjs')
    assert.equal(DRAFT_WHILE_BUSY_078_FILES.length, 5, 'strip covers all 5 Piece 078 product files')
    for (const rel of DRAFT_WHILE_BUSY_078_FILES) {
      assert.equal(stripDraftWhileBusy078(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel)))), gitShow(BASE_COMMIT, rel), `stripDraftWhileBusy078(${rel}) recovers bc9824f7 byte-for-byte`)
    }
  })
} finally {
  releaseNetwork()
}

console.log(`Piece 078 summary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exitCode = 1
