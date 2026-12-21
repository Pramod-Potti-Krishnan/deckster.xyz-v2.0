// OWNER-G: Offline proof & mutation suite for Director Chat GFM rendering
// (NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED) and 320px Format Inspector Narrow-Pane UX
// (NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED).
// Plain node: transpile + vm + real react-dom/server + real react-markdown + real remark-gfm.
// Run: node scripts/test-studio-chat-gfm-and-format-ux.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT,
  STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK,
  STUDIO_CHAT_GFM_FORMAT_UX_FLAGS,
  STUDIO_CHAT_GFM_FORMAT_UX_REGISTRY_LINES,
  STUDIO_CHAT_GFM_FORMAT_UX_SCOPE_FILES,
  stripStudioChatGfmFormatUx,
} from './studio-chat-gfm-format-ux-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS, stripLaterChanges, stripLaterEnvBlocks } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

const LIB_FILE = 'lib/studio-chat-gfm.ts'
const MESSAGE_LIST_FILE = 'components/builder/message-list.tsx'
const INSPECTOR_FILE = 'components/builder/studio-format-inspector.tsx'

function compileTsx(src, rel) {
  const res = ts.transpileModule(src, {
    fileName: rel,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    reportDiagnostics: true,
  })
  const errors = (res.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `TS diagnostics in ${rel}: ${errors[0]?.messageText ?? ''}`)
  return res.outputText
}

function loadHelper(env = {}, sourceOverrides = {}) {
  const src = sourceOverrides[LIB_FILE] ?? read(LIB_FILE)
  const mod = { exports: {} }
  vm.runInNewContext(compileTsx(src, LIB_FILE), {
    module: mod,
    exports: mod.exports,
    process: { env },
  })
  return mod.exports
}

function loadMessageList(env = {}, sourceOverrides = {}) {
  const src = sourceOverrides[MESSAGE_LIST_FILE] ?? read(MESSAGE_LIST_FILE)
  const gfmHelper = loadHelper(env, sourceOverrides)
  const leaf = (name) => () => jsxRuntime.jsx('span', { 'data-stub': name })
  const reactMarkdownCalls = []
  function SpyReactMarkdown(props) {
    reactMarkdownCalls.push(props)
    return React.createElement(ReactMarkdown, props)
  }
  const deps = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react-markdown': { __esModule: true, default: SpyReactMarkdown },
    'remark-gfm': { __esModule: true, default: remarkGfm },
    '@/lib/studio-chat-gfm': gfmHelper,
    '@/components/ui/button': { Button: 'button' },
    '@/components/ui/badge': { Badge: 'span' },
    'lucide-react': new Proxy({}, { get: (_t, prop) => () => jsxRuntime.jsx('span', { 'data-icon': String(prop) }) }),
    '@/components/file-chip': { FileChip: leaf('FileChip') },
    '@/lib/debug-log': { debugLog() {} },
    '@/lib/studio-greeting-lifecycle': {
      DIRECTOR_522_INITIAL_GREETING: '',
      inferStudioGreetingPrefixCertificate: () => null,
      coalesceCertifiedStudioGreetingPrefix: (m) => m,
    },
    '@/lib/studio-welcome-trim': {
      latchOpeningGreetings: () => new Set(),
      NO_HIDDEN_GREETINGS: new Set(),
      studioWelcomeTrimOn: () => false,
    },
    '@/lib/director-transcript': { deduplicateDirectorTranscript: (msgs) => msgs },
    '@/lib/studio-director-message-policy': {
      classifyDirectorMessage: () => ({ isUserMessage: false, classificationMethod: 'DIRECTOR', trackUserId: false }),
      getDirectorActionPolicy: () => ({ kind: 'default' }),
    },
    '@/lib/director-chat-history': { directorHistoryTimestamp: () => '' },
    '@/lib/director-ask-identity': {
      askAnswerKey: (m) => m.message_id,
      lockApprovalGatePolicy: () => ({ locked: false }),
    },
    '@/lib/director-history-presentation': {
      coalesceOutlineStateReplays: (m) => m,
      presentTerminalOutlineRevisions: (m) => m,
      STUDIO_OUTLINE_CANVAS_ENABLED: false,
      hideBuiltDeckStructureResends: (m) => m,
      outlineCanvasRelation: () => 'none',
    },
    '@/lib/user-message-attachments': { attachmentsFromPayload: () => [] },
    '@/lib/build-progress-visibility': { shouldShowBuildWorkingPulse: () => false },
    '@/lib/slide-compose-async': { hasLiveTrackedEphemeralMessage: () => false },
    '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {} },
    '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: (url) => ({ status: 'allowed', url }) },
    '@/lib/present-view-only': { viewOnlyIfEnabled: (url) => url },
    '@/lib/build-narration-heuristics': { shouldRerouteEphemeral: () => false },
    '@/lib/mdc-flags': { CHAT_CLARITY: false, CHAT_QUESTIONS: false },
    '@/components/builder/chat/question-card': { QuestionCard: leaf('QuestionCard') },
    '@/components/builder/chat/studio-welcome': {
      StudioWelcome: leaf('StudioWelcome'),
      StudioFirstRunStarters: leaf('StudioFirstRunStarters'),
    },
    '@/components/builder/chat/studio-outline-card': { StudioOutlineCard: leaf('StudioOutlineCard') },
    '@/lib/studio-strawman-chat': { STUDIO_STRAWMAN_CHAT_ENABLED: false },
    '@/components/builder/chat/studio-recovery-card': { StudioRecoveryCard: leaf('StudioRecoveryCard') },
    '@/lib/studio-chat-recovery': { studioChatRecoveryCard: () => null },
    '@/lib/studio-chat-answered-choice': { findAnsweredChoice: () => null, suggestionKey: () => '' },
    '@/components/builder/chat/studio-bulk-edit-card': { StudioBulkEditRow: leaf('StudioBulkEditRow') },
    '@/components/builder/chat/studio-undo-chip': { StudioUndoChip: leaf('StudioUndoChip') },
    '@/lib/studio-bulk-edit-wire': { STUDIO_BULK_EDIT_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false },
    '@/lib/studio-bulk-edit-store': {
      bulkEditAskDecision: () => null,
      chooseBulkEdit: () => {},
      sendStudioUndo: () => {},
      noteStudioChatLines: () => {},
    },
    '@/components/builder/chat/studio-chat-clean': { StudioChatCleanJob: leaf('StudioChatCleanJob') },
    '@/lib/studio-chat-clean-order': {
      STUDIO_CHAT_CLEAN_ORDER_ENABLED: false,
      chatCleanHiddenNoteId: () => null,
      chatCleanLastGateId: () => null,
      chatCleanNotePlan: () => ({ before: new Map(), after: new Map(), tail: [] }),
      chatCleanRowTime: () => 0,
    },
    '@/components/builder/chat/studio-chat-clean-order': {
      StudioChatCleanNotesAt: leaf('StudioChatCleanNotesAt'),
      StudioChatCleanOrderTail: leaf('StudioChatCleanOrderTail'),
    },
    '@/components/builder/chat-v2/studio-chat-v2-thread': { StudioChatV2Thread: leaf('StudioChatV2Thread'), studioChatV2On: () => false }, // CHAT-V2-MID-A: PK-2012-L slice A's import, its switch off here
    './studio-director.css': {},
    './studio-chat-polish.css': {},
    './studio-chat-answered.css': {},
    './studio-chat-composer.css': {},
    './studio-chat-clean.css': {},
  }
  const mod = { exports: {} }
  vm.runInNewContext(compileTsx(src, MESSAGE_LIST_FILE), {
    module: mod,
    exports: mod.exports,
    process: { env },
    console: { log() {}, warn() {}, error() {}, info() {} },
    require: (id) => {
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import ${id} in ${MESSAGE_LIST_FILE}`)
    },
  })
  return { MessageList: mod.exports.MessageList, reactMarkdownCalls }
}

function loadInspector(env = {}, sourceOverrides = {}) {
  const src = sourceOverrides[INSPECTOR_FILE] ?? read(INSPECTOR_FILE)
  const leaf = (name) => ({ children }) => jsxRuntime.jsx('div', { 'data-stub': name, children })
  const deps = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'lucide-react': { X: () => null, Sparkles: () => null, Loader2: () => null },
    '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
    '@/components/ui/panel': { PanelSection: leaf('PanelSection'), ButtonGroup: () => null, Divider: () => null },
    '@/components/element-format-panel/tabs/arrange-tab': { ArrangeTab: leaf('ArrangeTab') },
    '@/components/builder/studio-panels.css': {},
    '@/components/builder/studio-format-failures.css': {},
  }
  const mod = { exports: {} }
  vm.runInNewContext(compileTsx(src, INSPECTOR_FILE), {
    module: mod,
    exports: mod.exports,
    process: { env },
    console: { log() {}, warn() {}, error() {}, info() {} },
    require: (id) => {
      if (id in deps) return deps[id]
      throw new Error(`Unexpected import ${id} in ${INSPECTOR_FILE}`)
    },
  })
  return mod.exports
}

const GFM_SAMPLE = [
  'Grounded answer summary:',
  '',
  '| Metric | Q3 | Q4 |',
  '| --- | ---: | ---: |',
  '| Revenue | $38M | $42M |',
  '| Margin | 61% | 64% |',
  '',
  '1. First verified fact',
  '2. Second verified fact',
  '',
  'Use `slide_index` for direct lookup.',
  '',
  '> Sourced from Q4 Board Packet (Slide 3).',
].join('\n')

function renderChatMarkup(env, sourceOverrides = {}) {
  const { MessageList, reactMarkdownCalls } = loadMessageList(env, sourceOverrides)
  const props = {
    sessionId: 'sess-gfm-1',
    userMessages: [],
    messages: [
      {
        type: 'chat_message',
        message_id: 'msg-gfm-1',
        session_id: 'sess-gfm-1',
        timestamp: '2026-12-11T12:00:00.000Z',
        payload: { text: GFM_SAMPLE },
      },
    ],
    userMessageIdsRef: { current: new Set() },
    userMessageContentMapRef: { current: new Map() },
    hasSeenWelcomeRef: { current: true },
    answeredActionsRef: { current: new Set() },
    messagesEndRef: { current: null },
    onActionClick: () => {},
    onSubmitAnswers: () => {},
  }
  const html = renderToStaticMarkup(React.createElement(MessageList, props))
  return { html, reactMarkdownCalls }
}

const INSPECTOR_TARGET = {
  selectionOwner: {},
  elementId: 'tb-1',
  presentationId: 'pres-1',
  slideIndex: 0,
  sessionId: 'sess-1',
  kind: 'editable-text',
  formatting: { fontFamily: 'Inter', fontSize: '18px', color: '#111111', padding: '12px' },
  box: { padding: '12px', backgroundColor: '#ffffff' },
  supportedCommands: [
    'generateTextBoxContent',
    'setTextBoxFont',
    'setTextBoxFontWeight',
    'setTextBoxFontSize',
    'setTextBoxColor',
    'setTextBoxPadding',
    'setTextBoxBorder',
    'setTextBoxBackground',
  ],
  properties: null,
}

function renderInspectorMarkup(env, sourceOverrides = {}) {
  const { StudioFormatInspector } = loadInspector(env, sourceOverrides)
  return renderToStaticMarkup(
    React.createElement(StudioFormatInspector, {
      isOpen: true,
      target: INSPECTOR_TARGET,
      busy: false,
      onClose: () => {},
      onSendCommand: async () => ({ success: true }),
    })
  )
}

const BASE_MESSAGE_LIST = git('show', `${STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT}:${MESSAGE_LIST_FILE}`)
const BASE_INSPECTOR = git('show', `${STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT}:${INSPECTOR_FILE}`)

async function runBehaviorChecks(sourceOverrides = {}) {
  // 1. Helper exact 'true' semantics
  for (const val of [undefined, '', 'false', '1', 'TRUE', ' true', 'true ']) {
    const env = {}
    if (val !== undefined) {
      env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED = val
      env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED = val
    }
    const h = loadHelper(env, sourceOverrides)
    assert.equal(h.STUDIO_CHAT_GFM_ENABLED, false, `CHAT_GFM must be OFF for ${JSON.stringify(val)}`)
    assert.equal(h.isStudioChatGfmEnabled(env), false)
    assert.equal(h.STUDIO_FORMAT_NARROW_UX_ENABLED, false, `FORMAT_NARROW_UX must be OFF for ${JSON.stringify(val)}`)
    assert.equal(h.isStudioFormatNarrowUxEnabled(env), false)
    assert.equal(h.studioFormatNarrowUxClasses(false).tablist, 'flex shrink-0 gap-1 border-b px-3 py-2')
  }
  {
    const envOn = {
      NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED: 'true',
    }
    const h = loadHelper(envOn, sourceOverrides)
    assert.equal(h.STUDIO_CHAT_GFM_ENABLED, true)
    assert.equal(h.isStudioChatGfmEnabled(envOn), true)
    assert.equal(h.STUDIO_FORMAT_NARROW_UX_ENABLED, true)
    assert.equal(h.isStudioFormatNarrowUxEnabled(envOn), true)
    assert.ok(h.studioFormatNarrowUxClasses(true).tablist.includes('overflow-x-auto'))
    assert.ok(h.studioFormatNarrowUxClasses(true).tabButton.includes('whitespace-nowrap'))
  }

  // 2. Director Chat GFM: Flag OFF is byte-for-byte identical to base
  const baseChatOff = renderChatMarkup({ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }, { [MESSAGE_LIST_FILE]: BASE_MESSAGE_LIST })
  for (const val of [undefined, '', 'false', '1', 'TRUE']) {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
    if (val !== undefined) env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED = val
    const curOff = renderChatMarkup(env, sourceOverrides)
    assert.equal(curOff.reactMarkdownCalls.length, 1)
    assert.equal(curOff.reactMarkdownCalls[0].remarkPlugins, undefined, `OFF (${JSON.stringify(val)}) must not pass remarkPlugins`)
    assert.equal('table' in curOff.reactMarkdownCalls[0].components, false, 'OFF must not add table component')
    assert.equal(curOff.html, baseChatOff.html, `OFF (${JSON.stringify(val)}) markup must match base byte-for-byte`)
    assert.equal(curOff.html.includes('<table'), false, 'OFF must not render GFM table')
  }

  // 3. Director Chat GFM: Flag ON enables remarkGfm + accessible table/thead/th/td/ol/code/blockquote
  {
    const curOn = renderChatMarkup(
      { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED: 'true' },
      sourceOverrides
    )
    assert.equal(curOn.reactMarkdownCalls.length, 1)
    assert.deepEqual(Array.from(curOn.reactMarkdownCalls[0].remarkPlugins || []), [remarkGfm])
    for (const key of ['table', 'thead', 'th', 'td', 'ol', 'code', 'blockquote']) {
      assert.equal(typeof curOn.reactMarkdownCalls[0].components[key], 'function', `ON must provide ${key} component`)
    }
    assert.ok(curOn.html.includes('overflow-x-auto'), 'ON table must be inside overflow-x-auto wrapper')
    assert.ok(curOn.html.includes('<table'), 'ON must render real <table>')
    assert.ok(curOn.html.includes('<thead'), 'ON must render <thead>')
    assert.ok(curOn.html.includes('<th'), 'ON must render <th>')
    assert.ok(curOn.html.includes('<td'), 'ON must render <td>')
    assert.ok(curOn.html.includes('$42M'), 'ON must render table cell values')
    assert.equal(curOn.html.includes('| --- |'), false, 'ON must not render raw GFM table delimiter text')
    assert.ok(curOn.html.includes('<ol class="list-decimal'), 'ON must render styled <ol>')
    assert.ok(curOn.html.includes('<code class="rounded bg-gray-100'), 'ON must render styled inline <code>')
    assert.ok(curOn.html.includes('<blockquote class="border-l-2'), 'ON must render styled <blockquote>')
  }

  // 4. Format Inspector Narrow UX: Flag OFF is byte-for-byte identical to base (both 3-tab and 4-tab)
  for (const boxTab of ['false', 'true']) {
    const baseEnv = { NEXT_PUBLIC_STUDIO_TEXTBOX_PADDING_REACHABLE_ENABLED: boxTab }
    const baseHtml = renderInspectorMarkup(baseEnv, { [INSPECTOR_FILE]: BASE_INSPECTOR })
    for (const val of [undefined, '', 'false', '1', 'TRUE']) {
      const env = { ...baseEnv }
      if (val !== undefined) env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED = val
      const curHtml = renderInspectorMarkup(env, sourceOverrides)
      assert.equal(curHtml, baseHtml, `Inspector OFF (boxTab=${boxTab}, val=${JSON.stringify(val)}) must match base byte-for-byte`)
    }
  }

  // 5. Format Inspector Narrow UX: Flag ON renders 320px responsive 4-tab bar + tightened Typography/Box labels
  {
    const onHtml = renderInspectorMarkup(
      {
        NEXT_PUBLIC_STUDIO_TEXTBOX_PADDING_REACHABLE_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED: 'true',
      },
      sourceOverrides
    )
    assert.ok(onHtml.includes('role="tablist" aria-label="Selected element properties" class="flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-2"'), 'ON tablist must be overflow-x-auto with compact px-2')
    const tabButtonMatches = onHtml.match(/role="tab"[^>]*class="min-w-0 flex-1 shrink-0 whitespace-nowrap rounded-md px-1\.5 py-2 text-xs font-medium"/g) || []
    assert.equal(tabButtonMatches.length, 4, 'All 4 tabs (Content, Appearance, Box, Arrange) must have compact narrow-pane classes')
    assert.ok(onHtml.includes('class="space-y-4 p-3"'), 'ON CompactAppearance container must use compact p-3')
    assert.ok(onHtml.includes('class="flex min-w-0 items-center gap-1.5 text-xs"><span class="w-20 shrink-0 leading-tight">Text color</span>'), 'ON Typography label must be tightened to w-20')
    assert.ok(onHtml.includes('class="space-y-3 p-3"'), 'ON BoxControls container must use compact p-3')
    assert.ok(onHtml.includes('class="flex min-w-0 items-center gap-2 text-xs"><span class="w-20 shrink-0 leading-tight">Padding</span>'), 'ON BoxControls label must be tightened to w-20')
    assert.equal(onHtml.includes('w-24 shrink-0'), false, 'ON must not leave wide w-24 labels in Typography/Box controls')
  }
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

const stripPeers = (rel, text) => {
  const idx = LATER_STRIPS.indexOf(stripStudioChatGfmFormatUx)
  return idx === -1
    ? text
    : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}

await check('1. All behavioral checks (exact-true flags, Chat GFM OFF parity & ON tables/ol/code/blockquote, Format Inspector OFF parity & ON 320px narrow UX)', async () => {
  await runBehaviorChecks()
})

await check('2. Strip restores every modified file byte-for-byte to origin/uat base (stack-tolerant) and is idempotent', () => {
  const base = STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT
  const newFiles = new Set([
    'lib/studio-chat-gfm.ts',
    'scripts/studio-chat-gfm-format-ux-strip.mjs',
    'scripts/test-studio-chat-gfm-and-format-ux.mjs',
  ])
  for (const rel of STUDIO_CHAT_GFM_FORMAT_UX_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    if (newFiles.has(rel)) continue
    const cur = stripPeers(rel, read(rel))
    const orig = stripPeers(rel, git('show', `${base}:${rel}`))
    const stripped = stripStudioChatGfmFormatUx(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch`)
    assert.equal(stripStudioChatGfmFormatUx(rel, stripped), orig, `${rel} strip not idempotent`)
  }
  assert.equal(STUDIO_CHAT_GFM_FORMAT_UX_REGISTRY_LINES.length, 3)
  assert.ok(LATER_STRIPS.includes(stripStudioChatGfmFormatUx))
})

await check('3. stripLaterChanges / stripLaterEnvBlocks parity with base; .env.example flags default OFF', () => {
  const base = STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT
  for (const rel of ['.env.example', MESSAGE_LIST_FILE, INSPECTOR_FILE]) {
    assert.equal(
      stripLaterChanges(rel, read(rel)),
      stripLaterChanges(rel, git('show', `${base}:${rel}`)),
      `stripLaterChanges parity mismatch on ${rel}`
    )
  }
  const envCur = read('.env.example')
  const envBase = git('show', `${base}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', envCur), stripLaterEnvBlocks('.env.example', envBase))
  for (const flag of STUDIO_CHAT_GFM_FORMAT_UX_FLAGS) {
    assert.match(envCur, new RegExp(`^${flag}="false"$`, 'm'))
    assert.ok(STUDIO_CHAT_GFM_FORMAT_UX_ENV_BLOCK.includes(`${flag}="false"`))
  }
})

await check('4. Strict file fence (app/builder/page.tsx, prisma/schema.prisma, package.json, pnpm-lock.yaml untouched) & key-scan clean', () => {
  const base = STUDIO_CHAT_GFM_FORMAT_UX_BASE_COMMIT
  for (const untouched of ['app/builder/page.tsx', 'prisma/schema.prisma', 'package.json', 'pnpm-lock.yaml']) {
    assert.equal(
      stripPeers(untouched, read(untouched)),
      stripPeers(untouched, git('show', `${base}:${untouched}`)),
      `${untouched} MUST NOT be touched`
    )
  }
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  const scanned = [
    read(LIB_FILE),
    read('scripts/studio-chat-gfm-format-ux-strip.mjs'),
    git('diff', base, '--', MESSAGE_LIST_FILE, INSPECTOR_FILE, '.env.example'),
  ].join('\n')
  assert.equal(secretRe.test(scanned), false, 'hardcoded secret detected')
})

const MUTANTS = [
  {
    name: 'M1: lib/studio-chat-gfm.ts STUDIO_CHAT_GFM_ENABLED defaults ON',
    file: LIB_FILE,
    from: "export const STUDIO_CHAT_GFM_ENABLED =\n  process.env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED === 'true'",
    to: "export const STUDIO_CHAT_GFM_ENABLED =\n  process.env.NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED !== 'false'",
  },
  {
    name: 'M2: lib/studio-chat-gfm.ts STUDIO_FORMAT_NARROW_UX_ENABLED defaults ON',
    file: LIB_FILE,
    from: "export const STUDIO_FORMAT_NARROW_UX_ENABLED =\n  process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED === 'true'",
    to: "export const STUDIO_FORMAT_NARROW_UX_ENABLED =\n  process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED !== 'false'",
  },
  {
    name: 'M3: message-list.tsx omits remarkPlugins',
    file: MESSAGE_LIST_FILE,
    from: '{...(STUDIO_CHAT_GFM_ENABLED ? { remarkPlugins: [remarkGfm] } : {})}',
    to: '',
  },
  {
    name: 'M4: message-list.tsx always passes remarkGfm (ignores flag OFF)',
    file: MESSAGE_LIST_FILE,
    from: '{...(STUDIO_CHAT_GFM_ENABLED ? { remarkPlugins: [remarkGfm] } : {})}',
    to: 'remarkPlugins={[remarkGfm]}',
  },
  {
    name: 'M5: message-list.tsx drops overflow-x-auto table wrapper',
    file: MESSAGE_LIST_FILE,
    from: '<div className={STUDIO_CHAT_GFM_CLASSES.tableWrapper}>',
    to: '<div>',
  },
  {
    name: 'M6: message-list.tsx drops ol component',
    file: MESSAGE_LIST_FILE,
    from: 'ol: ({ node, ...props }) => <ol {...props} className={STUDIO_CHAT_GFM_CLASSES.ol} />,',
    to: '',
  },
  {
    name: 'M7: studio-format-inspector.tsx STUDIO_FORMAT_NARROW_UX defaults ON',
    file: INSPECTOR_FILE,
    from: "export const STUDIO_FORMAT_NARROW_UX = process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED === 'true'",
    to: "export const STUDIO_FORMAT_NARROW_UX = process.env.NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED !== 'false'",
  },
  {
    name: 'M8: studio-format-inspector.tsx drops overflow-x-auto on tablist',
    file: INSPECTOR_FILE,
    from: '"flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-2"',
    to: '"flex shrink-0 gap-1 border-b px-2 py-2"',
  },
  {
    name: 'M9: studio-format-inspector.tsx drops whitespace-nowrap on tab buttons',
    file: INSPECTOR_FILE,
    from: '"min-w-0 flex-1 shrink-0 whitespace-nowrap rounded-md px-1.5 py-2 text-xs font-medium"',
    to: '"min-w-0 flex-1 rounded-md px-1.5 py-2 text-xs font-medium"',
  },
  {
    name: 'M10: studio-format-inspector.tsx keeps wide w-24 label in BoxControls when ON',
    file: INSPECTOR_FILE,
    from: '<span className={STUDIO_FORMAT_NARROW_UX ? "w-20 shrink-0 leading-tight" : "w-24 shrink-0"}>{label}</span><input type="text" aria-label={`Box',
    to: '<span className="w-24 shrink-0">{label}</span><input type="text" aria-label={`Box',
  },
]

for (const mutant of MUTANTS) {
  await check(`Mutant caught — ${mutant.name}`, async () => {
    const orig = read(mutant.file)
    assert.ok(orig.includes(mutant.from), `mutant target not found in ${mutant.file}`)
    const mutated = orig.replace(mutant.from, mutant.to)
    assert.notEqual(mutated, orig)
    let caught = false
    try {
      await runBehaviorChecks({ [mutant.file]: mutated })
    } catch {
      caught = true
    }
    assert.equal(caught, true, `Mutant survived: ${mutant.name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
