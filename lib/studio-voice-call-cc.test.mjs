// Offline unit + component + controller + mutation proof for COMP-1 CC-2 (Companion Call Menu),
// CC-3 (In-Call Clickable QuestionCard), and Rule 5 (/settings/account link).
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

import {
  STUDIO_VOICE_CALL_CC_BASE_COMMIT,
  STUDIO_VOICE_CALL_CC_ENV_BLOCK,
  STUDIO_VOICE_CALL_CC_REGISTRY_LINES,
  STUDIO_VOICE_CALL_CC_SCOPE_FILES,
  stripStudioVoiceCallCc,
} from '../scripts/studio-voice-call-cc-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterChanges,
} from '../scripts/studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile errors: ${errors.map(e => e.messageText).join('; ')}`)
  return out.outputText
}

function makeHost({ env = {}, stubs = {}, over = {} } = {}) {
  const cache = new Map()
  const resolveFile = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    throw new Error(`Cannot resolve ${spec} from ${path.relative(root, from)}`)
  }
  const icons = new Proxy({}, { get: (_t, key) => () => React.createElement('span', { 'data-icon': String(key) }) })
  const defaultStubs = {
    react: React,
    'react/jsx-runtime': jsxRuntime,
    'react-dom': { createPortal: child => child },
    'lucide-react': icons,
    '@/components/ui/button': {
      Button: ({ children, ...props }) => React.createElement('button', props, children),
    },
    'next/link': {
      __esModule: true,
      default: ({ href, children, ...props }) => React.createElement('a', { href, ...props }, children),
    },
    ...stubs,
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const src = rel in over ? over[rel] : fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (spec in defaultStubs) return defaultStubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveFile(abs, spec))
      throw new Error(`Unexpected external import ${spec} in ${rel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: { ...env } },
      Math, Number, String, Object, Array, Set, Map, Date, RegExp, Error, JSON, Promise,
      AbortController, Blob, URL, encodeURIComponent, decodeURIComponent, console, setTimeout, clearTimeout,
    }
    sandbox.globalThis = sandbox
    vm.runInNewContext(compileTs(src, rel), sandbox, { filename: rel })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

const SAMPLE_QUESTION_SET = {
  id: 'qs-1',
  intro: 'A few quick questions before I draft the deck:',
  questions: [
    {
      id: 'q1',
      text: 'Who is this deck for?',
      suggestions: [{ label: 'The board', recommended: true }, { label: 'All staff' }, { label: 'The public' }],
      allow_free_text: true,
    },
    {
      id: 'q2',
      text: 'How long should it be?',
      suggestions: [{ label: '6 slides', recommended: true }, { label: '10 slides' }, { label: '15 slides' }],
      allow_free_text: true,
    },
  ],
}

const SAMPLE_ACTION_FRAME = {
  type: 'action_request',
  session_id: 'sess-1',
  message_id: 'msg-q1',
  timestamp: '2026-12-16T03:00:00Z',
  payload: {
    prompt_text: 'Please answer these questions.',
    spoken: 'Question one: Who is this deck for? The board, all staff, or the public? Question two: How long should it be? Six, ten, or fifteen slides?',
    companion_state: 'waiting',
    question_set: SAMPLE_QUESTION_SET,
    actions: [{ label: 'Skip questions', value: 'skip_questions', primary: false, requires_input: false }],
  },
}

const SAMPLE_SNAPSHOT = (mode = 'video', overrides = {}) => ({
  active: true,
  starting: false,
  phase: 'idle',
  scene: 'idle',
  chip: 'Your turn',
  dance: false,
  caption: null,
  progress: null,
  notice: null,
  mode,
  muted: false,
  reducedMotion: false,
  holding: false,
  latched: false,
  transcript: [],
  controls: { talk: true, stop: true, mute: true, end: true },
  ...overrides,
})

async function runLibSuite(over = {}) {
  for (const [val, want] of [[undefined, false], ['', false], ['false', false], ['1', false], ['TRUE', false], ['true', true]]) {
    const env = val === undefined ? {} : { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: val }
    const mod = makeHost({ env, over }).load('lib/studio-voice-call-cc.ts')
    assert.equal(mod.STUDIO_VOICE_CALL_CC_ENABLED, want, `flag ${String(val)} -> ${want}`)
  }

  const mod = makeHost({ env: { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }, over }).load('lib/studio-voice-call-cc.ts')
  // Room persistence + safe SSR / throwing storage fallback
  assert.equal(mod.VOICE_CALL_ROOM_STORAGE_KEY, 'deckster.voiceCall.background.v1')
  assert.equal(mod.readVoiceCallRoom(null), 'studio', 'null storage -> studio')
  assert.equal(mod.readVoiceCallRoom({ getItem: () => { throw new Error('blocked') } }), 'studio', 'throwing getItem -> studio')
  assert.equal(mod.readVoiceCallRoom({ getItem: () => 'invalid-room' }), 'studio', 'invalid room -> studio')

  const map = new Map()
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }
  for (const room of ['studio', 'library', 'city', 'plain']) {
    mod.writeVoiceCallRoom(storage, room)
    assert.equal(map.get('deckster.voiceCall.background.v1'), room)
    assert.equal(mod.readVoiceCallRoom(storage), room)
  }
  mod.writeVoiceCallRoom(storage, 'bogus')
  assert.equal(mod.readVoiceCallRoom(storage), 'plain', 'invalid room write ignored')
  assert.doesNotThrow(() => mod.writeVoiceCallRoom({ setItem: () => { throw new Error('quota') } }, 'city'))

  // Read-aloud voice trigger matching & non-matching normal answers
  for (const trigger of [
    'read them',
    'Read them!',
    'read the questions',
    'Please read the questions aloud.',
    'Can you read aloud?',
    'read it aloud',
    'read those',
    'What are the questions?',
    'could you read them to me please',
  ]) {
    assert.equal(mod.isReadQuestionsAloudCommand(trigger), true, `should trigger read-aloud: ${trigger}`)
  }
  for (const normal of [
    '',
    'The board',
    '6 slides',
    'All staff, 10 slides',
    'Read the quarterly report to investors',
    'Make sure executives can read the slides easily',
    'We want the audience to read aloud during the workshop',
    'Yes go ahead',
  ]) {
    assert.equal(mod.isReadQuestionsAloudCommand(normal), false, `must NOT trigger read-aloud: ${normal}`)
  }

  // Question extraction & speech formatting
  const extracted = mod.extractQuestionSetFromFrame(SAMPLE_ACTION_FRAME)
  assert.ok(extracted && extracted.messageId === 'msg-q1' && extracted.questionSet.questions.length === 2)
  assert.equal(mod.extractQuestionSetFromFrame({ type: 'chat_message', payload: {} }), null)
  const speech = mod.formatQuestionSetForSpeech(SAMPLE_QUESTION_SET)
  assert.ok(speech.includes('Question 1: Who is this deck for?'))
  assert.ok(speech.includes('The board, All staff, The public'))
  assert.ok(speech.includes('Question 2: How long should it be?'))
}

async function runControllerSuite(over = {}) {
  const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve() }
  const runScenario = async (ccEnabled, opts = {}) => {
    const env = {
      NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
      ...(ccEnabled ? { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' } : {}),
    }
    const host = makeHost({ env, over })
    const { VoiceCallController } = host.load('lib/studio-voice-call-controller.ts')
    let nowMs = 1000
    const spokenCalls = []
    const sentTurns = []
    const preparedCalls = []
    const playedHookTexts = []
    let playerStopped = 0
    let activePlayHooks = null
    let transcribeText = 'read them'

    const ctl = new VoiceCallController({
      env: {
        secureContext: () => true,
        hasMic: () => true,
        openMic: async () => ({
          record: () => ({
            stop: async () => ({ blob: new Blob(['x']), durationMs: 800, peak: 0.4 }),
            cancel: () => {},
          }),
          level: () => 0.1,
          close: () => {},
        }),
        createPlayer: () => ({
          play: (_blob, hooks) => {
            playedHookTexts.push(hooks.text)
            activePlayHooks = hooks
            hooks.onStart()
          },
          stop: () => {
            playerStopped++
            activePlayHooks = null
          },
          level: () => 0.3,
        }),
        ...(opts.prepareSpeech
          ? { prepareSpeech: (blob, text) => { preparedCalls.push({ blob, text }); return opts.prepareSpeech(blob, text) } }
          : {}),
        now: () => nowMs,
        setTimer: () => 1,
        clearTimer: () => {},
        reducedMotion: () => false,
        macApp: () => false,
        mac: () => false,
      },
      port: {
        transcribe: async () => ({ text: transcribeText, costUsd: 0.001 }),
        speak: async (text) => {
          spokenCalls.push(text)
          return { audio: new Blob(['a']), costUsd: 0.001 }
        },
      },
      sendTurn: text => { sentTurns.push(text) },
      sendAction: () => {},
      isConnected: () => true,
    })

    await ctl.startCall('video')
    await flush()
    ctl.onFrame(SAMPLE_ACTION_FRAME)
    nowMs += 600
    ctl.tick()
    await flush()
    return { ctl, spokenCalls, sentTurns, preparedCalls, playedHookTexts, getStopped: () => playerStopped, finishAudio: () => { const h = activePlayHooks; activePlayHooks = null; h?.onEnd() }, setTranscribe: t => { transcribeText = t }, advance: ms => { nowMs += ms; ctl.tick() } }
  }

  // Flag OFF: speaks Director's full spoken text, no activeQuestion in snapshot, "read them" goes to Director as normal turn
  {
    const off = await runScenario(false)
    assert.equal('activeQuestion' in off.ctl.getSnapshot(), false, 'OFF: snapshot must not include activeQuestion')
    assert.ok(off.spokenCalls.some(s => s.includes('Who is this deck for?')), 'OFF: speaks Director payload.spoken unchanged')
    off.finishAudio()
    off.ctl.pttDown()
    await off.ctl.pttUp()
    await flush()
    assert.deepEqual(off.sentTurns, ['read them'], 'OFF: "read them" sent to Director unchanged')
  }

  // Flag ON: short spoken line override, activeQuestion tracked, voice "read them" reads aloud without sending chat turn, click/Stop interrupts, dismiss closes
  {
    const on = await runScenario(true)
    assert.deepEqual(on.spokenCalls, ['Please answer the questions below.'], 'ON: speaks ONLY short fixed line instead of long question list')
    assert.equal(on.ctl.getSnapshot().activeQuestion?.messageId, 'msg-q1', 'ON: activeQuestion populated')
    assert.equal(on.ctl.getSnapshot().caption, 'Please answer the questions below.', 'ON: short caption displayed')
    on.finishAudio()
    await flush()
    assert.equal(on.ctl.getSnapshot().scene, 'waiting', 'ON: companion waits quietly after short line')

    // Caption stays held while question card is open
    on.advance(12000)
    assert.equal(on.ctl.getSnapshot().caption, 'Please answer the questions below.', 'ON: caption stays visible while question card is open')

    // Saying "read them" triggers client-side readQuestionSetAloud (0 chat messages sent to Director!)
    on.spokenCalls.length = 0
    on.setTranscribe('Read them')
    on.ctl.pttDown()
    await on.ctl.pttUp()
    await flush()
    assert.equal(on.sentTurns.length, 0, 'ON: "read them" intercepted client-side (0 chat turns sent)')
    assert.equal(on.ctl.getSnapshot().readingQuestions, true, 'ON: readingQuestions === true while reading')
    assert.ok(on.spokenCalls.some(s => s.includes('Who is this deck for?')), 'ON: readQuestionSetAloud speaks formatted questions')
    assert.equal(on.ctl.getSnapshot().activeQuestion?.messageId, 'msg-q1', 'ON: question sheet stays open during read-aloud')

    // Clicking an option calls stopReadingQuestions() -> interrupts speech immediately!
    const stoppedBefore = on.getStopped()
    on.ctl.stopReadingQuestions()
    assert.ok(on.getStopped() > stoppedBefore, 'ON: click/stopReadingQuestions stops audio playback immediately')
    assert.equal(on.ctl.getSnapshot().readingQuestions, false, 'ON: readingQuestions cleared on interrupt')
    assert.equal(on.ctl.getSnapshot().activeQuestion?.messageId, 'msg-q1', 'ON: question sheet remains open after interrupting read-aloud')

    // Explicit Stop button also interrupts read-aloud
    on.ctl.readQuestionSetAloud()
    await flush()
    assert.equal(on.ctl.getSnapshot().readingQuestions, true)
    on.ctl.stop()
    assert.equal(on.ctl.getSnapshot().readingQuestions, false, 'ON: Stop clears readingQuestions')

    // Submitting answers closes activeQuestion via dismissActiveQuestion()
    on.ctl.dismissActiveQuestion()
    assert.equal(on.ctl.getSnapshot().activeQuestion, null, 'ON: dismissActiveQuestion closes sheet')

    // New action_request followed by closesOpenAction frame closes activeQuestion automatically
    on.ctl.onFrame({ ...SAMPLE_ACTION_FRAME, message_id: 'msg-q2' })
    assert.equal(on.ctl.getSnapshot().activeQuestion?.messageId, 'msg-q2')
    on.ctl.onFrame({ type: 'status_update', session_id: 'sess-1', message_id: 'st-1', payload: { status: 'thinking' } })
    assert.equal(on.ctl.getSnapshot().activeQuestion, null, 'ON: closesOpenAction closes activeQuestion')
  }

  // CA2-327 lip-sync hooks: prepareSpeech(blob, text) + hooks.text fire with item.text, safe if throwing/rejecting or omitted
  {
    const withHook = await runScenario(true, { prepareSpeech: () => Promise.reject(new Error('non-fatal')) })
    assert.equal(withHook.preparedCalls.length, 1, 'prepareSpeech fires once when spoken Blob resolves')
    assert.ok(withHook.preparedCalls[0].blob instanceof Blob, 'prepareSpeech receives Blob')
    assert.equal(withHook.preparedCalls[0].text, 'Please answer the questions below.', 'prepareSpeech receives exact item.text')
    assert.equal(withHook.playedHookTexts[0], 'Please answer the questions below.', 'player.play hooks.text carries item.text')
  }
}

async function runComponentsAndAccountSuite(over = {}) {
  // 1. QuestionCard flag-OFF / chat parity: identical markup to 2af79b1d when optional CC props omitted!
  const baseCardSrc = git('show', `${STUDIO_VOICE_CALL_CC_BASE_COMMIT}:components/builder/chat/question-card.tsx`)
  const curCard = makeHost({ over }).load('components/builder/chat/question-card.tsx').QuestionCard
  const oldCard = makeHost({ over: { 'components/builder/chat/question-card.tsx': baseCardSrc } }).load('components/builder/chat/question-card.tsx').QuestionCard
  const cardProps = {
    promptText: 'A few quick questions:',
    actions: [{ label: 'Skip', value: 'skip_questions', primary: false, requires_input: false }],
    messageId: 'msg-q1',
    onActionClick: () => {},
    questionSet: SAMPLE_QUESTION_SET,
    structuredEnabled: true,
    studio: true,
    onSubmitAnswers: () => {},
  }
  assert.equal(
    renderToStaticMarkup(React.createElement(curCard, cardProps)),
    renderToStaticMarkup(React.createElement(oldCard, cardProps)),
    'QuestionCard chat rendering is 100% byte-identical when CC props omitted',
  )

  // 2. CompanionCallMenu (CC-2) light & dark rendering
  const { CompanionCallMenu } = makeHost({ env: { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }, over }).load('components/builder/voice-call/companion-call-menu.tsx')
  const menuHtml = renderToStaticMarkup(React.createElement(CompanionCallMenu, {
    open: true,
    pack: 'maya',
    choices: ['maya', 'felix', 'bob', 'u-custom123'],
    names: { 'u-custom123': 'Yours' },
    voiceId: 'ava',
    room: 'studio',
    darkTheme: false,
    onSelectCompanion: () => {},
    onSelectVoice: () => {},
    onSelectRoom: () => {},
    onClose: () => {},
  }))
  assert.ok(menuHtml.includes('Change companion'), 'CC-2 header')
  assert.ok(menuHtml.includes('>Maya<') && menuHtml.includes('>Felix<') && menuHtml.includes('>Bob<') && menuHtml.includes('>Yours<'), 'CC-2 companions')
  assert.ok(menuHtml.includes('>Ava<') && menuHtml.includes('>Bright<') && menuHtml.includes('>Andrew<') && menuHtml.includes('>Lower<') && menuHtml.includes('>Alloy<') && menuHtml.includes('>Warm<'), 'CC-2 voices')
  assert.ok(menuHtml.includes('data-studio-voice-cc-preview="ava"') && menuHtml.includes('data-studio-voice-cc-preview="andrew"') && menuHtml.includes('data-studio-voice-cc-preview="alloy"'), 'CC-2 voice preview buttons')
  assert.ok(menuHtml.includes('>Studio<') && menuHtml.includes('>Library<') && menuHtml.includes('>City<') && menuHtml.includes('>Plain<'), 'CC-2 4 rooms')
  assert.ok(menuHtml.includes('Changes show straight away. The call carries on.'), 'CC-2 footer note')
  assert.ok(menuHtml.includes('href="/settings/profile#companions"') && menuHtml.includes('target="_blank"') && menuHtml.includes('All settings'), 'CC-2 All settings new-tab link')

  // 3. VoiceCallQuestionSheet (CC-3) rendering
  const { VoiceCallQuestionSheet } = makeHost({ env: { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }, over }).load('components/builder/voice-call/voice-call-question-sheet.tsx')
  const sheetHtml = renderToStaticMarkup(React.createElement(VoiceCallQuestionSheet, {
    question: {
      messageId: 'msg-q1',
      timestamp: 't1',
      answerKey: 'msg-q1',
      promptText: 'Please answer the questions below.',
      questionSet: SAMPLE_QUESTION_SET,
      actions: [],
    },
    readingAloud: false,
    holding: false,
    latched: false,
    muted: false,
    canTalk: true,
    onReadAloud: () => {},
    onStopReading: () => {},
    onInterruptReading: () => {},
    onSubmitAnswers: () => {},
    onActionClick: () => {},
    onTalkPress: () => {},
    onTalkRelease: () => {},
  }))
  assert.ok(sheetHtml.includes('Quick questions') && sheetHtml.includes('0 of 2 answered'), 'CC-3 header & count')
  assert.ok(sheetHtml.includes('Read aloud') && sheetHtml.includes('Hold to talk') && sheetHtml.includes('Send answers'), 'CC-3 read aloud + Send answers + Hold to talk')
  assert.ok(sheetHtml.includes('The board') && sheetHtml.includes('More questions appear as you answer. Click, type or say your answer.'), 'CC-3 option chips & hint')

  // 4. VoiceCallStage OFF vs ON prop forwarding & attributes
  const seenOff = []
  const StageOff = makeHost({
    env: {},
    over,
    stubs: { './companion-player': { CompanionPlayer: p => { seenOff.push(p); return React.createElement('div', { 'data-p': '1' }) } } },
  }).load('components/builder/voice-call/voice-call-stage.tsx').VoiceCallStage
  const htmlStageOff = renderToStaticMarkup(React.createElement(StageOff, {
    snapshot: SAMPLE_SNAPSHOT('video'),
    pack: 'felix',
    choices: ['felix', 'bob'],
    onChooseCompanion: () => {},
    getLevel: () => 0,
    onTalkPress: () => {},
    onTalkRelease: () => {},
    onStop: () => {},
    onMute: () => {},
    onEnd: () => {},
    onRetry: () => {},
    onDismissNotice: () => {},
    cc: {
      room: 'studio',
      onSelectRoom: () => {},
      onSelectCompanion: () => {},
      voiceId: 'andrew',
      onSelectVoice: () => {},
      question: null,
      readingQuestions: false,
      onReadQuestionsAloud: () => {},
      onStopReadingQuestions: () => {},
      onSubmitAnswers: () => {},
      onActionClick: () => {},
      MenuComponent: CompanionCallMenu,
      QuestionSheetComponent: VoiceCallQuestionSheet,
    },
  }))
  assert.equal(htmlStageOff.includes('data-voice-cc'), false, 'Stage OFF: no data-voice-cc')
  assert.equal('backgroundRoom' in seenOff[0], false, 'Stage OFF: no backgroundRoom prop')
  assert.equal('sheetOpen' in seenOff[0], false, 'Stage OFF: no sheetOpen prop')

  const seenOn = []
  const StageOn = makeHost({
    env: { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true', NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true' },
    over,
    stubs: { './companion-player': { CompanionPlayer: p => { seenOn.push(p); return React.createElement('div', { 'data-p': '1' }) } } },
  }).load('components/builder/voice-call/voice-call-stage.tsx').VoiceCallStage
  const htmlStageOn = renderToStaticMarkup(React.createElement(StageOn, {
    snapshot: SAMPLE_SNAPSHOT('video', { caption: 'Please answer the questions below.', scene: 'waiting', chip: 'Waiting' }),
    pack: 'felix',
    choices: ['maya', 'felix', 'bob'],
    onChooseCompanion: () => {},
    getLevel: () => 0,
    onTalkPress: () => {},
    onTalkRelease: () => {},
    onStop: () => {},
    onMute: () => {},
    onEnd: () => {},
    onRetry: () => {},
    onDismissNotice: () => {},
    cc: {
      room: 'library',
      onSelectRoom: () => {},
      onSelectCompanion: () => {},
      voiceId: 'andrew',
      onSelectVoice: () => {},
      question: {
        messageId: 'msg-q1',
        timestamp: 't1',
        answerKey: 'msg-q1',
        promptText: 'Please answer the questions below.',
        questionSet: SAMPLE_QUESTION_SET,
        actions: [],
      },
      readingQuestions: false,
      onReadQuestionsAloud: () => {},
      onStopReadingQuestions: () => {},
      onSubmitAnswers: () => {},
      onActionClick: () => {},
      MenuComponent: CompanionCallMenu,
      QuestionSheetComponent: VoiceCallQuestionSheet,
    },
  }))
  assert.ok(htmlStageOn.includes('data-voice-cc="true"'), 'Stage ON: data-voice-cc="true"')
  assert.ok(htmlStageOn.includes('data-voice-room="library"'), 'Stage ON: data-voice-room="library"')
  assert.ok(htmlStageOn.includes('data-voice-sheet="questions"'), 'Stage ON: data-voice-sheet="questions"')
  assert.ok(htmlStageOn.includes('data-studio-voice-cc-pill="true"'), 'Stage ON: unified companion pill')
  assert.ok(htmlStageOn.includes('Please answer the questions below.'), 'Stage ON: floating question caption')
  assert.equal(seenOn[0].backgroundRoom, 'library', 'Stage ON: forwards backgroundRoom to CompanionPlayer')
  assert.equal(seenOn[0].darkTheme, false, 'Stage ON: forwards darkTheme to CompanionPlayer')
  assert.equal(seenOn[0].sheetOpen, true, 'Stage ON: forwards sheetOpen=true when question sheet open')

  // 4b. Note A: when BOTH STUDIO_VOICE_PRESENTER_PROFILE_ENABLED and STUDIO_VOICE_CALL_CC_ENABLED are ON,
  // legacy top-bar <select data-studio-voice-profile-select="true"> NEVER flashes even if voiceStageProfileBinding is still set!
  {
    const bothEnv = {
      NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true',
    }
    const bothHost = makeHost({
      env: bothEnv,
      over,
      stubs: { './companion-player': { CompanionPlayer: () => React.createElement('div', { 'data-p': '1' }) } },
    })
    const profileMod = bothHost.load('lib/studio-voice-presenter-profile.ts')
    profileMod.setVoiceStageProfileBinding({
      companionId: 'felix',
      voiceId: 'andrew',
      voiceChoices: profileMod.VOICE_PROFILE_CHOICES,
      onSelectVoice: () => {},
    })
    const StageBoth = bothHost.load('components/builder/voice-call/voice-call-stage.tsx').VoiceCallStage
    const htmlBoth = renderToStaticMarkup(React.createElement(StageBoth, {
      snapshot: SAMPLE_SNAPSHOT('video'),
      pack: 'felix',
      choices: ['maya', 'felix', 'bob'],
      onChooseCompanion: () => {},
      getLevel: () => 0,
      onTalkPress: () => {},
      onTalkRelease: () => {},
      onStop: () => {},
      onMute: () => {},
      onEnd: () => {},
      onRetry: () => {},
      onDismissNotice: () => {},
      cc: {
        room: 'studio',
        onSelectRoom: () => {},
        onSelectCompanion: () => {},
        voiceId: 'andrew',
        onSelectVoice: () => {},
        question: null,
        readingQuestions: false,
        onReadQuestionsAloud: () => {},
        onStopReadingQuestions: () => {},
        onSubmitAnswers: () => {},
        onActionClick: () => {},
        MenuComponent: CompanionCallMenu,
        QuestionSheetComponent: VoiceCallQuestionSheet,
      },
    }))
    assert.equal(htmlBoth.includes('data-studio-voice-profile-select="true"'), false, 'Note A: legacy top-bar voice <select> must NOT render when ccActive is true (even if binding is still set)')
    assert.ok(htmlBoth.includes('data-studio-voice-cc-pill="true"'), 'Note A: unified CC companion pill renders cleanly')
    profileMod.setVoiceStageProfileBinding(null)
  }

  // 4c. DEFECT-1 & Note B: hook lifecycle & standalone CC voice resolution
  {
    const hookSrc = over['hooks/use-studio-voice-call.ts'] ?? read('hooks/use-studio-voice-call.ts')
    const ccImportEffect = hookSrc.match(/useEffect\(\(\) => \{ \/\/ VOICE-CALL-CC[\s\S]*?setCcComponents[\s\S]*?\}, \[([^\]]*)\]\) \/\/ VOICE-CALL-CC/)
    assert.ok(ccImportEffect, 'DEFECT-1: dynamic import effect for ccComponents must exist')
    assert.equal(ccImportEffect[1].trim(), 'enabled', `DEFECT-1: ccComponents dynamic-import useEffect must depend ONLY on [enabled] (got [${ccImportEffect[1]}]) so switching companion/voice never unmounts menu or question sheet`)
    assert.ok(hookSrc.includes('setVoiceStageProfileBinding(null) // VOICE-CALL-CC') && hookSrc.includes('}, [enabled, companion, resolvedVoiceId]) // VOICE-CALL-CC'), 'DEFECT-1: setVoiceStageProfileBinding(null) stays in its own separate effect')
    assert.ok(hookSrc.includes('made.setVoiceIdProvider?.(() => voiceIdRef.current) // VOICE-CALL-CC'), 'Note B: standalone CC wires voiceIdRef into VoiceCallController when STUDIO_VOICE_PRESENTER_PROFILE_ENABLED is off')
    assert.ok(hookSrc.includes('const ccResolvedVoiceId = STUDIO_VOICE_CALL_CC_ENABLED ?'), 'Note B: ccResolvedVoiceId resolves voice independently when STUDIO_VOICE_CALL_CC_ENABLED is on')
    // Behavioral proof of Note B: VoiceCallController.setVoiceIdProvider routes chosen voice to port.speak when CC is ON and profile flag is OFF!
    const ccOnlyHost = makeHost({ env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }, over })
    const { VoiceCallController } = ccOnlyHost.load('lib/studio-voice-call-controller.ts')
    let chosenVoice = 'andrew'
    const speakVoices = []
    const ctl = new VoiceCallController({
      env: {
        secureContext: () => true, hasMic: () => true,
        openMic: async () => ({ record: () => ({ stop: async () => ({ blob: new Blob(['x']), durationMs: 800, peak: 0.4 }), cancel: () => {} }), close: () => {} }),
        createPlayer: () => ({ play: (_b, h) => h.onStart(), stop: () => {}, level: () => 0 }),
        now: () => 1000, setTimer: () => 1, clearTimer: () => {}, reducedMotion: () => false, macApp: () => false, mac: () => false,
      },
      port: {
        transcribe: async () => ({ text: '', costUsd: 0 }),
        speak: async (_text, opts) => { speakVoices.push(opts?.voice); return { audio: new Blob(['a']), costUsd: 0 } },
      },
      sendTurn: () => {}, sendAction: () => {}, isConnected: () => true,
    })
    ctl.setVoiceIdProvider(() => chosenVoice)
    await ctl.startCall('video')
    ctl.onFrame(SAMPLE_ACTION_FRAME)
    assert.deepEqual(speakVoices, ['andrew'], 'Note B: standalone CC voice provider forwards selected voice to port.speak')
    chosenVoice = 'alloy'
    ctl.readQuestionSetAloud('Hello')
    assert.equal(speakVoices.at(-1), 'alloy', 'Note B: switching voice updates next spoken utterance immediately')
  }

  // 5. Rule 5: /settings/account OFF redirects to /settings/profile; ON renders link to /settings/profile#companions
  let redirectedTo = null
  const redirectStub = { redirect: dest => { redirectedTo = dest; throw new Error('NEXT_REDIRECT') } }
  const AccOff = makeHost({ env: {}, over, stubs: { 'next/navigation': redirectStub } }).load('app/(app)/settings/account/page.tsx').default
  assert.throws(() => AccOff(), /NEXT_REDIRECT/)
  assert.equal(redirectedTo, '/settings/profile', 'Account OFF: redirects to /settings/profile')

  redirectedTo = null
  const AccOn = makeHost({ env: { NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' }, over, stubs: { 'next/navigation': redirectStub } }).load('app/(app)/settings/account/page.tsx').default
  const accHtml = renderToStaticMarkup(React.createElement(AccOn))
  assert.equal(redirectedTo, null, 'Account ON: does not redirect')
  assert.ok(accHtml.includes('href="/settings/profile#companions"'), 'Account ON: links to /settings/profile#companions')
  assert.ok(accHtml.includes('Companions'), 'Account ON: mentions Companions')
}

const baseLaterChangesSrc = git('show', `${STUDIO_VOICE_CALL_CC_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
const baseStripsStart = baseLaterChangesSrc.indexOf('export const LATER_STRIPS = [')
const baseStripsEnd = baseLaterChangesSrc.indexOf('// one line per later change, above this comment', baseStripsStart)
const BASE_STRIP_COUNT = (baseLaterChangesSrc.slice(baseStripsStart, baseStripsEnd).match(/await import\(/g) ?? []).length

function stripPeersAfter(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceCallCc)
  return idx === -1 ? text : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}
function stripPeersBetweenBaseAndSelf(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceCallCc)
  if (idx <= BASE_STRIP_COUNT) return text
  return LATER_STRIPS.slice(BASE_STRIP_COUNT, idx).reduceRight((out, s) => s(rel, out) ?? out, text)
}
function stripAllPeersSinceBase(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceCallCc)
  const peers = LATER_STRIPS.slice(BASE_STRIP_COUNT).filter((_s, offset) => BASE_STRIP_COUNT + offset !== idx)
  return peers.reduceRight((out, s) => s(rel, out) ?? out, text)
}

function runStripAndOwnershipSuite() {
  const base = STUDIO_VOICE_CALL_CC_BASE_COMMIT
  assert.equal(base, '2af79b1d072e5ff57aea96dcecdbb1361f7dcbf0')
  assert.ok(LATER_STRIPS.includes(stripStudioVoiceCallCc))
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_VOICE_CALL_CC_ENV_BLOCK))
  assert.equal(STUDIO_VOICE_CALL_CC_REGISTRY_LINES.length, 3)

  const newFiles = new Set([
    'lib/studio-voice-call-cc.ts',
    'lib/studio-voice-call-cc.test.mjs',
    'components/builder/voice-call/companion-call-menu.tsx',
    'components/builder/voice-call/voice-call-question-sheet.tsx',
    'scripts/studio-voice-call-cc-strip.mjs',
  ])
  for (const rel of STUDIO_VOICE_CALL_CC_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} registered in LATER_CHANGE_FILES`)
    assert.ok(rel !== 'components/builder/voice-call/companion-player.tsx', '0 edits to OWNER-F companion-player.tsx')
    assert.ok(rel !== 'components/builder/voice-call/layered-face.ts', '0 edits to OWNER-F layered-face.ts')
    assert.ok(rel !== 'lib/avatar-lip-sync.ts', '0 edits to OWNER-F lib/avatar-lip-sync.ts')
    assert.ok(rel !== 'lib/avatar-thinking-gaze.ts', '0 edits to OWNER-F lib/avatar-thinking-gaze.ts')
    assert.ok(rel !== 'lib/studio-voice-call-ui.ts', '0 edits to OWNER-F lib/studio-voice-call-ui.ts')
    assert.ok(!rel.startsWith('lib/studio/voice-v2/'), '0 edits to OWNER-F lib/studio/voice-v2/*')
    if (newFiles.has(rel) || rel === '.env.example') continue
    const cur = stripPeersAfter(rel, read(rel))
    const stripped = stripStudioVoiceCallCc(rel, cur)
    assert.equal(stripStudioVoiceCallCc(rel, stripped), stripped, `${rel} strip idempotent`)
    assert.equal(
      stripPeersBetweenBaseAndSelf(rel, stripped),
      stripPeersBetweenBaseAndSelf(rel, git('show', `${base}:${rel}`)),
      `${rel} strip restores base byte-for-byte`,
    )
    assert.equal(stripLaterChanges(rel, read(rel)), stripLaterChanges(rel, git('show', `${base}:${rel}`)), `${rel} forward stripLaterChanges parity`)
  }
  assert.equal(stripLaterChanges('.env.example', read('.env.example')), stripLaterChanges('.env.example', git('show', `${base}:.env.example`)), '.env.example parity')

  for (const fOwned of [
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/avatar-lip-sync.ts',
    'lib/studio-voice-call-ui.ts',
    'prisma/schema.prisma',
    'package.json',
  ]) {
    assert.equal(stripAllPeersSinceBase(fOwned, read(fOwned)), stripAllPeersSinceBase(fOwned, git('show', `${base}:${fOwned}`)), `${fOwned} untouched`)
  }
}

let passed = 0
async function check(label, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${label}`)
}

await check('1. Lib: flag default OFF, room persistence (deckster.voiceCall.background.v1) + fallback, read-aloud trigger matching/non-matching, question-set formatting', () => runLibSuite())
await check('2. Controller: flag-OFF identical, flag-ON short spoken prompt override, client-side read-aloud voice trigger, click/Stop interrupt, dismiss & closesOpenAction', () => runControllerSuite())
await check('3. Components & Rule 5: QuestionCard chat parity, CC-2 menu, CC-3 question sheet, Stage prop handoff (backgroundRoom/darkTheme/sheetOpen), /settings/account OFF redirect vs ON link', () => runComponentsAndAccountSuite())
await check('4. Stack-safe strip identity, registry registration, and strict OWNER-F ownership fence (0 F-owned files touched)', () => runStripAndOwnershipSuite())

const ccLibSrc = read('lib/studio-voice-call-cc.ts')
const ctlSrc = read('lib/studio-voice-call-controller.ts')
const stageSrc = read('components/builder/voice-call/voice-call-stage.tsx')
const accSrc = read('app/(app)/settings/account/page.tsx')

const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: flag defaults ON when unset', () => runLibSuite({ 'lib/studio-voice-call-cc.ts': mutateOnce(ccLibSrc, "return raw === 'true'", "return raw !== 'false'", 'M1') })],
  ['M2: wrong localStorage key for room', () => runLibSuite({ 'lib/studio-voice-call-cc.ts': mutateOnce(ccLibSrc, "'deckster.voiceCall.background.v1'", "'deckster.voiceCall.room.v1'", 'M2') })],
  ['M3: isReadQuestionsAloudCommand matches general sentence', () => runLibSuite({ 'lib/studio-voice-call-cc.ts': mutateOnce(ccLibSrc, 'return READ_ALOUD_CORE_PHRASES.has(norm)', "return norm.includes('read')", 'M3') })],
  ['M4: controller speaks full question list instead of short fixed prompt', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'this.speakCcQuestionPrompt(awaiting) // VOICE-CALL-CC\n      return // VOICE-CALL-CC', '', 'M4') })],
  ['M5: controller fails to intercept "read them" client-side', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && isReadQuestionsAloudCommand(text))', 'if (false)', 'M5') })],
  ['M6: stopReadingQuestions fails to stop playback', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'stopReadingQuestions(): void { // VOICE-CALL-CC\n    if (!STUDIO_VOICE_CALL_CC_ENABLED || !this.active) return // VOICE-CALL-CC', 'stopReadingQuestions(): void { return;', 'M6') })],
  ['M7: dismissActiveQuestion leaves activeQuestion open', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'this.activeQuestion = null // VOICE-CALL-CC\n    this.openAction = null // VOICE-CALL-CC', 'this.openAction = null // VOICE-CALL-CC', 'M7') })],
  ['M8: VoiceCallStage drops backgroundRoom/darkTheme/sheetOpen forwarding', () => runComponentsAndAccountSuite({ 'components/builder/voice-call/voice-call-stage.tsx': mutateOnce(stageSrc, 'backgroundRoom={cc.room} darkTheme={darkTheme} sheetOpen={sheetOpen}', '', 'M8') })],
  ['M9: VoiceCallStage enables CC attributes even when flag OFF', () => runComponentsAndAccountSuite({ 'components/builder/voice-call/voice-call-stage.tsx': mutateOnce(stageSrc, 'const ccActive = Boolean(STUDIO_VOICE_CALL_CC_ENABLED && cc)', 'const ccActive = Boolean(cc)', 'M9') })],
  ['M10: /settings/account ignores flag OFF and skips redirect', () => runComponentsAndAccountSuite({ 'app/(app)/settings/account/page.tsx': mutateOnce(accSrc, 'if (!STUDIO_VOICE_CALL_CC_ENABLED)', 'if (false)', 'M10') })],
  ['M11: controller drops prepareSpeech lip-sync pre-warm hook', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'if (this.env.prepareSpeech) { // VOICE-CALL-CC', 'if (false) {', 'M11') })],
  ['M12: controller drops hooks.text passed to player.play', () => runControllerSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, '        text: item.text, // VOICE-CALL-CC\n', '', 'M12') })],
  ['M13: DEFECT-1 regression — ccComponents effect depends on companion/resolvedVoiceId', () => runComponentsAndAccountSuite({ 'hooks/use-studio-voice-call.ts': mutateOnce(read('hooks/use-studio-voice-call.ts'), 'return () => { cancelled = true; setCcComponents(null) } // VOICE-CALL-CC\n  }, [enabled]) // VOICE-CALL-CC', 'return () => { cancelled = true; setCcComponents(null) } // VOICE-CALL-CC\n  }, [enabled, companion, resolvedVoiceId]) // VOICE-CALL-CC', 'M13') })],
  ['M14: Note A regression — legacy top-bar voice <select> renders when ccActive is true', () => runComponentsAndAccountSuite({ 'components/builder/voice-call/voice-call-stage.tsx': mutateOnce(stageSrc, '            {!ccActive ? (<>\n            {STUDIO_VOICE_PRESENTER_PROFILE_ENABLED', '            {true ? (<>\n            {STUDIO_VOICE_PRESENTER_PROFILE_ENABLED', 'M14') })],
  ['M15: Note B regression — setVoiceIdProvider is a no-op', () => runComponentsAndAccountSuite({ 'lib/studio-voice-call-controller.ts': mutateOnce(ctlSrc, 'setVoiceIdProvider(fn: (() => string | undefined) | undefined): void { if (STUDIO_VOICE_CALL_CC_ENABLED)', 'setVoiceIdProvider(fn: (() => string | undefined) | undefined): void { if (false)', 'M15') })],
]

for (const [name, fn] of MUTANTS) {
  await check(`Mutant caught — ${name}`, async () => {
    let caught = false
    try {
      await fn()
    } catch {
      caught = true
    }
    assert.equal(caught, true, `MUTANT SURVIVED: ${name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
