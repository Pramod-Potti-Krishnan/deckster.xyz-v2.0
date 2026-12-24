"use client"

import { pinPreference, type StockPreference } from '@/lib/avatar-stock-preferences'
import { createElement, useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from 'react'
import type { VoiceCallController, VoiceCallSnapshot } from '@/lib/studio-voice-call-controller'
import type { VoiceCallStageProps } from '@/components/builder/voice-call/voice-call-stage'
import type { VoiceAction } from '@/lib/studio-voice-call-ui'
import { STUDIO_VOICE_CALL_BUTTONS, STUDIO_VOICE_CALL_UI_ENABLED, STUDIO_VOICE_COMPANION, companionChoices, isTalkKey, nextCompanion, readCompanionChoice, spaceBelongsToTarget, voiceCallBus, disarmVoiceTurn, writeCompanionChoice, type VoiceCallComposerProps } from '@/lib/studio-voice-call-ui'
import { COMPANION_STORAGE_KEY, companionChoicesWithMine } from '@/lib/studio-voice-call-ui' // MY-COMPANIONS
import { STUDIO_MY_COMPANIONS_ENABLED, myCompanionNames, reachableCompanions, rememberMyCompanion, type MyCompanion } from '@/lib/studio-my-companions' // MY-COMPANIONS
import { STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, VOICE_PROFILE_CHOICES, isValidStockVoiceId, readCompanionPresenterProfile, readStoredCompanionVoice, resolveCompanionVoiceId, setVoiceStageProfileBinding, writeStoredCompanionVoice, type StockVoiceId } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE
import { STUDIO_VOICE_TIMING_SIGNAL_ENABLED } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL
import { STUDIO_VOICE_CALL_CC_ENABLED, getVoiceCallAnswerSubmitter, readVoiceCallRoom, writeVoiceCallRoom, type VoiceCallRoom } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC
import type { CompanionCallMenuProps } from '@/components/builder/voice-call/companion-call-menu' // VOICE-CALL-CC
import type { VoiceCallQuestionSheetProps } from '@/components/builder/voice-call/voice-call-question-sheet' // VOICE-CALL-CC
import { useStudioCompanionSession } from '@/hooks/use-studio-companion' // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, default off): the conversation's companion
import { checkMayaCallAvailability, isMayaVideoCallTarget, type MayaCallAvailability } from '@/lib/avatar-pilot-call'
import { checkHumanCallAvailability, HUMAN_CALL_CAST, isHumanCallClientHost, isHumanCallId } from '@/lib/studio-human-call'
import { assetRoot, loadCastSource, type CastSource } from '@/lib/avatar-cast'
import { callCastRevision, isCastCompanion, isLockableSession, studioCompanionStore } from '@/lib/studio-companion'

export interface UseStudioVoiceCallOptions {
  /** The Studio shell (the call needs the flag too, read here). Off: nothing is loaded, listened to, timed or asked for. */
  enabled: boolean
  /** The page's ordinary send of typed words (handleSendMessage(undefined, text)); with the call's turn armed, the socket hook makes it a voice turn. */
  sendTurn: (text: string) => Promise<unknown> | unknown
  /** The page's own click on a button of a card (handleActionClick(action, messageId, answerKey)): a spoken "yes" to the plan is that button, sent as a voice turn, marked answered by the click path's own key. */
  sendAction: (action: VoiceAction, messageId: string, answerKey: string) => Promise<unknown> | unknown
  /** The session on screen: a call ends when it changes. */
  sessionKey: string | null
  /** The Director socket is open. */
  connected: boolean
  /** Local replay supplies only the I/O boundaries. The call controller and player still own playback. */
  replay?: Pick<ConstructorParameters<typeof VoiceCallController>[0], 'port' | 'offlineStream' | 'offlineSource' | 'onWatermark' | 'onVoiceMetric'> & {
    bindRecordedTurn?: (start: (() => void) | null) => void
    openMic: import('@/lib/studio-voice-call-controller').VoiceCallEnv['openMic']
  }
}

export interface StudioVoiceCall {
  /** The call: a stage that fills the chat column while it is on (the composer is not drawn then), and the plain-words notice when the microphone was refused. null otherwise. */
  dock: ReactNode
  /** What the composer's two call buttons get (and `active`: the composer is hidden): null with the flag off, and until the call's code and stylesheet are loaded. */
  composerProps: VoiceCallComposerProps | null
}

const NONE: StudioVoiceCall = { dock: null, composerProps: null }
const noopSubscribe = () => () => {}
const CHOICES = companionChoices(STUDIO_VOICE_COMPANION)
const NO_COMPANIONS: readonly MyCompanion[] = [] // MY-COMPANIONS: none of the owner's own (the flag off, none listed, or none whose pack answers): the call offers CHOICES, as before
/** This device's storage, or nothing where it is blocked (the accessor itself can throw). */
function deviceStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

/**
 * NEXT_PUBLIC_STUDIO_VOICE_CALL (default off). With it on, the call's controller, the browser's microphone and speaker adapters and the call stage (with its stylesheet, which the two call buttons use too) are loaded
 * when the page mounts (dynamic imports: with the flag off none of it is in the page), the controller is shown Director's frames through the bus the socket hook feeds, and the stage and the composer's two buttons
 * are drawn from its snapshot. The microphone is asked for by a call button and nothing else. Space is the talk key while a call is on (never in a text field).
 */
export function useStudioVoiceCall(options: UseStudioVoiceCallOptions): StudioVoiceCall {
  const enabled = options.enabled && STUDIO_VOICE_CALL_UI_ENABLED
  const { sessionKey } = options
  const live = useRef(options)
  live.current = options
  const [controller, setController] = useState<VoiceCallController | null>(null)
  const [Stage, setStage] = useState<ComponentType<VoiceCallStageProps> | null>(null)
  const [companion, setCompanion] = useState<string>(() => (STUDIO_VOICE_CALL_UI_ENABLED ? readCompanionChoice(deviceStorage(), STUDIO_VOICE_COMPANION) : STUDIO_VOICE_COMPANION)) // this device's character (Felix unless it chose Bob)
  const chatV2Companion = useStudioCompanionSession(sessionKey) // CHAT-V2-FIX-K: the conversation's companion, which the call shows (null with the switch off: the call goes on as before); this device's own pick is not used then
  const [cast, setCast] = useState<CastSource | null>()
  useEffect(() => {
    if (!callCastRevision || !enabled) return
    let current = true
    void loadCastSource(callCastRevision).then(
      source => { if (current) setCast(source) },
      () => { if (current) setCast(null) },
    )
    return () => { current = false }
  }, [enabled])
  const castEntry = cast?.entries.find(row => row.id === chatV2Companion?.id)
  const frameTarget = castEntry?.rig === 'frames' ? castEntry.id : null
  const castLoading = Boolean(callCastRevision && cast === undefined && isCastCompanion(chatV2Companion?.id))
  const mayaTarget = enabled && isMayaVideoCallTarget(chatV2Companion?.id ?? companion)
  const humanBehaviorOn = isHumanCallClientHost()
  const waitingForCallPresenter = castLoading || Boolean(humanBehaviorOn && chatV2Companion &&
    (!isLockableSession(sessionKey) || (chatV2Companion.from !== 'director' && chatV2Companion.from !== 'lock')))
  const stockHuman = enabled && humanBehaviorOn && isHumanCallId(chatV2Companion?.id) ? chatV2Companion.id : null
  const videoTarget = stockHuman ?? (mayaTarget ? 'maya' : null)
  const [humanAccess, setHumanAccess] = useState<{ sessionKey: string | null; target: typeof videoTarget; status: MayaCallAvailability } | null>(null)
  const humanCallAvailability: MayaCallAvailability = videoTarget && humanAccess?.sessionKey === sessionKey
    && humanAccess.target === videoTarget ? humanAccess.status : 'pending'
  const behaviorTarget = frameTarget ?? videoTarget
  const humanBehaviorSession = sessionKey && behaviorTarget && behaviorTarget === chatV2Companion?.id
    ? JSON.stringify([sessionKey, behaviorTarget]) : null
  const humanBehaviorEnabled = Boolean(humanBehaviorSession) && (Boolean(frameTarget) || humanCallAvailability === 'enabled') &&
    (chatV2Companion?.from === 'director' || chatV2Companion?.from === 'lock')
  const humanBehaviorSessionRef = useRef(humanBehaviorSession)
  const humanBehaviorEnabledRef = useRef(humanBehaviorEnabled)
  humanBehaviorSessionRef.current = humanBehaviorSession
  humanBehaviorEnabledRef.current = humanBehaviorEnabled
  if (chatV2Companion && companion !== chatV2Companion.id) setCompanion(chatV2Companion.id) // CHAT-V2-FIX-K: the call's character is the conversation's; a pick from anywhere else is undone before it is drawn
  const [mine, setMine] = useState<readonly MyCompanion[]>(NO_COMPANIONS) // MY-COMPANIONS: the owner's own companions whose pack answers (NEXT_PUBLIC_STUDIO_MY_COMPANIONS)
  const choices = mine.length ? companionChoicesWithMine(STUDIO_VOICE_COMPANION, mine.map(entry => entry.id)) : CHOICES // MY-COMPANIONS: the cast, then the owner's own; none: CHOICES itself
  const names = mine.length ? myCompanionNames(mine) : undefined // MY-COMPANIONS: what the owner's own go by (none: the stage's own words)
  const [voiceOverrides, setVoiceOverrides] = useState<Readonly<Record<string, StockVoiceId>>>({}) // VOICE-PRESENTER-PROFILE
  const activeCompanionEntry = STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? mine.find(entry => entry.id === companion) : undefined // VOICE-PRESENTER-PROFILE
  const [pin, setPin] = useState<{key:string;value:StockPreference}>()
  const key = callCastRevision && isLockableSession(sessionKey) && isCastCompanion(chatV2Companion?.id) &&
    (chatV2Companion?.from === 'director' || chatV2Companion?.from === 'lock') ? sessionKey + '/' + chatV2Companion.id : ''
  useEffect(() => {
    if (!key || !chatV2Companion) return
    const value = pinPreference(sessionKey,chatV2Companion.id)
    if (value) setPin({key,value})
  }, [key,sessionKey,chatV2Companion?.id])
  const preference = key && key === pin?.key ? pin.value : null
  const paceRef = useRef<StockPreference['pace']>('normal')
  paceRef.current = preference?.pace ?? 'normal'
  const resolvedVoiceId = preference ? preference.voice : stockHuman ? HUMAN_CALL_CAST[stockHuman].voice : resolveCompanionVoiceId({ enabled: STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, companionId: companion, companionPresenterProfile: readCompanionPresenterProfile(activeCompanionEntry), userPickedVoiceId: STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? (voiceOverrides[companion] ?? readStoredCompanionVoice(deviceStorage(), companion)) : null }) // VOICE-PRESENTER-PROFILE
  const voiceIdRef = useRef<string | undefined>(resolvedVoiceId) // VOICE-PRESENTER-PROFILE
  voiceIdRef.current = resolvedVoiceId // VOICE-PRESENTER-PROFILE
  const onSelectVoice = (nextVoice: string) => { if (!STUDIO_VOICE_PRESENTER_PROFILE_ENABLED || !isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) } // VOICE-PRESENTER-PROFILE
  const [ccRoom, setCcRoom] = useState<VoiceCallRoom>(() => (STUDIO_VOICE_CALL_CC_ENABLED ? readVoiceCallRoom(deviceStorage()) : 'studio')) // VOICE-CALL-CC
  const [ccComponents, setCcComponents] = useState<{ Menu: ComponentType<CompanionCallMenuProps>; QuestionSheet: ComponentType<VoiceCallQuestionSheetProps> } | null>(null) // VOICE-CALL-CC
  const ccActiveCompanionEntry = STUDIO_VOICE_CALL_CC_ENABLED ? mine.find(entry => entry.id === companion) : undefined // VOICE-CALL-CC
  const ccResolvedVoiceId = STUDIO_VOICE_CALL_CC_ENABLED ? (resolvedVoiceId ?? resolveCompanionVoiceId({ enabled: true, companionId: companion, companionPresenterProfile: readCompanionPresenterProfile(ccActiveCompanionEntry), userPickedVoiceId: voiceOverrides[companion] ?? readStoredCompanionVoice(deviceStorage(), companion) })) : undefined // VOICE-CALL-CC
  if (STUDIO_VOICE_CALL_CC_ENABLED) voiceIdRef.current = ccResolvedVoiceId // VOICE-CALL-CC
  const onSelectRoom = (nextRoom: VoiceCallRoom) => { if (!STUDIO_VOICE_CALL_CC_ENABLED) return; writeVoiceCallRoom(deviceStorage(), nextRoom); setCcRoom(nextRoom) } // VOICE-CALL-CC
  const onSelectCompanion = (nextPack: string) => { if (!STUDIO_VOICE_CALL_CC_ENABLED || !choices.includes(nextPack)) return; writeCompanionChoice(deviceStorage(), nextPack, STUDIO_VOICE_COMPANION); rememberMyCompanion(deviceStorage(), COMPANION_STORAGE_KEY, nextPack, mine); setCompanion(nextPack) } // VOICE-CALL-CC

  useEffect(() => {
    if (!videoTarget) {
      setHumanAccess(null)
      return
    }
    const checks = new AbortController()
    const result = videoTarget === 'maya' ? checkMayaCallAvailability(checks.signal) : checkHumanCallAvailability(videoTarget, checks.signal)
    void result.then(status => {
      if (!checks.signal.aborted) setHumanAccess({ sessionKey, target: videoTarget, status })
    })
    return () => checks.abort()
  }, [videoTarget, sessionKey])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let made: VoiceCallController | null = null
    void Promise.all([import('@/lib/studio-voice-call-controller'), import('@/lib/studio-voice-call-browser'), import('@/components/builder/voice-call/voice-call-stage')]).then(([core, browser, stage]) => {
      if (cancelled) return
      const replay = live.current.replay
      // QA snapshot only. A deployed page cannot select an offline provider via a URL,
      // preference or message. Keep browser capture, Director and F10 on the normal path.
      const qa = process.env.NEXT_PUBLIC_AVATAR_LOCAL_FIXTURES === 'true'
        && window.location.protocol === 'http:' && window.location.hostname === '127.0.0.1'
        ? (window as Window & { avatarTest?: { mode: string; metric: (event: import('@/lib/avatar-stream/player').VoiceMetric) => void } }).avatarTest
        : undefined
      const env = browser.browserVoiceEnv(() => paceRef.current)
      made = new core.VoiceCallController({
        env: replay ? { ...env, hasMic: () => true, openMic: replay.openMic } : env,
        port: replay?.port ?? browser.browserVoicePort(),
        readyPlayback: process.env.NEXT_PUBLIC_STUDIO_VOICE_READY_PLAYBACK_ENABLED === 'true',
        offlineStream: replay?.offlineStream ?? (qa?.mode === 'stream'),
        offlineSource: replay?.offlineSource,
        onWatermark: replay?.onWatermark,
        onVoiceMetric: replay?.onVoiceMetric ?? qa?.metric,
        sendTurn: text => live.current.sendTurn(text), sendAction: (action, messageId, answerKey) => live.current.sendAction(action, messageId, answerKey), isConnected: () => live.current.connected, ...(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED || humanBehaviorOn ? { getVoiceId: () => voiceIdRef.current } : {}), ...(humanBehaviorOn ? { getHumanBehaviorSession: () => humanBehaviorSessionRef.current, isHumanBehaviorEnabled: () => humanBehaviorEnabledRef.current } : {}) }) // VOICE-PRESENTER-PROFILE
      if (STUDIO_VOICE_CALL_CC_ENABLED && !STUDIO_VOICE_PRESENTER_PROFILE_ENABLED) made.setVoiceIdProvider?.(() => voiceIdRef.current) // VOICE-CALL-CC
      voiceCallBus.frame = made.onFrame
      voiceCallBus.sent = made.onSent
      setStage(() => stage.VoiceCallStage)
      setController(made)
    })
    return () => {
      cancelled = true
      if (made) {
        if (voiceCallBus.frame === made.onFrame) voiceCallBus.frame = null
        if (voiceCallBus.sent === made.onSent) voiceCallBus.sent = null
        made.dispose()
      }
      disarmVoiceTurn()
      setController(null)
      setStage(null)
    }
  }, [enabled, humanBehaviorOn])
  // MY-COMPANIONS (NEXT_PUBLIC_STUDIO_MY_COMPANIONS, default off: none of this runs): once, after mount, the owner's own companions are asked for and only those whose pack answers are kept (one that does not never reaches
  // MY-COMPANIONS the switch: the call stays on the cast, and the player still falls back to the pack's portrait, then Felix); the device's remembered character is read again with them on offer (one that is gone: the default).
  useEffect(() => { // MY-COMPANIONS
    if (!enabled || !STUDIO_MY_COMPANIONS_ENABLED) return // MY-COMPANIONS
    let cancelled = false // MY-COMPANIONS
    const get = typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : null // MY-COMPANIONS: the page's own fetch, handed to the lib (the requests are the lib's)
    void reachableCompanions(get).then(found => { // MY-COMPANIONS
      if (cancelled) return // MY-COMPANIONS
      setMine(found.length ? found : NO_COMPANIONS) // MY-COMPANIONS
      setCompanion(readCompanionChoice(deviceStorage(), STUDIO_VOICE_COMPANION, found.map(entry => entry.id))) // MY-COMPANIONS
    }) // MY-COMPANIONS
    return () => { cancelled = true } // MY-COMPANIONS
  }, [enabled]) // MY-COMPANIONS
  useEffect(() => { // VOICE-PRESENTER-PROFILE
    if (!enabled || !STUDIO_VOICE_PRESENTER_PROFILE_ENABLED || !resolvedVoiceId) { setVoiceStageProfileBinding(null); return } // VOICE-PRESENTER-PROFILE
    setVoiceStageProfileBinding({ companionId: companion, voiceId: resolvedVoiceId, voiceChoices: VOICE_PROFILE_CHOICES, onSelectVoice: (nextVoice: string) => { if (!isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) } }) // VOICE-PRESENTER-PROFILE
    return () => { setVoiceStageProfileBinding(null) } // VOICE-PRESENTER-PROFILE
  }, [enabled, companion, resolvedVoiceId]) // VOICE-PRESENTER-PROFILE
  useEffect(() => { // VOICE-CALL-CC
    if (!enabled || !STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC
    let cancelled = false // VOICE-CALL-CC
    void Promise.all([import('@/components/builder/voice-call/companion-call-menu'), import('@/components/builder/voice-call/voice-call-question-sheet')]).then(([menuMod, questionMod]) => { // VOICE-CALL-CC
      if (!cancelled) setCcComponents({ Menu: menuMod.CompanionCallMenu, QuestionSheet: questionMod.VoiceCallQuestionSheet }) // VOICE-CALL-CC
    }) // VOICE-CALL-CC
    return () => { cancelled = true; setCcComponents(null) } // VOICE-CALL-CC
  }, [enabled]) // VOICE-CALL-CC
  useEffect(() => { // VOICE-CALL-CC
    if (!enabled || !STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC
    setVoiceStageProfileBinding(null) // VOICE-CALL-CC
  }, [enabled, companion, resolvedVoiceId]) // VOICE-CALL-CC

  const snapshot: VoiceCallSnapshot | null = useSyncExternalStore(
    controller ? controller.subscribe : noopSubscribe,
    () => (controller ? controller.getSnapshot() : null),
    () => null,
  )

  // The session on screen changed: the call is over (its microphone is released).
  const lastSession = useRef(sessionKey)
  useEffect(() => {
    if (lastSession.current !== sessionKey) { lastSession.current = sessionKey; controller?.endCall() }
  }, [sessionKey, controller])

  // Space is the talk key while a call is on, anywhere but in a text field; losing the window lets go.
  const active = !!snapshot?.active
  useEffect(() => {
    const replay = live.current.replay
    if (!active || !controller || !replay?.offlineStream) return
    let timer: number | undefined
    const hidden = () => {
      if (!document.hidden) return
      window.clearTimeout(timer)
      timer = undefined
      controller.setMuted(true)
      controller.stop()
    }
    // Simulated speech-start and provider end-of-turn. No browser microphone permission.
    replay.bindRecordedTurn?.(() => {
      if (document.hidden || controller.getSnapshot().muted || timer !== undefined) return
      controller.pttDown()
      timer = window.setTimeout(() => { timer = undefined; void controller.pttUp() }, 1250)
    })
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.clearTimeout(timer)
      replay.bindRecordedTurn?.(null)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [active, controller])
  useEffect(() => {
    if (!controller || !active) return
    const down = (event: KeyboardEvent) => {
      if (!isTalkKey(event) || spaceBelongsToTarget(event.target as HTMLElement | null)) return
      event.preventDefault()
      controller.talkPress()
    }
    const up = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== ' ') return
      if (spaceBelongsToTarget(event.target as HTMLElement | null)) return
      event.preventDefault()
      controller.talkRelease()
    }
    const release = () => { void controller.pttUp() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
    }
  }, [controller, active])

  if (!enabled || !controller || !snapshot || !Stage) return NONE
  const showDock = snapshot.active || snapshot.starting || !!snapshot.notice
  return {
    dock: showDock
      ? createElement(Stage, {
        snapshot, pack: companion, choices, names, getLevel: controller.getLevel, // MY-COMPANIONS: the cast and the owner's own (the flag off: CHOICES and no names, as before)
        onChooseCompanion: () => { const next = nextCompanion(companion, choices); writeCompanionChoice(deviceStorage(), next, STUDIO_VOICE_COMPANION); rememberMyCompanion(deviceStorage(), COMPANION_STORAGE_KEY, next, mine); setCompanion(next) }, // MY-COMPANIONS: round the cast and the owner's own; the cast's write refuses a user pack, which is remembered by its own
        onTalkPress: () => controller.talkPress(), onTalkRelease: () => controller.talkRelease(), onStop: () => controller.stop(), onMute: muted => controller.setMuted(muted), onEnd: () => controller.endCall(),
        onRetry: () => { void controller.startCall(controller.getSnapshot().mode) }, onDismissNotice: () => controller.dismissNotice(),
        ...(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED && resolvedVoiceId ? { voiceId: resolvedVoiceId, voiceChoices: VOICE_PROFILE_CHOICES, onSelectVoice } : {}), // VOICE-PRESENTER-PROFILE
        ...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED || (humanBehaviorEnabled && snapshot.mode === 'video') ? { getTimingSignal: controller.getTimingSignal } : {}), // VOICE-TIMING-SIGNAL
        ...(frameTarget && cast ? { sceneRoot: assetRoot(frameTarget, cast.revision, cast.service) + '/' } : {}),
        ...(callCastRevision && cast === null && !CHOICES.includes(companion) && isCastCompanion(companion)
          ? { castUnavailable: true } : {}),
        ...(mayaTarget ? { mayaCallAvailability: humanCallAvailability } : {}),
        ...(stockHuman ? { humanCallAvailability } : {}),
        ...(humanBehaviorEnabled && snapshot.mode === 'video' ? { getHumanCallBehavior: controller.getHumanCallBehavior } : {}),
        ...(STUDIO_VOICE_CALL_CC_ENABLED ? { cc: { room: ccRoom, onSelectRoom, onSelectCompanion, voiceId: ccResolvedVoiceId ?? 'ava', onSelectVoice: (nextVoice: string) => { if (!isValidStockVoiceId(nextVoice)) return; writeStoredCompanionVoice(deviceStorage(), companion, nextVoice); voiceIdRef.current = nextVoice; setVoiceOverrides(prev => ({ ...prev, [companion]: nextVoice })) }, question: snapshot.activeQuestion ?? null, readingQuestions: Boolean(snapshot.readingQuestions), onReadQuestionsAloud: () => controller.readQuestionSetAloud(), onStopReadingQuestions: () => controller.stopReadingQuestions(), onSubmitAnswers: async (text: string, displayText?: string) => { const submitter = getVoiceCallAnswerSubmitter(); const activeQ = controller.getSnapshot().activeQuestion; controller.stopReadingQuestions(); if (submitter) { const result = await submitter(text, displayText, activeQ?.answerKey); if (result !== false) controller.dismissActiveQuestion() } else { await live.current.sendTurn(text); controller.dismissActiveQuestion() } }, onActionClick: async (action: VoiceAction, messageId: string, answerKey: string) => { controller.stopReadingQuestions(); await live.current.sendAction(action, messageId, answerKey); controller.dismissActiveQuestion() }, MenuComponent: ccComponents?.Menu ?? null, QuestionSheetComponent: ccComponents?.QuestionSheet ?? null } } : {}), // VOICE-CALL-CC
        ...(chatV2Companion ? { choices: [chatV2Companion.id], names: { ...names, [chatV2Companion.id]: chatV2Companion.name }, onChooseCompanion: () => {} } : {}), // CHAT-V2-FIX-K: no character switch during the call (one choice, so the stage draws no switch), and the companion's own name
      })
      : null,
    composerProps: {
      active: snapshot.active || snapshot.starting,
      busy: snapshot.starting,
      disabled: Boolean(key && !preference) || waitingForCallPresenter || (Boolean(videoTarget) && humanCallAvailability === 'pending'),
      onStart: mode => {
        if (humanBehaviorOn && chatV2Companion && !studioCompanionStore.hasCurrentLock(sessionKey, chatV2Companion.id)) return
        void controller.startCall(mode)
      },
      buttons: STUDIO_VOICE_CALL_BUTTONS,
    },
  }
}
