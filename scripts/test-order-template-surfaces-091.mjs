#!/usr/bin/env node
/**
 * Piece 091 Studio offline proof suite (CA2-2601 §E — Close template entry points).
 * Reuses Piece 090's switch NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1 === "true" ONLY (no extra switch).
 * Pure offline Node tests with synthetic stores/stubs, zero Chrome/Playwright/live/DB/paid calls.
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

const FLAG = 'NEXT_PUBLIC_STUDIO_TEMPLATE_GUARD_V1'
const BASE_COMMIT = '4c8fbfc7d9a21335d3eac813fa5f1b486c04c37b'
const NONLITERAL = [undefined, '', 'false', 'TRUE', 'True', '1', '0', ' true', 'true ', 'yes', 'on', 'enabled']

// Block real network calls
const origFetch = globalThis.fetch
globalThis.fetch = async () => {
  throw new Error('091 offline test: unexpected real fetch() call')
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

const passthrough = (tag = 'div') => ({ children, ...rest }) => React.createElement(tag, rest, children)

const radixDialogStub = {
  Root: ({ children }) => React.createElement('div', { 'data-dialog': 'root' }, children),
  Trigger: ({ children }) => React.createElement('span', { 'data-dialog': 'trigger' }, children),
  Portal: ({ children }) => React.createElement('div', { 'data-dialog': 'portal' }, children),
  Overlay: () => React.createElement('div', { 'data-dialog': 'overlay' }),
  Content: ({ children, ...rest }) => React.createElement('div', { 'data-dialog': 'content', ...rest }, children),
  Title: ({ children, ...rest }) => React.createElement('h2', rest, children),
}

const uiStubs = {
  'lucide-react': iconProxy,
  'next/link': { __esModule: true, default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children) },
  '@radix-ui/react-dialog': radixDialogStub,
  '@radix-ui/react-popover': {
    Root: ({ children }) => React.createElement('div', { 'data-popover': 'root' }, children),
    Trigger: ({ children }) => React.createElement('span', { 'data-popover': 'trigger' }, children),
    Portal: ({ children }) => React.createElement('div', { 'data-popover': 'portal' }, children),
    Content: ({ children, ...rest }) => React.createElement('div', { 'data-popover': 'content', ...rest }, children),
  },
  '@/components/ui/popover': {
    Popover: ({ children }) => React.createElement('div', { 'data-popover': 'root' }, children),
    PopoverTrigger: ({ children }) => React.createElement('span', { 'data-popover': 'trigger' }, children),
    PopoverContent: ({ children }) => React.createElement('div', { 'data-popover': 'content' }, children),
  },
  '@/components/ui/dropdown-menu': {
    DropdownMenu: ({ children }) => React.createElement('div', { 'data-dd': 'root' }, children),
    DropdownMenuTrigger: ({ children }) => React.createElement('span', { 'data-dd': 'trigger' }, children),
    DropdownMenuContent: ({ children }) => React.createElement('div', { 'data-dd': 'content' }, children),
    DropdownMenuItem: ({ children, ...rest }) => React.createElement('button', { type: 'button', ...rest }, children),
    DropdownMenuSeparator: () => React.createElement('hr', { 'data-dd': 'sep' }),
  },
  '@/components/ui/button': { Button: ({ children, ...rest }) => React.createElement('button', { type: 'button', ...rest }, children) },
  '@/components/ui/card': {
    Card: passthrough('div'),
    CardContent: passthrough('div'),
    CardDescription: passthrough('p'),
    CardHeader: passthrough('div'),
    CardTitle: passthrough('h3'),
  },
  '@/components/ui/input': { Input: (props) => React.createElement('input', props) },
  '@/components/ui/label': { Label: passthrough('label') },
  '@/components/ui/textarea': { Textarea: (props) => React.createElement('textarea', props) },
  '@/components/ui/tabs': {
    Tabs: passthrough('div'),
    TabsContent: passthrough('div'),
    TabsList: passthrough('div'),
    TabsTrigger: passthrough('button'),
  },
  '@/components/ui/alert': { Alert: passthrough('div'), AlertDescription: passthrough('p') },
  '@/components/ui/badge': { Badge: passthrough('span') },
  'framer-motion': {
    motion: new Proxy({}, { get: (_t, tag) => ({ children, ...rest }) => React.createElement(String(tag), rest, children) }),
  },
}

// ============================================================================
// 1. Switch reuse, Deckster catalogue rule & slash-command interceptor
// ============================================================================
console.log('1. Switch reuse (090 flag ONLY), Deckster catalogue rule & typed slash command guard')

await check('lib/studio-template-guard.ts exposes 091 catalogue + slash helpers on 090 switch only (no extra switch)', async () => {
  for (const val of NONLITERAL) {
    const env = val === undefined ? {} : { [FLAG]: val }
    const { load } = makeLoader({ env })
    const g = load('lib/studio-template-guard.ts')
    assert.equal(g.isStudioTemplateGuardEnabled(), false, `flag=${JSON.stringify(val)} must be OFF`)
    assert.equal(g.hasDecksterTemplateCatalogue(), false, 'Deckster catalogue is empty today')
    assert.equal(g.shouldHideStudioTemplatesSurface(), false, `flag=${JSON.stringify(val)} must NOT hide surface`)
  }

  // Bare VM with no process
  const src = readRepo('lib/studio-template-guard.ts')
  const code = compileTs('lib/studio-template-guard.ts', src)
  const mod = { exports: {} }
  vm.runInNewContext(code, { module: mod, exports: mod.exports, Object, Array, String, Boolean, RegExp })
  assert.equal(mod.exports.isStudioTemplateGuardEnabled(), false, 'bare VM without process must be OFF')
  assert.equal(mod.exports.shouldHideStudioTemplatesSurface(), false, 'bare VM must not hide surface')

  // Guard ON
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const g = load('lib/studio-template-guard.ts')
  assert.equal(g.isStudioTemplateGuardEnabled(), true)
  assert.equal(g.hasDecksterTemplateCatalogue(), false)
  assert.equal(g.shouldHideStudioTemplatesSurface(), true)
  assert.equal(typeof g.TEMPLATE_GUARD_COMMAND_UNAVAILABLE, 'string')
  assert.ok(g.TEMPLATE_GUARD_COMMAND_UNAVAILABLE.length > 0)

  // All 5 typed slash forms caught (bare, with name/arg, uppercase, leading space, mid-text)
  for (const cmd of [
    '/template',
    '  /template  ',
    '/template Quarterly Board',
    '/template clear',
    '/template stop',
    '/TEMPLATE Sales Deck',
    '/template-mode',
    '/template-mode on',
    '/template-mode off',
    '/switch-template Q4 Review',
    '/switch-template',
    '/delete-template Old Deck',
    '/delete-template',
    'please run /template Foo',
  ]) {
    assert.equal(g.isBlockedTemplateSlashCommand(cmd), true, `Must block typed slash form: ${cmd}`)
  }

  // Ordinary prompts & unrelated commands NOT blocked
  for (const okPrompt of [
    'Create a 10-slide Q4 product review deck',
    'Use a clean corporate template style',
    '/theme dark',
    '/export pdf',
    '/delete-theme My Brand',
    'Compare /template/v2 with /template/v3 endpoints',
    '',
  ]) {
    assert.equal(g.isBlockedTemplateSlashCommand(okPrompt), false, `Must NOT block normal text: ${okPrompt}`)
  }
})

// ============================================================================
// 2. Rail, 390px Phone Tab Bar, Welcome Stage, First-Run Actions
// ============================================================================
console.log('2. StudioRail, StudioPhoneTabBar (390px), StudioWelcomeStage & StudioFirstRunActions')

await check('StudioRail hides Templates under guard ON (code preserves future Deckster catalogue entry), keeps OFF parity', async () => {
  const renderRail = (env) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        'next/navigation': { usePathname: () => '/builder' },
        '@/components/user-profile-menu': { UserProfileMenu: () => React.createElement('div', { 'data-profile': 'true' }) },
        '@/components/layout/studio-navigation-hint': { StudioNavigationHint: ({ children }) => children },
      },
    })
    const { StudioRail } = load('components/layout/studio-rail.tsx')
    return renderToStaticMarkup(React.createElement(StudioRail))
  }

  const htmlOn = renderRail({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' })
  assert.equal(htmlOn.includes('/studio/templates'), false, 'ON: StudioRail must omit /studio/templates')
  assert.equal(htmlOn.includes('aria-label="Templates"'), false, 'ON: StudioRail must omit Templates label')
  assert.ok(htmlOn.includes('/dashboard'), 'ON: StudioRail keeps Decks')
  assert.ok(htmlOn.includes('/studio/themes'), 'ON: StudioRail keeps Themes & brand')
  assert.ok(htmlOn.includes('/knowledge'), 'ON: StudioRail keeps Knowledge')
  assert.ok(htmlOn.includes('/studio/intelligence'), 'ON: StudioRail keeps Intelligence')
  assert.ok(htmlOn.includes('/studio/details'), 'ON: StudioRail keeps Your details')

  const htmlOff = renderRail({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' })
  assert.ok(htmlOff.includes('/studio/templates'), 'OFF: StudioRail restores /studio/templates')
  assert.ok(htmlOff.includes('aria-label="Templates"'), 'OFF: StudioRail restores Templates label')

  // Code still preserves the Templates entry for Deckster's future catalogue
  const railSrc = readRepo('components/layout/studio-rail.tsx')
  assert.ok(railSrc.includes('/studio/templates'), 'StudioRail code preserves /studio/templates for future Deckster catalogue')
  assert.ok(railSrc.includes('shouldHideStudioTemplatesSurface'), 'StudioRail checks Deckster catalogue / guard rule')
})

await check('StudioPhoneTabBar (390px) hides Templates tab (4 unclipped tabs, no More leak), keeps OFF parity', async () => {
  const renderPhone = (env) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        'next/navigation': { usePathname: () => '/dashboard', useRouter: () => ({ push() {} }) },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1', email: 'u1@example.com' } }) },
        '@/components/user-profile-menu': { UserProfileMenu: () => React.createElement('div', { 'data-profile': 'true' }) },
      },
    })
    const { StudioPhoneTabBar } = load('components/layout/studio-phone-tab-bar.tsx')
    return renderToStaticMarkup(React.createElement(StudioPhoneTabBar))
  }

  const htmlOn = renderPhone({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_PHONE_SHELL: 'true' })
  assert.equal(htmlOn.includes('/studio/templates'), false, 'ON: phone tab bar must omit /studio/templates')
  assert.equal(htmlOn.includes('data-studio-phone-tab="templates"'), false, 'ON: phone tab bar must omit templates tab')
  const tabsOn = [...htmlOn.matchAll(/data-studio-phone-tab="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(tabsOn, ['studio', 'decks', 'themes', 'more'], 'ON: 390px phone bar shows exactly 4 balanced tabs')
  // Verify CSS flex sizing accommodates 4 tabs at 390px without clipping (4 * 44px = 176px <= 390px)
  const phoneCss = readRepo('components/layout/studio-phone-shell.css')
  assert.ok(phoneCss.includes('flex: 1 1 0'), 'Phone tabs distribute width evenly across 390px')
  assert.ok(phoneCss.includes('min-width: 44px'), 'Phone tabs preserve accessible tap width')

  const htmlOff = renderPhone({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_PHONE_SHELL: 'true' })
  const tabsOff = [...htmlOff.matchAll(/data-studio-phone-tab="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(tabsOff, ['studio', 'decks', 'templates', 'themes', 'more'], 'OFF: phone bar preserves all 5 tabs')
})

await check('StudioWelcomeStage and StudioFirstRunActions hide Explore templates, keep Import a PowerPoint, zero empty separators', async () => {
  const renderWelcome = (env) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        '@/components/studio-intro-replay': { StudioIntroReplay: () => React.createElement('button', { type: 'button' }, 'Replay intro') },
        '@/components/builder/studio-introduction': { StudioIntroductionButton: () => React.createElement('button', { type: 'button' }, 'Replay intro') },
      },
    })
    const { StudioWelcomeStage } = load('components/builder/studio-welcome-stage.tsx')
    const { StudioFirstRunActions } = load('components/builder/studio-first-run-actions.tsx')
    return {
      welcome: renderToStaticMarkup(React.createElement(StudioWelcomeStage)),
      firstRun: renderToStaticMarkup(React.createElement(StudioFirstRunActions, { onStartBlank: () => {} })),
    }
  }

  const on = renderWelcome({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_DECK_IMPORT: 'true' })
  assert.equal(on.welcome.includes('Explore templates'), false, 'ON: StudioWelcomeStage hides Explore templates')
  assert.equal(on.welcome.includes('/studio/templates'), false, 'ON: StudioWelcomeStage omits /studio/templates link')
  assert.ok(on.welcome.includes('Import a PowerPoint'), 'ON: StudioWelcomeStage preserves Import a PowerPoint')
  assert.ok(on.welcome.includes('Start with a conversation'), 'ON: StudioWelcomeStage preserves Start with a conversation')
  assert.equal(on.welcome.includes('<hr'), false, 'ON: StudioWelcomeStage has zero empty separators')

  assert.equal(on.firstRun.includes('Explore templates'), false, 'ON: StudioFirstRunActions hides Explore templates')
  assert.equal(on.firstRun.includes('/studio/templates'), false, 'ON: StudioFirstRunActions omits /studio/templates link')
  assert.ok(on.firstRun.includes('Import a PowerPoint'), 'ON: StudioFirstRunActions preserves Import a PowerPoint')
  assert.ok(on.firstRun.includes('Start on a blank canvas'), 'ON: StudioFirstRunActions preserves Start on a blank canvas')
  assert.equal(on.firstRun.includes('<hr'), false, 'ON: StudioFirstRunActions has zero empty separators')

  const off = renderWelcome({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_DECK_IMPORT: 'true' })
  assert.ok(off.welcome.includes('Explore templates'), 'OFF: StudioWelcomeStage keeps Explore templates')
  assert.ok(off.firstRun.includes('Explore templates'), 'OFF: StudioFirstRunActions keeps Explore templates')
})

// ============================================================================
// 3. Chat +, all 5 slash forms, typed commands blocked, toolbar pickers hidden
// ============================================================================
console.log('3. Chat +, 5 slash forms (zero hidden requests), typed commands blocked & toolbar pickers hidden')

await check('All 5 slash forms (/template, /template <name>, /template-mode, /switch-template, /delete-template) filtered even with active/saved templates; OFF parity preserved', async () => {
  const { load: loadOn } = makeLoader({ env: { [FLAG]: 'true' } })
  const cmdOn = loadOn('lib/studio-chat-commands.ts')
  const wsOn = loadOn('lib/studio-chat-parity-workspace.ts')
  const moreOn = loadOn('lib/studio-chat-parity-more.ts')

  // 1. /template bare & with arg in studio-chat-commands.ts
  assert.equal(cmdOn.commandRows({ kind: 'command', start: 0, name: '', arg: null }).some((r) => r.id === 'template'), false, 'ON: / hides template')
  assert.equal(cmdOn.commandRows({ kind: 'command', start: 0, name: 'template', arg: null }).length, 0, 'ON: /template has 0 rows')
  assert.equal(cmdOn.commandRows({ kind: 'command', start: 0, name: 'template', arg: 'Board' }).length, 0, 'ON: /template Board has 0 rows')
  const resolvedTpl = cmdOn.resolveCommand('template', null, {
    deck: { open: true, slide: 1 },
    stop: { visible: false, enabled: false },
    undoOn: false,
    exportOn: false,
    themeBlocked: null,
    template: { available: true, blocked: null },
    modelOn: false,
    research: { locked: false },
  })
  assert.equal(resolvedTpl.kind, 'decline', 'ON: direct resolveCommand("template") declines')

  // 2. /template (bare & with name) + /template-mode in studio-chat-parity-workspace.ts EVEN WITH active stale template + saved items!
  const wsEnvWithActive = {
    state: {
      kg: null,
      template: { builder: true, active: { id: 'tpl-stale', name: 'Board Deck' }, locked: false, running: false },
      mode: { builder: true, on: false, available: true, blocked: null },
      pane: null,
      introReady: null,
      intro: null,
      notes: null,
      theme: null,
      history: null,
    },
    draft: false,
    templates: { status: 'ready', items: [{ id: 'tpl-1', name: 'Board Deck', pick: { id: 'tpl-1', name: 'Board Deck' }, ready: true, why: null }] },
    templateBlocked: null,
  }
  assert.equal(wsOn.workspaceRows({ name: '', arg: null }, wsEnvWithActive).some((r) => r.command === 'template' || r.command === 'template-mode'), false, 'ON: workspaceRows hides /template and /template-mode even when active template exists')
  assert.equal(wsOn.workspaceRows({ name: 'template', arg: '' }, wsEnvWithActive).length, 0, 'ON: /template <empty> returns 0 rows')
  assert.equal(wsOn.workspaceRows({ name: 'template', arg: 'Board' }, wsEnvWithActive).length, 0, 'ON: /template <name> returns 0 rows')
  assert.equal(wsOn.workspaceRows({ name: 'template', arg: 'clear' }, wsEnvWithActive).length, 0, 'ON: /template clear returns 0 rows (use 090 Remove template instead)')
  assert.equal(wsOn.workspaceRows({ name: 'template-mode', arg: null }, wsEnvWithActive).length, 0, 'ON: /template-mode bare returns 0 rows')
  assert.equal(wsOn.workspaceRows({ name: 'template-mode', arg: 'on' }, wsEnvWithActive).length, 0, 'ON: /template-mode on returns 0 rows')

  // 3. /switch-template & /delete-template in studio-chat-parity-more.ts (bare & with arg)
  const moreEnv = {
    themes: { status: 'ready', items: [{ id: 'th1', name: 'Corporate' }] },
    templates: { status: 'ready', items: [{ id: 'tpl-1', name: 'Board Deck', why: null }] },
    model: null,
    modelOn: false,
    match: [{ templateId: 'tpl-1', name: 'Board Deck', inUse: false }],
    flags: { themeDelete: true, templateDelete: true, ask: false },
    checkQuestion: (q) => ({ ok: true, question: q }),
  }
  const allMoreOn = moreOn.moreRows({ name: '', arg: null }, moreEnv)
  assert.equal(allMoreOn.some((r) => r.command === 'switch-template'), false, 'ON: /switch-template omitted')
  assert.equal(allMoreOn.some((r) => r.command === 'delete-template'), false, 'ON: /delete-template omitted')
  assert.ok(allMoreOn.some((r) => r.command === 'delete-theme'), 'ON: /delete-theme preserved')
  assert.equal(moreOn.moreRows({ name: 'switch-template', arg: 'Board' }, moreEnv).length, 0, 'ON: /switch-template <name> returns 0 rows')
  assert.equal(moreOn.moreRows({ name: 'delete-template', arg: 'Board' }, moreEnv).length, 0, 'ON: /delete-template <name> returns 0 rows')

  // Defense-in-depth on emitMoreCommand
  moreOn.setMoreLive({
    env: () => moreEnv,
    building: () => false,
    viewer: () => null,
    handoff: () => { throw new Error('must not write handoff under guard ON') },
    go: () => { throw new Error('must not navigate under guard ON') },
    openTab: () => { throw new Error('must not open tab under guard ON') },
    pressPublish: () => 'missing',
    switchTemplate: () => { throw new Error('must not switchTemplate under guard ON') },
  })
  const delRes = await moreOn.emitMoreCommand({ more: true, name: 'delete-template', template: { id: 'tpl-1', name: 'Board Deck' } })
  assert.equal(delRes.ok, false, 'ON: direct emitMoreCommand(delete-template) refuses')
  const swRes = await moreOn.emitMoreCommand({ more: true, name: 'switch-template', templateId: 'tpl-1', label: 'Board Deck' })
  assert.equal(swRes.ok, false, 'ON: direct emitMoreCommand(switch-template) refuses')
  moreOn.setMoreLive(null)

  // 4. Zero hidden listTemplates() requests from hooks on /template <name> and /delete-template <name>
  const wsHookSrc = readRepo('components/builder/chat/studio-chat-parity-workspace.tsx')
  assert.ok(wsHookSrc.includes('isStudioTemplateGuardEnabled'), 'studio-chat-parity-workspace.tsx must guard listTemplates behind isStudioTemplateGuardEnabled')
  const moreHookSrc = readRepo('components/builder/chat/studio-chat-parity-more.tsx')
  assert.ok(moreHookSrc.includes('!isStudioTemplateGuardEnabled()') && moreHookSrc.includes('askTemplates'), 'studio-chat-parity-more.tsx must gate askTemplates behind !isStudioTemplateGuardEnabled()')

  // OFF parity: all 5 slash forms return rows
  const { load: loadOff } = makeLoader({ env: { [FLAG]: 'false' } })
  const cmdOff = loadOff('lib/studio-chat-commands.ts')
  const wsOff = loadOff('lib/studio-chat-parity-workspace.ts')
  const moreOff = loadOff('lib/studio-chat-parity-more.ts')
  assert.equal(cmdOff.commandRows({ kind: 'command', start: 0, name: '', arg: null }).some((r) => r.id === 'template'), true, 'OFF: /template kept')
  assert.equal(wsOff.workspaceRows({ name: '', arg: null }, wsEnvWithActive).some((r) => r.command === 'template-mode'), true, 'OFF: /template-mode kept')
  assert.equal(wsOff.workspaceRows({ name: 'template', arg: 'Board' }, wsEnvWithActive).length > 0, true, 'OFF: /template <name> kept')
  assert.equal(moreOff.moreRows({ name: '', arg: null }, moreEnv).some((r) => r.command === 'switch-template'), true, 'OFF: /switch-template kept')
  assert.equal(moreOff.moreRows({ name: '', arg: null }, moreEnv).some((r) => r.command === 'delete-template'), true, 'OFF: /delete-template kept')
})

await check('Chat + omits Template (even with COMPOSER_LIBRARY ON), keeps Theme & Attach with no empty separator, typed slash commands never start a build, 090 Remove template kept', async () => {
  const chatInputSrc = readRepo('components/builder/chat-input.tsx')
  assert.ok(
    chatInputSrc.includes('v2HasTemplates = templateGuardEnabled ? false :'),
    'chat-input.tsx must set v2HasTemplates = false when templateGuardEnabled is true (even when onOpenComposerLibrary exists)',
  )
  assert.ok(
    chatInputSrc.includes('!templateGuardEnabled && ((templateBuilderEnabled && onSelectTemplate) || onOpenComposerLibrary)'),
    'chat-input.tsx classic toolbar must hide TemplatePicker when templateGuardEnabled is true',
  )
  assert.ok(
    chatInputSrc.includes('isBlockedTemplateSlashCommand'),
    'chat-input.tsx guardedSubmit must intercept typed template slash commands before onSubmit',
  )
  assert.ok(
    chatInputSrc.includes('templateGuardNotice') && chatInputSrc.includes('onRemoveGuardedTemplate'),
    'chat-input.tsx preserves 090 explicit stale-selection removal banner',
  )

  const pageSrc = readRepo('app/builder/page.tsx')
  const sendIdx = pageSrc.indexOf('const handleSendMessage = useCallback')
  const preflightCallIdx = pageSrc.indexOf("preflightDirectorTurn('typed'", sendIdx)
  assert.ok(sendIdx > 0 && preflightCallIdx > sendIdx, 'Located handleSendMessage')
  assert.ok(
    pageSrc.slice(sendIdx, preflightCallIdx).includes('isBlockedTemplateSlashCommand'),
    'app/builder/page.tsx handleSendMessage must refuse typed template slash commands before preflight/createSession/WS send',
  )
  assert.ok(
    pageSrc.includes("!templateGuardEnabled && workflowAction === 'templates'"),
    'app/builder/page.tsx must not open workflowAction===templates dialog when guard is ON',
  )

  // Render StudioChatV2Box directly with templatePicker: null (what ChatInput passes under guard ON)
  const { load } = makeLoader({
    env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' },
    stubs: {
      ...uiStubs,
      'react-dom': { createPortal: (node) => node },
      '@/hooks/use-studio-companion': {
        useStudioCompanion: () => ({ id: 'maya', name: 'Maya', photo: '/maya.png' }),
        companionWords: () => ({}),
      },
    },
  })
  const { StudioChatV2Box } = load('components/builder/chat-v2/studio-chat-v2-box.tsx')
  const htmlV2 = renderToStaticMarkup(React.createElement(StudioChatV2Box, {
    text: '',
    onText: () => {},
    textareaRef: () => {},
    placeholder: 'Ask Maya',
    textareaDisabled: false,
    onKeyDown: () => {},
    onSubmit: () => {},
    sendDisabled: true,
    loading: false,
    files: [],
    onRemoveFile: () => {},
    attach: { full: false, onFiles: () => {}, prepare: async () => {} },
    themePicker: { label: 'Auto', open: false, onOpenChange: () => {}, disabled: false, body: React.createElement('div', null, 'Themes') },
    templatePicker: null,
    sources: { web: false, deep: false, knowledge: false, onWeb: () => {}, onDeep: () => {}, onKnowledge: () => {}, locked: false, showKnowledge: false, knowledgeAccess: 'ready', onKnowledgeAccess: () => {} },
    account: 'u1',
    deck: 's1',
    ready: true,
  }))
  assert.equal(htmlV2.includes('data-studio-chat-v2-row="template"'), false, 'ON: Chat + omits Template row')
  assert.ok(htmlV2.includes('data-studio-chat-v2-row="theme"'), 'ON: Chat + keeps Theme row')
  assert.ok(htmlV2.includes('data-studio-chat-v2-row="files"'), 'ON: Chat + keeps Attach files row')
  // Exactly one separator between Attach files and Theme (never empty/trailing)
  assert.equal((htmlV2.match(/data-studio-chat-v2-rule="true"/g) || []).length, 2, 'Exactly 1 + menu divider (Attach|Theme) + 1 Speed menu divider (no empty dividers)')
})

await check('Toolbar picker hidden across BOTH standard toolbar and alternate StudioTemplatePicker workspace paths (zero hidden composer requests)', async () => {
  const viewerSrc = readRepo('components/presentation-viewer.tsx')
  assert.ok(
    viewerSrc.includes("templateBuilderEnabled && !templateGuardToolbarEnabled ?"),
    'presentation-viewer.tsx standard toolbar Template menu must hide when templateGuardToolbarEnabled is true (even if templateIngestEnabled is true)',
  )
  assert.ok(
    viewerSrc.includes("studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' && !templateGuardToolbarEnabled ?"),
    'presentation-viewer.tsx alternate workspace StudioTemplatePicker must hide when templateGuardToolbarEnabled is true',
  )

  // Direct render of StudioTemplatePicker under guard ON -> returns empty markup and triggers 0 loadComposerTemplates calls
  let composerLoadCalls = 0
  const renderStwPicker = (env) => {
    const reactWithSync = { ...React, useSyncExternalStore: (_s, get) => get() }
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        react: reactWithSync,
        '@/lib/studio-composer-popups': {
          composerTemplateActions: () => [{ action: 'use', label: 'Use original' }],
          composerTemplateSlideCount: () => 5,
          loadComposerTemplates: async () => { composerLoadCalls += 1; return [] },
          templateLibraryTarget: () => null,
        },
        '@/hooks/use-studio-template-match': {
          useStudioTemplateGroupShown: () => false,
          useStudioTemplatePickerRequest: () => {},
          useStudioTemplateMatch: () => ({ frame: null, rows: [], switchTemplate() {} }),
        },
        './shared': {
          SlideView: () => null,
          uploadedAgo: () => 'now',
          useTemplateWorkspaceRecords: () => [],
          useTemplateWorkspaceSnapshots: () => [],
          useTemplateWorkspaceUserKey: () => 'u1',
        },
      },
    })
    const { StudioTemplatePicker } = load('components/studio-template-workspace/picker.tsx')
    return renderToStaticMarkup(React.createElement(StudioTemplatePicker, {
      onUploadTemplate: () => {},
      onSaveTemplate: () => {},
      onComposerTemplateAction: () => {},
      onOpenComposerLibrary: () => {},
    }))
  }

  const pickerOn = renderStwPicker({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' })
  assert.equal(pickerOn, '', 'ON: StudioTemplatePicker renders nothing')
  assert.equal(composerLoadCalls, 0, 'ON: StudioTemplatePicker makes 0 composer library requests')

  const pickerOff = renderStwPicker({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' })
  assert.ok(pickerOff.includes('data-studio-template-picker-trigger="true"'), 'OFF: StudioTemplatePicker renders trigger')
})

// ============================================================================
// 4. Direct /studio/templates redirect before any library request (saved rows + empty account)
// ============================================================================
console.log('4. Direct /studio/templates redirects to /dashboard before any library request (saved rows & empty account)')

await check('app/(app)/studio/templates/{page,layout}.tsx redirect to /dashboard before library mount/request when ON; OFF renders workspace', async () => {
  const testRoute = async (rel, env, { savedUserRows = [] } = {}) => {
    const redirects = []
    let libraryRequests = 0
    let workspaceRendered = 0
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        'next/navigation': {
          redirect: (to) => {
            redirects.push(to)
            const e = new Error(`NEXT_REDIRECT:${to}`)
            e.digest = `NEXT_REDIRECT;replace;${to}`
            throw e
          },
          notFound: () => { throw new Error('NEXT_NOT_FOUND') },
        },
        '@/components/studio-libraries/access': { requireStudioLibraryAccess: () => {} },
        '@/components/studio-libraries/library-account-boundary': {
          StudioLibraryAccountBoundary: ({ children }) => React.createElement('div', { 'data-boundary': 'true' }, children),
        },
        '@/components/studio-libraries/templates-workspace': {
          TemplatesWorkspace: () => {
            workspaceRendered += 1
            libraryRequests += 1
            return React.createElement('div', { 'data-templates-workspace': String(savedUserRows.length) })
          },
        },
        '@/components/studio-template-workspace/entry': {
          StudioTemplateWorkspaceLibrary: () => {
            libraryRequests += 1
            return React.createElement('div', { 'data-stw-library': 'true' })
          },
        },
        '@/components/studio-sections-v2/templates/entry': {
          Sv2TemplatesEntry: () => {
            workspaceRendered += 1
            libraryRequests += 1
            return React.createElement('div', { 'data-sv2-templates': String(savedUserRows.length) })
          },
        },
      },
    })
    const mod = load(rel)
    let html = ''
    try {
      const el = await mod.default({ children: React.createElement('div', { 'data-child': 'true' }) })
      html = renderToStaticMarkup(el)
    } catch (err) {
      if (!String(err?.message || '').startsWith('NEXT_REDIRECT:')) throw err
    }
    return { redirects, libraryRequests, workspaceRendered, html }
  }

  // ON + saved user rows (saved user items DO NOT count as a Deckster catalogue!)
  const pageOnSaved = await testRoute('app/(app)/studio/templates/page.tsx', {
    [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true',
  }, { savedUserRows: [{ id: 'u-tpl-1', name: 'User Saved Deck' }] })
  assert.deepEqual(pageOnSaved.redirects, ['/dashboard'], 'ON + saved rows: page redirects to /dashboard')
  assert.equal(pageOnSaved.libraryRequests, 0, 'ON + saved rows: ZERO library requests')
  assert.equal(pageOnSaved.workspaceRendered, 0, 'ON + saved rows: workspace never mounts')

  // ON + empty account
  const pageOnEmpty = await testRoute('app/(app)/studio/templates/page.tsx', {
    [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  }, { savedUserRows: [] })
  assert.deepEqual(pageOnEmpty.redirects, ['/dashboard'], 'ON + empty account: page redirects to /dashboard')
  assert.equal(pageOnEmpty.libraryRequests, 0, 'ON + empty account: ZERO library requests')

  // ON + SV2 templates layout
  const layoutOnSv2 = await testRoute('app/(app)/studio/templates/layout.tsx', {
    [FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: 'true',
  }, { savedUserRows: [{ id: 'u-tpl-1', name: 'User Saved Deck' }] })
  assert.deepEqual(layoutOnSv2.redirects, ['/dashboard'], 'ON + SV2 layout: redirects to /dashboard before Sv2TemplatesEntry')
  assert.equal(layoutOnSv2.libraryRequests, 0, 'ON + SV2 layout: ZERO library requests')

  // OFF parity: page & SV2 layout render normally without redirect
  const pageOff = await testRoute('app/(app)/studio/templates/page.tsx', {
    [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  }, { savedUserRows: [{ id: 'u-tpl-1', name: 'User Saved Deck' }] })
  assert.deepEqual(pageOff.redirects, [], 'OFF: page does not redirect')
  assert.equal(pageOff.workspaceRendered, 1, 'OFF: page mounts TemplatesWorkspace')

  const layoutOffSv2 = await testRoute('app/(app)/studio/templates/layout.tsx', {
    [FLAG]: 'false', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: 'true',
  }, { savedUserRows: [] })
  assert.deepEqual(layoutOffSv2.redirects, [], 'OFF + SV2 layout: does not redirect')
  assert.equal(layoutOffSv2.workspaceRendered, 1, 'OFF + SV2 layout: mounts Sv2TemplatesEntry')
})

// ============================================================================
// 5. Public /templates, next.config.mjs, /bring (v3/v3-uat/v4), /help & content/docs.ts
// ============================================================================
console.log('5. Public /templates, next.config.mjs, /bring, /help & content/docs.ts')

await check('next.config.mjs sends /templates -> /dashboard under guard ON and removes /bring#library redirects; OFF parity exact', async () => {
  const loadConfig = async (flagVal) => {
    const src = readRepo('next.config.mjs')
      .replace(/import \{ execFileSync \} from 'node:child_process'/, '')
      .replace(/export default nextConfig/, 'module.exports = nextConfig')
    const mod = { exports: {} }
    vm.runInNewContext(src, {
      module: mod,
      exports: mod.exports,
      process: { ...process, env: { ...process.env, NEXT_PUBLIC_DECKSTER_BUILD_SHA: 'testsha', [FLAG]: flagVal } },
      execFileSync: () => 'testsha',
    })
    return mod.exports.redirects()
  }

  const redOn = await loadConfig('true')
  const tplOn = redOn.find((r) => r.source === '/templates')
  assert.equal(tplOn?.destination, '/dashboard', 'ON: /templates must redirect to /dashboard')
  assert.equal(redOn.some((r) => r.destination === '/bring#library'), false, 'ON: no redirect may target /bring#library')

  const redOff = await loadConfig('false')
  const tplOff = redOff.find((r) => r.source === '/templates')
  assert.equal(tplOff?.destination, '/bring#library', 'OFF: /templates keeps /bring#library')
})

await check('app/templates/page.tsx redirects to /dashboard when ON and preserves gallery when OFF', async () => {
  const renderPublicTemplates = (env) => {
    const redirects = []
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        'next/navigation': {
          redirect: (to) => { redirects.push(to); throw new Error(`NEXT_REDIRECT:${to}`) },
          useRouter: () => ({ replace: (to) => redirects.push(to) }),
        },
        '@/lib/templates': { getAllTemplates: () => [], filterTemplates: () => [] },
        '@/components/marketing/TemplateGallery/TemplateCard': { TemplateCard: () => null },
        '@/components/marketing/TemplateGallery/TemplateFilters': { TemplateFilters: () => null },
        '@/components/layout': { Header: () => null, Footer: () => null },
        '@/components/marketing/SnapDeck/SnapDeck': { SnapDeck: () => null },
        '@/components/marketing/SnapDeck/SlideNavArrows': { SlideNavArrows: () => null },
      },
    })
    const Page = load('app/templates/page.tsx').default
    let html = ''
    try {
      html = renderToStaticMarkup(React.createElement(Page))
    } catch (err) {
      if (!String(err?.message || '').startsWith('NEXT_REDIRECT:')) throw err
    }
    return { redirects, html }
  }

  const on = renderPublicTemplates({ [FLAG]: 'true' })
  assert.deepEqual(on.redirects, ['/dashboard'], 'ON: /templates page redirects to /dashboard')
  assert.equal(on.html.includes('Skip the blank slide'), false, 'ON: /templates gallery does not render')

  const off = renderPublicTemplates({ [FLAG]: 'false' })
  assert.deepEqual(off.redirects, [], 'OFF: /templates page does not redirect')
  assert.ok(off.html.includes('Skip the blank slide'), 'OFF: /templates gallery renders')
})

await check('/bring omits #library section across v3, v3-uat, and v4 when ON while keeping PowerPoint import and unrelated Bring content; OFF keeps #library', async () => {
  const marketingStubs = {
    ...uiStubs,
    '@/components/marketing/v3/BuildCta': { BuildCta: passthrough('a') },
    '@/components/marketing/v3/FooterV3': { FooterV3: () => React.createElement('footer', null, 'Footer') },
    '@/components/marketing/v3/KnowledgeGraphCanvas': { KnowledgeGraphCanvas: () => React.createElement('div', { 'data-kg': 'true' }) },
    '@/components/marketing/v3/SlideChip': { SlideChip: ({ number, total, label }) => React.createElement('div', { 'data-chip': `${number}/${total}:${label}` }) },
    '@/components/marketing/v3-uat/BuildCta': { BuildCta: passthrough('a') },
    '@/components/marketing/v3-uat/FooterV3': { FooterV3: () => React.createElement('footer', null, 'Footer') },
    '@/components/marketing/v3-uat/SlideChip': { SlideChip: ({ number, total, label }) => React.createElement('div', { 'data-chip': `${number}/${total}:${label}` }) },
    '@/components/marketing/v3-uat/StatusPill': { StatusPill: ({ feature }) => React.createElement('span', { 'data-pill': feature }) },
  }

  const renderBring = async (rel, exportName, env) => {
    const { load } = makeLoader({ env, stubs: marketingStubs })
    const mod = load(rel)
    const Comp = exportName ? mod[exportName] : mod.default
    const el = exportName ? React.createElement(Comp) : await Comp()
    return renderToStaticMarkup(el)
  }

  // V3 default
  const v3On = await renderBring('app/(marketing-v3)/bring/page.tsx', null, { [FLAG]: 'true' })
  assert.equal(v3On.includes('id="library"'), false, 'ON v3 /bring omits #library')
  assert.ok(v3On.includes('id="how"'), 'ON v3 /bring keeps PowerPoint import section')
  assert.ok(v3On.includes('id="knowledge"'), 'ON v3 /bring keeps Knowledge section')
  assert.ok(v3On.includes('id="inout"'), 'ON v3 /bring keeps In & out section')
  const v3Off = await renderBring('app/(marketing-v3)/bring/page.tsx', null, { [FLAG]: 'false' })
  assert.ok(v3Off.includes('id="library"'), 'OFF v3 /bring keeps #library')

  // V3-UAT
  const uatOn = await renderBring('components/marketing/v3-uat/pages/bring.tsx', 'UatBringPage', { [FLAG]: 'true' })
  assert.equal(uatOn.includes('id="library"'), false, 'ON v3-uat /bring omits #library')
  assert.ok(uatOn.includes('id="how"'), 'ON v3-uat /bring keeps PowerPoint import section')
  assert.ok(uatOn.includes('id="knowledge"'), 'ON v3-uat /bring keeps Knowledge section')
  assert.ok(uatOn.includes('id="inout"'), 'ON v3-uat /bring keeps In & out section')
  const uatOff = await renderBring('components/marketing/v3-uat/pages/bring.tsx', 'UatBringPage', { [FLAG]: 'false' })
  assert.ok(uatOff.includes('id="library"'), 'OFF v3-uat /bring keeps #library')

  // V4
  const v4On = await renderBring('components/marketing/v4/pages/bring.tsx', 'V4BringPage', { [FLAG]: 'true' })
  assert.equal(v4On.includes('id="library"'), false, 'ON v4 /bring omits #library')
  assert.equal(v4On.includes('Your template library'), false, 'ON v4 /bring omits template library heading')
  assert.ok(v4On.includes('id="how"'), 'ON v4 /bring keeps PowerPoint import section')
  assert.ok(v4On.includes('id="knowledge"'), 'ON v4 /bring keeps Knowledge section')
  assert.ok(v4On.includes('id="inout"'), 'ON v4 /bring keeps In & out section')
  const v4Off = await renderBring('components/marketing/v4/pages/bring.tsx', 'V4BringPage', { [FLAG]: 'false' })
  assert.ok(v4Off.includes('id="library"'), 'OFF v4 /bring keeps #library')
})

await check('app/help/page.tsx omits template FAQ under guard ON (both launch wording ON & OFF), keeps unrelated FAQs & OFF parity', async () => {
  const renderHelp = (env) => {
    const { load } = makeLoader({
      env,
      stubs: {
        ...uiStubs,
        'next/navigation': { useRouter: () => ({ push() {} }) },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1' }, isLoading: false }) },
        '@/components/layout': { Header: () => null, Footer: () => null },
        '@/components/marketing/PageHeader': { PageHeader: () => null },
        '@/components/marketing/Section': { Section: passthrough('section') },
        '@/components/help/studio-help': {
          StudioHelpFrame: passthrough('div'),
          StudioSupportDraft: () => null,
          supportEmailDraftHref: () => 'mailto:support@deckster.xyz',
          supportEmailDraftText: () => '',
        },
      },
    })
    const HelpPage = load('app/help/page.tsx').default
    return renderToStaticMarkup(React.createElement(HelpPage))
  }

  for (const lw of ['false', 'true']) {
    const htmlOn = renderHelp({ [FLAG]: 'true', NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: lw })
    assert.equal(htmlOn.includes('Can I use templates instead of starting from scratch?'), false, `ON (launch=${lw}): omits template FAQ`)
    assert.equal(htmlOn.includes('Templates page'), false, `ON (launch=${lw}): omits Templates page mention`)
    assert.ok(htmlOn.includes('How do I create my first presentation?'), `ON (launch=${lw}): keeps Getting Started FAQ`)
    assert.ok(htmlOn.includes('How do I add attachments or data files?'), `ON (launch=${lw}): keeps attachments FAQ`)
  }

  const htmlOff = renderHelp({ [FLAG]: 'false', NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true' })
  assert.ok(htmlOff.includes('Can I use templates instead of starting from scratch?'), 'OFF: preserves template FAQ')
})

await check('content/docs.ts removes template links & instructions under guard ON (both legacy & P2 docs rules), keeps PowerPoint import & OFF parity', async () => {
  const loadDocs = (env) => {
    const { load } = makeLoader({ env })
    const docs = load('content/docs.ts')
    const p2 = load('lib/studio-p2-docs.ts')
    const agents = load('content/studio-p2-docs-agents.ts')
    const facts = load('content/studio-p2-docs-facts.ts')
    return {
      raw: docs.docSections,
      p2Sections: p2.studioDocsCurrent(docs.docSections, [...agents.STUDIO_DOCS_AGENT_RULES, ...facts.STUDIO_DOCS_FACT_RULES]),
    }
  }

  const on = loadDocs({ [FLAG]: 'true' })
  for (const [label, sections] of [['raw', on.raw], ['p2', on.p2Sections]]) {
    const combined = sections.flatMap((s) => s.items).map((i) => i.content).join('\n')
    assert.equal(combined.includes('(/templates)'), false, `ON (${label}): zero /templates links`)
    assert.equal(combined.includes('Use a Template'), false, `ON (${label}): zero Use a Template instructions`)
    assert.equal(combined.includes('Click "Use Template"'), false, `ON (${label}): zero Use Template CTA`)
    assert.equal(combined.includes('Custom Templates'), false, `ON (${label}): zero Custom Templates instructions`)
    assert.equal(combined.includes('Save as Template'), false, `ON (${label}): zero Save as Template instructions`)
    assert.equal(combined.includes('Template Blending'), false, `ON (${label}): zero Template Blending instructions`)
    assert.equal(combined.includes('Standard templates'), false, `ON (${label}): zero Standard templates bullet`)
    assert.equal(combined.includes('Industry-specific templates'), false, `ON (${label}): zero Industry-specific templates bullet`)
    assert.equal(combined.includes('layouts and templates'), false, `ON (${label}): zero Graphic Artist templates claim`)
    assert.ok(combined.includes('Import Existing Content'), `ON (${label}): keeps Import Existing Content`)
    assert.ok(combined.includes('PowerPoint (.pptx)'), `ON (${label}): keeps PowerPoint docs`)
  }
  // P2 docs Director plan replacement STILL works under guard ON (no Free Tier / Pro Tier leak)
  const directorP2 = on.p2Sections.flatMap((s) => s.items).find((i) => i.slug === 'director-agent')
  assert.ok(directorP2?.content.includes('The Director on Every Plan'), 'ON P2 docs keeps current plan facts rule working')

  const off = loadDocs({ [FLAG]: 'false' })
  const rawOff = off.raw.flatMap((s) => s.items).map((i) => i.content).join('\n')
  assert.ok(rawOff.includes('[template gallery](/templates)'), 'OFF: restores /templates link')
  assert.ok(rawOff.includes('### 2. Use a Template'), 'OFF: restores Use a Template')
  assert.ok(rawOff.includes('### Custom Templates'), 'OFF: restores Custom Templates')
  assert.ok(rawOff.includes('### Template Blending'), 'OFF: restores Template Blending')
})

// ============================================================================
// 6. Upload survival across navigation, 082 preservation & 090 server checks retained
// ============================================================================
console.log('6. In-progress upload survives navigation & reopens original deck; 082 & 090 server checks retained')

await check('In-progress upload record survives navigation across /dashboard and reopens original deck (Reuse as-is) while 090 server checks stay active', async () => {
  const storage = new Map()
  const fakeStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => { storage.set(k, String(v)) },
    removeItem: (k) => { storage.delete(k) },
  }
  const { load } = makeLoader({
    env: { [FLAG]: 'true', NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true' },
    globals: {
      window: { localStorage: fakeStorage, sessionStorage: fakeStorage, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} },
      CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } },
    },
  })
  const reg = load('lib/studio-template-workspace/registry.ts')
  // Seed an in-progress upload handoff before navigating away
  fakeStorage.setItem(
    `${reg.TEMPLATE_WORKSPACE_HANDOFF_PREFIX}sess-upload-1`,
    JSON.stringify({ v: 1, file_name: 'BoardPack.pptx', file_size: 4096, created_at: 1700000000000 }),
  )
  const adopted = reg.adoptTemplateWorkspaceHandoff('u1', 'sess-upload-1')
  assert.ok(adopted, 'Handoff adopted into template workspace records')
  // Simulate full navigation reload (fresh module instance reading same localStorage)
  const { load: loadAfterNav } = makeLoader({
    env: { [FLAG]: 'true', NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true' },
    globals: {
      window: { localStorage: fakeStorage, sessionStorage: fakeStorage, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} },
      CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } },
    },
  })
  const regAfterNav = loadAfterNav('lib/studio-template-workspace/registry.ts')
  const survived = regAfterNav.readTemplateWorkspaceRecords('u1')
  assert.equal(survived.length, 1, 'In-progress upload record survives navigation')
  assert.equal(survived[0].session_id, 'sess-upload-1')
  assert.equal(survived[0].file_name, 'BoardPack.pptx')

  // Verify TemplateWorkspaceHeaderActions still allows Reuse as-is (reopen original deck) and hides New topic under guard ON
  const startCalls = []
  const reactWithSync = { ...React, useSyncExternalStore: (_s, get) => get() }
  const readySnap = {
    state: {
      jobId: 'j1', status: 'locking', statusSeq: 2, slideCount: 6, slidesConverted: 6, slidesDone: 2,
      etaSeconds: 30, etaSeq: 1, stage: 'locking', slides: {},
      deck: { templateId: 'tpl-orig-1', templateName: 'BoardPack', presentationId: 'pres-orig-1', viewerUrl: '/p/pres-orig-1', elementCount: 12, changes: [], labels: {} },
      ready: null, problem: null,
    },
    fixture: null,
  }
  const { load: loadHeader } = makeLoader({
    env: { [FLAG]: 'true', NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true', NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true' },
    stubs: {
      ...uiStubs,
      react: reactWithSync,
      '@/lib/studio-template-workspace/adapter': {
        useTemplateWorkspace: () => ({ snapshot: readySnap, store: { commands: { startDeck: async (m) => { startCalls.push(m); return 'ok' } } } }),
      },
      '@/lib/studio-template-workspace/registry': {
        getTemplateWorkspaceHeader: () => ({ userKey: 'u1', sessionId: 'sess-upload-1', onLeave() {} }),
        subscribeTemplateWorkspaceHeader: () => () => {},
        templateNameFromFile: (f) => f,
      },
      './shared': {
        Ticks: () => null,
        useTemplateWorkspaceRecords: () => survived,
      },
      './workspace': { StudioTemplateWorkspaceHost: () => null },
    },
  })
  const { StudioTemplateWorkspaceHeading, StudioTemplateWorkspaceHeaderActions } = loadHeader('components/studio-template-workspace/header.tsx')
  const headingHtml = renderToStaticMarkup(React.createElement(StudioTemplateWorkspaceHeading))
  assert.equal(headingHtml.includes('href="/studio/templates"'), false, 'ON: active upload workspace heading does not link to closed /studio/templates')
  const actionsHtml = renderToStaticMarkup(React.createElement(StudioTemplateWorkspaceHeaderActions))
  assert.ok(actionsHtml.includes('Reuse as-is'), 'ON: active upload keeps Reuse as-is to reopen original deck')
  assert.equal(actionsHtml.includes('New topic'), false, 'ON: active upload omits New topic')

  // Verify 082 upload adoption & edit locks still read NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED untouched, and 090 server route check still active
  const pageSrc = readRepo('app/builder/page.tsx')
  assert.ok(pageSrc.includes("NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED === 'true'"), '082 composer library flag remains intact in builder')
  const proxySrc = readRepo('app/api/composer-library/[...path]/route.ts')
  assert.ok(proxySrc.includes('TEMPLATE_REUSE_CLOSED'), '090 server check retained in composer-library proxy')
})

// ============================================================================
// 7. Exact-once strip recovery (scripts/studio-091-template-surfaces-strip.mjs)
// ============================================================================
console.log('7. studio-091-template-surfaces-strip.mjs exact recovery, idempotence & drift/dup controls')

await check('studio-091-template-surfaces-strip.mjs recovers base byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const strip091 = await import('./studio-091-template-surfaces-strip.mjs')
  assert.equal(typeof strip091.stripTemplateSurfaces091Later, 'function')
  assert.equal(strip091.stripTemplateSurfaces091Later.stripFirst, true)
  const gitShow = (rel) =>
    execFileSync('git', ['show', `${BASE_COMMIT}:${rel}`], { cwd: repoRoot, env: cleanGitEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  for (const rel of Object.keys(strip091.TEMPLATE_SURFACES_091_PAIRS)) {
    const baseText = gitShow(rel)
    const cur = readRepo(rel)
    const peeled = strip091.stripTemplateSurfaces091Later(rel, cur)
    assert.equal(peeled, baseText, `stripTemplateSurfaces091Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip091.stripTemplateSurfaces091Later(rel, baseText), baseText, `idempotent on base for ${rel}`)
    const sentinel = '\n// unrelated-091-sentinel\n'
    assert.equal(strip091.stripTemplateSurfaces091Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edit on ${rel}`)
    const [firstAfter] = strip091.TEMPLATE_SURFACES_091_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT091*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip091.stripTemplateSurfaces091Later(rel, drifted), { code: 'ERR_ASSERTION' }, `drift on ${rel} must throw`)
    assert.throws(() => strip091.stripTemplateSurfaces091Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `duplicate on ${rel} must throw`)
  }
})

globalThis.fetch = origFetch
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
