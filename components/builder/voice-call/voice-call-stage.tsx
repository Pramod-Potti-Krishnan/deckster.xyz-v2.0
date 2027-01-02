"use client"

import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ChevronUp, Maximize2, Mic, MicOff, Minimize2, PhoneOff, Repeat, Square, X } from 'lucide-react'
import { CompanionPlayer } from './companion-player'
import { isMayaVideoCallTarget, mayaVideoCallPack, type MayaCallAvailability } from '@/lib/avatar-pilot-call'
import { humanCallPortrait, isHumanCallId, type HumanCallAvailability } from '@/lib/studio-human-call'
import { pilotAssetRoot } from '@/lib/avatar-pilot'
import type { HumanBehaviorPlaybackSample } from '@/lib/avatar-human-behavior'
import './voice-call.css'
import { companionLockOf, companionPhoto } from '@/lib/studio-companion'
import type { VoiceCallSnapshot } from '@/lib/studio-voice-call-controller'
import {
  AUDIO_DISC_PX, AUDIO_DISC_PX_PHONE, DEFAULT_SCENE_FILE, MUTED_HINT, MUTE_LABEL, RECONNECTING_LABEL, TALK_HINT, TALK_LATCHED_HINT, TRANSCRIPT_EMPTY, TRANSCRIPT_HIDE_LABEL, TRANSCRIPT_SHOW_LABEL, TRANSCRIPT_TITLE, UNMUTE_LABEL,
  VOICE_PHONE_MEDIA, callLifetimeOn, companionName, initialsFor, nextCompanion, portraitUrl, recordingCountdownLabel, ringLevel, sceneFileFrom, sceneUrl, talkLabel, videoCharacterPx,
  type VideoFraming, type VoiceAction,
} from '@/lib/studio-voice-call-ui'
import { STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, getVoiceStageProfileBinding, subscribeVoiceStageProfileBinding, type VoiceProfileChoice } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE
import type { UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL
const AVATAR_CLAY_SETTING_ENABLED = process.env.NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED === 'true' // COMP12-VOICE-TIMING-WIRING
type FullBleedCompanionPlayerProps = React.ComponentProps<typeof CompanionPlayer> & { panelWidth?: number; panelHeight?: number; centerOffsetRatio?: number } // COMP12-VOICE-TIMING-WIRING
const StageCompanionPlayer = CompanionPlayer as React.ComponentType<FullBleedCompanionPlayerProps> // COMP12-VOICE-TIMING-WIRING
export function fullBleedCenterOffsetRatio(opts: { phone: boolean; transcriptOpen: boolean; transcriptSide?: 'left' | 'right' | 'bottom' }): number { // COMP12-VOICE-TIMING-WIRING
  if (opts.phone || !opts.transcriptOpen) return 0 // COMP12-VOICE-TIMING-WIRING
  if (opts.transcriptSide === 'right') return -0.08 // COMP12-VOICE-TIMING-WIRING
  if (opts.transcriptSide === 'left') return 0.08 // COMP12-VOICE-TIMING-WIRING
  return 0 // COMP12-VOICE-TIMING-WIRING
} // COMP12-VOICE-TIMING-WIRING
import { myCompanionName, packRootUrl } from '@/lib/studio-my-companions' // MY-COMPANIONS
const castCompanionName = companionName // MY-COMPANIONS: the cast's own words for a character (the stage's companionName below adds the display names of the owner's own companions)
const noopVoiceProfileSubscribe = () => () => {} // VOICE-PRESENTER-PROFILE
const STUDIO_COMP3_CALL_TILE_ENABLED = process.env.NEXT_PUBLIC_STUDIO_COMP3_CALL_TILE_ENABLED === 'true' // STUDIO-COMP3-CALL-TILE
const StudioCallTile = React.lazy(() => import('./studio-call-tile').then(module => ({ default: module.StudioCallTile }))) // STUDIO-COMP3-CALL-TILE
import type { ActiveCallQuestion, VoiceCallRoom } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC
import type { CompanionCallMenuProps } from './companion-call-menu' // VOICE-CALL-CC
import type { VoiceCallQuestionSheetProps } from './voice-call-question-sheet' // VOICE-CALL-CC
const STUDIO_VOICE_CALL_CC_ENABLED = process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED === 'true' // VOICE-CALL-CC
type CcCompanionPlayerProps = FullBleedCompanionPlayerProps & { backgroundRoom?: VoiceCallRoom; darkTheme?: boolean; sheetOpen?: boolean } // VOICE-CALL-CC
const CcCompanionPlayer = CompanionPlayer as React.ComponentType<CcCompanionPlayerProps> // VOICE-CALL-CC
export interface VoiceCallStageCcProps { // VOICE-CALL-CC
  room: VoiceCallRoom // VOICE-CALL-CC
  onSelectRoom: (room: VoiceCallRoom) => void // VOICE-CALL-CC
  onSelectCompanion: (packId: string) => void // VOICE-CALL-CC
  voiceId: string // VOICE-CALL-CC
  onSelectVoice: (voiceId: string) => void // VOICE-CALL-CC
  question: ActiveCallQuestion | null // VOICE-CALL-CC
  readingQuestions: boolean // VOICE-CALL-CC
  onReadQuestionsAloud: () => void // VOICE-CALL-CC
  onStopReadingQuestions: () => void // VOICE-CALL-CC
  onSubmitAnswers: (text: string, displayText?: string) => Promise<void> | void // VOICE-CALL-CC
  onActionClick: (action: VoiceAction, messageId: string, answerKey: string) => Promise<void> | void // VOICE-CALL-CC
  MenuComponent: React.ComponentType<CompanionCallMenuProps> | null // VOICE-CALL-CC
  QuestionSheetComponent: React.ComponentType<VoiceCallQuestionSheetProps> | null // VOICE-CALL-CC
} // VOICE-CALL-CC

export interface VoiceCallStageProps {
  snapshot: VoiceCallSnapshot
  /** The pack's folder under public/companions/. */
  pack: string
  /** The characters on offer (a switch is shown when there is more than one, with a dot for each when there are three or more); one tap on it goes to the next, round the list. */
  choices: readonly string[]
  /** MY-COMPANIONS: what the owner's own companions (user packs, u-...) go by, by pack id; absent (the flag off), every character goes by its pack's name, as before. */
  names?: Readonly<Record<string, string>> // MY-COMPANIONS
  onChooseCompanion: () => void
  getLevel: () => number
  mayaCallAvailability?: MayaCallAvailability
  humanCallAvailability?: HumanCallAvailability
  getHumanCallBehavior?: () => HumanBehaviorPlaybackSample | null
  /** The talk button goes down / comes up (hold to talk, or tap to latch and tap again to send). */
  onTalkPress: () => void
  onTalkRelease: () => void
  onStop: () => void
  onMute: (muted: boolean) => void
  onEnd: () => void
  onRetry: () => void
  onDismissNotice: () => void
  voiceId?: string // VOICE-PRESENTER-PROFILE
  voiceChoices?: readonly VoiceProfileChoice[] // VOICE-PRESENTER-PROFILE
  onSelectVoice?: (voiceId: string) => void // VOICE-PRESENTER-PROFILE
  getTimingSignal?: () => UtteranceTimingSignal | null // VOICE-TIMING-SIGNAL
  cc?: VoiceCallStageCcProps // VOICE-CALL-CC
}

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(VOICE_PHONE_MEDIA).matches) // right from the first render: on a phone the stage is moved under the shell, and that must not remount it
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia(VOICE_PHONE_MEDIA)
    const sync = () => setPhone(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])
  return phone
}

/** On a phone the call is the whole screen, above the shell's own chrome (the tab bar, the logo, the Slides | Director switch): inside the chat column it would sit under them (a stacking context), so it is drawn as a child of the shell itself. */
function shellRoot(): Element | null {
  return typeof document === 'undefined' ? null : document.querySelector('[data-studio-v4-shell="true"]')
}

/** The pack's optional scene image (the character's setting): `scene` in its manifest names a file in the pack's folder, else scene.webp. null when the pack has none (a token gradient is drawn instead). Asked once per pack. */
const sceneArt = new Map<string, Promise<string | null>>()
function loadSceneArt(pack: string): Promise<string | null> {
  let found = sceneArt.get(pack)
  if (!found) {
    found = (async () => {
      let file = DEFAULT_SCENE_FILE
      try {
        const response = await fetch(`${packRootUrl(pack)}/motion/manifest.json`, { credentials: 'same-origin' }) // MY-COMPANIONS: a user pack's through the pack route; the cast's at /companions/<name>, as before
        if (response.ok) file = sceneFileFrom(((await response.json()) as { scene?: unknown } | null)?.scene)
      } catch { /* the default file is tried */ }
      const url = sceneUrl(pack, file)
      return new Promise<string | null>(resolve => {
        try {
          const image = new Image()
          image.onload = () => resolve(url)
          image.onerror = () => resolve(null)
          image.src = url
        } catch { resolve(null) }
      })
    })().catch(() => null)
    sceneArt.set(pack, found)
  }
  return found
}
function useSceneArt(pack: string, wanted: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!wanted) return
    let cancelled = false
    void loadSceneArt(pack).then(found => { if (!cancelled) setUrl(found) })
    return () => { cancelled = true }
  }, [pack, wanted])
  return wanted ? url : null
}

/** The level ring and the character's breathing read the microphone while you talk and the speaker while it does: one animation loop sets a CSS variable on the element, never React state. */
function useLevelVariable(ref: React.RefObject<HTMLElement | null>, getLevel: () => number, running: boolean) {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    if (!running) { element.style.setProperty('--voice-level', '0'); return }
    let raf = 0
    const tick = () => {
      element.style.setProperty('--voice-level', String(ringLevel(getLevel())))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); element.style.setProperty('--voice-level', '0') }
  }, [ref, getLevel, running])
}

/**
 * The call (NEXT_PUBLIC_STUDIO_VOICE_CALL). While it is on, this fills the chat column (the whole screen on a phone) and the composer is not drawn: you are only talking.
 * VIDEO: the character's scene is the canvas (the pack's scene image when it has one, else a token gradient) with the character large in it. AUDIO: a calm scene with the face, large and centred, in a level ring.
 * Either way the overlays are the same: the state chip, Stop / Mute / End, the talk button, and the live transcript in the bottom fifth (scrollable, can be hidden, shown by default). Presentation only: it holds no call state.
 * Without a call (the microphone was refused, or a start failed) it is just the plain-words notice, docked above the composer.
 */
export function VoiceCallStage({ snapshot, pack, choices, names, onChooseCompanion, getLevel, onTalkPress, onTalkRelease, onStop, onMute, onEnd, onRetry, onDismissNotice }: VoiceCallStageProps) { // MY-COMPANIONS: names
  // eslint-disable-next-line prefer-rest-params -- keep MY-COMPANIONS signature line intact for forward strip commutativity // COMP12-VOICE-TIMING-WIRING
  const { getTimingSignal } = (arguments[0] ?? {}) as VoiceCallStageProps // COMP12-VOICE-TIMING-WIRING
  // eslint-disable-next-line prefer-rest-params -- keep MY-COMPANIONS signature line intact for forward strip commutativity // VOICE-CALL-CC
  const { cc } = (arguments[0] ?? {}) as VoiceCallStageProps // VOICE-CALL-CC
  const { controls, notice, mode, muted } = snapshot
  const live = snapshot.active || snapshot.starting
  const phone = usePhone()
  const rootRef = useRef<HTMLElement | null>(null)
  const ringRef = useRef<HTMLDivElement | null>(null)
  const [height, setHeight] = useState(0)
  const [stageWidth, setStageWidth] = useState(0)
  const canvasRef = useRef<HTMLDivElement | null>(null) // COMP12-VOICE-TIMING-WIRING
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 }) // COMP12-VOICE-TIMING-WIRING
  /** The video call's framing: the chest close-up (full head and both hands), or the whole character (the small toggle in the top bar). */
  const [videoFraming, setVideoFraming] = useState<VideoFraming>('chest')
  const [collapsed, setCollapsed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false) // VOICE-CALL-CC
  const [pillImgFailed, setPillImgFailed] = useState<string | null>(null) // VOICE-CALL-CC
  const [darkTheme, setDarkTheme] = useState(() => (STUDIO_VOICE_CALL_CC_ENABLED && typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false)) // VOICE-CALL-CC
  const { getHumanCallBehavior, mayaCallAvailability = 'pending', humanCallAvailability } = arguments[0] as VoiceCallStageProps
  const mayaCall = mode === 'video' && isMayaVideoCallTarget(pack)
  const callPack = mayaCall && mayaCallAvailability === 'enabled' ? mayaVideoCallPack() : undefined
  const mayaAwaitingArt = mayaCall && mayaCallAvailability !== 'disabled' && !callPack
  const stockHuman = humanCallAvailability && isHumanCallId(pack) ? pack : null
  const stockVideo = mode === 'video' && humanCallAvailability === 'enabled' ? stockHuman : null
  const stockAwaitingArt = mode === 'video' && stockHuman && !stockVideo
  const pilotPlayer = stockVideo
    ? { stockHumanCall: stockVideo, pilotCallPortrait: true, getHumanCallBehavior }
    : callPack
    ? { packContext: callPack, pilotCallPortrait: true, mayaCallUpgrade: true as const, getHumanCallBehavior }
    : {}
  // Tao's motion preview is released separately from call animation.
  const taoPortrait = !callPack && pack === 'tao' && companionLockOf(pack) ? companionPhoto(pack) : null
  const stillPortrait = taoPortrait || (stockHuman && humanCallAvailability === 'enabled' ? humanCallPortrait(stockHuman) : null)
  const art = useSceneArt(pack, live && mode === 'video' && !taoPortrait && !stockHuman)
  useLevelVariable(ringRef, getLevel, live && !snapshot.reducedMotion && (snapshot.holding || snapshot.scene === 'speaking'))
  const voiceProfile = React.useSyncExternalStore(STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? subscribeVoiceStageProfileBinding : noopVoiceProfileSubscribe, () => (STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? getVoiceStageProfileBinding() : null), () => (STUDIO_VOICE_PRESENTER_PROFILE_ENABLED ? getVoiceStageProfileBinding() : null)) // VOICE-PRESENTER-PROFILE

  useEffect(() => {
    const element = rootRef.current
    if (!element || !live) return
    const read = () => { setHeight(element.clientHeight); setStageWidth(element.clientWidth) }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(read)
    watch.observe(element)
    return () => watch.disconnect()
  }, [live])

  useEffect(() => { // COMP12-VOICE-TIMING-WIRING
    if (!AVATAR_CLAY_SETTING_ENABLED || !live) return // COMP12-VOICE-TIMING-WIRING
    const canvas = canvasRef.current // COMP12-VOICE-TIMING-WIRING
    if (!canvas) return // COMP12-VOICE-TIMING-WIRING
    const readCanvas = () => { // COMP12-VOICE-TIMING-WIRING
      const nextW = canvas.clientWidth // COMP12-VOICE-TIMING-WIRING
      const nextH = canvas.clientHeight // COMP12-VOICE-TIMING-WIRING
      setCanvasSize(prev => (prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH })) // COMP12-VOICE-TIMING-WIRING
    } // COMP12-VOICE-TIMING-WIRING
    readCanvas() // COMP12-VOICE-TIMING-WIRING
    if (typeof ResizeObserver === 'undefined') return // COMP12-VOICE-TIMING-WIRING
    const watchCanvas = new ResizeObserver(readCanvas) // COMP12-VOICE-TIMING-WIRING
    watchCanvas.observe(canvas) // COMP12-VOICE-TIMING-WIRING
    return () => watchCanvas.disconnect() // COMP12-VOICE-TIMING-WIRING
  }, [live, mode, collapsed]) // COMP12-VOICE-TIMING-WIRING

  useEffect(() => { // VOICE-CALL-CC
    if (!STUDIO_VOICE_CALL_CC_ENABLED || !live || typeof document === 'undefined') return // VOICE-CALL-CC
    const syncDark = () => setDarkTheme(document.documentElement.classList.contains('dark')) // VOICE-CALL-CC
    syncDark() // VOICE-CALL-CC
    if (typeof MutationObserver === 'undefined') return // VOICE-CALL-CC
    const obs = new MutationObserver(syncDark) // VOICE-CALL-CC
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }) // VOICE-CALL-CC
    return () => obs.disconnect() // VOICE-CALL-CC
  }, [live]) // VOICE-CALL-CC

  useEffect(() => { // VOICE-CALL-CC
    if (!live) setMenuOpen(false) // VOICE-CALL-CC
  }, [live]) // VOICE-CALL-CC

  const lifetime = callLifetimeOn()
  const neutralNotice = lifetime && notice?.tone === 'neutral'
  const noticeBlock = notice ? (
    <div className="studio-voice-notice" role={neutralNotice ? 'status' : 'alert'} {...(neutralNotice ? { 'aria-live': 'polite', 'data-studio-voice-notice-tone': 'neutral' } : {})} data-studio-voice-notice={notice.kind}>
      <div>
        <strong>{notice.title}</strong>
        <ol>{notice.steps.map(step => <li key={step}>{step}</li>)}</ol>
      </div>
      <div className="studio-voice-notice-actions">
        {notice.retry ? <button type="button" onClick={onRetry}>Try again</button> : null}
        <button type="button" onClick={onDismissNotice} aria-label="Dismiss"><X aria-hidden className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  ) : null

  // No call: only the words about what went wrong (the microphone was refused ...), above the composer, which is back.
  if (!live) return noticeBlock ? <section className="studio-voice-bar" data-studio-voice-call="notice" aria-label="Voice call">{noticeBlock}</section> : null

  const companionName = (choice: string): string => myCompanionName(names, choice) ?? castCompanionName(choice) // MY-COMPANIONS: one of the owner's own goes by its display name (here and in the switch below); every other character by the cast's words, as before
  const name = companionName(pack)
  const disconnected = lifetime && snapshot.disconnected === true
  const countdown = lifetime && !disconnected ? snapshot.recordingSecondsLeft ?? null : null
  const countdownText = countdown !== null ? recordingCountdownLabel(countdown) : null
  const status = snapshot.starting ? 'Waiting for your microphone…' : muted ? MUTED_HINT : snapshot.progress ?? (snapshot.latched ? TALK_LATCHED_HINT : snapshot.holding || snapshot.transcript.length ? null : TALK_HINT)
  const subtitle = collapsed && !snapshot.starting ? snapshot.caption : null
  const discPx = phone ? AUDIO_DISC_PX_PHONE : AUDIO_DISC_PX
  const portalTo = phone ? shellRoot() : null
  const fullBleedVideo = AVATAR_CLAY_SETTING_ENABLED && mode === 'video' // COMP12-VOICE-TIMING-WIRING
  const panelWidth = canvasSize.width > 0 ? canvasSize.width : stageWidth // COMP12-VOICE-TIMING-WIRING
  const panelHeight = canvasSize.height > 0 ? canvasSize.height : height // COMP12-VOICE-TIMING-WIRING
  const centerOffsetRatio = fullBleedCenterOffsetRatio({ phone, transcriptOpen: !collapsed, transcriptSide: 'bottom' }) // COMP12-VOICE-TIMING-WIRING
  const ccActive = Boolean(STUDIO_VOICE_CALL_CC_ENABLED && cc) // VOICE-CALL-CC
  const questionOpen = Boolean(ccActive && cc?.question && !menuOpen) // VOICE-CALL-CC
  const sheetOpen = Boolean(ccActive && (menuOpen || questionOpen)) // VOICE-CALL-CC
  function renderStillPortrait(width: number) {
    return pillImgFailed === pack ? (
      <span role="img" aria-label={name}>{initialsFor(name)}</span>
    ) : (
      <img src={stillPortrait ?? undefined} alt={name} width={width} height={width}
        className="max-w-full rounded-full object-contain"
        onError={() => setPillImgFailed(pack)} />
    )
  }
  const ccSheetKind: 'menu' | 'questions' | 'none' = menuOpen ? 'menu' : questionOpen ? 'questions' : 'none' // VOICE-CALL-CC
  // STUDIO-COMP3-CALL-TILE: actor begins
  const dockSize = { height, stageWidth, panelWidth, panelHeight }
  function videoActor(tile: { width: number; height: number } | null) {
    const { height, stageWidth, panelWidth, panelHeight } = tile
      ? { height: tile.height, stageWidth: tile.width + 16, panelWidth: tile.width, panelHeight: tile.height }
      : dockSize
    return (
            <div ref={ringRef} className="studio-voice-actor" data-ring={snapshot.scene}>
              {mayaAwaitingArt ? (
                <span role="status" data-maya-call-availability={mayaCallAvailability}>
                  {mayaCallAvailability === 'pending' ? 'Loading Maya…' : 'Maya’s video is unavailable'}
                </span>
              ) : stockAwaitingArt ? (
                <span role="status" data-human-call-availability={humanCallAvailability}>
                  {humanCallAvailability === 'pending' ? `Loading ${name}…` : `${name}’s video is unavailable`}
                </span>
              ) : taoPortrait ? renderStillPortrait(videoCharacterPx(height)) : ccActive && cc ? (
                <CcCompanionPlayer pack={pack} {...pilotPlayer} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(getTimingSignal ? { getTimingSignal } : {})} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {})} backgroundRoom={cc.room} darkTheme={darkTheme} sheetOpen={sheetOpen} />
              ) : (
              <StageCompanionPlayer pack={pack} {...pilotPlayer} scene={snapshot.scene} dance={snapshot.dance} framing={videoFraming} tight={phone} size={videoCharacterPx(height)} maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />
              )}
            </div>
    )
  }
  // STUDIO-COMP3-CALL-TILE: actor ends
  const body = (
    <section
      ref={rootRef}
      className="studio-voice-stage"
      data-studio-voice-call="stage"
      data-voice-mode={mode}
      data-voice-scene={snapshot.scene}
      data-voice-chip={snapshot.chip}
      data-voice-phone={phone ? 'true' : 'false'}
      data-voice-art={art ? 'image' : 'gradient'}
      data-voice-transcript={collapsed ? 'collapsed' : 'open'}
      data-voice-muted={muted ? 'true' : 'false'}
      data-voice-active={snapshot.active ? 'true' : 'false'}
      {...(fullBleedVideo ? { 'data-studio-voice-fullbleed': 'true' } : {}) /* COMP12-VOICE-TIMING-WIRING */}
      {...(ccActive && cc ? { 'data-voice-cc': 'true', 'data-voice-room': cc.room, 'data-voice-sheet': ccSheetKind } : {}) /* VOICE-CALL-CC */}
      {...(disconnected ? { 'data-voice-disconnected': 'true' } : {})}
      aria-label={mode === 'video' ? 'Video call' : 'Audio call'}
      style={art ? ({ '--voice-scene-art': `url("${art}")` } as React.CSSProperties) : undefined}
    >
      <div ref={AVATAR_CLAY_SETTING_ENABLED ? canvasRef : undefined} className="studio-voice-canvas">
        <div className="studio-voice-top">
          <span className="studio-voice-chip" data-chip={snapshot.chip} role="status"><i aria-hidden />{snapshot.chip}</span>
          {ccActive && cc ? (
            <button
              type="button"
              className="studio-voice-cc-pill"
              data-studio-voice-cc-pill="true"
              data-open={menuOpen ? 'true' : 'false'}
              aria-expanded={menuOpen}
              aria-haspopup="dialog"
              aria-label={callPack ? `Call background for ${name}` : `Companion: ${name}. Change companion, voice, or background`}
              onClick={() => setMenuOpen(prev => !prev)}
            >
              <span className="studio-voice-cc-pill-avatar" aria-hidden="true">
                {pillImgFailed !== pack ? (
                  <img src={callPack ? pilotAssetRoot(pack) + '/' + callPack.entry.portrait : taoPortrait ?? portraitUrl(pack)} alt="" onError={() => setPillImgFailed(pack)} />
                ) : (
                  <span>{initialsFor(name)}</span>
                )}
              </span>
              <span className="studio-voice-cc-pill-name">{name}</span>
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <div className="studio-voice-tools">
            {!ccActive && choices.length > 1 ? (
              <button type="button" className="studio-voice-pack" data-studio-voice-character={pack} onClick={onChooseCompanion} aria-label={`Character: ${name}. Switch to ${companionName(nextCompanion(pack, choices))}`} title={`Switch to ${companionName(nextCompanion(pack, choices))}`}>
                <Repeat aria-hidden className="h-3.5 w-3.5" />{name}
                {choices.length > 2 ? <span className="studio-voice-pack-dots" aria-hidden>{choices.map(choice => <i key={choice} data-choice={choice} data-on={choice === pack ? 'true' : 'false'} />)}</span> : null}
              </button>
            ) : null}
            {!ccActive ? (<>
            {!callPack && STUDIO_VOICE_PRESENTER_PROFILE_ENABLED && voiceProfile && voiceProfile.voiceChoices.length > 0 ? ( // VOICE-PRESENTER-PROFILE
              <select className="studio-voice-pack" data-studio-voice-profile-select="true" aria-label="Companion voice" value={voiceProfile.voiceId} onChange={event => voiceProfile.onSelectVoice(event.target.value)}>
                {voiceProfile.voiceChoices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
              </select>
            ) : null}
            </>) : null}
            <button type="button" className="studio-voice-icon" disabled={!controls.stop} onClick={onStop} aria-label="Stop" title="Stop">
              <Square aria-hidden className="h-3.5 w-3.5 fill-current" />
            </button>
            <button type="button" className="studio-voice-icon" data-studio-voice-mute="true" disabled={!controls.mute} onClick={() => onMute(!muted)} aria-label={muted ? UNMUTE_LABEL : MUTE_LABEL} aria-pressed={muted} title={muted ? UNMUTE_LABEL : MUTE_LABEL}>
              {muted ? <MicOff aria-hidden className="h-4 w-4" /> : <Mic aria-hidden className="h-4 w-4" />}
            </button>
            <button type="button" className="studio-voice-icon studio-voice-end" disabled={!controls.end} onClick={onEnd} aria-label="End call" title="End call">
              <PhoneOff aria-hidden className="h-4 w-4" />
            </button>
          </div>
        </div>
        {noticeBlock}
        {mode === 'video' && !sheetOpen && !taoPortrait ? (
              <button type="button" className="studio-voice-icon studio-voice-framing" data-studio-voice-framing={videoFraming} aria-pressed={videoFraming === 'full'} onClick={() => setVideoFraming(videoFraming === 'full' ? 'chest' : 'full')} aria-label={videoFraming === 'full' ? 'Show close-up' : 'Show full length'} title={videoFraming === 'full' ? 'Close-up' : 'Full length'}>
                {videoFraming === 'full' ? <Minimize2 aria-hidden className="h-4 w-4" /> : <Maximize2 aria-hidden className="h-4 w-4" />}
              </button>
            ) : null}
        <div className="studio-voice-figure">
          {mode === 'video' ? (
            /* STUDIO-COMP3-CALL-TILE: render begins */
            STUDIO_COMP3_CALL_TILE_ENABLED ? (
              <React.Suspense fallback={null}>
                <StudioCallTile name={name} art={art} preferDock={sheetOpen}>{videoActor}</StudioCallTile>
              </React.Suspense>
            ) : videoActor(null)
            /* STUDIO-COMP3-CALL-TILE: render ends */
          ) : (
            <div ref={ringRef} className="studio-voice-halo" data-ring={snapshot.scene}>
              <i className="studio-voice-ring" aria-hidden />
              <div className="studio-voice-disc">
                {stillPortrait ? renderStillPortrait(discPx) : <CompanionPlayer pack={pack} scene={snapshot.scene} dance={snapshot.dance} framing="disc" size={discPx} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} />}
              </div>
            </div>
          )}
        </div>
        {!sheetOpen ? (
        <div className="studio-voice-lines">
          {subtitle ? <p className="studio-voice-caption" data-studio-voice-caption="line" aria-live="off">{subtitle}</p> : null}
          {disconnected && !snapshot.starting ? (
            <p className="studio-voice-hint" data-studio-voice-status="reconnecting" role="status">{RECONNECTING_LABEL}</p>
          ) : countdownText ? (
            <p className="studio-voice-hint" data-studio-voice-status="countdown" data-studio-voice-countdown={String(countdown)} role="status">{countdownText}</p>
          ) : status ? (
            <p className={snapshot.progress && !muted && !snapshot.starting ? 'studio-voice-progress' : 'studio-voice-hint'} data-studio-voice-status={snapshot.progress && !muted && !snapshot.starting ? 'progress' : 'hint'}>{status}</p>
          ) : null}
        </div>
        ) : questionOpen && snapshot.caption ? (
        <div className="studio-voice-cc-question-caption">
          <p className="studio-voice-caption" data-studio-voice-caption="line" aria-live="off">{snapshot.caption}</p>
        </div>
        ) : null}
        {!sheetOpen ? (
        <div className="studio-voice-talk-row">
          <button
            type="button"
            className="studio-voice-talk"
            data-holding={snapshot.holding ? 'true' : 'false'}
            data-latched={snapshot.latched ? 'true' : 'false'}
            disabled={!controls.talk}
            aria-pressed={snapshot.holding}
            aria-label="Hold to talk"
            title={TALK_HINT}
            onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture?.(event.pointerId); onTalkPress() }}
            onPointerUp={event => { event.currentTarget.releasePointerCapture?.(event.pointerId); onTalkRelease() }}
            onPointerCancel={onTalkRelease}
            onContextMenu={event => event.preventDefault()}
            onKeyDown={event => { if (event.key === ' ') event.preventDefault() }}
          >
            {muted ? <MicOff aria-hidden className="h-5 w-5" /> : <Mic aria-hidden className="h-5 w-5" />}
            <span>{talkLabel({ holding: snapshot.holding, latched: snapshot.latched, muted })}</span>
          </button>
        </div>
        ) : null}
        {ccActive && cc && menuOpen && cc.MenuComponent ? (
          <cc.MenuComponent
            open={menuOpen}
            pack={pack}
            choices={choices}
            {...(callPack ? { backgroundOnly: true } : {})}
            names={names}
            voiceId={cc.voiceId}
            room={cc.room}
            darkTheme={darkTheme}
            onSelectCompanion={cc.onSelectCompanion}
            onSelectVoice={cc.onSelectVoice}
            onSelectRoom={cc.onSelectRoom}
            onClose={() => setMenuOpen(false)}
          />
        ) : null}
        {ccActive && cc && questionOpen && cc.question && cc.QuestionSheetComponent ? (
          <cc.QuestionSheetComponent
            question={cc.question}
            readingAloud={cc.readingQuestions}
            holding={snapshot.holding}
            latched={snapshot.latched}
            muted={muted}
            canTalk={controls.talk}
            onReadAloud={cc.onReadQuestionsAloud}
            onStopReading={cc.onStopReadingQuestions}
            onInterruptReading={cc.onStopReadingQuestions}
            onSubmitAnswers={cc.onSubmitAnswers}
            onActionClick={cc.onActionClick}
            onTalkPress={onTalkPress}
            onTalkRelease={onTalkRelease}
          />
        ) : null}
      </div>
      {!sheetOpen ? <Transcript snapshot={snapshot} name={name} collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} /> : null}
    </section>
  )
  return portalTo ? createPortal(body, portalTo) : body
}

/** The live transcript: the bottom fifth of the call, newest line last, kept scrolled to the newest unless you have scrolled up to read; hide it with its toggle. */
function Transcript({ snapshot, name, collapsed, onToggle }: { snapshot: VoiceCallSnapshot; name: string; collapsed: boolean; onToggle: () => void }) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const stuck = useRef(true)
  const { transcript } = snapshot
  useEffect(() => {
    const list = listRef.current
    if (list && stuck.current) list.scrollTop = list.scrollHeight
  }, [transcript, collapsed])
  return (
    <div className="studio-voice-transcript" data-studio-voice-transcript={collapsed ? 'collapsed' : 'open'}>
      <div className="studio-voice-transcript-head">
        <span>{TRANSCRIPT_TITLE}</span>
        <button type="button" className="studio-voice-icon studio-voice-small" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? TRANSCRIPT_SHOW_LABEL : TRANSCRIPT_HIDE_LABEL} title={collapsed ? TRANSCRIPT_SHOW_LABEL : TRANSCRIPT_HIDE_LABEL}>
          {collapsed ? <ChevronUp aria-hidden className="h-4 w-4" /> : <ChevronDown aria-hidden className="h-4 w-4" />}
        </button>
      </div>
      {collapsed ? null : (
        <div
          ref={listRef}
          className="studio-voice-transcript-list"
          role="log"
          aria-label="Call transcript"
          aria-live="polite"
          tabIndex={0}
          onScroll={event => { const list = event.currentTarget; stuck.current = list.scrollHeight - list.scrollTop - list.clientHeight < 24 }}
        >
          {transcript.length === 0 ? <p className="studio-voice-transcript-empty">{TRANSCRIPT_EMPTY}</p> : transcript.map(entry => (
            <p key={entry.id} className="studio-voice-line" data-who={entry.who}>
              <b>{entry.who === 'you' ? 'You' : name}</b>
              <span>{entry.text}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
