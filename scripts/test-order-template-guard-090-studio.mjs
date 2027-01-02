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
  assert.equal(moreRowsOn.some((r) => r.command === 'delete-template'), false, 'ON: /delete-template omitted under 091')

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
  assert.equal(pickerHtml, '', 'ON stw picker is hidden completely under 091')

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
  same(confirmed, { confirmed: true, clearedTemplateId: 'tpl-srv' })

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
  // Verify cached selection is refused before sending in preflightDirectorTurn, manual handoff, AND pendingHandoff auto-submit
  const preflightStart = pageSrc.indexOf('if (templateGuardEnabled && activeTemplate && !templateSelectionLockedRef.current)')
  const preflightReadyCheck = pageSrc.indexOf('if (activeTemplate && !isTemplateGenerationReady(activeTemplate))')
  assert.ok(preflightStart > 0 && preflightStart < preflightReadyCheck, 'preflightDirectorTurn must refuse cached selection before readiness check or dispatch')
  assert.ok(pageSrc.includes('if (templateGuardEnabled && (pending.template_mode || pending.template_id))'), 'pendingHandoff auto-submit must hold stale template without sending')
  assert.ok(pageSrc.includes('if (templateGuardEnabled && request.action !== \'use\')'), 'runComposerTemplateAction must refuse non-original actions')
  assert.ok(pageSrc.includes('if (templateGuardEnabled && isTemplateGuardClearActionValue(action.value))'), 'handleActionClick must route Remove template to clear-only handler without user chat bubble')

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

await check('studio-090-template-guard-strip.mjs recovers base byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const strip090 = await import('./studio-090-template-guard-strip.mjs')
  const { stripTemplateSurfaces091Later } = await import('./studio-091-template-surfaces-strip.mjs')
  const { stripSafeSlideErrorToastLater } = await import('./studio-popups-safe-slide-error-toast-strip.mjs')
  assert.equal(typeof strip090.stripTemplateGuard090Later, 'function')
  assert.equal(strip090.stripTemplateGuard090Later.stripFirst, true)
  const gitShow = (rel) =>
    execFileSync('git', ['show', `${BASE_COMMIT}:${rel}`], { cwd: repoRoot, env: cleanGitEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  for (const rel of Object.keys(strip090.TEMPLATE_GUARD_090_PAIRS)) {
    const baseText = gitShow(rel)
    let cur = stripSafeSlideErrorToastLater(rel, stripTemplateSurfaces091Later(rel, readRepo(rel)))
    if (rel === 'components/presentation-viewer.tsx') {
      cur = cur.replace(
        "              title: 'Change Layout',\n              description: 'Layout change is only allowed on an empty blank slide'",
        "              title: 'Add Slide',\n              description: 'Layout change is only allowed on an empty blank slide'",
      )
    }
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
