// COMP-4 (CA2-231; CHIEF-UX Gold v3: AV-G7.7, AV-G7.8, AV-G7.9, AV-G9).
// Helper player speaking grounded answers: live-voice allowlist, pure no-autoplay state machine,
// and single-companion motion arbitration.
// Pure, import-free, zero DOM/React, zero console.*: safe in any bare vm or client bundle.

export const AVATAR_HELPER_PLAYER_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED'

/** Build-time literal gate: exact "true" paired with Studio v4 shell. Default OFF. */
export const AVATAR_HELPER_PLAYER_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED === 'true'

/** Strict environment gate: exact "true" for both Studio v4 shell and helper player flag. */
export function avatarHelperPlayerOn(
  env: Readonly<Record<string, string | undefined>> | null | undefined,
): boolean {
  return Boolean(
    env &&
      env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&
      env[AVATAR_HELPER_PLAYER_FLAG] === 'true',
  )
}

// ---------------------------------------------------------------------------
// AV-G7.7: Live answer voices (<= 2.0 s first audio)
// ---------------------------------------------------------------------------

export const LIVE_ANSWER_VOICES = ['andrew', 'ava', 'alloy'] as const
export type LiveAnswerVoiceId = (typeof LIVE_ANSWER_VOICES)[number]

/**
 * Strictly true ONLY for live-answer voices ('andrew', 'ava', 'alloy').
 * Returns false for narration-only voices (e.g. 'heart', 'zephyr') so 0 Listen buttons appear.
 */
export function canHelperSpeakVoice(voiceId: unknown): voiceId is LiveAnswerVoiceId {
  return typeof voiceId === 'string' && (LIVE_ANSWER_VOICES as readonly string[]).includes(voiceId)
}

// ---------------------------------------------------------------------------
// Plain AV-G9.1 user-facing copy (zero technical jargon)
// ---------------------------------------------------------------------------

export const HELPER_REFUSAL_COPY = 'This deck does not cover that.'

// ---------------------------------------------------------------------------
// AV-G7.7 / AV-G7.8 / AV-G7.9: Pure helper player state machine
// ---------------------------------------------------------------------------

export type HelperPlayerStatus = 'absent' | 'idle' | 'thinking' | 'speaking'

export interface HelperPlayerGate {
  enabled: boolean
  deckAnswerOptIn: boolean
  groundedQaEnabled: boolean
}

export interface HelperPlayerState {
  readonly status: HelperPlayerStatus
  readonly mouthMoving: boolean
  readonly audioPlaying: boolean
  readonly grounded: boolean
  readonly refused: boolean
  readonly canListen: boolean
  readonly answerText: string
  readonly activeVoiceId: LiveAnswerVoiceId | null
  readonly pausePresenterNarration: boolean
}

export const INITIAL_HELPER_PLAYER_STATE: Readonly<HelperPlayerState> = Object.freeze({
  status: 'absent',
  mouthMoving: false,
  audioPlaying: false,
  grounded: false,
  refused: false,
  canListen: false,
  answerText: '',
  activeVoiceId: null,
  pausePresenterNarration: false,
})

export type HelperPlayerEvent =
  | {
      type: 'off'
      enabled?: boolean
      deckAnswerOptIn?: boolean
      groundedQaEnabled?: boolean
    }
  | {
      type: 'configure'
      enabled: boolean
      deckAnswerOptIn: boolean
      groundedQaEnabled: boolean
    }
  | {
      type: 'question_submitted'
    }
  | {
      type: 'answer_received'
      grounded: boolean
      refused: boolean
      answerText: string
      voiceId?: unknown
    }
  | {
      type: 'listen_pressed'
      voiceId: unknown
    }
  | {
      type: 'audio_ended'
    }
  | {
      type: 'stop_pressed'
    }

function makeAbsentState(): HelperPlayerState {
  return {
    status: 'absent',
    mouthMoving: false,
    audioPlaying: false,
    grounded: false,
    refused: false,
    canListen: false,
    answerText: '',
    activeVoiceId: null,
    pausePresenterNarration: false,
  }
}

function makeFreshIdleState(): HelperPlayerState {
  return {
    status: 'idle',
    mouthMoving: false,
    audioPlaying: false,
    grounded: false,
    refused: false,
    canListen: false,
    answerText: '',
    activeVoiceId: null,
    pausePresenterNarration: false,
  }
}

function isGateOpen(gate: {
  enabled?: boolean
  deckAnswerOptIn?: boolean
  groundedQaEnabled?: boolean
}): boolean {
  return (
    gate.enabled === true &&
    gate.deckAnswerOptIn === true &&
    gate.groundedQaEnabled === true
  )
}

/** Creates an initial helper player state for the given 3-way opt-in gate. */
export function createHelperPlayerState(gate?: HelperPlayerGate | null): HelperPlayerState {
  if (!gate || !isGateOpen(gate)) {
    return makeAbsentState()
  }
  return makeFreshIdleState()
}

/**
 * Pure reducer for helper player lifecycle:
 * - off / closed gate -> 'absent' (zero mouth movement, zero audio, never invents answers)
 * - question_submitted -> 'thinking' (still pose, mouth closed)
 * - answer_received -> 'idle' (NEVER auto-plays audio per AV-G7.7; refused/ungrounded yields canListen=false & zero invented text)
 * - listen_pressed -> 'speaking' ONLY when grounded && !refused && canHelperSpeakVoice(voiceId), emitting pausePresenterNarration=true (AV-G7.9)
 * - audio_ended / stop_pressed -> 'idle' (mouth closed, presenter narration stays paused per AV-G7.9)
 */
export function reduceHelperPlayerState(
  state: HelperPlayerState,
  event: HelperPlayerEvent,
): HelperPlayerState {
  if (!event || typeof event !== 'object') {
    return state
  }

  switch (event.type) {
    case 'off':
    case 'configure': {
      if (!isGateOpen(event)) {
        return makeAbsentState()
      }
      if (state.status === 'absent') {
        return makeFreshIdleState()
      }
      return state
    }

    case 'question_submitted': {
      if (state.status === 'absent') {
        return makeAbsentState()
      }
      return {
        status: 'thinking',
        mouthMoving: false,
        audioPlaying: false,
        grounded: false,
        refused: false,
        canListen: false,
        answerText: '',
        activeVoiceId: null,
        pausePresenterNarration: state.pausePresenterNarration,
      }
    }

    case 'answer_received': {
      if (state.status === 'absent') {
        return makeAbsentState()
      }
      const trimmed = typeof event.answerText === 'string' ? event.answerText.trim() : ''
      const isRefused = event.refused === true || event.grounded !== true || trimmed.length === 0
      if (isRefused) {
        return {
          status: 'idle',
          mouthMoving: false,
          audioPlaying: false,
          grounded: false,
          refused: true,
          canListen: false,
          answerText: '',
          activeVoiceId: null,
          pausePresenterNarration: state.pausePresenterNarration,
        }
      }
      const voiceAllowed =
        event.voiceId === undefined ? true : canHelperSpeakVoice(event.voiceId)
      return {
        status: 'idle',
        mouthMoving: false,
        audioPlaying: false,
        grounded: true,
        refused: false,
        canListen: voiceAllowed,
        answerText: trimmed,
        activeVoiceId: null,
        pausePresenterNarration: state.pausePresenterNarration,
      }
    }

    case 'listen_pressed': {
      if (state.status === 'absent') {
        return makeAbsentState()
      }
      if (state.status !== 'idle') {
        return state
      }
      if (
        !canHelperSpeakVoice(event.voiceId) ||
        !state.grounded ||
        state.refused ||
        state.answerText.length === 0
      ) {
        const voiceAllowed = canHelperSpeakVoice(event.voiceId)
        return {
          ...state,
          status: 'idle',
          mouthMoving: false,
          audioPlaying: false,
          canListen: voiceAllowed && state.grounded && !state.refused && state.answerText.length > 0,
          activeVoiceId: null,
        }
      }
      return {
        status: 'speaking',
        mouthMoving: true,
        audioPlaying: true,
        grounded: true,
        refused: false,
        canListen: true,
        answerText: state.answerText,
        activeVoiceId: event.voiceId,
        pausePresenterNarration: true,
      }
    }

    case 'audio_ended':
    case 'stop_pressed': {
      if (state.status === 'absent') {
        return makeAbsentState()
      }
      return {
        status: 'idle',
        mouthMoving: false,
        audioPlaying: false,
        grounded: state.grounded,
        refused: state.refused,
        canListen: state.canListen,
        answerText: state.answerText,
        activeVoiceId: null,
        pausePresenterNarration: state.pausePresenterNarration,
      }
    }

    default:
      return state
  }
}

// ---------------------------------------------------------------------------
// AV-G7.9: Single-companion motion arbitration (never 2 companions moving)
// ---------------------------------------------------------------------------

export interface CompanionArbitrationInput {
  presenterPlaying: boolean
  helperSpeaking: boolean
}

export interface CompanionArbitrationResult {
  readonly presenterMotion: boolean
  readonly helperMotion: boolean
  readonly shouldPausePresenter: boolean
}

/**
 * Guarantees presenterMotion && helperMotion is NEVER simultaneously true (0 dual motion).
 * When the helper speaks, presenter motion is suppressed and shouldPausePresenter is emitted
 * whenever the presenter was playing.
 */
export function coordinateActiveCompanion(
  input: CompanionArbitrationInput | null | undefined,
): CompanionArbitrationResult {
  const presenterPlaying = Boolean(input && input.presenterPlaying === true)
  const helperSpeaking = Boolean(input && input.helperSpeaking === true)

  if (helperSpeaking) {
    return {
      presenterMotion: false,
      helperMotion: true,
      shouldPausePresenter: presenterPlaying,
    }
  }

  return {
    presenterMotion: presenterPlaying,
    helperMotion: false,
    shouldPausePresenter: false,
  }
}
