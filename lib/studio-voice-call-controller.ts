// W6 P4-20 voice call: the controller. One call's whole life, with every browser thing injected (the microphone, the player, the clock, the timers, the router port), so scripts/test-studio-voice-call.mjs
// runs it offline with fakes: no microphone, no audio, no network, no real timer. It is loaded only when NEXT_PUBLIC_STUDIO_VOICE_CALL is on (the hook imports it on demand).
// The turn-taking is ELEMENT-3's core (lib/studio/voice: reduceCall, the filler and progress timing, the sentence chunker, the microphone help); the words and the character are lib/studio-voice-call-ui.ts.
//   call button -> openMic (the only place a microphone is asked for) -> idle ("Your turn")
//   hold (button or Space) -> listening -> release -> recording -> router transcribe -> sendTurn (the page's ordinary send, mode "voice") -> thinking
//   Director's frames -> the character's scene (payload.companion_state, else the frame's type); its payload.spoken (a chat_message's line, a progress frame's line, and nothing else) -> router speak, sentence by sentence -> speaking -> idle
//   talking over Director, or Stop -> the speech and the pending turn are cancelled (the core's barge-in)
import {
  CallCostMeter, canTalk, cleanForSpeech, describeMicError, initialCallState, pickFiller, PROGRESS_AFTER_MS, PROGRESS_EVERY_MS, reduceCall, shouldPlayFiller, splitSentences, worthSending,
  type CallEffect, type CallEvent, type CallState,
} from '@/lib/studio/voice'
import {
  actionsFromFrame, appendTranscript, applyDirectorSignal, callControls, closesOpenAction, rearmBeat, REPLY_LEAD_MS, LATCH_MAX_MS, TAP_TALK_MS, chipLabel, companionScene, describeSpeechProblem, disarmVoiceTurn, initialDirectorTrack, armVoiceTurn, progressCaption, progressTextFromFrame,
  isProgressSpoken, matchSpokenAnswer, signalFromFrame, spokenLineFromFrame, INACTIVITY_END_MS, RECONNECTING_LABEL, RECORD_MAX_MS, callLifetimeOn, recordingCountdownSeconds, type CallControls, type CallMode, type CallNotice, type CallPhase, type TranscriptEntry, type ChipLabel, type CompanionScene, type DirectorTrack, type SpeechProblem, type VoiceAction,
} from '@/lib/studio-voice-call-ui'
import { VoiceRouterError, type VoiceRouterPort } from '@/lib/studio-voice-call-router'
import { askAnswerKey } from '@/lib/director-ask-identity'
import { studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2-MID-B (PK-2012-L slice B, NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the switch
import { chatV2VoiceMayAnswer } from '@/lib/studio-chat-v2-cards' // CHAT-V2-MID-B: R10, which cards a spoken yes may press
import { voiceTtsCacheKey } from '@/lib/studio-voice-presenter-profile' // VOICE-PRESENTER-PROFILE
import type { UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL
import type { HumanBehaviorPlaybackSample } from '@/lib/avatar-human-behavior'
import { bindAvatarBehavior, questionHandoffCues, readAvatarBehaviorCues, type QueuedAvatarBehavior } from '@/lib/studio-avatar-behavior-cues'
import { QUESTION_CARD_SHORT_PROMPT, STUDIO_VOICE_CALL_CC_ENABLED, extractQuestionSetFromFrame, formatQuestionSetForSpeech, isReadQuestionsAloudCommand, type ActiveCallQuestion } from '@/lib/studio-voice-call-cc' // VOICE-CALL-CC

export interface VoiceRecording {
  /** Stop and return what was heard: the audio, how long, and the loudest the microphone got (0..1). */
  stop(): Promise<{ blob: Blob; durationMs: number; peak: number }>
  cancel(): void
}
export interface VoiceMic {
  record(): VoiceRecording
  /** What the microphone hears now, 0..1 (the level ring while you talk). */
  level?(): number
  /** Mute: the tracks stop carrying sound. */
  setMuted?(muted: boolean): void
  /** Release every track: the browser's recording indicator goes out. */
  close(): void
}
export interface VoicePlayer {
  play(audio: Blob, hooks: { onStart(): void; onEnd(): void; onError(): void; text?: string; alignHumanSpeech?: boolean }): void
  warmHumanSpeech?(): void
  prepareHumanSpeech?(audio: Blob, text: string, signal: AbortSignal): void
  stop(): void
  /** Called inside the call button's click: the browser lets audio play from then on (an audio context that is created or resumed outside a user gesture can stay suspended). */
  prime?(): void
  /** What is coming out now, 0..1 (the mouth). */
  level(): number
  /** Current utterance timing/amplitude signal when NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED is on. */ // VOICE-TIMING-SIGNAL
  timingSignal?(): UtteranceTimingSignal | null // VOICE-TIMING-SIGNAL
}
export interface VoiceCallEnv {
  secureContext(): boolean
  hasMic(): boolean
  /** Rejects with an error whose name is a getUserMedia error name (NotAllowedError ...). */
  openMic(): Promise<VoiceMic>
  createPlayer(): VoicePlayer
  now(): number
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
  reducedMotion(): boolean
  /** The host is the Deckster Mac app (the microphone help names its settings). */
  macApp(): boolean
  mac(): boolean
  /** Optional lip-sync pre-warm hook (CA2-327): notified non-blockingly when a spoken sentence Blob resolves. */ // VOICE-CALL-CC
  prepareSpeech?: (blob: Blob, text: string) => void | Promise<void> // VOICE-CALL-CC
}

export interface VoiceCallNotice extends CallNotice { kind: 'mic' | 'turn'; /** The notice has a "Try again" that starts the call again. */ retry: boolean }

export interface VoiceCallSnapshot {
  active: boolean
  starting: boolean
  phase: CallPhase
  scene: CompanionScene
  chip: ChipLabel
  /** The celebration dances (a pack with a dance clip shows it). */
  dance: boolean
  /** The line Director is saying, or just said. */
  caption: string | null
  /** What Director is doing, from its frames ("Building the slides"), under the disc while it works. */
  progress: string | null
  notice: VoiceCallNotice | null
  /** Audio or video: how the call is drawn (the same controls and transcript either way). */
  mode: CallMode
  muted: boolean
  reducedMotion: boolean
  /** The talk button or Space is held, or latched on by a tap. */
  holding: boolean
  /** A tap latched the microphone on: the next tap sends. */
  latched: boolean
  /** What was said so far in this call, oldest first (the live transcript). */
  transcript: readonly TranscriptEntry[]
  controls: CallControls
  activeQuestion?: ActiveCallQuestion | null // VOICE-CALL-CC
  readingQuestions?: boolean // VOICE-CALL-CC
  recordingSecondsLeft?: number | null
  disconnected?: boolean
}

export interface VoiceCallOptions {
  env: VoiceCallEnv
  port: VoiceRouterPort
  /** The page's ordinary send of typed words (handleSendMessage(undefined, text)); the socket hook makes it a voice turn because the controller armed it. */
  sendTurn(text: string): Promise<unknown> | unknown
  /**
   * The page's own click on a button of a card (handleActionClick(action, messageId, answerKey)): a spoken "yes" to the plan is that button, sent exactly as a click sends it (the button's text, action_value and action_label) with mode "voice" and
   * voice1 in that message's own client_caps (without them Director would count it as a click and end voice mode). `messageId` is the Director's action_request message; `answerKey` is the key the click path marks the card answered by
   * (askAnswerKey of the card: its bare id, or with the ask-card-identity flag its id and timestamp), so the card shows answered with the flag on or off.
   */
  sendAction(action: VoiceAction, messageId: string, answerKey: string): Promise<unknown> | unknown
  /** The socket is open (the talk button is off while it is not). */
  isConnected(): boolean
  /** Selected stock voice id when NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED is on. */ // VOICE-PRESENTER-PROFILE
  getVoiceId?: () => string | undefined // VOICE-PRESENTER-PROFILE
  /** The current conversation only while F10 has locked Maya and the UAT pilot is enabled. */
  getHumanBehaviorSession?: () => string | null
  isHumanBehaviorEnabled?: () => boolean
}

/** How long a reply may take with no frame at all before the turn is given up (a build keeps sending frames, so a long build does not hit it). */
export const REPLY_TIMEOUT_MS = 90000
/** The caption of a line stays this long after it was spoken. */
export const CAPTION_HOLD_MS = 8000
/** A progress line that has waited this long for its moment is stale: the Director is on to something else. */
export const PROGRESS_STALE_MS = 20000
const TICK_MS = 250

interface Awaiting {
  turn: number
  text: string | null
  transcribedAt: number | null
  lastActivity: number
  replyTextArrived: boolean
  fillerUsed: boolean
  sendObserved: boolean
}
/** `phased`: the line belongs to the call's turn (the reducer enters "speaking" for it). A filler, and a progress line said while a user turn waits for its reply, do not: the turn is still "thinking". */
interface SpeechItem {
  text: string
  kind: 'reply' | 'filler' | 'progress'
  turn: number
  phased: boolean
  audio: Promise<Blob | null> | null
  callId?: number
  speechTurn?: number
  ctl?: AbortController
  audioSettled?: boolean
  prepared?: boolean
  startAudio?: (ctl: AbortController) => Promise<Blob | null>
  behavior?: {
    queued: QueuedAvatarBehavior
    utteranceId?: string
    positionMs?: number
    playback?: Omit<HumanBehaviorPlaybackSample, 'clock'>
  }
}

export class VoiceCallController {
  private readonly env: VoiceCallEnv
  private readonly port: VoiceRouterPort
  private readonly sendTurn: VoiceCallOptions['sendTurn']
  private readonly sendAction: VoiceCallOptions['sendAction']
  private readonly isConnected: () => boolean
  private readonly getVoiceId?: () => string | undefined // VOICE-PRESENTER-PROFILE
  private readonly getHumanBehaviorSession?: () => string | null
  private readonly isHumanBehaviorEnabled?: () => boolean
  private humanBehaviorSession: string | null = null
  private behaviorSequence = 0
  private readonly player: VoicePlayer
  private readonly listeners = new Set<() => void>()
  private cs: CallState = initialCallState()
  private track: DirectorTrack = initialDirectorTrack()
  private mic: VoiceMic | null = null
  private recording: VoiceRecording | null = null
  private active = false
  private starting = false
  private holding = false
  private mode: CallMode = 'audio'
  private muted = false
  private latched = false
  private pressedAt = 0
  private transcript: readonly TranscriptEntry[] = []
  /** The turn whose reply the transcript's last line belongs to: the next sentence of that reply joins it. */
  private joinTurn: number | null = null
  private notice: VoiceCallNotice | null = null
  private caption: string | null = null
  private captionUntil = 0
  private status: string | null = null
  private awaiting: Awaiting | null = null
  private turnCtl: AbortController | null = null
  private speechCtl: AbortController | null = null
  private queue: SpeechItem[] = []
  private playing: SpeechItem | null = null
  private speakingNow = false
  private audioStartedFor = -1
  private speechOff = false
  private lastFiller: string | null = null
  private readonly fillerCache = new Map<string, Blob>()
  private readonly seen = new Set<string>()
  private tickHandle: unknown = null
  private snapshot: VoiceCallSnapshot
  private disposed = false
  /** Bumped by every start and every end, so a microphone that is granted after the call was ended is released at once. */
  private startToken = 0
  /** Replies Director still owes for turns the user cancelled: the next report for each is not said (it is in the chat). */
  private owedReplies = 0
  /** What this call has cost so far: every hearing and every sentence adds its cost, or null when the answer did not say (never zero). The per-call cap is P4-22's. */
  private meter = new CallCostMeter()
  /** The first line of a reply is not played before this moment (REPLY_LEAD_MS after its text arrived). */
  private replyLeadUntil = 0
  /** A gesture beat (pleased, concerned, sorry ...) came while speech hid it: it is shown, in full, when the speech ends. */
  private beatHidden = false
  /** The newest progress line Director sent (payload.spoken of a status, a phase or a deck event), waiting for a quiet moment. */
  private progressLine: { text: string; at: number } | null = null
  private lastProgressSaidAt = -Infinity
  /** When it last was quiet: the call began, the user spoke, a line was said or a reply arrived. */
  private quietSince = 0
  /** The buttons of the card Director has open (its action_request), until it moves on or the user answers. */
  private openAction: { messageId: string; timestamp: unknown; actions: VoiceAction[] } | null = null
  private activeQuestion: ActiveCallQuestion | null = null // VOICE-CALL-CC
  private readingQuestions = false // VOICE-CALL-CC
  private callId = 0
  private speechTurn = 0
  private speechFetching: SpeechItem | null = null
  private lastUserInputAt = 0
  private recordingStartedAt: number | null = null
  private submittingRecording = false

  constructor(options: VoiceCallOptions) {
    this.env = options.env
    this.port = options.port
    this.sendTurn = options.sendTurn
    this.sendAction = options.sendAction
    this.isConnected = options.isConnected
    this.getVoiceId = options.getVoiceId // VOICE-PRESENTER-PROFILE
    this.getHumanBehaviorSession = options.getHumanBehaviorSession
    this.isHumanBehaviorEnabled = options.isHumanBehaviorEnabled
    this.player = this.env.createPlayer()
    this.snapshot = this.build()
  }

  // ---------------------------------------------------------------------------------------------------- reading

  getSnapshot = (): VoiceCallSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** The running cost of this call (the core's meter): the known total, how many answers did not say, and the words for them. */
  getCost = (): { totalUsd: number; unknownCount: number; label: string } => ({ totalUsd: this.meter.totalUsd, unknownCount: this.meter.unknownCount, label: this.meter.label })

  /** What is coming out of the speaker now, or, while you talk, what the microphone hears (0..1): read every animation frame by the character's mouth and the level ring. It is not in the snapshot: it changes sixty times a second. */
  getLevel = (): number => (this.speakingNow ? this.player.level() : this.holding && this.mic?.level ? this.mic.level() : 0)

  /** Current utterance timing signal while speaking, or null when idle or flag off. */ // VOICE-TIMING-SIGNAL
  getTimingSignal = (): UtteranceTimingSignal | null => (this.speakingNow && this.player.timingSignal ? this.player.timingSignal() : null) // VOICE-TIMING-SIGNAL

  private ownsHumanBehavior(): boolean {
    return this.humanBehaviorSession !== null && this.getHumanBehaviorSession?.() === this.humanBehaviorSession
      && this.isHumanBehaviorEnabled?.() !== false
  }

  getHumanCallBehavior = (): HumanBehaviorPlaybackSample | null => {
    if (!this.active || this.disposed || this.cs.phase === 'listening' || !this.ownsHumanBehavior()) return null
    if (this.playing) {
      const { behavior, turn } = this.playing
      if (!behavior?.utteranceId || turn !== this.cs.turn) return null
      const signal = this.getTimingSignal()
      if (!signal || signal.utteranceId !== behavior.utteranceId) return null
      const durationMs = Math.round(signal.durationMs)
      if (!Number.isSafeInteger(durationMs) || durationMs <= 0) return null
      const playback = behavior.playback ??= bindAvatarBehavior(behavior.queued, 'speech', durationMs)
      if (playback.identity.durationMs !== durationMs) return null
      if (signal.active) {
        const positionMs = Math.floor(signal.getAudioTimeMs())
        if (!Number.isSafeInteger(positionMs) || positionMs < 0) return null
        behavior.positionMs = positionMs
      }
      return { ...playback, clock: { phase: 'speech', positionMs: behavior.positionMs ?? -1 } }
    }
    const item = this.queue[0]
    const queued = item?.behavior?.queued
    if (item?.turn !== this.cs.turn || !queued?.cue.head || queued.preRollUntil === undefined) return null
    const remainingMs = queued.preRollUntil - this.env.now()
    if (!(remainingMs > 0 && remainingMs <= REPLY_LEAD_MS)) return null
    return {
      ...bindAvatarBehavior(queued, 'pre-speech', 1, REPLY_LEAD_MS),
      clock: { phase: 'pre-speech', positionMs: Math.floor(REPLY_LEAD_MS - remainingMs) },
    }
  }

  /** CC-2: Allow voice selection to work standalone when STUDIO_VOICE_CALL_CC_ENABLED is on without STUDIO_VOICE_PRESENTER_PROFILE_ENABLED. */ // VOICE-CALL-CC
  setVoiceIdProvider(fn: (() => string | undefined) | undefined): void { if (STUDIO_VOICE_CALL_CC_ENABLED) (this as unknown as { getVoiceId?: () => string | undefined }).getVoiceId = fn } // VOICE-CALL-CC

  private scene(): CompanionScene {
    // A turn whose reply has arrived (or that Director opened itself) and whose first line is still being fetched is not "thinking": its beat (present, sorry, concerned ...) shows until the voice starts.
    const phase = this.cs.phase === 'thinking' && this.cs.replyDone ? 'idle' : this.cs.phase
    return companionScene({ phase, speakingNow: this.speakingNow, track: this.track, now: this.env.now() })
  }

  private build(): VoiceCallSnapshot {
    const scene = this.scene()
    const lifetime = callLifetimeOn()
    const connected = this.isConnected()
    const disconnected = lifetime && this.active && !connected
    const recordingSecondsLeft = lifetime && this.active && this.holding && this.cs.phase === 'listening' && this.recordingStartedAt !== null
      ? recordingCountdownSeconds(this.env.now() - this.recordingStartedAt)
      : null
    return {
      active: this.active, starting: this.starting, phase: this.cs.phase, scene, chip: disconnected ? RECONNECTING_LABEL : chipLabel(scene), dance: this.track.dance,
      caption: this.caption, progress: progressCaption(this.status, scene), notice: this.notice, mode: this.mode, muted: this.muted, reducedMotion: this.env.reducedMotion(), holding: this.holding, latched: this.latched, transcript: this.transcript,
      controls: callControls({ active: this.active, starting: this.starting, phase: this.cs.phase, speakingNow: this.speakingNow, connected, muted: this.muted }),
      ...(STUDIO_VOICE_CALL_CC_ENABLED ? { activeQuestion: this.activeQuestion, readingQuestions: this.readingQuestions } : {}), // VOICE-CALL-CC
      ...(lifetime ? { recordingSecondsLeft, disconnected } : {}),
    }
  }

  private emit(): void {
    if (this.disposed) return
    const next = this.build()
    const prev = this.snapshot
    const same = (Object.keys(next) as (keyof VoiceCallSnapshot)[]).every(key => key === 'controls' ? JSON.stringify(next.controls) === JSON.stringify(prev.controls) : next[key] === prev[key])
    if (same) return
    this.snapshot = next
    for (const listener of [...this.listeners]) listener()
  }

  // ---------------------------------------------------------------------------------------------------- the call

  /** The call button. The only place a microphone is asked for. */
  async startCall(mode: CallMode = 'audio'): Promise<void> {
    if (this.disposed || this.active || this.starting) return
    this.humanBehaviorSession = mode === 'video' ? this.getHumanBehaviorSession?.() ?? null : null
    this.mode = mode
    this.starting = true
    this.notice = null
    const token = ++this.startToken
    this.player.prime?.() // inside the click: the speaker is unlocked now, not at the first sentence
    if (this.ownsHumanBehavior()) this.player.warmHumanSpeech?.()
    this.emit()
    const failure = !this.env.secureContext() ? 'InsecureContext' : !this.env.hasMic() ? 'Unsupported' : null
    if (failure) return this.micFailed(failure)
    try {
      const mic = await this.env.openMic()
      if (this.disposed || token !== this.startToken) { mic.close(); return }
      this.mic = mic
    } catch (error) {
      if (token !== this.startToken) return
      return this.micFailed(typeof error === 'object' && error !== null ? String((error as { name?: unknown }).name ?? '') : '')
    }
    this.cs = initialCallState()
    this.track = initialDirectorTrack()
    this.active = true
    this.starting = false
    this.caption = null
    this.status = null
    this.progressLine = null
    this.openAction = null
    this.activeQuestion = null // VOICE-CALL-CC
    this.readingQuestions = false // VOICE-CALL-CC
    this.beatHidden = false
    this.replyLeadUntil = 0
    this.meter = new CallCostMeter()
    this.transcript = []
    this.joinTurn = null
    this.muted = false
    this.latched = false
    this.quietSince = this.env.now()
    if (callLifetimeOn()) {
      this.callId++
      this.speechTurn++
      this.speechFetching = null
      this.speechOff = false
      this.lastUserInputAt = this.quietSince
      this.recordingStartedAt = null
      this.submittingRecording = false
    }
    this.armTick()
    this.emit()
  }

  private micFailed(name: string): void {
    const help = describeMicError(name, { macApp: this.env.macApp(), mac: this.env.mac() })
    this.starting = false
    this.notice = { kind: 'mic', title: help.title, steps: help.steps, retry: true }
    this.emit()
  }

  endCall(): void {
    this.humanBehaviorSession = null
    if (this.disposed || (!this.active && !this.starting)) { this.starting = false; return }
    this.startToken++
    this.holding = false
    this.latched = false
    if (callLifetimeOn()) {
      this.callId++
      this.speechTurn++
      this.speechOff = false
      this.recordingStartedAt = null
      this.submittingRecording = false
      this.stopSpeech()
      this.cancelPendingTurn()
    }
    this.dispatch({ type: 'end' })
    this.active = false
    this.starting = false
    this.caption = null
    this.status = null
    this.awaiting = null
    this.owedReplies = 0
    this.progressLine = null
    this.openAction = null
    this.activeQuestion = null // VOICE-CALL-CC
    this.readingQuestions = false // VOICE-CALL-CC
    this.track = initialDirectorTrack()
    this.emit()
  }

  private endCallForInactivity(): void {
    this.endCall()
    const words = describeSpeechProblem('inactive')
    this.notice = { kind: 'turn', title: words.title, steps: words.steps, retry: true, ...(words.tone ? { tone: words.tone } : {}) }
    this.emit()
  }

  dispose(): void {
    this.endCall()
    this.disposed = true
    this.clearTick()
    this.listeners.clear()
  }

  /** Mute the microphone (or not): a recording in progress is dropped, the tracks stop carrying sound, and nothing can be said until it is unmuted. */
  setMuted(muted: boolean): void {
    if (!this.active || this.muted === muted) return
    this.muted = muted
    if (muted) { this.holding = false; this.latched = false; if (callLifetimeOn()) this.recordingStartedAt = null }
    if (callLifetimeOn()) this.lastUserInputAt = this.env.now()
    this.dispatch({ type: 'mute', muted })
    this.mic?.setMuted?.(muted)
    this.emit()
  }

  dismissNotice(): void {
    if (!this.notice) return
    if (callLifetimeOn() && this.active) this.lastUserInputAt = this.env.now()
    this.notice = null
    this.emit()
  }

  // ---------------------------------------------------------------------------------------------------- the user's turn

  /** The talk button (or Space) goes down: listening. Talking over Director cancels what it is saying and the turn that is pending (the core's barge-in). */
  pttDown(): void {
    if (callLifetimeOn() && this.submittingRecording) return
    if (!this.active || this.starting || this.holding || !this.isConnected() || !canTalk(this.cs)) return
    this.notice = this.notice?.kind === 'mic' ? this.notice : null
    this.holding = true
    this.status = null
    const now = this.env.now()
    this.quietSince = now
    if (callLifetimeOn()) {
      this.lastUserInputAt = now
      this.recordingStartedAt = now
      if (this.playing || this.queue.length || this.speechCtl || this.speakingNow) this.stopSpeech()
      else this.speechTurn++
      if (this.awaiting || this.turnCtl) this.cancelPendingTurn()
    }
    this.dispatch({ type: 'talk_start', source: 'ptt' })
    this.emit()
  }

  /** The talk button (or Space) comes up: the recording goes to the router if it is worth sending. */
  async pttUp(): Promise<void> {
    if (!this.holding || (callLifetimeOn() && this.submittingRecording)) return
    this.holding = false
    this.latched = false
    if (callLifetimeOn()) {
      this.recordingStartedAt = null
      this.lastUserInputAt = this.env.now()
    }
    if (this.cs.phase !== 'listening' || this.cs.source !== 'ptt') { this.emit(); return }
    const recording = this.recording
    this.recording = null
    if (!recording) { this.dispatch({ type: 'talk_end', source: 'ptt', keep: false }); this.emit(); return }
    if (callLifetimeOn() && !this.isConnected()) {
      recording.cancel()
      this.dispatch({ type: 'talk_end', source: 'ptt', keep: false })
      this.setTurnNotice('not_sent')
      this.emit()
      return
    }
    const callIdAtStart = this.callId
    if (callLifetimeOn()) {
      this.submittingRecording = true
      this.emit()
    }
    let heard: { blob: Blob; durationMs: number; peak: number }
    try {
      heard = await recording.stop()
    } catch {
      if (callLifetimeOn() && (this.disposed || !this.active || this.cs.phase !== 'listening' || callIdAtStart !== this.callId)) return
      this.finishRecordingFailed()
      return
    } finally {
      if (callLifetimeOn() && callIdAtStart === this.callId) this.submittingRecording = false
    }
    if (this.disposed || !this.active || this.cs.phase !== 'listening' || (callLifetimeOn() && callIdAtStart !== this.callId)) return
    if (callLifetimeOn() && !this.isConnected()) {
      this.dispatch({ type: 'talk_end', source: 'ptt', keep: false })
      this.setTurnNotice('not_sent')
      this.emit()
      return
    }
    const verdict = worthSending({ durationMs: heard.durationMs, peakLevel: heard.peak })
    if (!verdict.ok) {
      this.dispatch({ type: 'talk_end', source: 'ptt', keep: false })
      this.setTurnNotice(verdict.reason === 'too_short' ? 'too_short' : 'no_words')
      this.emit()
      return
    }
    this.dispatch({ type: 'talk_end', source: 'ptt', keep: true })
    this.beginTurn(this.cs.turn, heard.blob)
    this.emit()
  }

  /**
   * The talk button's press (pointer or touch): hold to talk, letting go sends; or tap (a press shorter than TAP_TALK_MS) to talk until the next tap, which sends. Space uses the same two calls.
   * A press while the microphone is latched on is the tap that sends.
   */
  talkPress(): void {
    if (!this.active) return
    if (callLifetimeOn() && this.submittingRecording) return
    if (callLifetimeOn()) this.lastUserInputAt = this.env.now()
    if (this.latched) { void this.pttUp(); return }
    if (callLifetimeOn() && !this.isConnected()) { this.emit(); return }
    this.pressedAt = this.env.now()
    this.pttDown()
  }

  talkRelease(): void {
    if (!this.holding || (callLifetimeOn() && this.submittingRecording)) return
    if (callLifetimeOn()) this.lastUserInputAt = this.env.now()
    if (this.env.now() - this.pressedAt < TAP_TALK_MS) { this.latched = true; this.emit(); return }
    void this.pttUp()
  }

  private finishRecordingFailed(): void {
    this.dispatch({ type: 'talk_end', source: 'ptt', keep: false })
    this.setTurnNotice('failed')
    this.emit()
  }

  /** Stop: what Director is saying, and a turn that is still pending (not the build: that has its own Stop). */
  stop(): void {
    if (!this.active) return
    if (STUDIO_VOICE_CALL_CC_ENABLED) this.readingQuestions = false // VOICE-CALL-CC
    if (callLifetimeOn()) {
      this.lastUserInputAt = this.env.now()
      this.stopSpeech()
      this.cancelPendingTurn()
    }
    this.dispatch({ type: 'skip' })
    this.awaiting = null
    this.emit()
  }

  /** CC-3: Read the currently open question set aloud on explicit request (never sends a chat message). */ // VOICE-CALL-CC
  readQuestionSetAloud(text?: string): void { // VOICE-CALL-CC
    if (!STUDIO_VOICE_CALL_CC_ENABLED || !this.active || this.disposed || this.speechOff) return // VOICE-CALL-CC
    if (callLifetimeOn()) this.lastUserInputAt = this.env.now()
    const spoken = (typeof text === 'string' && text.trim()) ? text.trim() : (this.activeQuestion ? formatQuestionSetForSpeech(this.activeQuestion.questionSet) : '') // VOICE-CALL-CC
    const chunks = spoken ? splitSentences(cleanForSpeech(spoken)) : [] // VOICE-CALL-CC
    if (!chunks.length) return // VOICE-CALL-CC
    this.stopSpeech() // VOICE-CALL-CC
    this.readingQuestions = true // VOICE-CALL-CC
    this.quietSince = this.env.now() // VOICE-CALL-CC
    const turn = this.openSpeechTurn() // VOICE-CALL-CC
    this.replyLeadUntil = this.env.now() // VOICE-CALL-CC
    this.enqueueReply(chunks, turn, this.activeQuestion && this.ownsHumanBehavior() ? questionHandoffCues(chunks) : null)
    this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC
    this.pump() // VOICE-CALL-CC
    this.emit() // VOICE-CALL-CC
  } // VOICE-CALL-CC

  /** CC-3: Interrupt read-aloud speech cleanly when the user clicks an option, types, or presses Stop reading. */ // VOICE-CALL-CC
  stopReadingQuestions(): void { // VOICE-CALL-CC
    if (!STUDIO_VOICE_CALL_CC_ENABLED || !this.active) return // VOICE-CALL-CC
    if (!this.readingQuestions && !this.speakingNow && !this.playing && !this.queue.length) return // VOICE-CALL-CC
    if (callLifetimeOn()) this.lastUserInputAt = this.env.now()
    this.readingQuestions = false // VOICE-CALL-CC
    this.stopSpeech() // VOICE-CALL-CC
    if (this.cs.phase === 'speaking' || (this.cs.phase === 'thinking' && !this.awaiting)) this.dispatch({ type: 'skip' }) // VOICE-CALL-CC
    if (this.activeQuestion) this.caption = QUESTION_CARD_SHORT_PROMPT // VOICE-CALL-CC
    this.emit() // VOICE-CALL-CC
  } // VOICE-CALL-CC

  /** CC-3: Close the in-call question sheet after the user submits answers from the card. */ // VOICE-CALL-CC
  dismissActiveQuestion(): void { // VOICE-CALL-CC
    if (!STUDIO_VOICE_CALL_CC_ENABLED) return // VOICE-CALL-CC
    if (!this.activeQuestion && !this.readingQuestions) return // VOICE-CALL-CC
    if (callLifetimeOn() && this.active) this.lastUserInputAt = this.env.now()
    this.activeQuestion = null // VOICE-CALL-CC
    this.openAction = null // VOICE-CALL-CC
    if (this.readingQuestions) { // VOICE-CALL-CC
      this.readingQuestions = false // VOICE-CALL-CC
      this.stopSpeech() // VOICE-CALL-CC
      if (this.cs.phase === 'speaking') this.dispatch({ type: 'skip' }) // VOICE-CALL-CC
    } // VOICE-CALL-CC
    this.emit() // VOICE-CALL-CC
  } // VOICE-CALL-CC

  private beginTurn(turn: number, audio: Blob): void {
    const now = this.env.now()
    if (callLifetimeOn()) {
      this.speechOff = false
      this.turnCtl?.abort()
    }
    const ctl = new AbortController()
    this.turnCtl = ctl
    this.awaiting = { turn, text: null, transcribedAt: null, lastActivity: now, replyTextArrived: false, fillerUsed: false, sendObserved: false }
    void this.runTurn(turn, audio, ctl, this.callId)
  }

  private async runTurn(turn: number, audio: Blob, ctl: AbortController, callId: number): Promise<void> {
    let text: string
    try {
      const heard = await this.port.transcribe(audio, { signal: ctl.signal })
      if (callLifetimeOn() && (!this.active || this.disposed || callId !== this.callId || ctl.signal.aborted || this.awaiting?.turn !== turn)) return
      this.meter.add(heard.costUsd)
      text = heard.text.trim()
    } catch (error) {
      if (callLifetimeOn() && (!this.active || this.disposed || callId !== this.callId || ctl.signal.aborted)) return
      this.turnFailed(turn, error)
      return
    }
    if (this.awaiting?.turn !== turn) return
    if (callLifetimeOn() && !this.isConnected()) {
      this.failTurn(turn, 'not_sent')
      return
    }
    if (!text) { this.failTurn(turn, 'no_words'); return }
    const now = this.env.now()
    this.awaiting.text = text
    this.awaiting.transcribedAt = now
    this.awaiting.lastActivity = now
    this.quietSince = now
    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && isReadQuestionsAloudCommand(text)) { // VOICE-CALL-CC
      this.awaiting = null // VOICE-CALL-CC
      this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC
      this.dispatch({ type: 'audio_drained', turn }) // VOICE-CALL-CC
      this.readQuestionSetAloud() // VOICE-CALL-CC
      return // VOICE-CALL-CC
    } // VOICE-CALL-CC
    // A card is open and the words are plainly its answer ("yes" to the plan): the card's own button is pressed, as a voice turn. Anything else is a plain voice message.
    const open = this.openAction
    const action = open ? matchSpokenAnswer(text, open.actions) : null
    this.openAction = null
    const words = action ? action.label : text
    this.awaiting.text = words
    this.transcript = appendTranscript(this.transcript, 'you', words)
    this.joinTurn = null
    this.emit()
    armVoiceTurn(words)
    try {
      await (action && open ? this.sendAction(action, open.messageId, askAnswerKey({ message_id: open.messageId, timestamp: open.timestamp })) : this.sendTurn(text))
    } catch {
      /* the page toasts a failed send itself; below, a turn the socket never saw is told to the user */
    }
    if (callLifetimeOn() && (!this.active || this.disposed || callId !== this.callId || ctl.signal.aborted)) return
    disarmVoiceTurn()
    if (this.awaiting?.turn !== turn) return
    if (!this.awaiting.sendObserved) this.failTurn(turn, 'not_sent')
    this.emit()
  }

  private turnFailed(turn: number, error: unknown): void {
    if (this.awaiting?.turn !== turn) return
    const kind = error instanceof VoiceRouterError ? error.kind : 'failed'
    if (kind === 'aborted') return
    if (callLifetimeOn() && kind === 'too_long') { this.failTurn(turn, 'too_long'); return }
    this.failTurn(turn, kind === 'not_connected' ? 'not_connected' : kind === 'limit' ? 'limit' : 'failed')
  }

  private failTurn(turn: number, problem: SpeechProblem): void {
    if (this.awaiting?.turn !== turn) return
    this.awaiting = null
    this.turnCtl?.abort()
    this.turnCtl = null
    this.dispatch({ type: 'turn_failed', turn })
    this.setTurnNotice(problem)
    this.emit()
  }

  private setTurnNotice(problem: SpeechProblem): void {
    const words = describeSpeechProblem(problem)
    this.notice = { kind: 'turn', title: words.title, steps: words.steps, retry: false }
  }

  /** The socket hook says a user_message with mode "voice" with these words went out. */
  onSent = (text: string): void => {
    if (this.awaiting && this.awaiting.text === text) { this.awaiting.sendObserved = true; this.awaiting.lastActivity = this.env.now() }
  }

  // ---------------------------------------------------------------------------------------------------- Director's frames

  onFrame = (frame: unknown): void => {
    if (!this.active || this.disposed) return
    const id = typeof frame === 'object' && frame !== null ? (frame as { message_id?: unknown }).message_id : undefined
    if (typeof id === 'string' && id) {
      if (this.seen.has(id)) return
      this.seen.add(id)
      if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value as string)
    }
    const now = this.env.now()
    if (this.awaiting) this.awaiting.lastActivity = now
    const words = progressTextFromFrame(frame)
    if (words) this.status = words
    const signal = signalFromFrame(frame)
    const before = this.track.beat
    if (signal) this.track = applyDirectorSignal(this.track, signal, now)
    if (this.track.beat && this.track.beat !== before && this.track.beat.scene !== 'reporting' && (this.speakingNow || this.playing || this.queue.length > 0 || this.cs.phase !== 'idle')) this.beatHidden = true
    // What Director was doing is not what it is doing once it is done, stopped or in trouble: its last words are not shown under a new turn.
    if (signal && (signal.kind === 'idle' || signal.kind === 'concerned' || signal.kind === 'paused' || (signal.kind === 'pleased' && signal.big))) this.status = null
    const type = typeof frame === 'object' && frame !== null ? (frame as { type?: unknown }).type : undefined
    // any text of the reply (even a progress bubble) means the Director is already answering: no filler on top of it
    if ((type === 'chat_message' || type === 'action_request') && this.awaiting) this.awaiting.replyTextArrived = true
    // a card with buttons is open until Director moves on; a new turn of Director's closes it
    if (closesOpenAction(frame)) this.openAction = null
    if (STUDIO_VOICE_CALL_CC_ENABLED && closesOpenAction(frame)) { this.activeQuestion = null; this.readingQuestions = false } // VOICE-CALL-CC
    if (STUDIO_VOICE_CALL_CC_ENABLED) { const q = extractQuestionSetFromFrame(frame, askAnswerKey); if (q) { this.activeQuestion = q; this.readingQuestions = false } } // VOICE-CALL-CC
    const buttons = actionsFromFrame(frame)
    if (buttons && typeof id === 'string' && id) this.openAction = { messageId: id, timestamp: (frame as { timestamp?: unknown }).timestamp, actions: buttons }
    if (studioChatV2On() && !chatV2VoiceMayAnswer(frame)) this.openAction = null // CHAT-V2-MID-B (R10): a card that carries an estimate (the whole-deck change's confirm) never answers to a spoken yes; the words go to Director as a plain voice message
    if ((type === 'chat_message' && signal?.kind === 'reporting') || (type === 'action_request' && signal?.kind === 'waiting')) this.heardReply(frame)
    else if (isProgressSpoken(frame)) this.heardProgress(spokenLineFromFrame(frame)!)
    this.emit()
  }

  /** A chat_message that is a report (not a progress bubble), or a card: its spoken line, if the Director sent one, is said chunk by chunk, unless the user has the floor. No line, nothing to say: the reply is in the chat. */
  private heardReply(frame: unknown): void {
    const awaiting = this.awaiting
    if (awaiting) awaiting.replyTextArrived = true
    this.quietSince = this.env.now()
    this.progressLine = null // a status is only worth saying while the wait goes on: once the reply (or the card) is here, the status it came before is stale, not said after it
    if (!awaiting && this.owedReplies > 0) { this.owedReplies--; return } // the reply to a turn the user cancelled: it is in the chat, it is not said (also when the user is already talking: the debt is paid either way)
    if (this.cs.phase === 'listening') return // the user is talking: the reply is in the chat, and nothing talks over them
    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && typeof frame === 'object' && frame !== null && (frame as { message_id?: unknown }).message_id === this.activeQuestion.messageId) { // VOICE-CALL-CC
      this.speakCcQuestionPrompt(awaiting) // VOICE-CALL-CC
      return // VOICE-CALL-CC
    } // VOICE-CALL-CC
    const spoken = spokenLineFromFrame(frame)
    const sentences = spoken ? splitSentences(cleanForSpeech(spoken)) : []
    if (spoken && sentences.length) this.showCaption(spoken)
    if (awaiting && (!sentences.length || this.speechOff)) {
      // the turn is answered with nothing to say aloud: it ends here
      this.awaiting = null
      this.dispatch({ type: 'reply_done', turn: this.cs.turn })
      this.dispatch({ type: 'audio_drained', turn: this.cs.turn })
      return
    }
    if (!sentences.length || this.speechOff) return
    const turn = this.openSpeechTurn()
    this.replyLeadUntil = this.env.now() + REPLY_LEAD_MS
    this.enqueueReply(sentences, turn, this.ownsHumanBehavior() ? readAvatarBehaviorCues(frame, sentences) : null)
    this.awaiting = null
    this.dispatch({ type: 'reply_done', turn })
    this.pump()
  }

  private speakCcQuestionPrompt(awaiting: Awaiting | null): void { // VOICE-CALL-CC
    const chunks = splitSentences(cleanForSpeech(QUESTION_CARD_SHORT_PROMPT)) // VOICE-CALL-CC
    this.showCaption(QUESTION_CARD_SHORT_PROMPT) // VOICE-CALL-CC
    if (awaiting && (!chunks.length || this.speechOff)) { // VOICE-CALL-CC
      this.awaiting = null // VOICE-CALL-CC
      this.dispatch({ type: 'reply_done', turn: this.cs.turn }) // VOICE-CALL-CC
      this.dispatch({ type: 'audio_drained', turn: this.cs.turn }) // VOICE-CALL-CC
      return // VOICE-CALL-CC
    } // VOICE-CALL-CC
    if (!chunks.length || this.speechOff) return // VOICE-CALL-CC
    const turn = this.openSpeechTurn() // VOICE-CALL-CC
    this.replyLeadUntil = this.env.now() + REPLY_LEAD_MS // VOICE-CALL-CC
    this.enqueueReply(chunks, turn, this.ownsHumanBehavior() ? questionHandoffCues(chunks) : null)
    this.awaiting = null // VOICE-CALL-CC
    this.dispatch({ type: 'reply_done', turn }) // VOICE-CALL-CC
    this.pump() // VOICE-CALL-CC
  } // VOICE-CALL-CC

  /** A spoken progress line on a status_update, a build_phase or a deck-scope build_event. The Director sends one for most progress frames; whether it is worth saying is the client's call (Garud's rules, P4-18 section 5): only the newest waits, and it is said when it has been quiet for 4 s and the last one was at least 6 s ago. */
  private heardProgress(line: string): void {
    this.progressLine = { text: line, at: this.env.now() }
  }

  private sayProgress(line: string): void {
    const sentences = splitSentences(cleanForSpeech(line))
    if (!sentences.length) return
    this.lastProgressSaidAt = this.env.now()
    if (this.awaiting) {
      // a user turn waits for its reply: the line is said, and the turn stays "thinking"
      for (const sentence of sentences) this.enqueue(sentence, 'progress', this.cs.turn, false)
    } else {
      const turn = this.openSpeechTurn()
      for (const sentence of sentences) this.enqueue(sentence, 'progress', turn, true)
      this.dispatch({ type: 'reply_done', turn })
    }
    this.pump()
  }

  /** The turn a line of Director's own belongs to: the one in progress, or, when nothing is, a turn of its own (the reducer has no entry for speech that was not asked for, so Stop and talking over it work like any other). */
  private openSpeechTurn(): number {
    if (this.awaiting || this.cs.phase === 'thinking' || this.cs.phase === 'speaking') return this.cs.turn
    const turn = this.cs.turn + 1
    this.cs = { ...this.cs, phase: 'thinking', turn, replyDone: false, playing: false, source: null }
    return turn
  }

  private showCaption(text: string): void {
    this.caption = text
    this.captionUntil = this.env.now() + CAPTION_HOLD_MS
  }

  // ---------------------------------------------------------------------------------------------------- speech out

  private enqueueReply(chunks: readonly string[], turn: number, cues: ReadonlyMap<number, QueuedAvatarBehavior['cue']> | null) {
    for (const [index, sentence] of chunks.entries()) {
      const cue = cues?.get(index)
      this.enqueue(sentence, 'reply', turn, true, cue ? {
        cue, sequence: ++this.behaviorSequence,
        preRollUntil: index === 0 && cue.head && !this.playing && !this.queue.length ? this.replyLeadUntil : undefined,
      } : undefined)
    }
  }

  private isCurrentSpeech(callId: number, speechTurn: number, turn: number, signal?: AbortSignal): boolean {
    return this.active && !this.disposed && !signal?.aborted
      && this.callId === callId && this.speechTurn === speechTurn && this.cs.turn === turn
  }

  private cancelPendingTurn(): void {
    if (this.awaiting && this.awaiting.sendObserved) this.owedReplies++
    this.awaiting = null
    const ctl = this.turnCtl
    this.turnCtl = null
    ctl?.abort()
    disarmVoiceTurn()
  }

  private enqueue(text: string, kind: SpeechItem['kind'], turn: number, phased: boolean, behavior?: QueuedAvatarBehavior): void {
    if (callLifetimeOn()) {
      if (this.speechOff || !this.active || this.disposed) return
      const callId = this.callId
      const speechTurn = this.speechTurn
      const item: SpeechItem = {
        text,
        kind,
        turn,
        phased,
        audio: null,
        callId,
        speechTurn,
        startAudio: (ctl: AbortController) => {
          if (!this.isCurrentSpeech(callId, speechTurn, turn, ctl.signal)) return Promise.resolve(null)
          const voice = this.getVoiceId?.()
          const cacheKey = voiceTtsCacheKey(text, voice)
          const cached = kind === 'filler' ? this.fillerCache.get(cacheKey) : undefined
          if (cached) return Promise.resolve<Blob | null>(cached)
          const speakOpts = voice ? { signal: ctl.signal, voice } : { signal: ctl.signal }
          return this.port.speak(text, speakOpts).then(spoken => {
            if (!this.isCurrentSpeech(callId, speechTurn, turn, ctl.signal)) return null
            this.meter.add(spoken.costUsd)
            if (kind === 'filler') this.fillerCache.set(cacheKey, spoken.audio)
            return spoken.audio
          }, (error: unknown) => {
            if (!this.isCurrentSpeech(callId, speechTurn, turn, ctl.signal)) return null
            if (error instanceof VoiceRouterError && error.kind === 'aborted') return null
            if (!this.speechOff) {
              this.speechOff = true
              this.notice = { kind: 'turn', ...describeSpeechProblem(error instanceof VoiceRouterError && error.kind === 'limit' ? 'limit' : 'not_connected'), retry: false }
              if (this.playing === item) {
                this.stopSpeech()
                this.afterSpeech()
              } else {
                this.queue = []
              }
              this.emit()
            }
            return null
          })
        },
        ...(behavior ? { behavior: { queued: behavior } } : {}),
      }
      this.queue.push(item)
      return
    }
    const voice = this.getVoiceId?.() // VOICE-PRESENTER-PROFILE
    const cacheKey = voiceTtsCacheKey(text, voice) // VOICE-PRESENTER-PROFILE
    const cached = kind === 'filler' ? this.fillerCache.get(cacheKey) : undefined // VOICE-PRESENTER-PROFILE
    const ctl = (this.speechCtl ??= new AbortController())
    const speakOpts = voice ? { signal: ctl.signal, voice } : { signal: ctl.signal } // VOICE-PRESENTER-PROFILE
    const audio = cached ? Promise.resolve<Blob | null>(cached) : this.port.speak(text, speakOpts).then(spoken => { // VOICE-PRESENTER-PROFILE
      this.meter.add(spoken.costUsd)
      if (kind === 'filler') this.fillerCache.set(cacheKey, spoken.audio) // VOICE-PRESENTER-PROFILE
      return spoken.audio
    }, (error: unknown) => {
      if (error instanceof VoiceRouterError && error.kind === 'aborted') return null
      if (!this.speechOff) {
        this.speechOff = true
        this.notice = { kind: 'turn', ...describeSpeechProblem(error instanceof VoiceRouterError && error.kind === 'limit' ? 'limit' : 'not_connected'), retry: false }
        this.emit()
      }
      return null
    })
    this.queue.push({ text, kind, turn, phased, audio, ...(behavior ? { behavior: { queued: behavior } } : {}) })
    if (this.ownsHumanBehavior()) {
      void audio.then(blob => {
        if (blob && !ctl.signal.aborted && this.active && this.ownsHumanBehavior()) {
          this.player.prepareHumanSpeech?.(blob, text, ctl.signal)
        }
      })
    }
    if (this.env.prepareSpeech) { // VOICE-CALL-CC
      void audio.then(blob => { // VOICE-CALL-CC
        if (!blob) return // VOICE-CALL-CC
        try { void Promise.resolve(this.env.prepareSpeech?.(blob, text)).catch(() => {}) } catch {} // VOICE-CALL-CC
      }) // VOICE-CALL-CC
    } // VOICE-CALL-CC
  }

  private prepareLifetimeSpeech(item: SpeechItem, blob: Blob, ctl: AbortController): void {
    if (item.prepared) return
    item.prepared = true
    if (this.ownsHumanBehavior()) this.player.prepareHumanSpeech?.(blob, item.text, ctl.signal)
    if (this.env.prepareSpeech) {
      try { void Promise.resolve(this.env.prepareSpeech(blob, item.text)).catch(() => {}) } catch {}
    }
  }

  private dropStaleSpeechItem(item: SpeechItem): void {
    if (this.speechFetching === item) {
      this.speechFetching = null
      if (this.speechCtl === item.ctl) this.speechCtl = null
      item.ctl?.abort()
    }
  }

  private beginItemAudio(item: SpeechItem): Promise<Blob | null> {
    if (item.audio) return item.audio
    const ctl = new AbortController()
    item.ctl = ctl
    this.speechCtl = ctl
    item.audioSettled = false
    this.speechFetching = item
    const audio = item.startAudio!(ctl).then(blob => {
      item.audioSettled = true
      if (this.speechFetching === item) this.speechFetching = null
      if (this.speechCtl === ctl) this.speechCtl = null
      return blob
    })
    item.audio = audio
    return audio
  }

  private prefetchNext(): void {
    if (!this.active || this.disposed || this.speechOff) return
    if (!this.playing || !this.playing.audioSettled || this.speechFetching) return
    while (this.queue.length) {
      const next = this.queue[0]!
      if (!next.startAudio || next.callId === undefined || next.speechTurn === undefined
        || !this.isCurrentSpeech(next.callId, next.speechTurn, next.turn)) {
        this.dropStaleSpeechItem(this.queue.shift()!)
        continue
      }
      if (next.kind === 'reply' && this.env.now() < this.replyLeadUntil) return
      if (next.audio) return
      const audio = this.beginItemAudio(next)
      const ctl = next.ctl!
      void audio.then(blob => {
        if (!blob || !this.isCurrentSpeech(next.callId!, next.speechTurn!, next.turn, ctl.signal)) return
        this.prepareLifetimeSpeech(next, blob, ctl)
      })
      return
    }
  }

  private pumpLifetime(): void {
    if (!this.active || this.disposed) { this.afterSpeech(); return }
    if (this.playing) { this.prefetchNext(); return }
    if (!this.queue.length) { this.afterSpeech(); return }
    while (this.queue.length) {
      const item = this.queue.shift()!
      if (!item.startAudio || item.callId === undefined || item.speechTurn === undefined
        || !this.isCurrentSpeech(item.callId, item.speechTurn, item.turn)) {
        this.dropStaleSpeechItem(item)
        continue
      }
      if (this.speechOff) { this.dropStaleSpeechItem(item); this.queue = []; this.afterSpeech(); return }
      if (item.kind === 'reply' && this.env.now() < this.replyLeadUntil) { this.queue.unshift(item); return }
      if (this.speechFetching && this.speechFetching !== item) this.dropStaleSpeechItem(this.speechFetching)
      const { callId, speechTurn, turn } = item
      this.playing = item
      const audio = this.beginItemAudio(item)
      const ctl = item.ctl!
      void audio.then(blob => {
        if (this.playing !== item) return
        if (!this.isCurrentSpeech(callId, speechTurn, turn, ctl.signal) || !blob) {
          this.playing = null
          this.speakingNow = false
          if (this.active && !this.disposed) { this.pump(); this.emit() }
          return
        }
        this.prepareLifetimeSpeech(item, blob, ctl)
        this.player.play(blob, {
          text: item.text,
          alignHumanSpeech: this.ownsHumanBehavior(),
          onStart: () => {
            if (this.playing !== item) return
            if (!this.isCurrentSpeech(callId, speechTurn, turn, ctl.signal)) {
              this.playing = null
              this.speakingNow = false
              this.player.stop()
              if (this.active && !this.disposed) { this.pump(); this.emit() }
              return
            }
            this.speakingNow = true
            if (item.behavior) item.behavior.utteranceId = this.player.timingSignal?.()?.utteranceId
            this.showCaption(item.text)
            this.transcript = appendTranscript(this.transcript, 'director', item.text, undefined, item.kind === 'reply' && this.joinTurn === item.turn)
            this.joinTurn = item.kind === 'reply' ? item.turn : null
            if (item.phased && this.audioStartedFor !== item.turn) {
              this.audioStartedFor = item.turn
              this.dispatch({ type: 'audio_started', turn: item.turn })
            }
            this.emit()
          },
          onEnd: () => { this.spoken(item) },
          onError: () => { this.spoken(item) },
        })
        if (this.playing === item) this.prefetchNext()
      })
      return
    }
    this.afterSpeech()
  }

  private pump(): void {
    if (callLifetimeOn()) { this.pumpLifetime(); return }
    if (this.playing || !this.queue.length || !this.active) { this.afterSpeech(); return }
    if (this.queue[0]!.kind === 'reply' && this.env.now() < this.replyLeadUntil) return // the tick tries again: the gesture is seen first
    const item = this.queue.shift()!
    this.playing = item
    void item.audio?.then(blob => {
      if (this.playing !== item || !this.active) return
      if (!blob) { this.playing = null; this.pump(); return }
      this.player.play(blob, {
        text: item.text, // VOICE-CALL-CC
        alignHumanSpeech: this.ownsHumanBehavior(),
        onStart: () => {
          if (this.playing !== item) return
          this.speakingNow = true
          if (item.behavior) item.behavior.utteranceId = this.player.timingSignal?.()?.utteranceId
          this.showCaption(item.text)
          this.transcript = appendTranscript(this.transcript, 'director', item.text, undefined, item.kind === 'reply' && this.joinTurn === item.turn)
          this.joinTurn = item.kind === 'reply' ? item.turn : null
          if (item.phased && this.audioStartedFor !== item.turn) {
            this.audioStartedFor = item.turn
            this.dispatch({ type: 'audio_started', turn: item.turn })
          }
          this.emit()
        },
        onEnd: () => { this.spoken(item) },
        onError: () => { this.spoken(item) },
      })
    })
  }

  private spoken(item: SpeechItem): void {
    if (this.playing !== item) return
    this.playing = null
    this.speakingNow = false
    if (callLifetimeOn() && (!this.active || this.disposed || (item.callId !== undefined && item.callId !== this.callId))) return
    this.quietSince = this.env.now()
    this.captionUntil = this.env.now() + CAPTION_HOLD_MS
    if (this.beatHidden && !this.queue.length) { this.track = rearmBeat(this.track, this.env.now()); this.beatHidden = false }
    this.pump()
    this.emit()
  }

  /** Nothing left to play: the reply's last sentence is done, so the turn is too. */
  private afterSpeech(): void {
    if (this.playing || this.queue.length) return
    if (STUDIO_VOICE_CALL_CC_ENABLED && this.readingQuestions) { this.readingQuestions = false; if (this.activeQuestion) this.caption = QUESTION_CARD_SHORT_PROMPT } // VOICE-CALL-CC
    if (this.cs.replyDone && (this.cs.phase === 'speaking' || this.cs.phase === 'thinking')) { this.dispatch({ type: 'audio_drained', turn: this.cs.turn }); this.emit() }
  }

  private stopSpeech(): void {
    if (callLifetimeOn()) {
      this.speechTurn++
      const playingCtl = this.playing?.ctl
      const fetchingCtl = this.speechFetching?.ctl
      const ctl = this.speechCtl
      this.queue = []
      this.playing = null
      this.speechFetching = null
      this.speechCtl = null
      this.speakingNow = false
      ctl?.abort()
      if (fetchingCtl && fetchingCtl !== ctl) fetchingCtl.abort()
      if (playingCtl && playingCtl !== ctl && playingCtl !== fetchingCtl) playingCtl.abort()
      this.player.stop()
      return
    }
    this.speechCtl?.abort()
    this.speechCtl = null
    this.queue = []
    this.playing = null
    this.speakingNow = false
    this.player.stop()
  }

  // ---------------------------------------------------------------------------------------------------- the machine

  private dispatch(event: CallEvent): void {
    const step = reduceCall(this.cs, event)
    this.cs = step.state
    for (const effect of step.effects) this.run(effect)
  }

  private run(effect: CallEffect): void {
    switch (effect.type) {
      case 'start_recording':
        this.recording = this.mic ? this.mic.record() : null
        break
      case 'discard_recording':
        this.recording?.cancel()
        this.recording = null
        break
      case 'cancel_speech':
        this.stopSpeech()
        break
      case 'cancel_turn':
        if (this.awaiting && this.awaiting.sendObserved) this.owedReplies++ // (a pending turn has had no report yet, whatever progress bubbles came: heardReply ends the turn the moment the report is here)
        this.turnCtl?.abort()
        this.turnCtl = null
        this.awaiting = null
        disarmVoiceTurn()
        break
      case 'teardown':
        this.stopSpeech()
        this.recording?.cancel()
        this.recording = null
        this.mic?.close()
        this.mic = null
        this.clearTick()
        break
      case 'send_recording':
        break // pttUp holds the audio and sends it (beginTurn)
    }
  }

  // ---------------------------------------------------------------------------------------------------- time

  private armTick(): void {
    if (this.tickHandle !== null || this.disposed) return
    this.tickHandle = this.env.setTimer(() => { this.tickHandle = null; this.tick(); if (this.active) this.armTick() }, TICK_MS)
  }

  private clearTick(): void {
    if (this.tickHandle !== null) this.env.clearTimer(this.tickHandle)
    this.tickHandle = null
  }

  /** Beats end, captions clear, the filler and the progress line are said, a turn with no answer is given up. */
  tick(): void {
    if (!this.active || this.disposed) return
    const now = this.env.now()
    if (callLifetimeOn()) {
      if (this.holding && this.cs.phase === 'listening' && this.recordingStartedAt !== null && now - this.recordingStartedAt >= RECORD_MAX_MS) {
        void this.pttUp()
        return
      }
      if (now - this.lastUserInputAt >= INACTIVITY_END_MS) {
        this.endCallForInactivity()
        return
      }
    }
    if (this.latched && now - this.pressedAt >= LATCH_MAX_MS) { void this.pttUp(); return } // a tap-latched microphone left on is sent after a minute
    if (STUDIO_VOICE_CALL_CC_ENABLED && this.activeQuestion && !this.speakingNow && !this.playing && now >= this.captionUntil) this.captionUntil = now + CAPTION_HOLD_MS // VOICE-CALL-CC
    if (this.caption && !this.speakingNow && !this.playing && now >= this.captionUntil) this.caption = null
    if ((callLifetimeOn() || !this.playing) && this.queue.length) this.pump()
    const awaiting = this.awaiting
    if (awaiting && awaiting.transcribedAt !== null && this.cs.phase === 'thinking') {
      if (now - awaiting.lastActivity > REPLY_TIMEOUT_MS) { this.failTurn(awaiting.turn, 'no_answer'); return }
      const filler = shouldPlayFiller({ elapsedMs: now - awaiting.transcribedAt, replyTextArrived: awaiting.replyTextArrived, audioStarted: this.speakingNow, alreadyUsed: awaiting.fillerUsed, reducedMotion: this.env.reducedMotion(), speechOff: this.speechOff })
      if (filler.play) {
        awaiting.fillerUsed = true
        const phrase = pickFiller('calm', { turn: awaiting.turn, last: this.lastFiller, isCached: p => this.fillerCache.has(voiceTtsCacheKey(p, this.getVoiceId?.())) }) // VOICE-PRESENTER-PROFILE
        this.lastFiller = phrase
        this.enqueue(phrase, 'filler', awaiting.turn, false)
        this.pump()
      }
    }
    const progress = this.progressLine
    if (progress) {
      const busy = this.speakingNow || !!this.playing || this.queue.length > 0
      if (now - progress.at > PROGRESS_STALE_MS || this.speechOff) this.progressLine = null
      else if (!busy && this.cs.phase !== 'listening' && now - this.quietSince >= PROGRESS_AFTER_MS && now - this.lastProgressSaidAt >= PROGRESS_EVERY_MS) {
        this.progressLine = null
        this.sayProgress(progress.text)
      }
    }
    this.emit()
  }
}
