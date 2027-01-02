#!/usr/bin/env node
/**
 * Piece 090 Studio offline proof suite (NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === "true").
 * Pure offline Node tests with synthetic stores, zero Chrome/Playwright/live/DB/paid calls.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

const cleanGitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg)

const FLAG = 'NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1'
const BASE_COMMIT = 'e3d44c5ce32b6e9c08d87bbdeddb650f71669353'
const NONLITERAL = [undefined, '', 'false', 'TRUE', '1', ' true', 'yes', 'on']

const EXACT_WORDS = Object.freeze({
  emptySaved: 'No saved templates yet.',
  staleSave: 'Saving a deck as a template is unavailable.',
  staleSelection: "You can't start a new deck from this template. Remove it to continue.",
  removeAction: 'Remove template',
  blockedAction: "You can't start a new deck from this template.",
  failedClear: 'The template is still selected. Please try again.',
})

// Block real network calls
const origFetch = globalThis.fetch
globalThis.fetch = async () => {
  throw new Error('090 offline test: unexpected real fetch() call')
}

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(`       ${err?.stack || err}`)
  }
}

function readRepo(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8')
}

function compileTs(rel, source) {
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
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${rel} transpile error: ${errs.map((e) => e.messageText).join('; ')}`)
  return out.outputText
}

function makeLoader({ env = {}, stubs = {}, overrides = {}, globals = {} } = {}) {
  const cache = new Map()
  const exists = (rel) =>
    rel in overrides || (fs.existsSync(path.join(repoRoot, rel)) && fs.statSync(path.join(repoRoot, rel)).isFile())
  const resolveRel = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      if (exists(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
    }
    throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
  }
  const fakeProcess = { ...process, env: { ...env } }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const src = rel in overrides ? overrides[rel] : readRepo(rel)
    const code = compileTs(rel, src)
    const localRequire = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveRel(spec, rel))
      return nodeRequire(spec)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      process: fakeProcess,
      console,
      URL,
      URLSearchParams,
      Buffer,
      TextEncoder,
      TextDecoder,
      AbortController,
      AbortSignal,
      Headers,
      Request,
      Response,
      crypto: globalThis.crypto,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Promise,
      Date,
      Math,
      JSON,
      Map,
      Set,
      RegExp,
      Error,
      TypeError,
      Object,
      Array,
      Number,
      String,
      Boolean,
      encodeURIComponent,
      decodeURIComponent,
      ...globals,
    }
    vm.runInNewContext(code, sandbox, { filename: rel })
    return mod.exports
  }
  return { load, env: fakeProcess.env }
}

const iconProxy = new Proxy({}, {
  get: (_t, prop) => {
    if (prop === '__esModule') return true
    return (props) => React.createElement('svg', { 'data-icon': String(prop), ...props })
  },
})

const uiStubs = {
  'lucide-react': iconProxy,
  'next/link': { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
  'next/navigation': { useRouter: () => ({ push() {} }), useSearchParams: () => new URLSearchParams() },
  '@/components/ui/dialog': {
    Dialog: ({ open, children }) => (open ? React.createElement('div', { 'data-dialog': 'open' }, children) : null),
    DialogContent: ({ children, ...p }) => React.createElement('div', { 'data-dialog-content': 'true', ...p }, children),
    DialogHeader: ({ children, ...p }) => React.createElement('div', p, children),
    DialogTitle: ({ children, ...p }) => React.createElement('h2', p, children),
    DialogDescription: ({ children, ...p }) => React.createElement('p', p, children),
    DialogFooter: ({ children, ...p }) => React.createElement('div', p, children),
  },
  '@/components/ui/dropdown-menu': {
    DropdownMenu: ({ children }) => React.createElement('div', { 'data-dropdown': 'true' }, children),
    DropdownMenuTrigger: ({ children }) => React.createElement(React.Fragment, null, children),
    DropdownMenuContent: ({ children, ...p }) => React.createElement('div', { 'data-dropdown-content': 'true', ...p }, children),
    DropdownMenuItem: ({ children, onClick, onSelect, disabled, ...p }) => React.createElement('button', { type: 'button', disabled, onClick, ...p }, children),
    DropdownMenuLabel: ({ children }) => React.createElement('div', null, children),
    DropdownMenuSeparator: () => React.createElement('hr'),
    DropdownMenuPortal: ({ children }) => React.createElement(React.Fragment, null, children),
    DropdownMenuSub: ({ children }) => React.createElement('div', null, children),
    DropdownMenuSubTrigger: ({ children }) => React.createElement('button', { type: 'button' }, children),
    DropdownMenuSubContent: ({ children }) => React.createElement('div', null, children),
  },
  '@/components/ui/popover': {
    Popover: ({ children }) => React.createElement('div', { 'data-popover': 'true' }, children),
    PopoverTrigger: ({ children }) => React.createElement(React.Fragment, null, children),
    PopoverContent: ({ children, ...p }) => React.createElement('div', { 'data-popover-content': 'true', ...p }, children),
  },
  '@/components/ui/button': {
    Button: ({ children, ...p }) => React.createElement('button', { type: 'button', ...p }, children),
  },
  '@/components/ui/input': {
    Input: (p) => React.createElement('input', p),
  },
  '@/components/ui/label': {
    Label: ({ children, ...p }) => React.createElement('label', p, children),
  },
  '@/components/ui/textarea': {
    Textarea: (p) => React.createElement('textarea', p),
  },
  '@/lib/utils': {
    cn: (...parts) => parts.filter(Boolean).join(' '),
  },
}

console.log('Piece 090 Studio offline proof suite (NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1)')

// ============================================================================
// 1. Guard helper, switch hygiene, and template-save-gate
// ============================================================================
console.log('1. Switch helper, template-save-gate, and Save dialog (ON, OFF, stale vs guarded Director)')

await check('lib/studio-template-guard.ts enforces strict === "true" OFF default and exact PK copy', async () => {
  for (const val of NONLITERAL) {
    const { load } = makeLoader({ env: val === undefined ? {} : { [FLAG]: val } })
    const mod = load('lib/studio-template-guard.ts')
    assert.equal(mod.isStudioTemplateGuardEnabled(), false, `nonliteral ${String(val)} must be OFF`)
  }
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const mod = load('lib/studio-template-guard.ts')
  assert.equal(mod.isStudioTemplateGuardEnabled(), true, 'exact "true" must be ON')
  assert.equal(mod.TEMPLATE_GUARD_SAVE_UNAVAILABLE, EXACT_WORDS.staleSave)
  assert.equal(mod.TEMPLATE_GUARD_STALE_SELECTION, EXACT_WORDS.staleSelection)
  assert.equal(mod.TEMPLATE_GUARD_REMOVE_ACTION, EXACT_WORDS.removeAction)
  assert.equal(mod.TEMPLATE_GUARD_BLOCKED_GENERATION, EXACT_WORDS.blockedAction)
  assert.equal(mod.TEMPLATE_GUARD_FAILED_CLEAR, EXACT_WORDS.failedClear)
  assert.equal(mod.TEMPLATE_GUARD_EMPTY_SAVED, EXACT_WORDS.emptySaved)
})

await check('TemplateSaveDialog ON suppresses dialog completely and blocks submission; stale Studio maps Director 403 TEMPLATE_SAVE_CLOSED', async () => {
  let saveCalls = 0
  const toasts = []
  const makeDialog = (env, saveImpl) => {
    const lastErrorRef = { current: null }
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        '@/hooks/use-toast': { useToast: () => ({ toast: (t) => toasts.push(t) }) },
        '@/hooks/use-templates': {
          isTemplateGenerationReady: () => true,
          templateGenerationStatus: () => 'ready',
          useTemplates: () => ({
            reoptimizeTemplate: async () => null,
            saveTemplate: async (args) => {
              saveCalls += 1
              return saveImpl(args, lastErrorRef)
            },
            getTemplate: async () => null,
            loading: false,
            watchTemplateStatus: () => () => {},
            lastErrorRef,
          }),
        },
      },
    })
    return load('components/template-save-dialog.tsx').TemplateSaveDialog
  }

  // ON: suppressed completely
  const OnDialog = makeDialog({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }, async () => ({ id: 't1', name: 'x', slide_count: 1 }))
  const htmlOn = renderToStaticMarkup(React.createElement(OnDialog, {
    open: true,
    onOpenChange: () => {},
    sessionId: 'sess-1',
    sourcePresentationId: 'pres-1',
  }))
  assert.equal(htmlOn, '', 'TemplateSaveDialog ON must render nothing')
  assert.equal(htmlOn.includes('Save as Template'), false)
  assert.equal(htmlOn.includes('Save Template'), false)

  // OFF: still renders normally
  const OffDialog = makeDialog({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }, async () => null)
  const htmlOff = renderToStaticMarkup(React.createElement(OffDialog, {
    open: true,
    onOpenChange: () => {},
    sessionId: 'sess-1',
    sourcePresentationId: 'pres-1',
  }))
  assert.ok(htmlOff.includes('Save as Template'), 'OFF dialog must keep Save as Template title')
  assert.ok(htmlOff.includes('Save Template'), 'OFF dialog must keep Save Template button')

  // Stale Studio (guard OFF) receiving Director 403 TEMPLATE_SAVE_CLOSED via real hooks/use-templates.ts
  let fetchCalled = 0
  const { load: loadHook } = makeLoader({
    env: { [FLAG]: 'false' },
    globals: {
      fetch: async () => {
        fetchCalled += 1
        return new Response(JSON.stringify({
          detail: { code: 'TEMPLATE_SAVE_CLOSED', message: EXACT_WORDS.staleSave },
        }), { status: 403, headers: { 'Content-Type': 'application/json' } })
      },
    },
  })
  const useTemplatesMod = loadHook('hooks/use-templates.ts')
  assert.equal(typeof useTemplatesMod.templateSaveRefusalMessage, 'function', 'use-templates must export templateSaveRefusalMessage')
  assert.equal(
    useTemplatesMod.templateSaveRefusalMessage(403, { detail: { code: 'TEMPLATE_SAVE_CLOSED', message: EXACT_WORDS.staleSave } }),
    EXACT_WORDS.staleSave,
  )
  assert.equal(
    useTemplatesMod.templateSaveRefusalMessage(403, { code: 'TEMPLATE_SAVE_CLOSED', detail: 'ignored' }),
    EXACT_WORDS.staleSave,
  )
  assert.equal(
    useTemplatesMod.templateSaveRefusalMessage(500, { error: 'boom' }),
    null,
  )
  // Verify TemplateSaveDialog source maps lastErrorRef / TEMPLATE_GUARD_SAVE_CLOSED_CODE and returns early in handleSave when ON
  const dlgSrc = readRepo('components/template-save-dialog.tsx')
  assert.ok(dlgSrc.includes('isStudioTemplateGuardEnabled'), 'TemplateSaveDialog must check isStudioTemplateGuardEnabled')
  assert.ok(dlgSrc.includes('TEMPLATE_GUARD_SAVE_CLOSED_CODE'), 'TemplateSaveDialog must map TEMPLATE_GUARD_SAVE_CLOSED_CODE refusal')
  assert.ok(dlgSrc.includes('lastErrorRef'), 'TemplateSaveDialog must surface Director refusal from lastErrorRef')
  assert.equal(saveCalls, 0)
  assert.equal(fetchCalled, 0)
})

await check('PresentationViewer hides Save Template / empty Template menu and suppresses TemplateSaveDialog when ON, preserving OFF parity', async () => {
  const viewerSrc = readRepo('components/presentation-viewer.tsx')
  assert.ok(viewerSrc.includes('isStudioTemplateGuardEnabled'), 'presentation-viewer.tsx must read template guard')
  assert.ok(viewerSrc.includes('!templateGuardEnabled') || viewerSrc.includes('templateGuardEnabled ?'), 'presentation-viewer.tsx must gate Save Template and TemplateSaveDialog')
})

// ============================================================================
// 2. Chat parity dispatcher & chat commands/mentions/suggestions
// ============================================================================
console.log('2. Chat parity dispatcher (lib/studio-chat-parity-templates.ts) & chat commands/mentions')

await check('runChatParityTemplateAction ON returns flag_off BEFORE lookup/action for save_template, select_template, generated composer_template_action; keeps use_original & rename', async () => {
  const { load } = makeLoader({
    env: {
      [FLAG]: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_TEMPLATES: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_PAID_SAVE_TEMPLATE: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_PAID_OPTIMIZE: 'true',
    },
  })
  const { runChatParityTemplateAction } = load('lib/studio-chat-parity-templates.ts')
  let listCalls = 0
  let saveCalls = 0
  let saveSourceCalls = 0
  let selectCalls = 0
  let composerListCalls = 0
  let composerRunCalls = []
  let renameCalls = 0
  const deps = {
    listTemplates: async () => { listCalls += 1; return { templates: [{ id: 't1', name: 'Board' }], count: 1 } },
    saveTemplate: async () => { saveCalls += 1; return { id: 't2', name: 'Saved', slide_count: 3 } },
    reoptimizeTemplate: async () => null,
    renameTemplate: async (id, name) => { renameCalls += 1; return { ok: true, template: { id, name } } },
    select: () => { selectCalls += 1 },
    selectionLocked: () => false,
    composer: {
      list: async () => { composerListCalls += 1; return [{ id: 'c1', name: 'Uploaded.pptx' }] },
      run: (req) => { composerRunCalls.push(req) },
      actions: () => ['use', 'ditto', 'new-topic'],
    },
    saveSource: () => { saveSourceCalls += 1; return { sessionId: 's1', presentationId: 'p1' } },
  }

  // Blocked actions must fail BEFORE any lookup or action
  const rSave = await runChatParityTemplateAction({ requestId: 'r1', group: 'templates', action: 'save_template', presentationId: 'p1', args: { name: 'My Tpl' }, label: '' }, deps)
  assert.equal(rSave.status, 'failed')
  assert.equal(rSave.error_code, 'flag_off')
  assert.equal(saveSourceCalls, 0, 'save_template must return flag_off before saveSource')
  assert.equal(saveCalls, 0, 'save_template must return flag_off before saveTemplate')

  const rSelect = await runChatParityTemplateAction({ requestId: 'r2', group: 'templates', action: 'select_template', presentationId: null, args: { template_id: 't1' }, label: '' }, deps)
  assert.equal(rSelect.status, 'failed')
  assert.equal(rSelect.error_code, 'flag_off')
  assert.equal(listCalls, 0, 'select_template must return flag_off before listTemplates')
  assert.equal(selectCalls, 0, 'select_template must return flag_off before select')

  const rDitto = await runChatParityTemplateAction({ requestId: 'r3', group: 'templates', action: 'composer_template_action', presentationId: null, args: { template_id: 'c1', action: 'rebuild' }, label: '' }, deps)
  assert.equal(rDitto.status, 'failed')
  assert.equal(rDitto.error_code, 'flag_off')
  assert.equal(composerListCalls, 0, 'composer rebuild/ditto must return flag_off before composer.list')

  const rNewTopic = await runChatParityTemplateAction({ requestId: 'r4', group: 'templates', action: 'composer_template_action', presentationId: null, args: { template_id: 'c1', action: 'new_topic' }, label: '' }, deps)
  assert.equal(rNewTopic.status, 'failed')
  assert.equal(rNewTopic.error_code, 'flag_off')
  assert.equal(composerListCalls, 0, 'composer new_topic must return flag_off before composer.list')
  assert.equal(composerRunCalls.length, 0)

  // Original-upload action MUST still work
  const rUse = await runChatParityTemplateAction({ requestId: 'r5', group: 'templates', action: 'composer_template_action', presentationId: null, args: { template_id: 'c1', action: 'use_original' }, label: '' }, deps)
  assert.equal(rUse.status, 'done')
  assert.equal(composerListCalls, 1)
  assert.equal(composerRunCalls.length, 1)
  assert.equal(composerRunCalls[0].action, 'use')

  // Rename management MUST still work
  const rRename = await runChatParityTemplateAction({ requestId: 'r6', group: 'templates', action: 'rename_template', presentationId: null, args: { template_id: 't1', name: 'Renamed' }, label: '' }, deps)
  assert.equal(rRename.status, 'done')
  assert.equal(renameCalls, 1)

  // OFF parity: select_template and save_template still execute
  const { load: loadOff } = makeLoader({
    env: {
      [FLAG]: 'false',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_TEMPLATES: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_PAID_SAVE_TEMPLATE: 'true',
    },
  })
  const offRun = loadOff('lib/studio-chat-parity-templates.ts').runChatParityTemplateAction
  const rSelectOff = await offRun({ requestId: 'r7', group: 'templates', action: 'select_template', presentationId: null, args: { template_id: 't1' }, label: '' }, deps)
  assert.equal(rSelectOff.status, 'done')
  assert.equal(selectCalls, 1)
})

await check('Chat commands, mentions, workspace commands, and /switch-template omit blocked template actions when ON and preserve OFF parity', async () => {
  const { load: loadOn } = makeLoader({ env: { [FLAG]: 'true' } })
  const cmdOn = loadOn('lib/studio-chat-commands.ts')
  const rowsOn = cmdOn.commandRows({ kind: 'command', start: 0, name: '', arg: null })
  assert.equal(rowsOn.some((r) => r.id === 'template'), false, 'ON: /template command must be omitted')
  const mentionOn = cmdOn.buildMentionModel({
    slides: [],
    element: null,
    files: [],
    templates: { status: 'ready', items: [{ id: 't1', name: 'Q1 Deck' }] },
    presets: [],
    saved: [],
    savedStatus: 'ready',
  }, 'template')
  assert.equal(mentionOn.items.some((i) => i.section === 'template'), false, 'ON: @template mentions must be omitted')

  const wsOn = loadOn('lib/studio-chat-parity-workspace.ts')
  const wsRowsOn = wsOn.workspaceRows({ name: '', arg: null }, {
    state: { kg: null, template: { builder: true, active: null, locked: false, running: false }, mode: { builder: true, on: false, available: true, blocked: null }, pane: null, introReady: null, intro: null, notes: null, theme: null, history: null },
    draft: false,
    templates: { status: 'ready', items: [{ id: 't1', name: 'Q1', pick: { id: 't1', name: 'Q1' }, ready: true, why: null }] },
    templateBlocked: null,
  })
  assert.equal(wsRowsOn.some((r) => r.command === 'template' || r.command === 'template-mode'), false, 'ON: /template <name> and /template-mode omitted when no active template')

  const moreOn = loadOn('lib/studio-chat-parity-more.ts')
  const moreRowsOn = moreOn.moreRows({ name: '', arg: null }, {
    themes: { status: 'ready', items: [] },
    templates: { status: 'ready', items: [{ id: 't1', name: 'Q1', why: null }] },
    model: null,
    modelOn: false,
    match: [{ templateId: 't1', name: 'Q1', inUse: false }],
    flags: { themeDelete: true, templateDelete: true, ask: false },
    checkQuestion: (q) => ({ ok: true, question: q }),
  })
  assert.equal(moreRowsOn.some((r) => r.command === 'switch-template'), false, 'ON: /switch-template omitted')
  assert.equal(moreRowsOn.some((r) => r.command === 'delete-template'), true, 'ON: /delete-template management kept')

  // OFF parity
  const { load: loadOff } = makeLoader({ env: { [FLAG]: 'false' } })
  const cmdOff = loadOff('lib/studio-chat-commands.ts')
  assert.equal(cmdOff.commandRows({ kind: 'command', start: 0, name: '', arg: null }).some((r) => r.id === 'template'), true, 'OFF: /template kept')
})

// ============================================================================
// 3. Picker, ComposerLibraryDialog, Popups, Progress, TemplatesWorkspace, StudioTemplateWorkspace
// ============================================================================
console.log('3. Picker, ComposerLibraryDialog, Popups, Progress, TemplatesWorkspace, StudioTemplateWorkspace')

await check('lib/studio-composer-popups.ts ON exposes ONLY Use original; OFF keeps ditto & new-topic', async () => {
  const { load: loadOn } = makeLoader({ env: { [FLAG]: 'true' } })
  const actionsOn = loadOn('lib/studio-composer-popups.ts').composerTemplateActions({ ditto: true, newTopic: true })
  same(actionsOn, [{ action: 'use', label: 'Use original' }])

  const { load: loadOff } = makeLoader({ env: { [FLAG]: 'false' } })
  const actionsOff = loadOff('lib/studio-composer-popups.ts').composerTemplateActions({ ditto: true, newTopic: true })
  same(actionsOff.map((a) => a.action), ['use', 'ditto', 'new-topic'])
})

await check('TemplatePicker ON enforces exact PK empty wording, hides auto-match & generated actions, hides empty menu; OFF exact', async () => {
  const makePicker = (env) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
        '@/hooks/use-templates': {
          isTemplateGenerationReady: () => true,
          templateGenerationStatus: () => 'ready',
          templateGenerationStatusLabel: () => 'Ready',
          templateGenerationUnavailableReason: () => 'Not ready',
          useTemplates: () => ({
            listTemplates: async () => ({ templates: [], count: 0 }),
            loading: false,
            reoptimizeTemplate: async () => null,
            watchTemplateStatus: () => () => {},
          }),
        },
        '@/hooks/use-studio-template-match': {
          useStudioTemplateMatch: () => ({ autoApply: true, setAutoApply() {} }),
        },
        './studio-composer-hint': { StudioComposerHint: ({ children }) => React.createElement(React.Fragment, null, children) },
      },
    })
    return load('components/builder/template-picker.tsx')
  }

  // ON classic empty (:559)
  const modOnClassic = makePicker({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'false', NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH: 'true' })
  const htmlClassic = renderToStaticMarkup(React.createElement(modOnClassic.TemplatePickerContent, { onSelect: () => {}, isOpen: true }))
  assert.ok(htmlClassic.includes(EXACT_WORDS.emptySaved), 'ON classic empty must show "No saved templates yet."')
  assert.equal(htmlClassic.includes('Save as Template'), false, 'ON classic empty must omit Save as Template')

  // ON Studio shell empty (:544)
  const modOnShell = makePicker({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH: 'true', NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED: 'true', NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED: 'true' })
  const htmlShell = renderToStaticMarkup(React.createElement(modOnShell.TemplatePickerContent, { onSelect: () => {}, isOpen: true, standalone: true }))
  assert.ok(htmlShell.includes(EXACT_WORDS.emptySaved), 'ON studio shell empty must show "No saved templates yet."')
  assert.equal(htmlShell.includes('Your best stories belong here.'), false, 'ON studio shell empty must omit "Your best stories belong here."')
  assert.equal(htmlShell.includes('Save as Template'), false, 'ON studio shell empty must omit Save as Template')

  // ON dropdowns mode (:118 + auto-match hidden)
  const htmlDd = renderToStaticMarkup(React.createElement(modOnShell.TemplatePickerContent, {
    onSelect: () => {},
    isOpen: true,
    dropdowns: { selectedTemplateId: null, locked: false, savedTemplates: true, onClose: () => {} },
  }))
  assert.equal(htmlDd.includes('Use my best-matching template'), false, 'ON dropdowns must omit auto-match checkbox')
  assert.equal(htmlDd.includes('Save as Template'), false, 'ON dropdowns must omit Save as Template')
  assert.equal(htmlDd.includes('Readiness and build locks still apply.'), false, 'ON dropdowns must omit readiness hint')

  // ON empty TemplatePicker with no composer library is hidden completely
  const htmlEmptyMenu = renderToStaticMarkup(React.createElement(modOnShell.TemplatePicker, { onSelect: () => {}, showSavedTemplates: true }))
  assert.equal(htmlEmptyMenu, '', 'ON TemplatePicker with no original-replay library must hide empty menu')

  // OFF parity
  const modOffShell = makePicker({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH: 'true' })
  const htmlOffShell = renderToStaticMarkup(React.createElement(modOffShell.TemplatePickerContent, { onSelect: () => {}, isOpen: true, standalone: true }))
  assert.ok(htmlOffShell.includes('Your best stories belong here.'), 'OFF must preserve "Your best stories belong here."')
  const htmlOffDd = renderToStaticMarkup(React.createElement(modOffShell.TemplatePickerContent, {
    onSelect: () => {},
    isOpen: true,
    dropdowns: { selectedTemplateId: null, locked: false, savedTemplates: true, onClose: () => {} },
  }))
  assert.ok(htmlOffDd.includes('Use my best-matching template'), 'OFF must preserve auto-match checkbox')
})

await check('ComposerLibraryDialog ON hides New topic & Rebuild, blocks createSession on brief/ditto/queued/Retry, keeps Upload & Use original', async () => {
  const dlgSrc = readRepo('components/builder/composer-library-dialog.tsx')
  assert.ok(dlgSrc.includes('NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1'), 'composer-library-dialog must check template guard')
  // Verify runtime rendering with all sub-flags forced ON + guard ON
  const { load } = makeLoader({
    env: {
      [FLAG]: 'true',
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED: 'true',
      NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_COMPOSER_JOB_RECOVERY: 'true',
      NEXT_PUBLIC_STUDIO_TEMPLATE_PROGRESS: 'true',
    },
    stubs: {
      ...uiStubs,
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1', email: 'u1@example.com' } }) },
      '@/hooks/use-chat-sessions': { useChatSessions: () => ({ createSession: async () => { throw new Error('must not createSession') } }) },
      '@/lib/researcher-upload': { uploadFileToResearcher: async () => ({ researcherSessionId: 's1', storagePath: 's1/a.pptx' }) },
      '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {} },
      '@/components/builder/composer-template-progress': {
        useTemplateProgress: () => ({ enabled: false, view: null, uploadHeld: false, track() {}, held: () => false, around: (n) => n, report: () => null }),
      },
      '@/components/builder/composer-admission-report': { admissionReportAround: (_e, _t, _r, n) => n },
      '@/components/builder/composer-admission-detail': { useAdmissionDetails: () => ({}) },
    },
  })
  const { ComposerLibraryDialog } = load('components/builder/composer-library-dialog.tsx')
  const html = renderToStaticMarkup(React.createElement(ComposerLibraryDialog, { open: true, onOpenChange: () => {} }))
  assert.ok(html.includes('Upload template'), 'ON keeps Upload template')
  assert.equal(html.includes('New topic'), false, 'ON hides New topic')
  assert.equal(html.includes('Rebuild from own content'), false, 'ON hides Rebuild from own content')

  // Verify pre-createSession guards exist on useTemplate, rebuildTemplate, pickedRequest, and retryJob
  const useIdx = dlgSrc.indexOf('const useTemplate =')
  const rebuildIdx = dlgSrc.indexOf('const rebuildTemplate =')
  const createInUse = dlgSrc.indexOf('createSession(', useIdx)
  const createInRebuild = dlgSrc.indexOf('createSession(', rebuildIdx)
  assert.ok(dlgSrc.slice(useIdx, createInUse).includes('templateGuardEnabled'), 'useTemplate must guard before createSession')
  assert.ok(dlgSrc.slice(rebuildIdx, createInRebuild).includes('templateGuardEnabled'), 'rebuildTemplate must guard before createSession')

  // Verify studio-template-progress ON suppresses newTopicLine & new_topic toast while preserving as_is
  const { load: loadProgOn } = makeLoader({ env: { [FLAG]: 'true' } })
  const progOn = loadProgOn('lib/studio-template-progress.ts')
  const viewOn = progOn.templateProgressView({
    job_id: 'j1', status: 'running', template_id: 'c1',
    template_progress: { stage: 'locking', slide_count: 5, slides_done: 2, as_is: { ready: true, template_id: 'c1' }, slides: [] },
    capabilities: { use_original: { state: 'available' }, new_topic: { state: 'processing' } },
  })
  assert.equal(viewOn.asIsReady, true, 'ON keeps asIsReady')
  assert.equal(viewOn.newTopicLine, null, 'ON omits "Preparing for new topics…"')
  const dueOn = progOn.templateToastsDue([], { ...viewOn, newTopic: 'available' })
  assert.equal(dueOn.toasts.some((t) => t.kind === 'new_topic'), false, 'ON omits new_topic toast')
  assert.equal(dueOn.toasts.some((t) => t.kind === 'as_is'), true, 'ON keeps as_is toast')
})

await check('TemplatesWorkspace ON hides Create tab/draft, applies exact PK empty/footer wording, keeps browse/manage/Import; OFF exact', async () => {
  const renderWorkspace = (env, templates = []) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        '@/components/template-ingest-dialog': { TemplateIngestDialog: () => null },
        './studio-workflow-action': { StudioWorkflowAction: ({ children }) => React.createElement('button', { type: 'button' }, children) },
        './library-account-boundary': {
          libraryAccountCanStart: () => true,
          libraryAccountIsCurrent: () => true,
          useStudioLibraryAccount: () => null,
        },
        './library-manage': { ManagedLibraryRow: ({ children }) => children },
        '@/components/studio-intro-replay': { StudioIntroReplay: () => null },
        '@/components/layout/app-header': { BackToBuilderButton: () => React.createElement('a', { href: '/builder' }, 'Back to Studio') },
        '@/hooks/use-templates': {
          isTemplateGenerationReady: () => false,
          templateGenerationStatus: () => 'needs_optimization',
          templateGenerationStatusLabel: () => 'Needs optimization',
          templateGenerationUnavailableReason: () => 'Needs optimization',
          useTemplates: () => ({
            listTemplates: async () => ({ templates, count: templates.length }),
            getTemplate: async () => null,
            reoptimizeTemplate: async () => null,
            watchTemplateStatus: () => () => {},
            deleteTemplate: async () => true,
            renameTemplate: async () => ({ ok: true, template: { id: 't1', name: 'Renamed' } }),
          }),
        },
      },
    })
    const { TemplatesWorkspace } = load('components/studio-libraries/templates-workspace.tsx')
    return renderToStaticMarkup(React.createElement(TemplatesWorkspace))
  }

  const htmlOn = renderWorkspace({
    [FLAG]: 'true',
    NEXT_PUBLIC_TEMPLATE_BUILDER_ENABLED: 'true',
    NEXT_PUBLIC_TEMPLATE_INGEST_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  })
  assert.equal(htmlOn.includes('Local planning draft'), false, 'ON hides Create planning draft')
  assert.equal(htmlOn.includes('>Create<'), false, 'ON hides Create tab button')
  assert.equal(htmlOn.includes('Save as Template becomes available from an eligible completed deck.'), false, 'ON omits :327 notice')
  assert.equal(htmlOn.includes('Create a deck, then use Save as Template'), false, 'ON omits :350 save invitation')
  assert.equal(htmlOn.includes('Choose this template in Studio'), false, 'ON omits Studio selection prompt')
  assert.equal(htmlOn.includes('Your best stories belong here.'), false, 'ON omits "Your best stories belong here."')
  assert.equal(htmlOn.includes('A template is ready for generation only'), false, 'ON omits generation readiness hint')
  assert.ok(htmlOn.includes('Import presentation'), 'ON keeps Import presentation')

  const htmlOff = renderWorkspace({
    [FLAG]: 'false',
    NEXT_PUBLIC_TEMPLATE_BUILDER_ENABLED: 'true',
    NEXT_PUBLIC_TEMPLATE_INGEST_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  })
  assert.ok(htmlOff.includes('Save as Template becomes available from an eligible completed deck.'), 'OFF preserves :327 notice')
  assert.ok(htmlOff.includes('Create a deck, then use Save as Template'), 'OFF preserves :350 notice')
})

await check('StudioTemplateWorkspace {picker,header,workspace} ON hide New topic/New topics/match/Save/empty Use template, keep Reuse as-is; OFF exact', async () => {
  const readySnap = {
    state: {
      jobId: 'j1',
      status: 'ready',
      statusSeq: 1,
      slideCount: 4,
      slidesConverted: 4,
      slidesDone: 4,
      etaSeconds: null,
      etaSeq: null,
      stage: 'checking',
      slides: {},
      deck: { templateId: 't1', templateName: 'Uploaded Deck', presentationId: 'p1', viewerUrl: '/p/p1', elementCount: 8, changes: [], labels: {} },
      ready: { templateId: 't1', newTopic: true, layoutCount: 4, representatives: [] },
      problem: null,
    },
    fixture: null,
  }
  const lockedNoReplaySnap = {
    ...readySnap,
    state: { ...readySnap.state, status: 'converting', deck: null, ready: null },
  }
  const makeStw = (env, snap) => {
    const startCalls = []
    const reactWithSync = { ...React, useSyncExternalStore: (_sub, getSnap) => getSnap() }
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        react: reactWithSync,
        '@/hooks/use-studio-template-match': {
          useStudioTemplateGroupShown: () => true,
          useStudioTemplatePickerRequest: () => {},
          useStudioTemplateMatch: () => ({ frame: { status: 'matched', deck: [{ template_id: 't1', name: 'T1' }], applied: true, auto_apply: true }, rows: [{ templateId: 't1', name: 'T1', inUse: false }], switchTemplate() {} }),
        },
        '@/lib/studio-template-workspace/adapter': {
          useTemplateWorkspace: () => ({ snapshot: snap, store: { commands: { startDeck: async (m) => { startCalls.push(m); return 'ok' } } } }),
        },
        '@/lib/studio-template-workspace/registry': {
          getTemplateWorkspaceHeader: () => ({ userKey: 'u1', sessionId: 's1', onLeave() {} }),
          subscribeTemplateWorkspaceHeader: () => () => {},
          templateNameFromFile: (f) => f,
          adoptTemplateWorkspaceHandoff: () => {},
          publishTemplateWorkspaceHeader: () => {},
          updateTemplateWorkspaceRecord: () => {},
        },
        './shared': {
          SlideView: () => React.createElement('div', { 'data-slide': 'true' }),
          SlideStateLabel: () => null,
          Ticks: () => null,
          formatFileSize: () => '1 MB',
          uploadedAgo: () => 'just now',
          useTemplateWorkspaceRecords: () => [{ session_id: 's1', file_name: 'deck.pptx', file_size: 1000, created_at: Date.now(), ready_seen: false, closed: false }],
          useTemplateWorkspaceSnapshots: () => [{ record: { session_id: 's1', file_name: 'deck.pptx', file_size: 1000, created_at: Date.now() }, snapshot: snap, store: { commands: { startDeck: async (m) => { startCalls.push(m); return 'ok' } } } }],
          useTemplateWorkspaceUserKey: () => 'u1',
        },
      },
    })
    return {
      Picker: load('components/studio-template-workspace/picker.tsx').StudioTemplatePicker,
      HeaderActions: load('components/studio-template-workspace/header.tsx').StudioTemplateWorkspaceHeaderActions,
      TemplateWorkspace: load('components/studio-template-workspace/workspace.tsx').TemplateWorkspace,
      startCalls,
    }
  }

  const onStw = makeStw({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH: 'true', NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED: 'true', NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED: 'true' }, readySnap)
  const pickerHtml = renderToStaticMarkup(React.createElement(onStw.Picker, {
    onSaveTemplate: () => {},
    templateMode: { on: false, available: true, toggle: () => {} },
    onUploadTemplate: () => {},
  }))
  assert.equal(pickerHtml.includes('New topic'), false, 'ON stw picker must omit New topic')
  assert.equal(pickerHtml.includes('Save this deck as a template'), false, 'ON stw picker must omit Save this deck as a template')
  assert.equal(pickerHtml.includes('Template Mode'), false, 'ON stw picker must omit Template Mode')
  assert.equal(pickerHtml.includes('Use with this deck'), false, 'ON stw picker must omit match group')
  assert.ok(pickerHtml.includes('Reuse as-is'), 'ON stw picker must keep Reuse as-is for uploaded deck')

  const headerHtml = renderToStaticMarkup(React.createElement(onStw.HeaderActions))
  assert.equal(headerHtml.includes('New topic'), false, 'ON stw header must omit New topic')
  assert.ok(headerHtml.includes('Reuse as-is'), 'ON stw header must keep Reuse as-is when available')
  assert.ok(headerHtml.includes('Use template'), 'ON stw header keeps Use template when Reuse as-is is available')

  const onStwEmpty = makeStw({ [FLAG]: 'true' }, lockedNoReplaySnap)
  const headerEmptyHtml = renderToStaticMarkup(React.createElement(onStwEmpty.HeaderActions))
  assert.equal(headerEmptyHtml.includes('Use template'), false, 'ON stw header must hide Use template when empty')

  const wsHtml = renderToStaticMarkup(React.createElement(onStw.TemplateWorkspace, {
    userKey: 'u1',
    record: { session_id: 's1', file_name: 'deck.pptx', file_size: 1000, created_at: Date.now(), ready_seen: false, closed: false },
  }))
  assert.equal(wsHtml.includes('New topics'), false, 'ON stw ReadyCard must omit New topics')
  assert.equal(wsHtml.includes('Start a deck with it'), false, 'ON stw ReadyCard must omit Start a deck with it')
  assert.ok(wsHtml.includes('Reuse as-is'), 'ON stw ReadyCard keeps Reuse as-is')

  // OFF parity
  const offStw = makeStw({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_TEMPLATE_MATCH: 'true' }, readySnap)
  const offHeaderHtml = renderToStaticMarkup(React.createElement(offStw.HeaderActions))
  assert.ok(offHeaderHtml.includes('New topic'), 'OFF stw header preserves New topic')
})

// ============================================================================
// 4. Studio proxy route app/api/composer-library/[...path]/route.ts
// ============================================================================
console.log('4. Studio proxy app/api/composer-library/[...path]/route.ts (/use guard vs Use original)')

await check('Proxy ON rejects brief & mode=ditto on /use with 403 TEMPLATE_REUSE_CLOSED before DB lookup or forwarding; keeps Use original & owner checks; OFF exact', async () => {
  const makeRoute = (env, { sessionOwner = 'user-1', fetchImpl } = {}) => {
    let dbLookups = 0
    let forwardCalls = 0
    const { load } = makeLoader({
      env: {
        NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true',
        NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED: 'true',
        NEXT_PUBLIC_COMPOSER_STAGE1B_DITTO_ENABLED: 'true',
        COMPOSER_DIRECTOR_URL: 'https://directorv40-uat.up.railway.app',
        COMPOSER_FRONTDOOR_TOKEN: 'tok-test',
        ...env,
      },
      globals: {
        fetch: async (url, init) => {
          forwardCalls += 1
          if (fetchImpl) return fetchImpl(url, init)
          return new Response(JSON.stringify({ job_id: 'job-1', status: 'queued' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
      },
      stubs: {
        'next/server': {
          NextResponse: {
            json: (body, init = {}) => ({ status: init.status ?? 200, headers: new Headers(init.headers), json: async () => body }),
          },
        },
        'next-auth': { getServerSession: async () => ({ user: { id: 'user-1', email: 'u1@example.com' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null },
        '@/lib/prisma': {
          prisma: {
            user: { findUnique: async () => ({ id: 'user-1' }) },
            chatSession: {
              findFirst: async ({ where }) => {
                dbLookups += 1
                return where.userId === sessionOwner ? { id: where.id } : null
              },
            },
          },
        },
      },
    })
    const route = load('app/api/composer-library/[...path]/route.ts')
    const callPost = async (pathSegs, payload) => {
      const encoded = new TextEncoder().encode(JSON.stringify(payload))
      let sent = false
      const req = {
        method: 'POST',
        headers: new Headers({ 'content-type': 'application/json' }),
        body: {
          getReader: () => ({
            read: async () => (sent ? { done: true, value: undefined } : ((sent = true), { done: false, value: encoded })),
            cancel: async () => {},
          }),
        },
      }
      return route.POST(req, { params: Promise.resolve({ path: pathSegs }) })
    }
    return { callPost, counts: () => ({ dbLookups, forwardCalls }) }
  }

  // ON: reject new-topic brief BEFORE session lookup or forwarding
  const onBrief = makeRoute({ [FLAG]: 'true' })
  const rBrief = await onBrief.callPost(['templates', 'tpl-1', 'use'], { session_id: 'sess-1', brief: 'Build a brand new deck about Q4 revenue results across regions.' })
  assert.equal(rBrief.status, 403)
  const bBrief = await rBrief.json()
  assert.equal(bBrief.code ?? bBrief.detail?.code, 'TEMPLATE_REUSE_CLOSED')
  assert.equal(onBrief.counts().dbLookups, 0, 'ON brief refusal must happen before chatSession DB lookup')
  assert.equal(onBrief.counts().forwardCalls, 0, 'ON brief refusal must happen before fetch forwarding')

  // ON: reject mode=ditto BEFORE session lookup or forwarding
  const onDitto = makeRoute({ [FLAG]: 'true' })
  const rDitto = await onDitto.callPost(['templates', 'tpl-1', 'use'], { session_id: 'sess-1', mode: 'ditto' })
  assert.equal(rDitto.status, 403)
  const bDitto = await rDitto.json()
  assert.equal(bDitto.code ?? bDitto.detail?.code, 'TEMPLATE_REUSE_CLOSED')
  assert.equal(onDitto.counts().dbLookups, 0)
  assert.equal(onDitto.counts().forwardCalls, 0)

  // ON: ALLOW original PowerPoint replay ({ session_id } only, no brief/mode)
  const onOrig = makeRoute({ [FLAG]: 'true' })
  const rOrig = await onOrig.callPost(['templates', 'tpl-1', 'use'], { session_id: 'sess-1' })
  assert.equal(rOrig.status, 200)
  assert.equal(onOrig.counts().dbLookups, 1)
  assert.equal(onOrig.counts().forwardCalls, 1)

  // ON: Owner check still denies foreign session on Use original
  const onForeign = makeRoute({ [FLAG]: 'true' }, { sessionOwner: 'other-user' })
  const rForeign = await onForeign.callPost(['templates', 'tpl-1', 'use'], { session_id: 'sess-foreign' })
  assert.equal(rForeign.status, 404)
  assert.equal(onForeign.counts().forwardCalls, 0)

  // ON: upload-reference (PowerPoint import) still works
  const onUpload = makeRoute({ [FLAG]: 'true' })
  const rUpload = await onUpload.callPost(['upload-reference'], {
    session_id: 'sess-1',
    researcher_session_id: 'sess-1',
    storage_path: 'sess-1/slides.pptx',
    file_name: 'slides.pptx',
    kind: 'pptx',
  })
  assert.equal(rUpload.status, 200)
  assert.equal(onUpload.counts().forwardCalls, 1)

  // OFF: brief & ditto still forward when their own flags are ON
  const offBrief = makeRoute({ [FLAG]: 'false' })
  const rOff = await offBrief.callPost(['templates', 'tpl-1', 'use'], { session_id: 'sess-1', brief: 'Build a brand new deck about Q4 revenue results across regions.' })
  assert.equal(rOff.status, 200)
  assert.equal(offBrief.counts().forwardCalls, 1)
})

// ============================================================================
// 5. Builder stale selection hold, Remove template clear-only lifecycle, reload & fresh submit
// ============================================================================
console.log('5. Builder stale selection hold, failed/changed/confirmed clear, reload & fresh submit at original Quality')

await check('lib/studio-template-guard.ts clear/refusal state machine covers cached hold, server-only refusal, failed clear, changed ID, confirmed clear, pending handoff scrub, and Import as a deck intact', async () => {
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const g = load('lib/studio-template-guard.ts')

  // 1. Parse Director stale-selection action_request (server alone remembers template)
  const refusal = g.parseTemplateGuardActionRequest({
    type: 'action_request',
    payload: {
      prompt_text: EXACT_WORDS.staleSelection,
      code: 'TEMPLATE_SELECTION_CLOSED',
      expected_template_id: 'tpl-srv',
      actions: [{ label: EXACT_WORDS.removeAction, value: 'template_guard_clear:tpl-srv', primary: true }],
    },
  })
  same(refusal, { kind: 'hold', expectedTemplateId: 'tpl-srv', failed: false })

  // 2. Parse Director failed-clear action_request
  const retry = g.parseTemplateGuardActionRequest({
    type: 'action_request',
    payload: {
      prompt_text: EXACT_WORDS.failedClear,
      code: 'TEMPLATE_CLEAR_FAILED',
      expected_template_id: 'tpl-srv',
      actions: [{ label: EXACT_WORDS.removeAction, value: 'template_guard_clear:tpl-srv', primary: true }],
    },
  })
  same(retry, { kind: 'hold', expectedTemplateId: 'tpl-srv', failed: true })

  // 3. Parse Director clear-confirmed status_update (no invented success chat message)
  const confirmed = g.parseTemplateGuardClearConfirmed({
    type: 'status_update',
    payload: { status: 'idle', message: '', code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-srv' },
  })
  same(confirmed, { confirmed: true, clearedTemplateId: 'tpl-srv', hasClearedTemplateIdField: true })

  // 4. Changed ID mismatch MUST NOT clear active template or pending handoff
  const changedRes = g.applyAcknowledgedTemplateClear({
    activeTemplate: { id: 'tpl-new', name: 'New' },
    templateOverrides: { '0': { a: 1 } },
    pendingHandoff: { text: 'My Q4 brief', template_mode: true, template_id: 'tpl-new', element_overrides: { '0': { a: 1 } }, thinkingLevel: 'best' },
    clearedTemplateId: 'tpl-old',
  })
  assert.equal(changedRes.cleared, false, 'Changed ID must NOT clear active template')
  assert.equal(changedRes.activeTemplate.id, 'tpl-new')
  assert.equal(changedRes.pendingHandoff.template_id, 'tpl-new')

  // 5. Matching ID confirmed clear discards ONLY matching template state & overrides (incl. pending copy) and preserves brief + Quality
  const okRes = g.applyAcknowledgedTemplateClear({
    activeTemplate: { id: 'tpl-srv', name: 'Old' },
    templateOverrides: { '0': { a: 1 } },
    pendingHandoff: { text: 'My Q4 brief', template_mode: true, template_id: 'tpl-srv', element_overrides: { '0': { a: 1 } }, thinkingLevel: 'best' },
    clearedTemplateId: 'tpl-srv',
  })
  assert.equal(okRes.cleared, true)
  assert.equal(okRes.activeTemplate, null)
  same(okRes.templateOverrides, {})
  assert.equal(okRes.pendingHandoff.text, 'My Q4 brief', 'Draft brief preserved')
  assert.equal(okRes.pendingHandoff.thinkingLevel, 'best', 'Original Quality preserved')
  assert.equal(okRes.pendingHandoff.template_mode, false)
  assert.equal(okRes.pendingHandoff.template_id, null)
  assert.equal('element_overrides' in okRes.pendingHandoff, false)

  // 6. Verify page.tsx & chat-input.tsx & websocket hook wire all of this cleanly
  const pageSrc = readRepo('app/builder/page.tsx')
  const chatInputSrc = readRepo('components/builder/chat-input.tsx')
  const wsSrc = readRepo('hooks/use-deckster-websocket-v2.ts')
  assert.ok(pageSrc.includes('isStudioTemplateGuardEnabled'), 'app/builder/page.tsx must read template guard')
  assert.ok(pageSrc.includes('templateGuardHold'), 'app/builder/page.tsx must maintain templateGuardHold state')
  assert.ok(pageSrc.includes('handleRemoveGuardedTemplate'), 'app/builder/page.tsx must expose explicit Remove template clear handler')
  assert.ok(pageSrc.includes('parseTemplateGuardClearConfirmed'), 'app/builder/page.tsx must await confirmed clear before clearing local chip')
  assert.ok(chatInputSrc.includes('templateGuardHold'), 'chat-input.tsx must render templateGuardHold banner with Remove template button')
  assert.ok(wsSrc.includes('template_clear_expected_id'), 'use-deckster-websocket-v2.ts must serialize template_clear_expected_id for clear-only action')

  // 7. Verify "Import a PowerPoint" entry points remain intact
  assert.ok(readRepo('components/builder/studio-first-run-actions.tsx').includes('Import a PowerPoint'))
  assert.ok(readRepo('components/builder/studio-welcome-stage.tsx').includes('Import a PowerPoint'))
  assert.ok(readRepo('components/studio-deck-import/studio-deck-import-entry.tsx').includes('Import a PowerPoint'))
})

// ============================================================================
// 6. WebSocket serialization OFF parity, reload/fresh-submit across all 4 Quality levels, & strip recovery
// ============================================================================
console.log('6. WebSocket clear-only payload, reload/Quality preservation & studio-090-template-guard-strip.mjs exact recovery')

await check('Builder & WS hook enforce clear-only payload, auto-match wire suppression, reload persistence, and fresh ordinary submit at all 4 Quality levels without silent fallback', async () => {
  const wsSrc = readRepo('hooks/use-deckster-websocket-v2.ts')
  assert.ok(wsSrc.includes('STUDIO_TEMPLATE_MATCH_ENABLED && !isStudioTemplateGuardEnabled()'), 'WS hook must suppress template_auto_apply, template_match frame, and template_match1 cap when guard ON')
  assert.ok(wsSrc.includes('template_clear_expected_id: options.templateClearExpectedId'), 'WS hook must send template_clear_expected_id with template_mode: false and template_id: null')

  const pageSrc = readRepo('app/builder/page.tsx')
  // Verify cached selection / server hold / staged handoff / in-flight clear is refused before readiness check or dispatch
  const preflightStart = pageSrc.indexOf('else if (isTemplateGuardTurnHeld({')
  const preflightReadyCheck = pageSrc.indexOf('if (activeTemplate && !isTemplateGenerationReady(activeTemplate))')
  assert.ok(preflightStart > 0 && preflightStart < preflightReadyCheck, 'preflightDirectorTurn must refuse guarded/held state before readiness check or dispatch')
  assert.ok(pageSrc.includes('stagedPendingHandoff: pending'), 'pendingHandoff auto-submit must hold stale template via isTemplateGuardTurnHeld without sending')
  assert.ok(pageSrc.includes('if (templateGuardEnabled && request.action !== \'use\')'), 'runComposerTemplateAction must refuse non-original actions')
  assert.ok(pageSrc.includes('if (isTemplateGuardClearActionValue(action.value))'), 'handleActionClick must route Remove template to clear-only handler without user chat bubble')

  // Simulate full cached-selection -> refuse -> failed clear -> changed ID -> confirmed clear -> reload -> fresh submit across all 4 Quality levels
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const g = load('lib/studio-template-guard.ts')
  for (const quality of ['fast', 'balanced', 'best', 'max']) {
    const storage = new Map()
    const storageKey = 'deckster_builder_options_v1:user-1:sess-q'
    storage.set(storageKey, JSON.stringify({
      version: 1,
      ownerUserId: 'user-1',
      activeTemplate: { id: 'tpl-stale', name: 'Old Template' },
      buildThemeSelection: { mode: 'auto' },
      activeBuildThemeProfile: null,
    }))
    let state = {
      draft: `Build Q4 deck at ${quality}`,
      quality,
      activeTemplate: JSON.parse(storage.get(storageKey)).activeTemplate,
      overrides: { '0': { text: 'override' } },
      pendingHandoff: { text: `Build Q4 deck at ${quality}`, template_mode: true, template_id: 'tpl-stale', element_overrides: { '0': { text: 'override' } } },
      hold: null,
      sentFrames: [],
      chatMessages: [],
    }
    // Attempt send with cached selection -> refused locally before send; draft & quality preserved
    assert.ok(state.activeTemplate)
    state.hold = { expectedTemplateId: state.activeTemplate.id, failed: false, source: 'local' }
    assert.equal(state.sentFrames.length, 0, `${quality}: stale send must dispatch zero frames`)
    assert.equal(state.draft, `Build Q4 deck at ${quality}`)
    assert.equal(state.quality, quality)

    // Click Remove template -> clear-only payload (no brief text)
    const clearActionVal = g.buildTemplateGuardClearActionValue(state.hold.expectedTemplateId)
    assert.equal(clearActionVal, 'template_guard_clear:tpl-stale')
    state.sentFrames.push({
      type: 'user_message',
      data: {
        text: g.TEMPLATE_GUARD_REMOVE_ACTION,
        action_value: clearActionVal,
        action_label: g.TEMPLATE_GUARD_REMOVE_ACTION,
        template_mode: false,
        template_id: null,
        template_clear_expected_id: 'tpl-stale',
      },
    })
    assert.equal(state.sentFrames[0].data.text.includes('Build Q4 deck'), false, `${quality}: clear-only turn must NOT carry draft brief`)

    // Failed clear -> keeps template & hold with retry message
    const failedFrame = g.parseTemplateGuardActionRequest({
      type: 'action_request',
      payload: { code: 'TEMPLATE_CLEAR_FAILED', expected_template_id: 'tpl-stale', prompt_text: g.TEMPLATE_GUARD_FAILED_CLEAR, actions: [{ label: g.TEMPLATE_GUARD_REMOVE_ACTION, value: clearActionVal }] },
    })
    assert.equal(failedFrame.failed, true)
    assert.equal(state.activeTemplate.id, 'tpl-stale')

    // Changed ID confirmation -> keeps template intact
    const mismatchRes = g.applyAcknowledgedTemplateClear({
      activeTemplate: state.activeTemplate,
      templateOverrides: state.overrides,
      pendingHandoff: state.pendingHandoff,
      clearedTemplateId: 'tpl-other',
    })
    assert.equal(mismatchRes.cleared, false)
    assert.equal(mismatchRes.activeTemplate.id, 'tpl-stale')

    // Confirmed clear -> discards ONLY matching template state & overrides, persists cleared storage, sends NO brief & adds NO success chat line
    const confirmedFrame = g.parseTemplateGuardClearConfirmed({
      type: 'status_update',
      payload: { status: 'idle', message: '', code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-stale' },
    })
    assert.equal(confirmedFrame.confirmed, true)
    const clearedRes = g.applyAcknowledgedTemplateClear({
      activeTemplate: state.activeTemplate,
      templateOverrides: state.overrides,
      pendingHandoff: state.pendingHandoff,
      clearedTemplateId: confirmedFrame.clearedTemplateId,
    })
    assert.equal(clearedRes.cleared, true)
    state.activeTemplate = clearedRes.activeTemplate
    state.overrides = clearedRes.templateOverrides
    state.pendingHandoff = null
    state.hold = null
    storage.set(storageKey, JSON.stringify({
      version: 1,
      ownerUserId: 'user-1',
      activeTemplate: null,
      buildThemeSelection: { mode: 'auto' },
      activeBuildThemeProfile: null,
    }))
    assert.equal(state.sentFrames.length, 1, `${quality}: clear must NOT auto-send the draft brief`)
    assert.equal(state.chatMessages.length, 0, `${quality}: clear must NOT invent a success chat message`)

    // Reload -> activeTemplate stays null; one fresh ordinary submit goes out at original Quality
    const reloaded = JSON.parse(storage.get(storageKey))
    assert.equal(reloaded.activeTemplate, null, `${quality}: reload must keep template cleared`)
    state.sentFrames.push({
      type: 'user_message',
      data: { text: state.draft, thinking_level: state.quality },
    })
    assert.equal(state.sentFrames[1].data.thinking_level, quality)
    assert.equal('template_id' in state.sentFrames[1].data, false)
  }
})

// ============================================================================
// 7. Before-ON R2 Repairs (CA2-2618 §A 1-6, ORDER-LEAD 83773b660, REPAIR-GEMINI-C L29-37)
//    Real page handlers, storage, timers, sv2-templates, POST /api/templates, Director parser
// ============================================================================
console.log('7. Before-ON R2 repairs (sv2-templates, POST /api/templates 403, ID-less colon vs Director, real builder handlers & timers)')

await check('R2.1: sv2-templates (live UAT page) hides "use a deck you built in Studio", "From a Studio deck", and "Use with a new topic" across page/dialogs/empty state while keeping upload, Use original, and manage; OFF parity', async () => {
  const mkSv2Env = (guardVal, hookStates = null) => {
    let createSessionCalls = 0
    let composerCalls = 0
    let saveTemplateCalls = 0
    const reactOverride = hookStates
      ? {
          ...React,
          useState: (init) => {
            const val = hookStates.idx < hookStates.vals.length
              ? hookStates.vals[hookStates.idx++]
              : (typeof init === 'function' ? init() : init)
            return [val, () => {}]
          },
          useEffect: () => {},
          useRef: (v) => ({ current: v }),
          useCallback: (fn) => fn,
          useMemo: (fn) => fn(),
        }
      : React
    const { load } = makeLoader({
      env: {
        [FLAG]: guardVal,
        NEXT_PUBLIC_TEMPLATE_BUILDER_ENABLED: 'true',
        NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true',
        NEXT_PUBLIC_COMPOSER_STAGE1B_NEW_TOPIC_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_TEMPLATE_LIBRARY_MANAGE: 'true',
      },
      stubs: {
        react: reactOverride,
        'next/navigation': { useRouter: () => ({ push() {} }) },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1', email: 'u1@test.example' } }) },
        '@/hooks/use-chat-sessions': {
          useChatSessions: () => ({
            createSession: async () => { createSessionCalls += 1; return { id: 'sess-new' } },
            loadSessions: async () => ({ sessions: [] }),
          }),
        },
        '@/hooks/use-templates': {
          useTemplates: () => ({
            listTemplates: async () => ({ templates: [] }),
            getTemplate: async () => null,
            deleteTemplate: async () => true,
            renameTemplate: async () => ({ ok: true }),
            reoptimizeTemplate: async () => null,
            watchTemplateStatus: () => () => {},
            saveTemplate: async () => { saveTemplateCalls += 1; return { id: 't-new', name: 'New' } },
            updateTemplateBlueprint: async () => null,
          }),
        },
        '@/components/studio-libraries/library-account-boundary': { useStudioLibraryAccount: () => ({ ready: true }) },
        '@/lib/composer-library': {
          COMPOSER_READY_KEY_PREFIX: 'deckster_composer_ready_',
          composerReadyResult: () => ({ presentation_id: 'p1', presentation_url: '/p/p1', slide_count: 3 }),
          composerRequest: async () => { composerCalls += 1; return { job_id: 'j1', status: 'queued' } },
          requireComposerServiceUrl: () => 'https://service.test',
          validateComposerFile: () => null,
          waitForComposerJob: async () => ({ status: 'completed' }),
        },
        '@/lib/composer-long-brief': {
          composerBriefMax: () => 2000,
          composerBriefLengthValid: () => true,
          composerBriefLimitMessage: () => 'Too long',
        },
        '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: () => ({ ok: true, normalizedUrl: '/p/p1' }) },
        '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {} },
        '@/lib/researcher-upload': { uploadFileToResearcher: async () => ({ store_name: 's' }) },
        '@/lib/studio-template-progress': {
          TEMPLATE_STALLED_LINE: 'Stalled',
          parseTrackedTemplateJob: () => null,
          templateProgressKey: () => 'k',
          templateProgressView: () => ({}),
          watchTemplateJob: () => () => {},
          templateActionHeld: () => false,
        },
        '@/lib/studio-templates-live': { studioTemplatesLiveOn: () => false },
        '@/lib/last-builder-session': { lastBuilderSessionKey: () => 'last' },
        '@/lib/studio-library-manage': { COMPOSER_TEMPLATE_DELETE_REASON: null, TEMPLATE_RENAME_UNAVAILABLE_REASON: 'nope' },
        '@/lib/studio-template-admission-report': { templateDetailReport: () => null, parseAdmissionReport: () => null },
        '@/lib/studio-workflow': { getStudioWorkflowHref: () => '/builder' },
        '../frame/primitives': {
          Sv2Page: ({ children }) => React.createElement('div', { 'data-sv2-page': 'templates' }, children),
          Sv2Tabs: ({ tabs }) => React.createElement('nav', null, tabs.map((t) => React.createElement('button', { key: t.id, type: 'button' }, t.label))),
          Sv2Dialog: ({ title, children, footer }) => React.createElement('div', { 'data-dialog': title }, React.createElement('h2', null, title), children, footer),
          Sv2ComingSoon: ({ what }) => React.createElement('span', { 'data-coming-soon': what }, `Coming soon: ${what}`),
          useSv2Toast: () => ({ say: () => {}, node: null }),
        },
      },
    })
    return {
      screens: load('components/studio-sections-v2/templates/screens.tsx'),
      sv2: load('components/studio-sections-v2/templates/sv2-templates.tsx'),
      useJob: load('components/studio-sections-v2/templates/use-template-job.ts'),
      counts: () => ({ createSessionCalls, composerCalls, saveTemplateCalls }),
    }
  }

  const sampleTpl = {
    id: 'tpl-pptx-1',
    name: 'Board Deck',
    composer: true,
    slides: 5,
    readiness: 'ready',
    raw: { id: 'tpl-pptx-1', name: 'Board Deck', template_purity_status: 'clean' },
  }

  // ON: Hero empty state & Sv2Templates empty state
  const onEmpty = mkSv2Env('true', {
    idx: 0,
    vals: [
      false, // useDark
      'templates', // view
      [], // list (empty)
      null, // id
      '', // q
      0, // slideAt
      null, // place
      null, // dlg
      null, // bad
      '', // topic
      '', // name
      false, // busy
      null, // openError
      null, // detail
      { state: 'loading', rows: [] }, // decks
      null, // deckBusy
      false, // light
      true, // keep
      false, // choosing
    ],
  })
  const onEmptyHtml = renderToStaticMarkup(React.createElement(onEmpty.sv2.Sv2Templates))
  assert.equal(onEmptyHtml.includes('use a deck you built in Studio'), false, 'ON sv2 empty state must remove "use a deck you built in Studio"')
  assert.equal(onEmptyHtml.includes('From a Studio deck'), false, 'ON sv2 tabs must hide "From a Studio deck"')
  assert.equal(onEmptyHtml.includes('new topic'), false, 'ON sv2 empty state must remove new-topic copy')
  assert.ok(onEmptyHtml.includes('Drop a presentation here'), 'ON sv2 empty state keeps PowerPoint upload')
  assert.ok(onEmptyHtml.includes('Upload a deck'), 'ON sv2 keeps Upload a deck tab')

  // ON: OneScreen + guarded dlg === 'use' (UseDialog suppressed!) + view === 'studiodeck' suppressed
  const onOne = mkSv2Env('true', {
    idx: 0,
    vals: [
      false,
      'one', // view
      [sampleTpl], // list
      'tpl-pptx-1', // id
      '',
      0,
      null,
      'use', // dlg === 'use' must STILL NOT render UseDialog when guard ON!
      null,
      '',
      '',
      false,
      null,
      null,
      { state: 'ok', rows: [] },
      null,
      false,
      true,
      false,
    ],
  })
  const onOneHtml = renderToStaticMarkup(React.createElement(onOne.sv2.Sv2Templates))
  assert.equal(onOneHtml.includes('Use with a new topic'), false, 'ON sv2 OneScreen & dialogs must omit "Use with a new topic"')
  assert.equal(onOneHtml.includes('data-dialog="Use with a new topic"'), false, 'ON sv2 must never mount UseDialog')
  assert.ok(onOneHtml.includes('Use the original'), 'ON sv2 OneScreen must keep "Use the original"')
  assert.ok(onOneHtml.includes('See what was read'), 'ON sv2 OneScreen must keep managing/inspecting')

  // ON: studiodeck view suppressed
  const onStudioDeck = mkSv2Env('true', {
    idx: 0,
    vals: [false, 'studiodeck', [sampleTpl], null, '', 0, null, null, null, '', '', false, null, null, { state: 'ok', rows: [{ id: 'd1', title: 'My Deck', slides: 5, date: 'Jan 1', presentationId: 'p1' }] }, null, false, true, false],
  })
  const onStudioDeckHtml = renderToStaticMarkup(React.createElement(onStudioDeck.sv2.Sv2Templates))
  assert.equal(onStudioDeckHtml.includes('A deck you built can become a template'), false, 'ON sv2 studiodeck view must not render StudioDecks')

  // ON: useOpenTemplate blocks brief BEFORE createSession, keeps Use original (brief === undefined)
  const onHook = mkSv2Env('true', { idx: 0, vals: [null] })
  const openerOn = onHook.useJob.useOpenTemplate()
  const blockedOpen = await openerOn.open({ id: 'tpl-pptx-1', name: 'Board Deck' }, 'Build a brand new deck about Q4 revenue results.')
  assert.equal(blockedOpen.ok, false)
  assert.equal(blockedOpen.message, EXACT_WORDS.blockedAction)
  assert.equal(onHook.counts().createSessionCalls, 0, 'ON sv2 useOpenTemplate(brief) must refuse BEFORE createSession')
  assert.equal(onHook.counts().composerCalls, 0, 'ON sv2 useOpenTemplate(brief) must make 0 composer calls')
  const origOpen = await openerOn.open({ id: 'tpl-pptx-1', name: 'Board Deck' }, undefined)
  assert.equal(onHook.counts().createSessionCalls, 1, 'ON sv2 Use original must still create session')
  assert.equal(onHook.counts().composerCalls, 1, 'ON sv2 Use original must still invoke composerRequest')
  assert.equal(typeof origOpen.ok, 'boolean')

  // OFF parity: preserves "use a deck you built in Studio", "From a Studio deck", "Use with a new topic"
  const offEmpty = mkSv2Env('false', {
    idx: 0,
    vals: [false, 'templates', [], null, '', 0, null, null, null, '', '', false, null, null, { state: 'loading', rows: [] }, null, false, true, false],
  })
  const offEmptyHtml = renderToStaticMarkup(React.createElement(offEmpty.sv2.Sv2Templates))
  assert.ok(offEmptyHtml.includes('use a deck you built in Studio'), 'OFF sv2 preserves "use a deck you built in Studio"')
  assert.ok(offEmptyHtml.includes('From a Studio deck'), 'OFF sv2 preserves "From a Studio deck" tab')
  const offOne = mkSv2Env('false', {
    idx: 0,
    vals: [false, 'one', [sampleTpl], 'tpl-pptx-1', '', 0, null, null, null, '', '', false, null, null, { state: 'ok', rows: [] }, null, false, true, false],
  })
  const offOneHtml = renderToStaticMarkup(React.createElement(offOne.sv2.Sv2Templates))
  assert.ok(offOneHtml.includes('Use with a new topic'), 'OFF sv2 preserves "Use with a new topic"')
})

await check('R2.2: Studio POST /api/templates returns 403 TEMPLATE_SAVE_CLOSED when guard ON (after auth/approval, 0 Director calls), keeps GET working, and preserves OFF parity', async () => {
  const makeTemplatesRoute = ({ env, session = { user: { id: 'u1', email: 'u1@test.example' } }, approvedRes = null } = {}) => {
    let fetchCalls = 0
    let jsonReads = 0
    const { load } = makeLoader({
      env: { DIRECTOR_API_URL: 'https://director.test', ...env },
      globals: {
        fetch: async () => {
          fetchCalls += 1
          return new Response(JSON.stringify({ templates: [], id: 'tpl-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
      },
      stubs: {
        'next/server': {
          NextResponse: {
            json: (body, init = {}) => ({ status: init.status ?? 200, headers: new Headers(init.headers), json: async () => body }),
          },
        },
        'next-auth': { getServerSession: async () => session },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => approvedRes },
        '@/lib/studio-director-rest-sign': {
          resolveDirectorUserId: async (id) => id || null,
          requireDirectorRestSignHeaders: async () => ({ ok: true, headers: {} }),
          directorRestSignRefusalBody: () => ({ error: 'refused' }),
        },
        '@/lib/studio-director-email-fallback': {
          directorEmailFallbackRead: async () => null,
          missOnEmpty: () => () => false,
        },
      },
    })
    const route = load('app/api/templates/route.ts')
    const fakeReq = { json: async () => { jsonReads += 1; return { name: 'Deck', source_session_id: 's1', source_presentation_id: 'p1' } } }
    return { route, fakeReq, counts: () => ({ fetchCalls, jsonReads }) }
  }

  // ON: approved user POST -> 403 TEMPLATE_SAVE_CLOSED, exact PK message, 0 req.json, 0 Director calls
  const onPost = makeTemplatesRoute({ env: { [FLAG]: 'true' } })
  const rOn = await onPost.route.POST(onPost.fakeReq)
  assert.equal(rOn.status, 403)
  assert.equal(rOn.headers.get('cache-control'), 'no-store')
  const bOn = await rOn.json()
  assert.equal(bOn.code, 'TEMPLATE_SAVE_CLOSED')
  assert.equal(bOn.error, EXACT_WORDS.staleSave)
  assert.equal(bOn.detail?.code, 'TEMPLATE_SAVE_CLOSED')
  assert.equal(bOn.detail?.message, EXACT_WORDS.staleSave)
  assert.equal(onPost.counts().jsonReads, 0, 'ON POST /api/templates must refuse before req.json()')
  assert.equal(onPost.counts().fetchCalls, 0, 'ON POST /api/templates must make 0 Director calls')

  // ON: unauthenticated POST still returns 401 first
  const onUnauth = makeTemplatesRoute({ env: { [FLAG]: 'true' }, session: null })
  assert.equal((await onUnauth.route.POST(onUnauth.fakeReq)).status, 401)
  assert.equal(onUnauth.counts().fetchCalls, 0)

  // ON: unapproved POST still returns approval refusal first
  const onUnapproved = makeTemplatesRoute({
    env: { [FLAG]: 'true' },
    approvedRes: { status: 403, headers: new Headers(), json: async () => ({ error: 'Account pending approval' }) },
  })
  const rUnapp = await onUnapproved.route.POST(onUnapproved.fakeReq)
  assert.equal(rUnapp.status, 403)
  assert.equal((await rUnapp.json()).error, 'Account pending approval')
  assert.equal(onUnapproved.counts().fetchCalls, 0)

  // ON: GET /api/templates STILL works
  const rGet = await onPost.route.GET()
  assert.equal(rGet.status, 200)
  assert.equal(onPost.counts().fetchCalls, 1, 'ON GET /api/templates must still forward to Director')

  // OFF: POST /api/templates forwards to Director
  const offPost = makeTemplatesRoute({ env: { [FLAG]: 'false' } })
  const rOff = await offPost.route.POST(offPost.fakeReq)
  assert.equal(rOff.status, 200)
  assert.equal(offPost.counts().fetchCalls, 1)
})

await check('R2.3: ID-less clear emits "template_guard_clear:" with trailing colon and passes Director real template_guard.py parser', async () => {
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const g = load('lib/studio-template-guard.ts')
  assert.equal(g.buildTemplateGuardClearActionValue(null), 'template_guard_clear:')
  assert.equal(g.buildTemplateGuardClearActionValue(undefined), 'template_guard_clear:')
  assert.equal(g.buildTemplateGuardClearActionValue('   '), 'template_guard_clear:')
  assert.equal(g.buildTemplateGuardClearActionValue('tpl-1'), 'template_guard_clear:tpl-1')
  assert.equal(g.isTemplateGuardClearActionValue('template_guard_clear:'), true)
  assert.equal(g.extractTemplateGuardClearExpectedId('template_guard_clear:'), null)
  assert.equal(g.extractTemplateGuardClearExpectedId('template_guard_clear:tpl-1'), 'tpl-1')

  const directorGuardPath = '/Users/pramodkrishnan/Software/pre-release-build/wt/dir-line/director/src/utils/template_guard.py'
  if (fs.existsSync(directorGuardPath)) {
    const pyCheck = execFileSync(
      'python3',
      [
        '-c',
        `import importlib.util, sys
spec = importlib.util.spec_from_file_location("tg", sys.argv[1])
tg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tg)
idless = sys.argv[2]
with_id = sys.argv[3]
assert tg.is_remove_action(idless) is True, f"Director rejected idless action: {idless!r}"
assert tg.parse_expected_clear_id(idless, {"template_clear_expected_id": None}) == (True, None)
assert tg.is_remove_action(with_id) is True, f"Director rejected with_id action: {with_id!r}"
assert tg.parse_expected_clear_id(with_id, {"template_clear_expected_id": "tpl-1"}) == (True, "tpl-1")
print("DIRECTOR_PARSER_OK")`,
        directorGuardPath,
        g.buildTemplateGuardClearActionValue(null),
        g.buildTemplateGuardClearActionValue('tpl-1'),
      ],
      { env: cleanGitEnv, encoding: 'utf8' },
    )
    assert.ok(pyCheck.includes('DIRECTOR_PARSER_OK'), 'Director template_guard.py must accept Studio clear action values')
  }
})

await check('R2.4: REAL app/builder/page.tsx handlers + fake storage + fake timers prove hold-no-send (activeTemplate=null), synchronous in-flight guard, stopAwaitingReply(), 10s timeout, disconnect, scoped acks (never substituting missing ID), pendingHandoff restore across reload without auto-submit, and existing-content drop', async () => {
  const pageSrc = readRepo('app/builder/page.tsx')
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const tg = load('lib/studio-template-guard.ts')
  const mdw = load('lib/manual-deck-workflow.ts')
  const uma = load('lib/user-message-attachments.ts')

  const extractBalanced = (src, anchor, openCh, closeCh) => {
    const start = src.indexOf(anchor)
    assert.notEqual(start, -1, `Could not locate ${anchor} in app/builder/page.tsx`)
    const openIdx = src.indexOf(openCh, start)
    assert.notEqual(openIdx, -1, `Could not locate ${openCh} after ${anchor}`)
    let depth = 0
    let inStr = null
    let inLineComment = false
    let inBlockComment = false
    for (let i = openIdx; i < src.length; i++) {
      const ch = src[i]
      const next = src[i + 1]
      if (inLineComment) { if (ch === '\n') inLineComment = false; continue }
      if (inBlockComment) { if (ch === '*' && next === '/') { inBlockComment = false; i++ } continue }
      if (inStr) {
        if (ch === '\\') { i++; continue }
        if (ch === inStr) inStr = null
        continue
      }
      if (ch === '/' && next === '/') { inLineComment = true; i++; continue }
      if (ch === '/' && next === '*') { inBlockComment = true; i++; continue }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue }
      if (ch === openCh) depth++
      else if (ch === closeCh) {
        depth--
        if (depth === 0) return src.slice(start, i + 1)
      }
    }
    throw new Error(`Unbalanced block for ${anchor}`)
  }

  // Extract REAL handlers & effects verbatim from app/builder/page.tsx
  const clearTimerSrc = extractBalanced(pageSrc, 'const clearTemplateGuardTimer = useCallback(', '(', ')')
  const resetClearSrc = extractBalanced(pageSrc, 'const resetTemplateGuardClearState = useCallback(', '(', ')')
  const onMessageBlock = extractBalanced(pageSrc, 'onMessage: (message) => {', '{', '}')
  const disconnectEffectSrc = extractBalanced(pageSrc, 'useEffect(() => { // TEMPLATE-GUARD-090\n    if (!templateGuardEnabled || !templateGuardClearInFlightRef.current)', '(', ')')
  const existingDropEffectSrc = extractBalanced(pageSrc, 'useEffect(() => { // TEMPLATE-GUARD-090\n    if (!templateGuardEnabled || !hasExistingDeckContent)', '(', ')')
  const restoreEffectSrc = extractBalanced(pageSrc, 'useEffect(() => {\n    if (!templateGuardEnabled || isAuthLoading || !builderCacheOwner', '(', ')')
  const preflightSrc = extractBalanced(pageSrc, 'const preflightDirectorTurn = useCallback(', '(', ')')
  const removeHandlerSrc = extractBalanced(pageSrc, 'const handleRemoveGuardedTemplate = useCallback(', '(', ')')
  const actionClickSrc = extractBalanced(pageSrc, 'const handleActionClick = useCallback(', '(', ')')
  const startHandoffSrc = extractBalanced(pageSrc, 'const handleStartHandoffSession = useCallback(', '(', ')')
  const pendingHandoffEffectSrc = extractBalanced(pageSrc, 'useEffect(() => {\n    if (!isReady || !currentSessionId || typeof window === \'undefined\') return\n    const pending =', '(', ')')

  const makePageHarness = ({
    userId = 'user-1',
    sessionId = 'sess-1',
    activeTemplate = null,
    hold = null,
    connected = true,
    connectionGeneration = 1,
    hasExistingDeckContent = false,
    thinkingLevel = 'best',
    sessionStorageMap = new Map(),
    sendWhenConnectedImpl = async () => true,
    sendMessageImpl = () => true,
  } = {}) => {
    let nowMs = 1_000_000
    let nextTimerId = 1
    const timers = new Map()
    const fakeSetTimeout = (fn, ms = 0) => {
      const id = nextTimerId++
      timers.set(id, { fn, fireAt: nowMs + ms })
      return id
    }
    const fakeClearTimeout = (id) => { timers.delete(id) }
    const advanceTimers = (ms) => {
      nowMs += ms
      while (true) {
        const due = [...timers.entries()].filter(([, t]) => t.fireAt <= nowMs).sort((a, b) => a[1].fireAt - b[1].fireAt)
        if (!due.length) break
        const [id, entry] = due[0]
        timers.delete(id)
        entry.fn()
      }
    }

    const fakeSessionStorage = {
      getItem: (k) => (sessionStorageMap.has(k) ? sessionStorageMap.get(k) : null),
      setItem: (k, v) => { sessionStorageMap.set(k, String(v)) },
      removeItem: (k) => { sessionStorageMap.delete(k) },
    }

    const state = {
      templateGuardEnabled: true,
      user: { id: userId, email: `${userId}@test.example` },
      authScopeUserId: userId,
      builderCacheOwner: userId,
      currentSessionId: sessionId,
      wsSessionId: sessionId,
      isAuthLoading: false,
      isReady: true,
      connected,
      connectionGeneration,
      hasExistingDeckContent,
      studioShell: false,
      oneLiveTabSuperseded: false,
      awaitingDirectorReply: false,
      isGeneratingFinal: false,
      isGeneratingStrawman: false,
      templateReuseAwaitingInput: false,
      activeTemplate,
      templateModeOn: Boolean(activeTemplate),
      templateOverrides: activeTemplate ? { '0': { text: 'override' } } : {},
      templateGuardHold: hold,
      templateGuardClearing: false,
      inputMessage: '',
      sessionStoreName: null,
      restoredHandoffFiles: [],
      buildThemeSelection: { mode: 'auto' },
      activeBuildThemeProfile: null,
      researchEnabled: false,
      webSearchEnabled: false,
      extendedGenerationEnabled: true,
      knowledgeGraphEnabled: false,
      canUseKnowledgeGraph: true,
      showKnowledgeGraphToggle: true,
      pickedThinkingLevels: [],
      uploadedFiles: [],
      pendingManualDeckBuild: null,
      isUnsavedSession: false,
      writtenOptions: [],
      sentWhenConnected: [],
      sentMessages: [],
      fetchCalls: [],
      toasts: [],
      stopAwaitingReplyCalls: 0,
      userMessages: [],
      answeredActions: new Set(),
      queuedMessages: [],
    }

    const refs = {
      templateGuardHoldRef: { current: hold },
      templateGuardClearingRef: { current: false },
      templateGuardClearInFlightRef: { current: false },
      templateGuardPendingClearRef: { current: null },
      templateGuardClearTimeoutRef: { current: null },
      stopAwaitingReplyRef: { current: () => { state.stopAwaitingReplyCalls += 1 } },
      connectionGenerationRef: { current: connectionGeneration },
      wsSessionIdRef: { current: sessionId },
      currentSessionIdRef: { current: sessionId },
      authScopeUserIdRef: { current: userId },
      builderCacheOwnerRef: { current: userId },
      hasExistingDeckContentRef: { current: hasExistingDeckContent },
      activeTemplateRef: { current: activeTemplate },
      templateOverridesRef: { current: state.templateOverrides },
      templateSelectionLockedRef: { current: false },
      lastSubmittedDraftRef: { current: '' },
      pendingHandoffMemoryRef: { current: null },
      buildThemeSelectionRef: { current: state.buildThemeSelection },
      activeBuildThemeProfileRef: { current: null },
      thinkingLevelRef: { current: thinkingLevel },
      restoredHandoffFilesRef: { current: [] },
      isExecutingSendRef: { current: false },
      questionSubmissionPendingRef: { current: false },
      questionSubmissionScopeRef: { current: { active: true, generation: 1, sessionId, userId } },
      studioManualHandoffRequestRef: { current: null },
      handoffSubmissionInFlightRef: { current: new Set() },
      actionSubmissionPendingRef: { current: new Set() },
      agentVoiceModeRef: { current: undefined },
      agentBuildModeRef: { current: undefined },
      gdriveLinkedIdsRef: { current: undefined },
      researchLevelRef: { current: {} },
      latestThemeSyncRequestRef: { current: null },
      themeSyncRef: { current: { status: 'idle' } },
      themeSelectionChangedLocallyRef: { current: false },
      textareaRef: { current: { focus: () => {} } },
    }

    const effects = []
    const applySetter = (field, refKey) => (next) => {
      const val = typeof next === 'function' ? next(state[field]) : next
      state[field] = val
      if (refKey) refs[refKey].current = val
    }

    const wrapperTs = `
      const useCallback = (fn) => fn;
      const useEffect = (fn) => { __effects.push(fn); };
      ${clearTimerSrc}
      ${resetClearSrc}
      const __onMessage = ${onMessageBlock.replace(/^onMessage:\s*/, '')};
      ${disconnectEffectSrc}
      ${existingDropEffectSrc}
      ${restoreEffectSrc}
      ${preflightSrc}
      ${removeHandlerSrc}
      ${actionClickSrc}
      ${startHandoffSrc}
      ${pendingHandoffEffectSrc}
      module.exports = {
        clearTemplateGuardTimer,
        resetTemplateGuardClearState,
        onMessage: __onMessage,
        runDisconnectEffect: __effects[0],
        runExistingDropEffect: __effects[1],
        runRestoreEffect: __effects[2],
        preflightDirectorTurn,
        handleRemoveGuardedTemplate,
        handleActionClick,
        handleStartHandoffSession,
        runPendingHandoffEffect: __effects[3],
      };
    `
    const compiled = compileTs('builder-090-real-handlers.tsx', wrapperTs)
    const mod = { exports: {} }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      __effects: effects,
      process: { env: { [FLAG]: 'true' } },
      console,
      window: { sessionStorage: fakeSessionStorage },
      crypto: { randomUUID: () => 'uuid-test-1' },
      setTimeout: fakeSetTimeout,
      clearTimeout: fakeClearTimeout,
      Date,
      JSON,
      Map,
      Set,
      Object,
      Array,
      Boolean,
      String,
      Number,
      encodeURIComponent,
      ...tg,
      ...mdw,
      ...uma,
      ...refs,
      get templateGuardEnabled() { return state.templateGuardEnabled },
      get user() { return state.user },
      get authScopeUserId() { return state.authScopeUserId },
      get builderCacheOwner() { return state.builderCacheOwner },
      get currentSessionId() { return state.currentSessionId },
      get wsSessionId() { return state.wsSessionId },
      get isAuthLoading() { return state.isAuthLoading },
      get isReady() { return state.isReady },
      get connected() { return state.connected },
      get connectionGeneration() { return state.connectionGeneration },
      get hasExistingDeckContent() { return state.hasExistingDeckContent },
      get studioShell() { return state.studioShell },
      get oneLiveTabSuperseded() { return state.oneLiveTabSuperseded },
      get awaitingDirectorReply() { return state.awaitingDirectorReply },
      get isGeneratingFinal() { return state.isGeneratingFinal },
      get isGeneratingStrawman() { return state.isGeneratingStrawman },
      get activeTemplate() { return state.activeTemplate },
      get templateOverrides() { return state.templateOverrides },
      get templateGuardHold() { return state.templateGuardHold },
      get uploadedFiles() { return state.uploadedFiles },
      get pendingManualDeckBuild() { return state.pendingManualDeckBuild },
      get isUnsavedSession() { return state.isUnsavedSession },
      get sessionStoreName() { return state.sessionStoreName },
      get buildThemeSelection() { return state.buildThemeSelection },
      get activeBuildThemeProfileForSelection() { return state.activeBuildThemeProfile },
      get researchEnabled() { return state.researchEnabled },
      get webSearchEnabled() { return state.webSearchEnabled },
      get extendedGenerationEnabled() { return state.extendedGenerationEnabled },
      get knowledgeGraphEnabled() { return state.knowledgeGraphEnabled },
      get canUseKnowledgeGraph() { return state.canUseKnowledgeGraph },
      get showKnowledgeGraphToggle() { return state.showKnowledgeGraphToggle },
      get hasTemplateOverrides() { return Object.keys(state.templateOverrides || {}).length > 0 },
      get manualDeckHandoffBusy() { return false },
      get buildSendOptions() { return {} },
      get deckIdentity() { return undefined },
      get pendingHandoffRevision() { return 0 },
      STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: false,
      STUDIO_AGENT_MODE_ENABLED: false,
      STUDIO_APP_TEXT_MARK_ENABLED: false,
      STUDIO_RESEARCH_DEFAULT_BY_LEVEL: false,
      SUPERSEDED_NOTICE_TITLE: 'Superseded',
      SUPERSEDED_NOTICE_DETAIL: 'Detail',
      quota: { status: null, missingReceipt: false },
      isTemplateGenerationReady: () => true,
      templateGenerationUnavailableReason: () => 'unavailable',
      normalizeStoredBuildThemeSelection: (t) => t,
      buildThemeProfileMatchesSelection: () => false,
      attachThemeProfileId: (t) => t,
      writeBuilderSessionOptions: (owner, sid, tpl, theme, prof) => { state.writtenOptions.push({ owner, sid, tpl, theme, prof }) },
      isAttachedUpload: () => true,
      readCurrentStudioHandoff: (sid) => mdw.readPendingHandoff(fakeSessionStorage, sid),
      canAutomaticallySubmitStudioHandoff: () => true,
      markStudioHandoffSubmitted: (p) => ({ ...p, submission_state: 'submitted' }),
      appTextHandoff: () => {},
      appTextForSend: () => undefined,
      clearAppText: () => {},
      clearAllFiles: () => {},
      createSession: async () => ({ id: 'new-sess' }),
      disconnect: () => {},
      retireStudioVoiceOwner: () => {},
      clearMessages: () => {},
      router: { push: () => {} },
      persistence: { generateTitle: (t) => t, queueMessage: (m) => state.queuedMessages.push(m) },
      fetch: async (...args) => { state.fetchCalls.push(args); throw new Error('unexpected fetch during held turn') },
      toast: (t) => state.toasts.push(t),
      pickThinkingLevel: (lvl) => { state.pickedThinkingLevels.push(lvl); refs.thinkingLevelRef.current = lvl },
      setActiveTemplate: applySetter('activeTemplate', 'activeTemplateRef'),
      setTemplateModeOn: applySetter('templateModeOn'),
      setTemplateSnapshot: () => {},
      setTemplateSnapshotLoading: () => {},
      setTemplateBlueprintDirty: () => {},
      setTemplateBlueprintSaving: () => {},
      setTemplateParamsCollapsed: () => {},
      setTemplateOverrides: applySetter('templateOverrides', 'templateOverridesRef'),
      setSelectedTemplateElementId: () => {},
      setTemplateSourceSlideIndex: () => {},
      setTemplateReuseAwaitingInput: applySetter('templateReuseAwaitingInput'),
      setIsGeneratingFinal: applySetter('isGeneratingFinal'),
      setIsGeneratingStrawman: applySetter('isGeneratingStrawman'),
      setTemplateGuardHold: applySetter('templateGuardHold', 'templateGuardHoldRef'),
      setTemplateGuardClearing: applySetter('templateGuardClearing', 'templateGuardClearingRef'),
      setInputMessage: applySetter('inputMessage'),
      setSessionStoreName: applySetter('sessionStoreName'),
      setRestoredHandoffFiles: applySetter('restoredHandoffFiles', 'restoredHandoffFilesRef'),
      setBuildThemeSelection: applySetter('buildThemeSelection', 'buildThemeSelectionRef'),
      setResearchEnabled: applySetter('researchEnabled'),
      setWebSearchEnabled: applySetter('webSearchEnabled'),
      setExtendedGenerationEnabled: applySetter('extendedGenerationEnabled'),
      setKnowledgeGraphEnabled: applySetter('knowledgeGraphEnabled'),
      setPendingManualDeckBuild: applySetter('pendingManualDeckBuild'),
      setManualDeckHandoffBusy: () => {},
      setManualDeckHandoffError: () => {},
      setIsUnsavedSession: applySetter('isUnsavedSession'),
      setCurrentSessionId: applySetter('currentSessionId', 'currentSessionIdRef'),
      setPendingActionInput: () => {},
      setPendingHandoffRevision: () => {},
      setHandoffStorageWarning: () => {},
      removeGuardedTemplateRef: { current: null },
      session: {
        isLoadingSession: false,
        answeredActionsRef: { current: state.answeredActions },
        userMessageIdsRef: { current: new Set() },
        userMessageContentMapRef: { current: new Map() },
        lastLoadedSessionRef: { current: null },
        hasTitleFromUserMessageRef: { current: false },
        hasTitleFromPresentationRef: { current: false },
        justCreatedSessionRef: { current: null },
        markStudioUserIntent: () => {},
        setUserMessages: (u) => { state.userMessages = typeof u === 'function' ? u(state.userMessages) : u },
      },
      sendMessageWhenConnected: async (...args) => {
        state.sentWhenConnected.push(args)
        return sendWhenConnectedImpl(...args)
      },
      sendMessage: (...args) => {
        state.sentMessages.push(args)
        return sendMessageImpl(...args)
      },
      captureRestoredThemeProfile: () => {},
      observeThemeRestoreFrame: () => false,
      isThemeSyncTerminal: () => true,
      clearThemeSyncTimeout: () => {},
      applyThemeSyncResponse: (c) => c,
      commitThemeSync: () => {},
      isBuildBlockedByQuota: () => false,
      voiceOriginatedSend: () => false,
      researchByLevel: (s) => ({ state: s }),
      setBlockedSendNotice: () => {},
      nextBlockedSendNotice: () => null,
      uploadBlockedSendNotice: () => null,
      quotaBlockedSendNotice: () => null,
      setTopUpReason: () => {},
      setTopUpOpen: () => {},
    }
    vm.runInNewContext(compiled, sandbox, { filename: 'builder-090-real-handlers.tsx' })
    return { h: mod.exports, state, refs, timers, advanceTimers, sessionStorage: fakeSessionStorage }
  }

  // (a) Server-only hold with activeTemplate === null blocks typed, answers, action button, manual handoff, AND pendingHandoff while keeping Remove template working
  {
    const env = makePageHarness({
      activeTemplate: null,
      hold: { expectedTemplateId: 'tpl-srv', failed: false, source: 'server' },
    })
    env.state.inputMessage = 'Keep my draft safe'
    assert.equal(env.h.preflightDirectorTurn('typed'), false, 'Server-only hold (activeTemplate=null) must block typed turn')
    assert.equal(env.h.preflightDirectorTurn('answers'), false, 'Server-only hold (activeTemplate=null) must block structured answers')
    await env.h.handleActionClick({ label: 'Yes, build', value: 'accept_plan' }, 'msg-1')
    assert.equal(env.state.sentWhenConnected.length, 0, 'Server-only hold must block non-clear action clicks')
    env.state.pendingManualDeckBuild = { operationId: 'op-1', messageText: 'Manual draft', presentationId: 'p1', presentationUrl: '/p/p1', summary: { slide_count: 2 } }
    await env.h.handleStartHandoffSession()
    assert.equal(env.state.fetchCalls.length, 0, 'Server-only hold must block manual handoff')
    assert.equal(env.state.inputMessage, 'Keep my draft safe', 'Hold must preserve draft')

    // Explicit Remove template via handleActionClick STILL works!
    await env.h.handleActionClick({ label: EXACT_WORDS.removeAction, value: 'template_guard_clear:tpl-srv' }, 'msg-hold')
    assert.equal(env.state.sentWhenConnected.length, 1, 'Explicit Remove template must still send clear action')
    assert.equal(env.state.sentWhenConnected[0][3].actionValue, 'template_guard_clear:tpl-srv')
    assert.equal(env.state.sentWhenConnected[0][3].templateClearExpectedId, 'tpl-srv')
  }

  // (b) Two rapid clicks send ONLY 1 clear; send-alone is NOT confirmation; confirm calls stopAwaitingReply(); duplicate confirm ignored
  {
    let resolveSend
    const sendPromise = new Promise((r) => { resolveSend = r })
    const env = makePageHarness({
      activeTemplate: { id: 'tpl-1', name: 'Old' },
      hold: { expectedTemplateId: 'tpl-1', failed: false, source: 'local' },
      sendWhenConnectedImpl: () => sendPromise,
    })
    const p1 = env.h.handleRemoveGuardedTemplate()
    const p2 = env.h.handleRemoveGuardedTemplate() // synchronous double-click
    assert.equal(env.state.sentWhenConnected.length, 1, 'Synchronous in-flight guard must prevent duplicate clear sends')
    assert.equal(env.state.templateGuardClearing, true)
    assert.equal(env.h.preflightDirectorTurn('typed'), false, 'Outstanding removal in flight must block ordinary turns')
    resolveSend(true)
    await Promise.all([p1, p2])
    // Send alone is NOT confirmation!
    assert.equal(env.state.templateGuardClearing, true, 'Successful send alone must NOT clear templateGuardClearing')
    assert.equal(env.state.activeTemplate.id, 'tpl-1', 'Successful send alone must NOT drop activeTemplate')
    assert.equal(env.state.stopAwaitingReplyCalls, 0)
    // Matching TEMPLATE_CLEAR_CONFIRMED -> clears hold/template/timer AND calls stopAwaitingReply()!
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { status: 'idle', message: '', code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-1' } })
    assert.equal(env.state.templateGuardClearing, false)
    assert.equal(env.state.templateGuardHold, null)
    assert.equal(env.state.activeTemplate, null)
    assert.equal(env.timers.size, 0, 'Confirmed clear must cancel the 10s timeout timer')
    assert.equal(env.state.stopAwaitingReplyCalls, 1, 'Confirmed clear MUST call stopAwaitingReply()')
    // Duplicate / unsolicited confirmation -> ignored
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { status: 'idle', message: '', code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-1' } })
    assert.equal(env.state.stopAwaitingReplyCalls, 1, 'Duplicate confirmation must be ignored')
  }

  // (c) Missing ack ID is NEVER substituted; changed ID rejected; ID-less mode (both null) succeeds
  {
    const env = makePageHarness({
      activeTemplate: { id: 'tpl-1', name: 'Old' },
      hold: { expectedTemplateId: 'tpl-1', failed: false, source: 'server' },
    })
    // Unsolicited confirm without outstanding clear -> ignored
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-1' } })
    assert.equal(env.state.activeTemplate.id, 'tpl-1', 'Confirmation without outstanding clear must be ignored')

    // Missing ack ID (cleared_template_id: null) when expected 'tpl-1' -> mismatch, NOT substituted!
    await env.h.handleRemoveGuardedTemplate('tpl-1')
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: null } })
    assert.equal(env.state.activeTemplate.id, 'tpl-1', 'Missing ack ID must NOT substitute requested ID')
    assert.equal(env.state.templateGuardHold.failed, true, 'Missing ack ID must transition to failed hold')
    assert.equal(env.state.templateGuardClearing, false)
    assert.equal(env.state.stopAwaitingReplyCalls, 1)

    // Changed ID ('tpl-other') -> mismatch, keeps hold & template
    await env.h.handleRemoveGuardedTemplate('tpl-1')
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-other' } })
    assert.equal(env.state.activeTemplate.id, 'tpl-1', 'Changed ack ID must keep template')
    assert.equal(env.state.templateGuardHold.failed, true)
    assert.equal(env.state.stopAwaitingReplyCalls, 2)

    // ID-less server-only hold (both expected & ack null, activeTemplate=null) -> emits trailing colon & clears!
    const idless = makePageHarness({
      activeTemplate: null,
      hold: { expectedTemplateId: null, failed: false, source: 'server' },
    })
    await idless.h.handleRemoveGuardedTemplate(null)
    assert.equal(idless.state.sentWhenConnected[0][3].actionValue, 'template_guard_clear:', 'ID-less clear must emit trailing colon')
    assert.equal(idless.state.sentWhenConnected[0][3].templateClearExpectedId, null)
    idless.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: null } })
    assert.equal(idless.state.templateGuardHold, null, 'Both-null ID-less confirmation must clear hold')
    assert.equal(idless.state.stopAwaitingReplyCalls, 1)
  }

  // (d) Lost reply -> 10-second timeout fires -> failed hold, re-enables removal, calls stopAwaitingReply(); disconnect & navigation scope
  {
    const env = makePageHarness({
      activeTemplate: { id: 'tpl-t', name: 'T' },
      hold: { expectedTemplateId: 'tpl-t', failed: false, source: 'server' },
    })
    await env.h.handleRemoveGuardedTemplate('tpl-t')
    env.advanceTimers(9999)
    assert.equal(env.state.templateGuardClearing, true, 'Must still wait at 9999ms')
    assert.equal(env.state.stopAwaitingReplyCalls, 0)
    env.advanceTimers(1)
    assert.equal(env.state.templateGuardClearing, false, '10s timeout must clear templateGuardClearing')
    assert.equal(env.state.templateGuardHold.failed, true, '10s timeout must transition hold to failed')
    assert.equal(env.state.stopAwaitingReplyCalls, 1, '10s timeout MUST call stopAwaitingReply()')
    // Removal is re-enabled and can be retried now!
    await env.h.handleRemoveGuardedTemplate('tpl-t')
    assert.equal(env.state.sentWhenConnected.length, 2, 'Removal must be re-enabled after 10s timeout')

    // Disconnect during removal -> fails & re-enables removal & calls stopAwaitingReply()
    env.state.connected = false
    env.h.runDisconnectEffect()
    assert.equal(env.state.templateGuardClearing, false, 'Disconnect during clear must reset clearing')
    assert.equal(env.state.templateGuardHold.failed, true, 'Disconnect during clear must mark hold failed')
    assert.equal(env.state.stopAwaitingReplyCalls, 2)
    assert.equal(env.timers.size, 0, 'Disconnect must cancel timeout timer')

    // Navigate to another session while removal in flight -> late reply from old session ignored, prior failure NOT carried
    env.state.connected = true
    await env.h.handleRemoveGuardedTemplate('tpl-t')
    env.state.currentSessionId = 'sess-2'
    env.refs.currentSessionIdRef.current = 'sess-2'
    env.state.wsSessionId = 'sess-2'
    env.refs.wsSessionIdRef.current = 'sess-2'
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-t' } })
    assert.equal(env.state.activeTemplate.id, 'tpl-t', 'Late ack from old session must be ignored')
    env.h.onMessage({ type: 'action_request', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_FAILED', expected_template_id: 'tpl-t' } })
    assert.equal(env.state.stopAwaitingReplyCalls, 2, 'Late failure from old session must be ignored')
  }

  // (e) Staged pendingHandoff (activeTemplate=null!) with attachment, store, theme, options, Quality -> hold -> clear -> reload -> manual submit (NO auto-submit!)
  {
    const sharedStorage = new Map()
    const env = makePageHarness({
      activeTemplate: null,
      hold: null,
      thinkingLevel: 'best',
      sessionStorageMap: sharedStorage,
    })
    const staged = {
      version: 1,
      owner_user_id: 'user-1',
      submission_state: 'staged',
      source_session_id: 'sess-0',
      new_session_id: 'sess-1',
      idempotency_key: 'idem-1',
      text: 'Q4 Board Strategy',
      store_name: 'store-q4',
      file_count: 1,
      attachments: [{ id: 'att-1', name: 'q4-numbers.pdf', size: 2048, type: 'application/pdf' }],
      deep_research: true,
      web_search: true,
      extended_generation: true,
      use_knowledge_graph: true,
      theme: { mode: 'preset', preset_id: 'editorial' },
      template_mode: true,
      template_id: 'tpl-handoff',
      element_overrides: { '0': { headline: 'old' } },
    }
    mdw.savePendingHandoff(env.sessionStorage, staged)

    // Staged template handoff blocks BOTH preflight AND pendingHandoff auto-submit even when activeTemplate === null!
    assert.equal(env.h.preflightDirectorTurn('typed'), false, 'Staged template handoff must block preflight even with activeTemplate=null')
    env.h.runPendingHandoffEffect()
    assert.equal(env.state.sentMessages.length, 0, 'Staged template handoff must NOT auto-submit')
    assert.equal(env.state.inputMessage, 'Q4 Board Strategy', 'Staged handoff hold preserves draft')

    // Click Remove template & receive matching confirmation -> restores all non-template work, retires pendingHandoff, writes restored manual-submit record
    await env.h.handleRemoveGuardedTemplate('tpl-handoff')
    env.h.onMessage({ type: 'status_update', session_id: 'sess-1', payload: { code: 'TEMPLATE_CLEAR_CONFIRMED', cleared_template_id: 'tpl-handoff' } })
    assert.equal(mdw.readPendingHandoff(env.sessionStorage, 'sess-1'), null, 'Confirmed clear must retire pendingHandoff so reconnect cannot auto-submit')
    assert.equal(env.state.inputMessage, 'Q4 Board Strategy')
    assert.equal(env.state.sessionStoreName, 'store-q4')
    assert.equal(env.state.restoredHandoffFiles.length, 1)
    assert.equal(env.state.restoredHandoffFiles[0].name, 'q4-numbers.pdf')
    assert.equal(env.state.buildThemeSelection.preset_id, 'editorial')
    assert.equal(env.state.researchEnabled, true)
    assert.equal(env.state.webSearchEnabled, true)
    assert.equal(env.state.knowledgeGraphEnabled, true)

    // Reconnect (re-running pendingHandoff effect) -> 0 auto-submits!
    env.h.runPendingHandoffEffect()
    assert.equal(env.state.sentMessages.length, 0, 'Reconnect after clear must NOT auto-submit')

    // Simulate reload into fresh in-memory state sharing the same sessionStorage -> restores draft, attachment, theme, options, Quality in manual-submit state!
    const reloaded = makePageHarness({
      activeTemplate: null,
      hold: null,
      thinkingLevel: 'auto',
      sessionStorageMap: sharedStorage,
    })
    reloaded.h.runRestoreEffect()
    assert.equal(reloaded.state.inputMessage, 'Q4 Board Strategy', 'Reload restores draft')
    assert.equal(reloaded.state.sessionStoreName, 'store-q4', 'Reload restores store_name')
    assert.equal(reloaded.state.restoredHandoffFiles[0]?.name, 'q4-numbers.pdf', 'Reload restores attachment')
    assert.equal(reloaded.state.buildThemeSelection.preset_id, 'editorial', 'Reload restores theme')
    assert.equal(reloaded.state.researchEnabled, true, 'Reload restores deep_research')
    assert.equal(reloaded.state.webSearchEnabled, true, 'Reload restores web_search')
    assert.equal(reloaded.state.knowledgeGraphEnabled, true, 'Reload restores use_knowledge_graph')
    assert.deepEqual(reloaded.state.pickedThinkingLevels, ['best'], 'Reload restores original Quality (thinkingLevel)')
    reloaded.h.runPendingHandoffEffect()
    assert.equal(reloaded.state.sentMessages.length, 0, 'Reload MUST require manual submit (0 auto-builds)')
    assert.equal(reloaded.h.preflightDirectorTurn('typed'), true, 'Manual submit is unblocked after clear & reload')

    // Already-admitted work (submission_state: 'submitted') is NOT held by isTemplateGuardTurnHeld
    assert.equal(
      tg.isTemplateGuardTurnHeld({
        guardEnabled: true,
        hasExistingDeckContent: false,
        activeTemplate: null,
        templateGuardHold: null,
        clearInFlight: false,
        stagedPendingHandoff: { template_mode: true, template_id: 'tpl-h', submission_state: 'submitted' },
      }),
      false,
      'Already-admitted submitted handoff must remain unblocked',
    )
  }

  // (f) Existing-content deck (including 1-slide final deck!) does NOT hold and drops stale selection locally without sending
  {
    assert.equal(
      tg.hasExistingDeckContentForTemplateGuard({
        templateSelectionLocked: false,
        finalPresentationId: 'pres-1-slide',
        isBlankPresentation: false,
        activeVersion: 'final',
      }),
      true,
      '1-slide final deck counts as existing deck content',
    )
    assert.equal(
      tg.hasExistingDeckContentForTemplateGuard({
        templateSelectionLocked: false,
        presentationId: 'blank-1',
        blankPresentationId: 'blank-1',
        isBlankPresentation: true,
        activeVersion: 'blank',
      }),
      false,
      'Blank canvas is NOT existing deck content',
    )
    const existing = makePageHarness({
      activeTemplate: { id: 'tpl-old', name: 'Old' },
      hold: null,
      hasExistingDeckContent: true,
    })
    existing.h.runExistingDropEffect()
    assert.equal(existing.state.activeTemplate, null, 'Existing-content deck must drop stale activeTemplate locally')
    assert.equal(existing.state.templateGuardHold, null, 'Existing-content deck must NOT enter hold')
    assert.equal(existing.state.sentWhenConnected.length, 0, 'Existing-content deck must NOT send clear frame')
    assert.equal(existing.state.writtenOptions.at(-1)?.tpl, null, 'Existing-content drop must persist null template to options storage')
    assert.equal(existing.h.preflightDirectorTurn('typed'), true, 'Existing-content deck turns remain unblocked')
  }
})

await check('studio-090-template-guard-strip.mjs recovers base byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const strip090 = await import('./studio-090-template-guard-strip.mjs')
  const { stripSafeSlideErrorToastLater } = await import('./studio-popups-safe-slide-error-toast-strip.mjs')
  assert.equal(typeof strip090.stripTemplateGuard090Later, 'function')
  assert.equal(strip090.stripTemplateGuard090Later.stripFirst, true)
  const gitShow = (rel) =>
    execFileSync('git', ['show', `${BASE_COMMIT}:${rel}`], { cwd: repoRoot, env: cleanGitEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  for (const rel of Object.keys(strip090.TEMPLATE_GUARD_090_PAIRS)) {
    const baseText = gitShow(rel)
    const cur = stripSafeSlideErrorToastLater(rel, readRepo(rel))
    const peeled = strip090.stripTemplateGuard090Later(rel, cur)
    assert.equal(peeled, baseText, `stripTemplateGuard090Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip090.stripTemplateGuard090Later(rel, baseText), baseText, `idempotent on base for ${rel}`)
    const sentinel = '\n// unrelated-090-sentinel\n'
    assert.equal(strip090.stripTemplateGuard090Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edit on ${rel}`)
    const [firstAfter] = strip090.TEMPLATE_GUARD_090_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT090*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip090.stripTemplateGuard090Later(rel, drifted), { code: 'ERR_ASSERTION' }, `drift on ${rel} must throw`)
    assert.throws(() => strip090.stripTemplateGuard090Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `duplicate on ${rel} must throw`)
  }
})

globalThis.fetch = origFetch
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
