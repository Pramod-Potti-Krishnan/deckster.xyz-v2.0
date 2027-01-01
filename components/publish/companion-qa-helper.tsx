"use client"

// OWNER-G (CA2-231 / COMP-4 / AV-G7):
// Companion as Published-Deck Q&A Helper ("Answer as my companion").
// Built dark behind NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED (default OFF).
// Uses ONLY @/ imports + react + lucide-react so published-viewer proofs load cleanly.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Send, Square, Volume2, VolumeX, X } from 'lucide-react'
import {
  HELPER_DISCLOSURE_COPY,
  HELPER_REFUSAL_COPY,
  STUDIO_COMP4_HELPER_QA_ENABLED,
  canHelperSpeakVoice,
  coordinateActiveCompanion,
  createGatedHelperState,
  parsePublishedAskResponse,
  publishedDeckAskEndpoint,
  readDeckHelperOptIn,
  reduceHelperPlayerState,
  safeCompanionDisplayName,
  statusLabelForHelper,
  type HelperCitation,
  type HelperPlayerState,
} from '@/lib/studio-comp4-helper-qa'
import '@/components/publish/companion-qa-helper.css'

function newAskRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export interface CompanionQaHelperProps {
  /** Published deck slug — always calls existing POST /api/publish/[slug]/ask */
  slug: string
  /** Whether the published deck accepts grounded Q&A */
  groundedQaEnabled: boolean
  /** Whether the Q&A surface is open */
  open: boolean
  /** Close handler */
  onClose?: () => void
  /** Jump the slide stage to a 1-based cited slide number */
  onCiteSlide: (slideNumber: number) => void
  /** Whether the deck presenter narration is currently playing (for AV-G7.9 arbitration) */
  presenterPlaying?: boolean
  /** Called whenever helper starts speaking while presenter narration is active */
  onPausePresenter?: () => void
  /** Companion display name (sanitized; never leaks private pack IDs) */
  companionName?: string
  /** Active companion voice ID (only 'andrew' | 'ava' | 'alloy' get a Listen button) */
  voiceId?: string
  /** Optional per-deck opt-in override (otherwise reads shared AV-G8 store; defaults false) */
  deckOptInOverride?: boolean
  /** Optional flag override for isolated tests */
  flagEnabledOverride?: boolean
  /** Optional dark theme override */
  darkThemeOverride?: boolean
}

export function CompanionQaHelper({
  slug,
  groundedQaEnabled,
  open,
  onClose,
  onCiteSlide,
  presenterPlaying = false,
  onPausePresenter,
  companionName = 'Felix',
  voiceId = 'andrew',
  deckOptInOverride,
  flagEnabledOverride,
  darkThemeOverride,
}: CompanionQaHelperProps) {
  const flagEnabled =
    typeof flagEnabledOverride === 'boolean'
      ? flagEnabledOverride
      : STUDIO_COMP4_HELPER_QA_ENABLED

  const [deckOptIn, setDeckOptIn] = useState<boolean>(() =>
    typeof deckOptInOverride === 'boolean'
      ? deckOptInOverride
      : readDeckHelperOptIn(undefined, slug),
  )

  useEffect(() => {
    if (typeof deckOptInOverride === 'boolean') {
      setDeckOptIn(deckOptInOverride)
      return
    }
    setDeckOptIn(readDeckHelperOptIn(undefined, slug))
  }, [slug, deckOptInOverride])

  const [playerState, setPlayerState] = useState<HelperPlayerState>(() =>
    createGatedHelperState({
      flagEnabled,
      deckOptInEnabled: deckOptIn,
      groundedQaEnabled,
    }),
  )

  useEffect(() => {
    setPlayerState((prev) =>
      reduceHelperPlayerState(prev, {
        type: 'configure',
        enabled: flagEnabled,
        deckAnswerOptIn: deckOptIn,
        groundedQaEnabled,
      }),
    )
  }, [flagEnabled, deckOptIn, groundedQaEnabled])

  const [question, setQuestion] = useState('')
  const [citations, setCitations] = useState<HelperCitation[]>([])
  const [provenanceLine, setProvenanceLine] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const pendingRequestRef = useRef<{ text: string; requestId: string } | null>(null)
  const submittingRef = useRef(false)

  const displayName = useMemo(() => safeCompanionDisplayName(companionName), [companionName])
  const initialLetter = displayName.charAt(0).toUpperCase() || 'F'
  const liveVoiceAllowed = useMemo(() => canHelperSpeakVoice(voiceId), [voiceId])

  const arbitration = useMemo(
    () =>
      coordinateActiveCompanion({
        presenterPlaying,
        helperSpeaking: playerState.status === 'speaking',
      }),
    [presenterPlaying, playerState.status],
  )

  useEffect(() => {
    if (arbitration.shouldPausePresenter) {
      onPausePresenter?.()
    }
  }, [arbitration.shouldPausePresenter, onPausePresenter])

  const handleSubmit = useCallback(async () => {
    const trimmed = question.trim()
    if (
      trimmed.length < 3 ||
      playerState.status === 'absent' ||
      playerState.status === 'thinking' ||
      submittingRef.current
    ) {
      return
    }
    const requestId =
      pendingRequestRef.current && pendingRequestRef.current.text === trimmed
        ? pendingRequestRef.current.requestId
        : newAskRequestId()
    pendingRequestRef.current = { text: trimmed, requestId }

    submittingRef.current = true
    setErrorMessage(null)
    setCitations([])
    setProvenanceLine(null)
    setPlayerState((prev) => reduceHelperPlayerState(prev, { type: 'question_submitted' }))
    if (presenterPlaying) {
      onPausePresenter?.()
    }

    try {
      const response = await fetch(publishedDeckAskEndpoint(slug), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, requestId }),
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        setErrorMessage('That question could not be answered right now.')
        setPlayerState((prev) =>
          reduceHelperPlayerState(prev, {
            type: 'answer_received',
            grounded: false,
            refused: true,
            answerText: '',
            voiceId,
          }),
        )
        return
      }
      pendingRequestRef.current = null
      const parsed = parsePublishedAskResponse(payload)
      setCitations(parsed.citations)
      setProvenanceLine(parsed.provenanceLine)
      setPlayerState((prev) =>
        reduceHelperPlayerState(prev, {
          type: 'answer_received',
          grounded: parsed.grounded,
          refused: parsed.refused,
          answerText: parsed.grounded ? parsed.answerText : '',
          voiceId,
        }),
      )
      setQuestion('')
    } catch {
      setErrorMessage('Check your connection and try again.')
      setPlayerState((prev) =>
        reduceHelperPlayerState(prev, {
          type: 'answer_received',
          grounded: false,
          refused: true,
          answerText: '',
          voiceId,
        }),
      )
    } finally {
      submittingRef.current = false
    }
  }, [question, playerState.status, presenterPlaying, onPausePresenter, slug, voiceId])

  const handleListen = useCallback(() => {
    if (!liveVoiceAllowed) return
    if (presenterPlaying) {
      onPausePresenter?.()
    }
    setMuted(false)
    setPlayerState((prev) =>
      reduceHelperPlayerState(prev, {
        type: 'listen_pressed',
        voiceId,
      }),
    )
  }, [liveVoiceAllowed, presenterPlaying, onPausePresenter, voiceId])

  const handleStopSpeaking = useCallback(() => {
    setPlayerState((prev) => reduceHelperPlayerState(prev, { type: 'stop_pressed' }))
  }, [])

  if (!open || playerState.status === 'absent') {
    return null
  }

  const statusText = statusLabelForHelper(playerState.status)
  const canSubmit = question.trim().length >= 3 && playerState.status !== 'thinking'

  return (
    <aside
      data-studio-comp4-helper="panel"
      data-comp4-status={playerState.status}
      data-comp4-mouth-moving={playerState.mouthMoving ? 'true' : 'false'}
      data-comp4-theme={darkThemeOverride ? 'dark' : 'light'}
      aria-label="Answer as my companion"
    >
      <header className="comp4-header">
        <div className="comp4-identity">
          <span className="comp4-head-chip" aria-hidden="true">
            {initialLetter}
          </span>
          <div className="comp4-title-group">
            <div className="comp4-name-row">
              <span className="comp4-name">{displayName}</span>
              <span className="comp4-status-badge" data-comp4-badge="status">
                {statusText}
              </span>
            </div>
            <span className="comp4-subtitle">Answer as my companion</span>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            className="comp4-close-btn"
            onClick={onClose}
            aria-label="Close companion helper"
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </header>

      <p className="comp4-disclosure" data-comp4-disclosure="true">
        {HELPER_DISCLOSURE_COPY}
      </p>

      <div className="comp4-body">
        {errorMessage && (
          <div className="comp4-refusal-card" role="alert">
            {errorMessage}
          </div>
        )}

        {playerState.refused && !errorMessage && (
          <div className="comp4-refusal-card" data-comp4-refusal="true" role="status">
            {HELPER_REFUSAL_COPY}
          </div>
        )}

        {playerState.grounded && playerState.answerText && (
          <article className="comp4-answer-card" data-comp4-answer="true">
            <p className="comp4-answer-text">{playerState.answerText}</p>

            {citations.length > 0 && (
              <div className="comp4-citations" aria-label="Slide citations">
                {citations.map((citation, idx) =>
                  citation.slideNumber ? (
                    <button
                      key={`${citation.label}-${idx}`}
                      type="button"
                      className="comp4-citation-chip"
                      data-comp4-citation-slide={citation.slideNumber}
                      onClick={() => onCiteSlide(citation.slideNumber!)}
                    >
                      {citation.label}
                    </button>
                  ) : (
                    <span key={`${citation.label}-${idx}`} className="comp4-citation-chip">
                      {citation.label}
                    </span>
                  ),
                )}
              </div>
            )}

            {citations.length === 0 && provenanceLine && (
              <p className="comp4-subtitle">{provenanceLine}</p>
            )}

            {playerState.canListen && liveVoiceAllowed && (
              <div className="comp4-audio-controls">
                {playerState.status !== 'speaking' ? (
                  <button
                    type="button"
                    className="comp4-primary-btn"
                    data-comp4-action="listen"
                    onClick={handleListen}
                  >
                    <Volume2 size={14} aria-hidden />
                    <span>Listen</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="comp4-secondary-btn"
                      data-comp4-action="mute"
                      onClick={() => setMuted((prev) => !prev)}
                      aria-pressed={muted}
                    >
                      {muted ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />}
                      <span>{muted ? 'Unmute' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      className="comp4-secondary-btn"
                      data-comp4-action="stop"
                      onClick={handleStopSpeaking}
                    >
                      <Square size={12} aria-hidden />
                      <span>Stop speaking</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </article>
        )}
      </div>

      <form
        className="comp4-compose"
        onSubmit={(event) => {
          event.preventDefault()
          void handleSubmit()
        }}
      >
        <input
          type="text"
          className="comp4-input"
          value={question}
          onChange={(event) => {
            const next = event.target.value
            if (pendingRequestRef.current && pendingRequestRef.current.text !== next.trim()) {
              pendingRequestRef.current = null
            }
            setQuestion(next)
          }}
          placeholder={`Ask ${displayName}`}
          aria-label={`Ask ${displayName}`}
          maxLength={500}
        />
        <button
          type="submit"
          className="comp4-primary-btn"
          data-comp4-action="ask"
          disabled={!canSubmit}
        >
          <Send size={14} aria-hidden />
          <span>Ask</span>
        </button>
      </form>
    </aside>
  )
}
