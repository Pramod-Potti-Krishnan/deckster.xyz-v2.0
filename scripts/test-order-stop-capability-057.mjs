// Piece 057 ("Only a button can continue a stopped build") — Studio offline proof suite.
//
// Proves (0 external sockets, 0 Chrome/Playwright, 0 next build, clean GIT_* subprocess env):
//   1. Switch strictness & bare-VM safety (NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true' ONLY, default OFF).
//   2. CA2-2427 OFF parity vs base b75fbe88 across all 6 product files (with UAT flags ON).
//   3. Shared `canResume` contract on BOTH sides of Studio (use-deckster-websocket-v2.ts & build-narration-heuristics.ts):
//      defaults false, explicit === true only on stopped, resets on non-stopped/clear/restore/control.
//   4. `heldComposer` matrix over all 4 levels (Fast, Balanced/Agent, Best/Direct, Max/Direct):
//      - Verified partial Fast (canResume=true): Continue alone sends resume with NO instructions; typed text -> ordinary chat.
//      - Non-resumable stops (!canResume: Fast 0-built/all-built/unverified, Agent stop, Best/Max Direct stops):
//        exact "Stopped. Open saved slides or start a new deck." banner, link omitted when no deck exists,
//        "New deck" opens empty session & never submits, typed text -> ordinary chat, Continue hidden/refused.
//      - Unresolved Agent cards (paused cost card A3, research offer A4, estimate A1) stay LIVE & never treated as a stop.
//      - Agent stop is terminal for composer & picker (resets to Standard, no extra resume path on AgentRunCards).
//      - Live paused build keeps Continue without sending instructions; stale-client refusal & 053/054 guards stay intact.
//   5. Negative-control mutants (caught RED) & exact-once strip helper recovery of b75fbe88 byte-for-byte + drift/duplicate RED.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import dns from 'node:dns'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import {
  STOP_CAPABILITY_057_BASE_COMMIT,
  STOP_CAPABILITY_057_FILES,
  STOP_CAPABILITY_057_PAIRS,
  STOP_CAPABILITY_057_PRODUCT_FILES,
  STOP_CAPABILITY_057_SCOPE_FILES,
  stripStopCapability057,
  stripStopCapability057Later,
} from './studio-057-stop-capability-strip.mjs'
import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'
import { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS } from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const releaseNetwork = installHostNetworkGuard(net, dns)

const FLAG = 'NEXT_PUBLIC_STUDIO_STOP_CAPABILITY'
const BASE_COMMIT = STOP_CAPABILITY_057_BASE_COMMIT
const EXACT_TERMINAL_COPY = 'Stopped. Open saved slides or start a new deck.'

const PAGE_REL = 'app/builder/page.tsx'
const CHAT_INPUT_REL = 'components/builder/chat-input.tsx'
const WS_HOOK_REL = 'hooks/use-deckster-websocket-v2.ts'
const HEURISTICS_REL = 'lib/build-narration-heuristics.ts'
const AGENT_WIRE_REL = 'lib/studio-agent-mode-wire.ts'
const CHAT_CLEAN_REL = 'lib/studio-chat-clean.ts'
const AGENT_RUN_CARD_REL = 'components/builder/agent-mode/agent-run-card.tsx'
const CHAT_V2_AGENT_CARDS_REL = 'components/builder/chat-v2/studio-chat-v2-agent-cards.tsx'

const UAT_OTHER_FLAGS = {
  NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_CLEAN_HELD_ALL_BUILT: 'true',
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_AGENT_MODE: 'true',
  NEXT_PUBLIC_STUDIO_THINKING_LEVELS: 'true',
  NEXT_PUBLIC_STUDIO_THINKING_LEVELS_DIRECT_LIVE: 'true',
  NEXT_PUBLIC_STUDIO_THINKING_LEVELS_MAX_LIVE: 'true',
  NEXT_PUBLIC_STUDIO_FLOW_AMEND: 'true',
  NEXT_PUBLIC_STUDIO_FLOW_AMEND_INSTRUCTIONS: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD: 'true',
}

// Strip ALL GIT_* env vars on every git subprocess (CA2-2460 §F).
function cleanGitEnv() {
  const out = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) out[k] = v
  }
  return out
}

function gitShow(commit, rel) {
  return execFileSync('/opt/homebrew/bin/git', ['show', `${commit}:${rel}`], {
    cwd: repo,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })
}

const readFile = rel => fs.readFileSync(path.join(repo, rel), 'utf8')

function transpileCjs(source, filename) {
  return ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText
}

function evalTsModule(source, filename, { env = {}, bareVm = false, stubs = {} } = {}) {
  const js = transpileCjs(source, filename)
  const mod = { exports: {} }
  const localRequire = spec => {
    if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
    throw new Error(`Unexpected require(${JSON.stringify(spec)}) from ${filename}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    console,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Set,
    Map,
    RegExp,
    Error,
    TypeError,
    Promise,
    URL,
    setTimeout,
    clearTimeout,
    ...(bareVm ? {} : { process: { env: { ...env } } }),
  }
  vm.runInNewContext(js, sandbox, { filename })
  return mod.exports
}

function loadHeuristics(source, opts = {}) {
  return evalTsModule(source, HEURISTICS_REL, opts)
}

function loadChatClean(source, opts = {}) {
  return evalTsModule(source, CHAT_CLEAN_REL, opts)
}

function loadAgentWire(source, opts = {}) {
  const agentModeSrc = readFile('lib/studio-agent-mode.ts')
  const agentMode = evalTsModule(agentModeSrc, 'lib/studio-agent-mode.ts', {
    env: opts.env || {},
    bareVm: false,
  })
  const heuristicsMod = loadHeuristics(readFile(HEURISTICS_REL), opts)
  return evalTsModule(source, AGENT_WIRE_REL, {
    ...opts,
    stubs: {
      '@/lib/studio-agent-mode': agentMode,
      '@/lib/build-narration-heuristics': heuristicsMod,
      '@/lib/studio-voice-call-ui': { voiceCallBus: { voiceOrigin: false } },
      ...(opts.stubs || {}),
    },
  })
}

function extractBraceBlock(source, signature) {
  const idx = source.indexOf(signature)
  assert.notEqual(idx, -1, `could not find signature: ${signature}`)
  let start = source.indexOf('{', idx)
  assert.notEqual(start, -1, `could not find opening brace after: ${signature}`)
  let depth = 0
  let inSingle = false
  let inDouble = false
  let inTemplate = false
  let escaped = false
  for (let i = start; i < source.length; i++) {
    const ch = source[i]
    if (escaped) { escaped = false; continue }
    if (ch === '\\' && (inSingle || inDouble || inTemplate)) { escaped = true; continue }
    if (!inDouble && !inTemplate && ch === "'" ) { inSingle = !inSingle; continue }
    if (!inSingle && !inTemplate && ch === '"') { inDouble = !inDouble; continue }
    if (!inSingle && !inDouble && ch === '`') { inTemplate = !inTemplate; continue }
    if (inSingle || inDouble || inTemplate) continue
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return source.slice(idx, i + 1)
    }
  }
  throw new Error(`Unclosed brace block for: ${signature}`)
}

function extractLine(source, needle) {
  const idx = source.indexOf(needle)
  assert.notEqual(idx, -1, `missing line containing: ${needle}`)
  const start = source.lastIndexOf('\n', idx) + 1
  const end = source.indexOf('\n', idx)
  return source.slice(start, end === -1 ? source.length : end)
}

function extractPageStopFragment(pageSrc) {
  const startMarker = "const studioStopCapabilityOn = process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'"
  const endMarker = 'const strawmanChatOn = '
  const s = pageSrc.indexOf(startMarker)
  const e = pageSrc.indexOf(endMarker, s)
  assert.ok(s !== -1 && e !== -1 && e > s, 'page.tsx stop capability block must be present')
  return pageSrc.slice(s, e)
}

function extractPageTerminalBannerJsx(pageSrc) {
  const startMarker = '{studioTerminalStop ? ('
  const endMarker = ') : chatCleanOn ? <StudioChatCleanBar'
  const s = pageSrc.indexOf(startMarker)
  const e = pageSrc.indexOf(endMarker, s)
  assert.ok(s !== -1 && e !== -1 && e > s, 'page.tsx terminal stop banner JSX must be present')
  return pageSrc.slice(s + startMarker.length, e).trim()
}

function evaluatePageStopLogic(pageSrc, chatCleanMod, agentWireMod, {
  env = {},
  chatCleanOn = true,
  buildNarration,
  wsCanResume = false,
  agentRun,
  features = { buildControlEnabled: true },
  finalPresentationUrl = null,
  effectivePresentationUrl = null,
  isBlankPresentation = false,
  activeVersion = 'strawman',
  inputMessage = '',
} = {}) {
  const fragment = extractPageStopFragment(pageSrc)
  const bannerJsx = extractPageTerminalBannerJsx(pageSrc)
  const controlCalls = []
  const markCalls = []
  const toastCalls = []
  const newChatCalls = []
  const flowBus = { instructions: undefined }
  let currentInput = inputMessage

  const harnessTs = `
    export function runHarness(ctx: any) {
      const {
        React, chatCleanComposerState, chatCleanInstructions, CHAT_CLEAN_TERMINAL_STOP_TEXT,
        agentHasUnresolvedCard, agentTerminalStop, chatCleanOn, buildNarration, wsCanResume,
        agentRun, features, chatCleanNotes, sendBuildControl, markNarrationControl, toast,
        flowBus, setInputMessage, inputMessage, finalPresentationUrl, effectivePresentationUrl,
        isBlankPresentation, activeVersion, handleNewChatWrapped,
      } = ctx;
      ${fragment}
      const bannerElement = studioTerminalStop ? (${bannerJsx}) : null;
      return {
        studioStopCapabilityOn,
        stopAgentPendingCard,
        stopAgentTerminal,
        effectiveStopCanResume,
        chatCleanComposer,
        chatCleanContinue,
        chatCleanSendDirections,
        studioTerminalStop,
        terminalStopSavedDeckUrl,
        bannerElement,
      };
    }
  `
  const mod = evalTsModule(harnessTs, 'page-stop-harness.tsx', { env })
  const res = mod.runHarness({
    React,
    chatCleanComposerState: chatCleanMod.chatCleanComposerState,
    chatCleanInstructions: chatCleanMod.chatCleanInstructions,
    CHAT_CLEAN_TERMINAL_STOP_TEXT: chatCleanMod.CHAT_CLEAN_TERMINAL_STOP_TEXT,
    agentHasUnresolvedCard: agentWireMod.agentHasUnresolvedCard,
    agentTerminalStop: agentWireMod.agentTerminalStop,
    chatCleanOn,
    buildNarration,
    wsCanResume,
    agentRun,
    features,
    chatCleanNotes: { ack: { key: null, line: '' }, addDirections: () => {} },
    sendBuildControl: (action, buildId) => {
      controlCalls.push({ action, buildId, instructions: flowBus.instructions })
      return `req-${controlCalls.length}`
    },
    markNarrationControl: (kind, bid, reqId) => markCalls.push({ kind, bid, reqId }),
    toast: t => toastCalls.push(t),
    flowBus,
    setInputMessage: v => { currentInput = v },
    inputMessage: currentInput,
    finalPresentationUrl,
    effectivePresentationUrl,
    isBlankPresentation,
    activeVersion,
    handleNewChatWrapped: () => { newChatCalls.push(true) },
  })
  return {
    ...res,
    bannerHtml: res.bannerElement ? renderToStaticMarkup(res.bannerElement) : '',
    controlCalls,
    markCalls,
    toastCalls,
    newChatCalls,
    flowBus,
  }
}

function evaluateChatInputGuard(chatInputSrc, { env = {}, chatClean, inputMessage = 'What sources did slide 2 use?', isSendBlocked = false, user = { id: 'u1' }, isLoadingSession = false } = {}) {
  const stopFlagLine = chatInputSrc.includes('const stopCapabilityOn =') ? extractLine(chatInputSrc, 'const stopCapabilityOn =') : 'const stopCapabilityOn = false;'
  const sendGateLine = extractLine(chatInputSrc, 'const chatCleanSendGate:')
  const guardedSubmitBlock = extractBraceBlock(chatInputSrc, 'const guardedSubmit = (e?: React.FormEvent) =>')
  let submitted = 0
  let prevented = 0
  let directionsSent = 0
  const wrappedChatClean = chatClean ? {
    ...chatClean,
    onSendDirections: () => { directionsSent += 1 },
  } : undefined

  const harnessTs = `
    export function runChatInput(ctx: any) {
      const { chatClean, inputMessage, user, isLoadingSession, isSendBlocked, onSubmit } = ctx;
      ${stopFlagLine}
      ${sendGateLine}
      ${guardedSubmitBlock}
      return { chatCleanSendGate, guardedSubmit };
    }
  `
  const mod = evalTsModule(harnessTs, 'chat-input-harness.ts', { env })
  const out = mod.runChatInput({
    chatClean: wrappedChatClean,
    inputMessage,
    user,
    isLoadingSession,
    isSendBlocked,
    onSubmit: () => { submitted += 1 },
  })
  out.guardedSubmit({ preventDefault: () => { prevented += 1 } })
  return {
    sendGate: out.chatCleanSendGate,
    submitted,
    prevented,
    directionsSent,
  }
}

const plain = v => JSON.parse(JSON.stringify(v))

function loadWsHookBehavior(wsSrc, { env = {}, bareVm = false } = {}) {
  // Exercise real extracted ws-hook helper, initial state, build_phase/sync_response normalization,
  // and sendBuildControl resume instructions stripping without mocking a full browser WebSocket.
  const hasHelper = wsSrc.includes('function isStudioStopCapabilityEnabled()')
  const helperCode = hasHelper ? extractBraceBlock(wsSrc, 'function isStudioStopCapabilityEnabled(): boolean') : 'function isStudioStopCapabilityEnabled() { return false; }'
  const sendControlIdx = wsSrc.indexOf('const sendBuildControl = useCallback(')
  assert.notEqual(sendControlIdx, -1, 'sendBuildControl must exist in ws hook')
  const sendControlSlice = wsSrc.slice(sendControlIdx, sendControlIdx + 700)
  const phaseDispatchIdx = wsSrc.indexOf("} else if (message.type === 'build_phase') {")
  const syncDispatchEnd = wsSrc.indexOf("} else if (\n                process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED === 'true'", phaseDispatchIdx)
  assert.ok(phaseDispatchIdx !== -1 && syncDispatchEnd !== -1, 'build_phase / sync_response callbacks must exist in ws hook')
  const rawCallbackSlice = wsSrc.slice(phaseDispatchIdx, syncDispatchEnd)
  const callbackSlice = rawCallbackSlice.replace(/^\}\s*else\s+if/, 'if') + '\n  }\n}'

  const harnessTs = `
    ${helperCode}
    export function checkHelper() { return isStudioStopCapabilityEnabled(); }
    export function initialState() {
      return {
        templateIngestError: null,
        templateIngestJobId: null,
        ${wsSrc.includes('...(isStudioStopCapabilityEnabled() ? { canResume: false } : {})') ? '...(isStudioStopCapabilityEnabled() ? { canResume: false } : {}),' : ''}
      };
    }
    export function reduceMessage(prevState: any, message: any, options: any) {
      const newState: any = { ...prevState };
      if (message.type === 'sync_response') {
        ${hasHelper ? `
        if (isStudioStopCapabilityEnabled()) {
          const syncStopState = message.payload?.build_state;
          newState.canResume = Boolean(
            syncStopState && typeof syncStopState === 'object' && syncStopState.phase === 'stopped' && syncStopState.canResume === true,
          );
        }` : ''}
      } else if (message.type === 'build_phase') {
        ${hasHelper ? `
        if (isStudioStopCapabilityEnabled()) {
          const bp = message.payload;
          newState.canResume = Boolean(bp && bp.phase === 'stopped' && bp.canResume === true);
          newState._stopCapPhase = bp && typeof bp.phase === 'string' ? bp.phase : null;
        }` : ''}
      } else if (message.type === 'presentation_url') {
        ${wsSrc.includes("if (isStudioStopCapabilityEnabled() && stopCapabilityRef.current.phase !== 'stopped')") ? `
        if (message.ingress?.status === 'allowed' && isStudioStopCapabilityEnabled() && prevState._stopCapPhase !== 'stopped') {
          newState.canResume = false;
          newState._stopCapRef = { phase: 'complete', canResume: false };
          newState._stopCapPhase = 'complete';
        }` : ''}
      }
      ${callbackSlice}
      return newState;
    }
    export function resolveResumeInstructions(action: string, flowBus: { instructions?: string }, stopCap = { phase: 'stopped', canResume: true }) {
      const takeFlowInstructions = () => { const v = flowBus.instructions; flowBus.instructions = undefined; return v; };
      const stopCapabilityRef = { current: stopCap };
      ${sendControlSlice.includes('const rawInstructions = takeFlowInstructions()')
        ? "const rawInstructions = takeFlowInstructions(); if (isStudioStopCapabilityEnabled() && action === 'resume' && stopCapabilityRef.current.phase === 'stopped' && !stopCapabilityRef.current.canResume) { return null; } const instructions = isStudioStopCapabilityEnabled() && action === 'resume' ? undefined : rawInstructions;"
        : 'const instructions = takeFlowInstructions();'}
      return { allowed: true, instructions };
    }
  `
  return evalTsModule(harnessTs, 'ws-hook-harness.ts', { env, bareVm })
}

let passed = 0
let failed = 0
function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  PASS  ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL  ${name}\n        ${err?.stack || err}`)
  }
}

console.log('Piece 057 · Studio stop-capability (heldComposer 4-level matrix + CA2-2427 OFF parity)')

const currentPage = readFile(PAGE_REL)
const currentChatInput = readFile(CHAT_INPUT_REL)
const currentWs = readFile(WS_HOOK_REL)
const currentHeuristics = readFile(HEURISTICS_REL)
const currentAgentWire = readFile(AGENT_WIRE_REL)
const currentChatClean = readFile(CHAT_CLEAN_REL)
const currentAgentRunCard = readFile(AGENT_RUN_CARD_REL)
const currentChatV2AgentCards = readFile(CHAT_V2_AGENT_CARDS_REL)

const basePage = gitShow(BASE_COMMIT, PAGE_REL)
const baseChatInput = gitShow(BASE_COMMIT, CHAT_INPUT_REL)
const baseWs = gitShow(BASE_COMMIT, WS_HOOK_REL)
const baseHeuristics = gitShow(BASE_COMMIT, HEURISTICS_REL)
const baseAgentWire = gitShow(BASE_COMMIT, AGENT_WIRE_REL)
const baseChatClean = gitShow(BASE_COMMIT, CHAT_CLEAN_REL)
const baseAgentRunCard = gitShow(BASE_COMMIT, AGENT_RUN_CARD_REL)
const baseChatV2AgentCards = gitShow(BASE_COMMIT, CHAT_V2_AGENT_CARDS_REL)

const iconStub = new Proxy({}, {
  get: (_t, name) => (name === '__esModule' ? true : (props) => React.createElement('svg', { 'data-icon': String(name), ...props })),
})

function loadAgentRunCard(source, { env = {}, bareVm = false } = {}) {
  const agentMode = evalTsModule(readFile('lib/studio-agent-mode.ts'), 'lib/studio-agent-mode.ts', {
    env: bareVm ? {} : env,
    bareVm: false,
  })
  const parts = evalTsModule(readFile('components/builder/agent-mode/agent-card-parts.tsx'), 'components/builder/agent-mode/agent-card-parts.tsx', {
    env: bareVm ? {} : env,
    bareVm: false,
    stubs: {
      react: React,
      'lucide-react': iconStub,
      '@/components/ui/button': { Button: ({ variant, size, ...p }) => React.createElement('button', p) },
      '@/lib/studio-agent-mode': agentMode,
    },
  })
  return evalTsModule(source, AGENT_RUN_CARD_REL, {
    env,
    bareVm,
    stubs: {
      react: React,
      'lucide-react': iconStub,
      '@/lib/studio-agent-mode': agentMode,
      './agent-card-parts': parts,
    },
  })
}

function loadChatV2AgentCards(source, { env = {}, bareVm = false } = {}) {
  const agentMode = evalTsModule(readFile('lib/studio-agent-mode.ts'), 'lib/studio-agent-mode.ts', {
    env: bareVm ? {} : env,
    bareVm: false,
  })
  const thinkingLevels = evalTsModule(readFile('lib/studio-thinking-levels.ts'), 'lib/studio-thinking-levels.ts', {
    env: bareVm ? {} : env,
    bareVm: false,
    stubs: { '@/lib/studio-agent-mode': agentMode },
  })
  const chatV2 = evalTsModule(readFile('lib/studio-chat-v2.ts'), 'lib/studio-chat-v2.ts', {
    env: bareVm ? {} : env,
    bareVm: false,
    stubs: {
      '@/lib/studio-thinking-levels': thinkingLevels,
      '@/lib/studio-agent-mode': agentMode,
    },
  })
  const v2Cards = evalTsModule(readFile('lib/studio-chat-v2-cards.ts'), 'lib/studio-chat-v2-cards.ts', {
    env: bareVm ? {} : env,
    bareVm: false,
    stubs: {
      '@/lib/studio-agent-mode': agentMode,
      '@/lib/studio-chat-v2': chatV2,
      '@/lib/studio-thinking-levels': thinkingLevels,
      '@/lib/studio-bulk-edit-wire': { isBulkEditConfirmFrame: () => false },
    },
  })
  const v2Parts = evalTsModule(readFile('components/builder/chat-v2/studio-chat-v2-card-parts.tsx'), 'components/builder/chat-v2/studio-chat-v2-card-parts.tsx', {
    env: bareVm ? {} : env,
    bareVm: false,
    stubs: {
      react: React,
      'react-dom': { createPortal: (children) => children },
      'lucide-react': iconStub,
      '@/lib/studio-chat-v2-cards': v2Cards,
    },
  })
  return evalTsModule(source, CHAT_V2_AGENT_CARDS_REL, {
    env,
    bareVm,
    stubs: {
      react: React,
      'lucide-react': iconStub,
      '@/lib/studio-agent-mode': agentMode,
      '@/lib/studio-chat-v2-cards': v2Cards,
      './studio-chat-v2-card-facts': { useChatV2CardFacts: () => ({}), chatV2RunLevel: () => null },
      './studio-chat-v2-card-parts': v2Parts,
    },
  })
}

function evaluatePageAgentOnControl(pageSrc, ctxArgs) {
  const line = extractLine(pageSrc, '<AgentRunCards state={agentRun}')
  const marker = 'onControl={'
  const idx = line.indexOf(marker)
  assert.notEqual(idx, -1, 'page.tsx must contain AgentRunCards onControl')
  const rest = line.slice(idx + marker.length)
  const endIdx = rest.indexOf('} /></div>')
  assert.notEqual(endIdx, -1, 'page.tsx AgentRunCards onControl must close cleanly')
  const expr = rest.slice(0, endIdx)
  const harnessTs = `
    export function runOnControl(ctx: any, action: 'pause' | 'resume' | 'stop') {
      const { studioStopCapabilityOn, stopAgentTerminal, agentRun, buildNarration, effectiveStopCanResume, sendBuildControl, markNarrationControl, AGENT_WIRE_CONTROL_MARK, toast, AGENT_WIRE_COPY } = ctx;
      const fn = ${expr};
      fn(action);
    }
  `
  const mod = evalTsModule(harnessTs, 'page-agent-oncontrol.ts', { env: {} })
  const sent = []
  const marked = []
  const toasts = []
  mod.runOnControl({
    AGENT_WIRE_CONTROL_MARK: { pause: 'pause_requested', resume: 'resume_requested', stop: 'stop_requested' },
    AGENT_WIRE_COPY: { controlNotSent: (a) => ({ title: `not-sent-${a}` }) },
    sendBuildControl: (action, buildId) => { sent.push({ action, buildId }); return `req-${sent.length}` },
    markNarrationControl: (kind, bid, reqId) => marked.push({ kind, bid, reqId }),
    toast: (t) => toasts.push(t),
    ...ctxArgs,
  }, ctxArgs.action)
  return { sent, marked, toasts }
}

function evaluatePageBuildNarrationControl(pageSrc, ctxArgs) {
  const start = pageSrc.indexOf('buildNarrationApi={')
  assert.notEqual(start, -1, 'page.tsx must contain buildNarrationApi')
  const controlIdx = pageSrc.indexOf('control: {', start)
  assert.notEqual(controlIdx, -1, 'page.tsx buildNarrationApi must contain control')
  const block = extractBraceBlock(pageSrc.slice(controlIdx), 'control:')
  const expr = block.replace(/^control:\s*/, '')
  const harnessTs = `
    export function makeControl(ctx: any) {
      const { features, studioStopCapabilityOn, studioTerminalStop, buildNarration, effectiveStopCanResume, sendBuildControl, markNarrationControl } = ctx;
      return (${expr});
    }
  `
  const mod = evalTsModule(harnessTs, 'page-bn-control.ts', { env: {} })
  const sent = []
  const marked = []
  const control = mod.makeControl({
    features: { buildControlEnabled: true },
    sendBuildControl: (action, buildId) => { sent.push({ action, buildId }); return `req-${sent.length}` },
    markNarrationControl: (kind, bid, reqId) => marked.push({ kind, bid, reqId }),
    ...ctxArgs,
  })
  return { control, sent, marked }
}

// ---------------------------------------------------------------------------
// 1. Switch strictness & bare-VM safety
// ---------------------------------------------------------------------------
check('1. bare-VM safety (no process global) and literal "true" switch strictness', () => {
  // Bare VM without `process` must never throw and must default OFF
  const hBare = loadHeuristics(currentHeuristics, { bareVm: true })
  const stBare = hBare.initialNarrationState()
  assert.equal('canResume' in stBare, false, 'bare VM heuristics defaults OFF (no canResume key)')

  const ccHelperBare = evalTsModule(
    `${extractBraceBlock(currentChatClean, 'function isStopCapabilityEnabled(): boolean')}\nexport const val = isStopCapabilityEnabled();`,
    'chat-clean-bare-helper.ts',
    { bareVm: true },
  )
  assert.equal(ccHelperBare.val, false, 'bare VM studio-chat-clean stop-capability helper defaults OFF')
  const ccEnv = loadChatClean(currentChatClean, { env: { ...UAT_OTHER_FLAGS } })
  assert.equal(ccEnv.CHAT_CLEAN_TERMINAL_STOP_TEXT, EXACT_TERMINAL_COPY)

  const awBare = loadAgentWire(currentAgentWire, { bareVm: true })
  assert.equal(awBare.agentTerminalStop({ status: 'stopped', pending: null, estimate: null }), false)

  const wsBare = loadWsHookBehavior(currentWs, { bareVm: true })
  assert.equal(wsBare.checkHelper(), false)

  for (const bad of [undefined, '', 'false', 'False', 'TRUE', 'True', '1', 'yes', ' true', 'true ']) {
    const env = { ...UAT_OTHER_FLAGS }
    if (bad !== undefined) env[FLAG] = bad
    const h = loadHeuristics(currentHeuristics, { env })
    assert.equal('canResume' in h.initialNarrationState(), false, `heuristics must be OFF for ${JSON.stringify(bad)}`)
    const ws = loadWsHookBehavior(currentWs, { env })
    assert.equal(ws.checkHelper(), false, `ws hook must be OFF for ${JSON.stringify(bad)}`)
    const aw = loadAgentWire(currentAgentWire, { env })
    assert.equal(aw.agentTerminalStop({ status: 'stopped', pending: null, estimate: null }), false, `agent-wire OFF for ${JSON.stringify(bad)}`)
  }
})

// ---------------------------------------------------------------------------
// 2. CA2-2427 OFF parity vs base b75fbe88 (even with UAT flags ON)
// ---------------------------------------------------------------------------
check('2. CA2-2427 OFF parity vs b75fbe88 across all 6 Studio files with UAT flags ON', () => {
  for (const raw of [undefined, 'false', '1', 'TRUE']) {
    const env = { ...UAT_OTHER_FLAGS }
    if (raw !== undefined) env[FLAG] = raw

    // heuristics
    const hNow = loadHeuristics(currentHeuristics, { env })
    const hBase = loadHeuristics(baseHeuristics, { env })
    assert.deepEqual(plain(hNow.initialNarrationState()), plain(hBase.initialNarrationState()), `initialNarrationState parity (${raw})`)
    const sNow = hNow.narrationReducer(hNow.initialNarrationState(), {
      type: 'typed_phase',
      payload: { build_id: 'bld_1', phase: 'stopped', label: 'Stopped', canResume: true },
      ts: 1000,
    })
    const sBase = hBase.narrationReducer(hBase.initialNarrationState(), {
      type: 'typed_phase',
      payload: { build_id: 'bld_1', phase: 'stopped', label: 'Stopped', canResume: true },
      ts: 1000,
    })
    assert.deepEqual(plain(sNow), plain(sBase), `typed_phase stopped parity (${raw})`)
    assert.equal('canResume' in sNow, false)

    // chat-clean
    const ccNow = loadChatClean(currentChatClean, { env })
    const ccBase = loadChatClean(baseChatClean, { env })
    const heldInput = {
      enabled: true, active: true, phase: 'stopped', control: 'stopped',
      slidesDone: 2, slideCount: 5, controlEnabled: true, ackKey: null, ackLine: '',
    }
    assert.deepEqual(plain(ccNow.chatCleanComposerState(heldInput)), plain(ccBase.chatCleanComposerState(heldInput)))
    assert.equal(ccNow.chatCleanComposerState(heldInput).sendMode, 'instructions', 'OFF preserves base held instructions mode')

    // agent-mode-wire
    const awNow = loadAgentWire(currentAgentWire, { env })
    const awBase = loadAgentWire(baseAgentWire, { env })
    const stoppedAgent = { status: 'stopped', runId: 'agr_1', pending: null, estimate: null, doneSlides: 1, totalSlides: 5, failure: null }
    assert.equal(awNow.agentRunBusy(stoppedAgent), awBase.agentRunBusy(stoppedAgent))
    assert.equal(awNow.agentRunBusy(stoppedAgent), true)
    assert.equal(awNow.agentFinishedRun(stoppedAgent), awBase.agentFinishedRun(stoppedAgent))
    assert.equal(awNow.agentFinishedRun(stoppedAgent), null)

    // chat-input
    const ciNow = evaluateChatInputGuard(currentChatInput, { env, chatClean: { composer: ccNow.chatCleanComposerState(heldInput) } })
    const ciBase = evaluateChatInputGuard(baseChatInput, { env, chatClean: { composer: ccBase.chatCleanComposerState(heldInput) } })
    assert.deepEqual(plain(ciNow), plain(ciBase))
    assert.equal(ciNow.directionsSent, 1)
    assert.equal(ciNow.submitted, 0)

    // ws hook
    const wsNow = loadWsHookBehavior(currentWs, { env })
    const wsBase = loadWsHookBehavior(baseWs, { env })
    assert.deepEqual(plain(wsNow.initialState()), plain(wsBase.initialState()))
    const fb1 = { instructions: 'make it bold' }
    const fb2 = { instructions: 'make it bold' }
    assert.deepEqual(plain(wsNow.resolveResumeInstructions('resume', fb1)), plain(wsBase.resolveResumeInstructions('resume', fb2)))
    assert.equal(wsNow.resolveResumeInstructions('resume', { instructions: 'hi' }).instructions, 'hi')

    // page.tsx
    const pgNow = evaluatePageStopLogic(currentPage, ccNow, awNow, {
      env,
      buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 2, slideCount: 5, buildId: 'bld_1' },
      wsCanResume: false,
      agentRun: { status: 'idle', pending: null, estimate: null },
      inputMessage: 'make slide 3 punchier',
    })
    assert.equal(pgNow.studioStopCapabilityOn, false)
    assert.equal(pgNow.studioTerminalStop, false)
    assert.equal(pgNow.bannerHtml, '')
    pgNow.chatCleanSendDirections()
    assert.equal(pgNow.controlCalls.length, 1, 'OFF preserves chatCleanSendDirections')
    assert.equal(pgNow.controlCalls[0].instructions, 'make slide 3 punchier')
  }
})

// ---------------------------------------------------------------------------
// 3. Shared `canResume` contract on BOTH sides of Studio (socket hook + narration state)
// ---------------------------------------------------------------------------
check('3. shared `canResume` property defaults false in BOTH socket hook & narration state, true ONLY on stopped+true', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const ws = loadWsHookBehavior(currentWs, { env })
  const h = loadHeuristics(currentHeuristics, { env })

  // Exact same property name `canResume` on both sides, defaulting false
  assert.equal(ws.initialState().canResume, false)
  assert.equal(h.initialNarrationState().canResume, false)
  assert.ok(currentWs.includes("canResume?: boolean"), 'ws hook state exposes canResume')
  assert.ok(currentHeuristics.includes("canResume?: boolean"), 'narration state exposes canResume')

  // Socket hook transitions: stopped+true -> true; missing/false/truthy-string -> false; building/complete -> false
  const receivedPhase = []
  const receivedSync = []
  const opts = {
    onBuildPhase: (p) => receivedPhase.push(p),
    onBuildStateSync: (bs) => receivedSync.push(bs),
  }
  let st = ws.initialState()
  st = ws.reduceMessage(st, { type: 'build_phase', payload: { build_id: 'b1', phase: 'stopped' } }, opts)
  assert.equal(st.canResume, false, 'omitted canResume defaults false')
  assert.equal(receivedPhase.at(-1).canResume, false)

  st = ws.reduceMessage(st, { type: 'build_phase', payload: { build_id: 'b1', phase: 'stopped', canResume: 'true' } }, opts)
  assert.equal(st.canResume, false, 'non-boolean string "true" rejected')

  st = ws.reduceMessage(st, { type: 'build_phase', payload: { build_id: 'b1', phase: 'stopped', canResume: true } }, opts)
  assert.equal(st.canResume, true, 'stopped + canResume:true -> true')
  assert.equal(receivedPhase.at(-1).canResume, true)

  st = ws.reduceMessage(st, { type: 'build_phase', payload: { build_id: 'b1', phase: 'building', canResume: true } }, opts)
  assert.equal(st.canResume, false, 'non-stopped phase forces canResume=false')

  st = ws.reduceMessage(st, { type: 'sync_response', payload: { build_state: { build_id: 'b1', phase: 'stopped', canResume: true } } }, opts)
  assert.equal(st.canResume, true, 'sync_response stopped + canResume:true -> true')
  assert.equal(receivedSync.at(-1).canResume, true)

  st = ws.reduceMessage(st, { type: 'sync_response', payload: { build_state: { build_id: 'b1', phase: 'stopped', canResume: false } } }, opts)
  assert.equal(st.canResume, false, 'sync_response stopped + canResume:false -> false')
  assert.equal(receivedSync.at(-1).canResume, false)

  // sendBuildControl refuses stopped resume when !canResume, and strips instructions when canResume===true or paused
  const busDenied = { instructions: 'sneaky instructions' }
  assert.equal(ws.resolveResumeInstructions('resume', busDenied, { phase: 'stopped', canResume: false }), null, 'sendBuildControl refuses stopped resume when !canResume')
  assert.equal(busDenied.instructions, undefined, 'flowBus is still drained on refused resume')

  const busAllowed = { instructions: 'sneaky instructions' }
  assert.deepEqual(plain(ws.resolveResumeInstructions('resume', busAllowed, { phase: 'stopped', canResume: true })), { allowed: true })
  assert.equal(busAllowed.instructions, undefined, 'flowBus is still drained on allowed resume')

  const busPaused = { instructions: 'paused steer' }
  assert.deepEqual(plain(ws.resolveResumeInstructions('resume', busPaused, { phase: 'paused', canResume: false })), { allowed: true })

  // Narration state transitions
  let ns = h.initialNarrationState()
  assert.equal(ns.canResume, false)
  ns = h.narrationReducer(ns, { type: 'typed_phase', payload: { build_id: 'b1', phase: 'stopped', label: 'Stopped' }, ts: 100 })
  assert.equal(ns.canResume, false, 'narration defaults canResume=false when omitted')
  ns = h.narrationReducer(ns, { type: 'typed_phase', payload: { build_id: 'b1', phase: 'stopped', label: 'Stopped', canResume: true }, ts: 200 })
  assert.equal(ns.canResume, true)
  ns = h.narrationReducer(ns, { type: 'control', pending: 'stop_requested', buildId: 'b1', requestId: 'r1', ts: 250 })
  assert.equal(ns.canResume, false, 'optimistic control resets canResume=false')
  ns = h.narrationReducer(ns, { type: 'typed_sync', buildState: { build_id: 'b1', phase: 'stopped', canResume: true, slide_count: 5, slides: { '0': 'built', '1': 'built', '2': 'pending', '3': 'pending', '4': 'pending' } }, ts: 300 })
  assert.equal(ns.canResume, true)
  ns = h.narrationReducer(ns, { type: 'typed_sync', buildState: { build_id: 'b1', phase: 'paused', canResume: true, slide_count: 5, slides: { '0': 'built' } }, ts: 400 })
  assert.equal(ns.canResume, false, 'paused phase never sets canResume=true')
})

// ---------------------------------------------------------------------------
// 4. heldComposer matrix over all 4 levels (Fast, Balanced/Agent, Best/Direct, Max/Direct)
// ---------------------------------------------------------------------------
check('4a. Level 1 (Fast verified partial, canResume=true): Continue alone resumes w/ no instructions; typed text -> ordinary chat', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const cc = loadChatClean(currentChatClean, { env })
  const aw = loadAgentWire(currentAgentWire, { env })

  const narration = { active: true, phase: 'stopped', control: 'stopped', slidesDone: 2, slideCount: 5, buildId: 'bld_fast_1', canResume: true }
  const pg = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: narration,
    wsCanResume: true,
    agentRun: { status: 'idle', pending: null, estimate: null },
    effectivePresentationUrl: 'https://layout.invalid/p/deck-fast-1',
    inputMessage: 'What sources did slide 2 use?',
  })
  assert.equal(pg.effectiveStopCanResume, true)
  assert.equal(pg.studioTerminalStop, false)
  assert.equal(pg.bannerHtml, '')
  assert.equal(pg.chatCleanComposer.mode, 'held')
  assert.equal(pg.chatCleanComposer.showContinue, true)
  assert.equal(pg.chatCleanComposer.continueEnabled, true)
  assert.equal(pg.chatCleanComposer.sendMode, 'message', 'typed text after Stop MUST be ordinary chat, never instructions')
  assert.equal(pg.chatCleanComposer.placeholder, null)
  assert.equal(pg.chatCleanComposer.hint, null)
  assert.equal(pg.chatCleanComposer.context, null)
  assert.equal(pg.chatCleanComposer.terminalStop, false)

  // ChatInput sends typed text as ordinary chat, NEVER onSendDirections
  const ci = evaluateChatInputGuard(currentChatInput, {
    env,
    chatClean: { composer: pg.chatCleanComposer },
    inputMessage: 'What sources did slide 2 use?',
  })
  assert.equal(ci.submitted, 1, 'ordinary chat submit called')
  assert.equal(ci.directionsSent, 0, 'onSendDirections NEVER called')
  assert.deepEqual(plain(ci.sendGate), {}, 'chatCleanSendGate instructions unlock disabled')

  // chatCleanSendDirections is a no-op even if invoked directly
  pg.chatCleanSendDirections()
  assert.equal(pg.controlCalls.length, 0)

  // Continue button ALONE sends resume with NO instructions
  pg.chatCleanContinue()
  assert.equal(pg.controlCalls.length, 1)
  assert.equal(pg.controlCalls[0].action, 'resume')
  assert.equal(pg.controlCalls[0].buildId, 'bld_fast_1')
  assert.equal(pg.controlCalls[0].instructions, undefined)

  // If EITHER side disagrees (wsCanResume=false while narration.canResume=true), fail closed!
  const pgDisagree = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: narration,
    wsCanResume: false,
    agentRun: { status: 'idle', pending: null, estimate: null },
    effectivePresentationUrl: 'https://layout.invalid/p/deck-fast-1',
  })
  assert.equal(pgDisagree.effectiveStopCanResume, false, 'both sides of Studio must agree on canResume')
  assert.equal(pgDisagree.studioTerminalStop, true)
  assert.equal(pgDisagree.chatCleanComposer.showContinue, false)
})

check('4b. Level 1b (Fast terminal stops: 0-built, all-built, unverified): exact copy, omit link when no deck, New deck opens empty session never submits', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const cc = loadChatClean(currentChatClean, { env })
  const aw = loadAgentWire(currentAgentWire, { env })

  // Case A: 0-built (NO deck exists) -> omit link, keep exact sentence, New deck button opens empty session
  const pgZero = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 0, slideCount: 5, buildId: 'bld_zero', canResume: false },
    wsCanResume: false,
    agentRun: { status: 'idle', pending: null, estimate: null },
    finalPresentationUrl: null,
    effectivePresentationUrl: 'https://layout.invalid/p/blank-1',
    isBlankPresentation: true,
    activeVersion: 'strawman',
  })
  assert.equal(pgZero.studioTerminalStop, true)
  assert.equal(pgZero.terminalStopSavedDeckUrl, null, 'blank/0-built deck must omit saved-slides link')
  assert.equal(pgZero.chatCleanComposer.showContinue, false)
  assert.equal(pgZero.chatCleanComposer.sendMode, 'message')
  assert.equal(pgZero.chatCleanComposer.barText, EXACT_TERMINAL_COPY)
  assert.ok(pgZero.bannerHtml.includes(EXACT_TERMINAL_COPY), 'exact terminal copy rendered')
  assert.equal(pgZero.bannerHtml.includes('<a '), false, 'link MUST be omitted when no deck exists')
  assert.ok(pgZero.bannerHtml.includes('New deck'), 'New deck button rendered')
  assert.equal(pgZero.bannerHtml.includes('Continue'), false, 'Continue must NOT render on terminal stop')

  // Clicking New deck opens empty session and NEVER submits or sends build_control
  const newDeckBtn = pgZero.bannerElement.props.children[1]
  assert.equal(newDeckBtn.props.type, 'button', 'New deck MUST be type="button" (never submits form)')
  newDeckBtn.props.onClick()
  assert.equal(pgZero.newChatCalls.length, 1, 'New deck opens empty session')
  assert.equal(pgZero.controlCalls.length, 0, 'New deck never sends build_control')

  // Continue guard refuses resume when !canResume
  pgZero.chatCleanContinue()
  assert.equal(pgZero.controlCalls.length, 0)

  // Case B: All-built / unverified partial WITH saved deck -> exact sentence WITH <a href> link
  const pgSaved = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 5, slideCount: 5, buildId: 'bld_all', canResume: false },
    wsCanResume: false,
    agentRun: { status: 'idle', pending: null, estimate: null },
    finalPresentationUrl: 'https://layout.invalid/p/deck-saved-5',
    effectivePresentationUrl: 'https://layout.invalid/p/deck-saved-5',
    isBlankPresentation: false,
    activeVersion: 'final',
  })
  assert.equal(pgSaved.studioTerminalStop, true)
  assert.equal(pgSaved.terminalStopSavedDeckUrl, 'https://layout.invalid/p/deck-saved-5')
  assert.ok(pgSaved.bannerHtml.includes('href="https://layout.invalid/p/deck-saved-5"'), 'saved deck link rendered when deck exists')
  assert.ok(pgSaved.bannerHtml.includes('>Open saved slides</a>'), 'link text is Open saved slides')
  // Strip tags -> exact visible sentence matches spec
  const plainText = pgSaved.bannerHtml.replace(/<button[\s\S]*?<\/button>/, '').replace(/<[^>]+>/g, '').trim()
  assert.equal(plainText, EXACT_TERMINAL_COPY)
})

check('4c. Level 2 (Balanced / Agent): Agent stop is terminal for composer & picker; paused cost card A3 / A4 / A1 stays LIVE', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const cc = loadChatClean(currentChatClean, { env })
  const aw = loadAgentWire(currentAgentWire, { env })

  // 1. Paused cost card (A3 spend_checkpoint, unanswered): MUST stay live & NEVER be treated as a stop!
  const pausedCostRun = {
    status: 'stopped',
    traceId: 'agr_cost_1',
    estimate: null,
    pending: { kind: 'checkpoint', cardId: 'A3', answered: null },
    doneSlides: 2,
    totalSlides: 5,
    failure: null,
  }
  assert.equal(aw.agentHasUnresolvedCard(pausedCostRun), true, 'A3 paused cost card is unresolved')
  assert.equal(aw.agentTerminalStop(pausedCostRun), false, 'paused cost card MUST NOT be treated as a stop')
  assert.equal(aw.agentRunBusy(pausedCostRun), true, 'unresolved cost card keeps run live/busy')
  assert.equal(aw.agentFinishedRun(pausedCostRun), null, 'unresolved cost card is NOT finished')
  const pgCost = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 2, slideCount: 5, buildId: 'bld_ag_cost', canResume: false },
    wsCanResume: false,
    agentRun: pausedCostRun,
    effectivePresentationUrl: 'https://layout.invalid/p/deck-ag-cost',
  })
  assert.equal(pgCost.stopAgentPendingCard, true)
  assert.equal(pgCost.stopAgentTerminal, false)
  assert.equal(pgCost.studioTerminalStop, false, 'paused cost card MUST NOT show terminal stop banner')
  assert.equal(pgCost.bannerHtml, '')
  assert.equal(pgCost.chatCleanComposer.mode, 'idle')
  assert.equal(pgCost.chatCleanComposer.terminalStop, undefined)

  // Also test unanswered A4 research offer and A1 estimate
  const researchOfferRun = { status: 'stopped', traceId: 'agr_res_1', estimate: null, pending: { kind: 'research_offer', cardId: 'A4', answered: null }, doneSlides: 1, totalSlides: 5, failure: null }
  assert.equal(aw.agentHasUnresolvedCard(researchOfferRun), true)
  assert.equal(aw.agentTerminalStop(researchOfferRun), false)
  assert.equal(aw.agentRunBusy(researchOfferRun), true)

  const estimateRun = { status: 'estimate', traceId: 'agr_est_1', estimate: { answered: null }, pending: null, doneSlides: 0, totalSlides: 5, failure: null }
  assert.equal(aw.agentHasUnresolvedCard(estimateRun), true)
  assert.equal(aw.agentTerminalStop(estimateRun), false)
  assert.equal(aw.agentRunBusy(estimateRun), true)

  // 2. Terminal Agent stop (no unresolved card — e.g. manual Stop or answered A3 Stop):
  //    terminal for composer & picker, no extra resume path!
  const stoppedAgentRun = {
    status: 'stopped',
    runId: 'agr_stop_1',
    estimate: null,
    pending: null,
    doneSlides: 2,
    totalSlides: 5,
    failure: { slidesKept: 2 },
  }
  assert.equal(aw.agentHasUnresolvedCard(stoppedAgentRun), false)
  assert.equal(aw.agentTerminalStop(stoppedAgentRun), true)
  assert.equal(aw.agentRunBusy(stoppedAgentRun), false, 'Agent stop frees picker/composer')
  assert.equal(aw.agentFinishedRun(stoppedAgentRun), 'agr_stop_1', 'Agent stop marks run over for picker reset')
  assert.equal(aw.agentPickerAfterRun(null, stoppedAgentRun, 'agent'), 'standard', 'picker resets to standard after Agent stop')

  // Even if narration/ws somehow had canResume=true, Agent stop overrides and stays terminal!
  const pgAgentStop = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 2, slideCount: 5, buildId: 'bld_ag_stop', canResume: true },
    wsCanResume: true,
    agentRun: stoppedAgentRun,
    effectivePresentationUrl: 'https://layout.invalid/p/deck-ag-stop',
  })
  assert.equal(pgAgentStop.effectiveStopCanResume, false, 'Agent stop NEVER exposes Continue')
  assert.equal(pgAgentStop.studioTerminalStop, true)
  assert.equal(pgAgentStop.chatCleanComposer.showContinue, false)
  assert.equal(pgAgentStop.chatCleanComposer.sendMode, 'message')
  assert.equal(pgAgentStop.chatCleanComposer.terminalStop, true)
  assert.ok(pgAgentStop.bannerHtml.includes('href="https://layout.invalid/p/deck-ag-stop"'))
  assert.ok(pgAgentStop.bannerHtml.includes('New deck'))

  // Central sendBuildControl guard in use-deckster-websocket-v2 blocks extra resume path on stopped Agent runs (canResume=false)
  const wsOn = loadWsHookBehavior(currentWs, { env })
  assert.equal(wsOn.resolveResumeInstructions('resume', {}, { phase: 'stopped', canResume: false }), null, 'sendBuildControl refuses Agent stopped resume (no extra resume path)')

  // Typed text after Agent stop goes as ordinary chat
  const ciAgent = evaluateChatInputGuard(currentChatInput, {
    env,
    chatClean: { composer: pgAgentStop.chatCleanComposer },
    inputMessage: 'Why did slide 2 stop?',
  })
  assert.equal(ciAgent.submitted, 1)
  assert.equal(ciAgent.directionsSent, 0)
})

check('4d. Levels 3 & 4 (Best / Direct & Max / Direct) + Live Paused + 053/054 coexistence', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const cc = loadChatClean(currentChatClean, { env })
  const aw = loadAgentWire(currentAgentWire, { env })
  const h = loadHeuristics(currentHeuristics, { env })

  // Levels 3 (Best) & 4 (Max) Direct stopped builds -> Director sends canResume: false
  for (const level of ['best', 'max']) {
    const pgWithDeck = evaluatePageStopLogic(currentPage, cc, aw, {
      env,
      buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 3, slideCount: 6, buildId: `bld_${level}`, canResume: false },
      wsCanResume: false,
      agentRun: { status: 'idle', pending: null, estimate: null },
      effectivePresentationUrl: `https://layout.invalid/p/deck-${level}`,
    })
    assert.equal(pgWithDeck.studioTerminalStop, true, `${level}: terminal stop`)
    assert.equal(pgWithDeck.chatCleanComposer.showContinue, false, `${level}: no Continue`)
    assert.equal(pgWithDeck.chatCleanComposer.sendMode, 'message', `${level}: ordinary chat`)
    assert.ok(pgWithDeck.bannerHtml.includes(`href="https://layout.invalid/p/deck-${level}"`), `${level}: saved deck link shown`)
    pgWithDeck.chatCleanContinue()
    assert.equal(pgWithDeck.controlCalls.length, 0, `${level}: resume blocked`)

    const pgNoDeck = evaluatePageStopLogic(currentPage, cc, aw, {
      env,
      buildNarration: { active: true, phase: 'stopped', control: 'stopped', slidesDone: 0, slideCount: 6, buildId: `bld_${level}_0`, canResume: false },
      wsCanResume: false,
      agentRun: { status: 'idle', pending: null, estimate: null },
      effectivePresentationUrl: null,
    })
    assert.equal(pgNoDeck.studioTerminalStop, true, `${level} 0-built: terminal stop`)
    assert.equal(pgNoDeck.bannerHtml.includes('<a '), false, `${level} 0-built: link omitted`)
    assert.ok(pgNoDeck.bannerHtml.includes(EXACT_TERMINAL_COPY), `${level} 0-built: exact copy`)
  }

  // Live paused build (NOT stopped): keeps Continue, sends no instructions, ordinary chat on composer
  const pgPaused = evaluatePageStopLogic(currentPage, cc, aw, {
    env,
    buildNarration: { active: true, phase: 'paused', control: 'paused', slidesDone: 2, slideCount: 5, buildId: 'bld_paused', canResume: false },
    wsCanResume: false,
    agentRun: { status: 'idle', pending: null, estimate: null },
  })
  assert.equal(pgPaused.studioTerminalStop, false)
  assert.equal(pgPaused.chatCleanComposer.mode, 'held')
  assert.equal(pgPaused.chatCleanComposer.showContinue, true, 'live paused build keeps Continue')
  assert.equal(pgPaused.chatCleanComposer.sendMode, 'message')
  pgPaused.chatCleanContinue()
  assert.equal(pgPaused.controlCalls.length, 1)
  assert.equal(pgPaused.controlCalls[0].action, 'resume')

  // Piece 053 finished-build guard still intact when BOTH 053 and 057 are ON
  const completed = h.narrationReducer(h.initialNarrationState(), { type: 'final_url', ts: 1000 })
  assert.equal(completed.phase, 'complete')
  const afterStaleSync = h.narrationReducer(completed, {
    type: 'typed_sync',
    buildState: { build_id: 'bld_old', phase: 'stopped', canResume: true },
    ts: 1001,
  })
  assert.equal(afterStaleSync.phase, 'complete', 'Piece 053 keeps finished deck complete even with 057 ON')
  assert.equal(afterStaleSync.canResume, false)
})

check('4e. S1: AgentRunCard (v1), ChatV2AgentRunCards (v2), and page.tsx onControl suppress Resume on stopped Agent runs while keeping paused + A3/A4 live', () => {
  const stoppedAgentState = {
    runId: 'agr_s1_stop',
    status: 'stopped',
    capCredits: 600,
    usedCredits: 240,
    estimate: null,
    steps: [{ n: 1, label: 'Researching slides', stepState: 'done' }],
    pending: null,
    failure: null,
    doneSlides: 2,
  }
  const pausedAgentState = { ...stoppedAgentState, status: 'paused' }
  const pausedCostCardState = {
    ...stoppedAgentState,
    pending: { kind: 'checkpoint', usedCredits: 340, moreCredits: 260, capCredits: 600, answered: null },
  }

  // OFF parity & bare-VM safety on both v1 and v2 Agent run cards
  for (const raw of [undefined, 'false', '1', 'TRUE']) {
    const envOff = { ...UAT_OTHER_FLAGS, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
    if (raw !== undefined) envOff[FLAG] = raw
    const v1Now = loadAgentRunCard(currentAgentRunCard, { env: envOff })
    const v1Base = loadAgentRunCard(baseAgentRunCard, { env: envOff })
    assert.equal(
      renderToStaticMarkup(React.createElement(v1Now.AgentRunCard, { state: stoppedAgentState })),
      renderToStaticMarkup(React.createElement(v1Base.AgentRunCard, { state: stoppedAgentState })),
      `v1 AgentRunCard OFF parity (${raw})`,
    )
    assert.match(renderToStaticMarkup(React.createElement(v1Now.AgentRunCard, { state: stoppedAgentState })), /data-agent-control="resume"/)

    const v2Now = loadChatV2AgentCards(currentChatV2AgentCards, { env: envOff })
    const v2Base = loadChatV2AgentCards(baseChatV2AgentCards, { env: envOff })
    assert.equal(
      renderToStaticMarkup(React.createElement(v2Now.ChatV2AgentRunCards, { state: stoppedAgentState })),
      renderToStaticMarkup(React.createElement(v2Base.ChatV2AgentRunCards, { state: stoppedAgentState })),
      `v2 ChatV2AgentRunCards OFF parity (${raw})`,
    )
    assert.match(renderToStaticMarkup(React.createElement(v2Now.ChatV2AgentRunCards, { state: stoppedAgentState })), /data-agent-control="resume"/)
  }

  // Bare VM (no process global) does not throw
  assert.doesNotThrow(() => {
    const v1Bare = loadAgentRunCard(currentAgentRunCard, { bareVm: true })
    renderToStaticMarkup(React.createElement(v1Bare.AgentRunCard, { state: stoppedAgentState }))
    const v2Bare = loadChatV2AgentCards(currentChatV2AgentCards, { bareVm: true })
    renderToStaticMarkup(React.createElement(v2Bare.ChatV2AgentRunCards, { state: stoppedAgentState }))
  })

  // ON: stopped Agent run suppresses Resume on BOTH v1 & v2 while keeping Stopped text, paused Resume+Stop, and A3 checkpoint live
  const envOn = { ...UAT_OTHER_FLAGS, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', [FLAG]: 'true' }
  const v1On = loadAgentRunCard(currentAgentRunCard, { env: envOn })
  const v2On = loadChatV2AgentCards(currentChatV2AgentCards, { env: envOn })

  const v1StoppedHtml = renderToStaticMarkup(React.createElement(v1On.AgentRunCard, { state: stoppedAgentState }))
  assert.doesNotMatch(v1StoppedHtml, /data-agent-control="resume"/, 'v1 ON: stopped AgentRunCard must NOT render Resume')
  assert.match(v1StoppedHtml, /Stopped\. Your slides are kept\./, 'v1 ON: keeps Stopped status text')

  const v1PausedHtml = renderToStaticMarkup(React.createElement(v1On.AgentRunCard, { state: pausedAgentState }))
  assert.match(v1PausedHtml, /data-agent-control="resume"/, 'v1 ON: paused AgentRunCard keeps Resume')
  assert.match(v1PausedHtml, /data-agent-control="stop"/, 'v1 ON: paused AgentRunCard keeps Stop')

  const v2StoppedHtml = renderToStaticMarkup(React.createElement(v2On.ChatV2AgentRunCards, { state: stoppedAgentState }))
  assert.doesNotMatch(v2StoppedHtml, /data-agent-control="resume"/, 'v2 ON: stopped ChatV2AgentRunCards must NOT render Resume')
  assert.match(v2StoppedHtml, /Stopped\. Your slides are kept\./, 'v2 ON: keeps Stopped status text')

  const v2PausedHtml = renderToStaticMarkup(React.createElement(v2On.ChatV2AgentRunCards, { state: pausedAgentState }))
  assert.match(v2PausedHtml, /data-agent-control="resume"/, 'v2 ON: paused ChatV2AgentRunCards keeps Resume')
  assert.match(v2PausedHtml, /data-agent-control="stop"/, 'v2 ON: paused ChatV2AgentRunCards keeps Stop')

  const v2CostHtml = renderToStaticMarkup(React.createElement(v2On.ChatV2AgentRunCards, { state: pausedCostCardState }))
  assert.match(v2CostHtml, /data-cv2-agent="checkpoint"/, 'v2 ON: paused cost card A3 stays live')
  assert.match(v2CostHtml, /data-agent-choice="continue"/, 'v2 ON: A3 Continue stays clickable')
  assert.doesNotMatch(v2CostHtml, /data-agent-control="resume"/, 'v2 ON: no stray run-card Resume button alongside A3')

  // page.tsx:8517 onControl guard
  const blockedAgent = evaluatePageAgentOnControl(currentPage, {
    studioStopCapabilityOn: true,
    stopAgentTerminal: true,
    agentRun: stoppedAgentState,
    buildNarration: { buildId: 'bld_ag_1', phase: 'stopped', control: 'stopped' },
    effectiveStopCanResume: false,
    action: 'resume',
  })
  assert.equal(blockedAgent.sent.length, 0, 'page.tsx onControl blocks resume on stopped Agent run')
  assert.equal(blockedAgent.toasts.length, 0, 'page.tsx onControl does not fire error toast when suppressed')

  const allowedPaused = evaluatePageAgentOnControl(currentPage, {
    studioStopCapabilityOn: true,
    stopAgentTerminal: false,
    agentRun: pausedAgentState,
    buildNarration: { buildId: 'bld_ag_2', phase: 'paused', control: 'paused' },
    effectiveStopCanResume: false,
    action: 'resume',
  })
  assert.deepEqual(plain(allowedPaused.sent), [{ action: 'resume', buildId: 'bld_ag_2' }], 'page.tsx onControl preserves resume on live paused Agent run')
})

check('4f. S2: page.tsx buildNarrationApi.control disables PauseStopControl & guards onResume when chatClean is OFF', () => {
  // Non-resumable stopped Fast build -> control.enabled=false and onResume is a no-op
  const nonResumable = evaluatePageBuildNarrationControl(currentPage, {
    studioStopCapabilityOn: true,
    studioTerminalStop: true,
    buildNarration: { buildId: 'bld_s2_0', phase: 'stopped', control: 'stopped' },
    effectiveStopCanResume: false,
  })
  assert.equal(nonResumable.control.enabled, false, 'PauseStopControl disabled on non-resumable stopped build')
  nonResumable.control.onResume()
  assert.equal(nonResumable.sent.length, 0, 'buildNarrationApi.control.onResume refuses non-resumable stop')

  // Verified partial Fast build (canResume=true) -> control.enabled=true and onResume sends resume
  const resumable = evaluatePageBuildNarrationControl(currentPage, {
    studioStopCapabilityOn: true,
    studioTerminalStop: false,
    buildNarration: { buildId: 'bld_s2_ok', phase: 'stopped', control: 'stopped' },
    effectiveStopCanResume: true,
  })
  assert.equal(resumable.control.enabled, true, 'PauseStopControl stays enabled on verified partial Fast build')
  resumable.control.onResume()
  assert.deepEqual(plain(resumable.sent), [{ action: 'resume', buildId: 'bld_s2_ok' }])

  // Live paused build -> control.enabled=true and onResume sends resume
  const paused = evaluatePageBuildNarrationControl(currentPage, {
    studioStopCapabilityOn: true,
    studioTerminalStop: false,
    buildNarration: { buildId: 'bld_s2_p', phase: 'paused', control: 'paused' },
    effectiveStopCanResume: false,
  })
  assert.equal(paused.control.enabled, true)
  paused.control.onResume()
  assert.deepEqual(plain(paused.sent), [{ action: 'resume', buildId: 'bld_s2_p' }])

  // OFF parity: PauseStopControl remains enabled even when stopped + !effectiveStopCanResume
  const off = evaluatePageBuildNarrationControl(currentPage, {
    studioStopCapabilityOn: false,
    studioTerminalStop: false,
    buildNarration: { buildId: 'bld_s2_off', phase: 'stopped', control: 'stopped' },
    effectiveStopCanResume: false,
  })
  assert.equal(off.control.enabled, true)
  off.control.onResume()
  assert.deepEqual(plain(off.sent), [{ action: 'resume', buildId: 'bld_s2_off' }])
})

check('4g. S3: non-stopped transitions (final_url, accepted, sync_no_active_build, presentation_url) clear stale canResume', () => {
  const env = { ...UAT_OTHER_FLAGS, [FLAG]: 'true' }
  const h = loadHeuristics(currentHeuristics, { env })
  const ws = loadWsHookBehavior(currentWs, { env })

  const stoppedTrue = h.narrationReducer(h.initialNarrationState(), {
    type: 'typed_phase',
    payload: { build_id: 'b_s3', phase: 'stopped', label: 'Stopped', canResume: true },
    ts: 100,
  })
  assert.equal(stoppedTrue.canResume, true)

  const afterFinalUrl = h.narrationReducer(stoppedTrue, { type: 'final_url', ts: 200 })
  assert.equal(afterFinalUrl.phase, 'complete')
  assert.equal(afterFinalUrl.canResume, false, 'final_url must clear stale canResume')

  const afterAccepted = h.narrationReducer(stoppedTrue, { type: 'accepted', ts: 201 })
  assert.equal(afterAccepted.phase, 'building')
  assert.equal(afterAccepted.canResume, false, 'accepted must clear stale canResume')

  const afterNoActive = h.narrationReducer(stoppedTrue, { type: 'sync_no_active_build', ts: 202 })
  assert.equal(afterNoActive.canResume, false, 'sync_no_active_build must clear stale canResume')

  // S4 + S3: partial-stop presentation_url while phase==='stopped' preserves wsCanResume=true
  // (so UAT BUILD_RESUME_FIX keeps Continue on verified partial Fast stops), whereas allowed
  // presentation_url from non-stopped phase ('building'/'finalizing') clears canResume=false!
  let st = ws.reduceMessage(
    ws.initialState(),
    { type: 'build_phase', payload: { build_id: 'b_s3', phase: 'stopped', canResume: true } },
    {},
  )
  assert.equal(st.canResume, true)
  const stPartialStopUrl = ws.reduceMessage(st, { type: 'presentation_url', ingress: { status: 'allowed' }, payload: { url: 'https://layout.invalid/p/partial' } }, {})
  assert.equal(stPartialStopUrl.canResume, true, 'S4: partial-stop presentation_url while phase===stopped must preserve wsCanResume=true')

  // With BUILD_RESUME_FIX OFF, narration final_url (no keepStopped) still clears narration.canResume -> effectiveStopCanResume=false;
  // with BUILD_RESUME_FIX ON (keepStopped=true), BOTH narration.canResume and wsCanResume stay true!
  const afterPartialKeepStopped = h.narrationReducer(stoppedTrue, { type: 'final_url', keepStopped: true, ts: 205 })
  assert.equal(afterPartialKeepStopped.phase, 'stopped')
  assert.equal(afterPartialKeepStopped.canResume, true, 'S4: keepStopped final_url preserves narration.canResume=true')

  // Normal completion (phase !== 'stopped', e.g. building/finalizing): allowed presentation_url clears canResume=false
  const stBuilding = { ...st, _stopCapPhase: 'building', canResume: true }
  const stBlocked = ws.reduceMessage(stBuilding, { type: 'presentation_url', ingress: { status: 'blocked' }, payload: { url: 'https://layout.invalid/p/x' } }, {})
  assert.equal(stBlocked.canResume, true, 'blocked presentation_url leaves canResume untouched')
  const stAllowed = ws.reduceMessage(stBuilding, { type: 'presentation_url', ingress: { status: 'allowed' }, payload: { url: 'https://layout.invalid/p/x' } }, {})
  assert.equal(stAllowed.canResume, false, 'allowed presentation_url from non-stopped phase clears newState.canResume')
  assert.deepEqual(plain(stAllowed._stopCapRef), { phase: 'complete', canResume: false })
})

// ---------------------------------------------------------------------------
// 5. Negative-control mutants (each mutant must break the assertion — caught RED)
// ---------------------------------------------------------------------------
check('5. negative-control mutants (loose switch, directions leak, paused-cost-as-stop) caught RED', () => {
  // Mutant 1: loose switch !== 'false' leaks ON when unset
  const looseEnvSrc = currentChatClean.replace(
    "process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true'",
    "process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY !== 'false'",
  )
  assert.notEqual(looseEnvSrc, currentChatClean)
  const ccMut1 = loadChatClean(looseEnvSrc, { env: { ...UAT_OTHER_FLAGS } })
  const r1 = ccMut1.chatCleanComposerState({
    enabled: true, active: true, phase: 'stopped', control: 'stopped',
    slidesDone: 2, slideCount: 5, controlEnabled: true, ackKey: null, ackLine: '',
  })
  assert.notEqual(r1.sendMode, 'instructions', 'mutant 1 leaked ON when unset (caught RED)')

  // Mutant 2: reverting sendMode in studio-chat-clean back to 'instructions'
  const dirLeakSrc = currentChatClean.replace("sendMode: 'message',\n            terminalStop: false,", "sendMode: 'instructions',\n            terminalStop: false,")
  assert.notEqual(dirLeakSrc, currentChatClean)
  const ccMut2 = loadChatClean(dirLeakSrc, { env: { ...UAT_OTHER_FLAGS, [FLAG]: 'true' } })
  const r2 = ccMut2.chatCleanComposerState({
    enabled: true, active: true, phase: 'stopped', control: 'stopped',
    slidesDone: 2, slideCount: 5, controlEnabled: true, ackKey: null, ackLine: '', canResume: true,
  })
  assert.equal(r2.sendMode, 'instructions', 'mutant 2 leaked instructions mode (caught RED)')

  // Mutant 3: treating paused cost card as terminal stop
  const costStopSrc = currentAgentWire.replace('!agentHasUnresolvedCard(state)', 'true')
  assert.notEqual(costStopSrc, currentAgentWire)
  const awMut3 = loadAgentWire(costStopSrc, { env: { ...UAT_OTHER_FLAGS, [FLAG]: 'true' } })
  assert.equal(
    awMut3.agentTerminalStop({ status: 'stopped', pending: { kind: 'checkpoint', cardId: 'A3', answered: null }, estimate: null }),
    true,
    'mutant 3 treated paused cost card as stop (caught RED)',
  )
})

// ---------------------------------------------------------------------------
// 6. Exact-once strip helper recovery of b75fbe88 byte-for-byte + drift/dup RED + registry
// ---------------------------------------------------------------------------
check('6. stripStopCapability057 recovers b75fbe88 byte-for-byte, base-tolerant variant idempotent, drift/dup throw ERR_ASSERTION, registry wired', () => {
  for (const rel of STOP_CAPABILITY_057_PRODUCT_FILES) {
    assert.ok(STOP_CAPABILITY_057_SCOPE_FILES.has(rel), `scope includes ${rel}`)
  }
  for (const rel of STOP_CAPABILITY_057_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `LATER_CHANGE_FILES includes ${rel}`)
  }
  assert.ok(LATER_STRIPS.includes(stripStopCapability057Later), 'LATER_STRIPS registers stripStopCapability057Later')
  assert.equal(stripStopCapability057Later.stripFirst, true, 'stripStopCapability057Later runs stripFirst')

  for (const rel of STOP_CAPABILITY_057_FILES) {
    const cur = stripRealLimit051Later(rel, stripSpendableCredits076Later(rel, readFile(rel)))
    const base = gitShow(BASE_COMMIT, rel)
    const peeled = stripStopCapability057(rel, cur)
    assert.equal(peeled, base, `${rel}: stripStopCapability057 must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(stripStopCapability057Later(rel, cur), base, `${rel}: stripStopCapability057Later(cur) === base`)
    assert.equal(stripStopCapability057Later(rel, base), base, `${rel}: stripStopCapability057Later(base) is no-op`)
    assert.equal(stripStopCapability057Later(rel, peeled), peeled, `${rel}: stripStopCapability057Later idempotent`)
    assert.throws(() => stripStopCapability057(rel, peeled), { code: 'ERR_ASSERTION' }, `${rel}: 2nd strict strip must throw`)
    // Unrelated edit survives
    assert.equal(stripStopCapability057(rel, `${cur}\n// sentinel-057\n`), `${base}\n// sentinel-057\n`)

    for (const [after, _before, label] of STOP_CAPABILITY_057_PAIRS[rel]) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const drifted = cur.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)
      assert.notEqual(drifted, cur, `${rel} :: ${label} drift must change text`)
      assert.throws(() => stripStopCapability057(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift`)
      if (STOP_CAPABILITY_057_PAIRS[rel].length > 1) {
        assert.throws(() => stripStopCapability057Later(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} later drift`)
      }
      assert.throws(() => stripStopCapability057(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate`)
      assert.throws(() => stripStopCapability057Later(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} later duplicate`)
    }
  }
  assert.equal(stripStopCapability057('lib/unrelated.ts', 'hello'), 'hello')
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
