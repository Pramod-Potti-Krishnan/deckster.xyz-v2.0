"use client"

import React, { useEffect, useRef, useState } from 'react'
import { Check, Play, Square, X } from 'lucide-react'
import { companionName, initialsFor, portraitUrl } from '@/lib/studio-voice-call-ui'
import { myCompanionName } from '@/lib/studio-my-companions'
import { voiceSampleUrl } from '@/lib/studio-profile-companions'
import { STUDIO_VOICE_SUCCESSION_ENABLED, liveCallVoiceEntries, successorSampleUrl } from '@/lib/studio-voice-succession' // VOICE-SUCCESSION (NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED, default off): a retired voice is shown, and heard, as its successor
import {
  VOICE_CALL_MENU_VOICES,
  VOICE_CALL_ROOMS,
  type VoiceCallRoom,
} from '@/lib/studio-voice-call-cc'
const CHAT_V2_FIX_K_CALL_TITLE = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'Call background' : 'Change companion' // CHAT-V2-FIX-K (PK-2012-P slice K; NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, default off): in the Studio chat's call only the background can change (PK, 21 Dec), so the menu's title says so; off, as before

export interface CompanionCallMenuProps {
  backgroundOnly?: boolean
  open: boolean
  pack: string
  choices: readonly string[]
  names?: Readonly<Record<string, string>>
  voiceId: string
  room: VoiceCallRoom
  darkTheme: boolean
  onSelectCompanion: (packId: string) => void
  onSelectVoice: (voiceId: string) => void
  onSelectRoom: (room: VoiceCallRoom) => void
  onClose: () => void
}

function RoomThumb({ room, dark }: { room: VoiceCallRoom; dark: boolean }) {
  if (room === 'studio') {
    return (
      <svg viewBox="0 0 120 68" className="studio-voice-cc-room-svg" aria-hidden="true">
        <rect width="120" height="68" fill={dark ? '#2b2427' : '#f1e7db'} />
        {/* Window on right */}
        <rect x="82" y="4" width="34" height="44" rx="2" fill={dark ? '#172338' : '#d6ecf7'} stroke={dark ? '#475569' : '#ffffff'} strokeWidth="2.5" />
        <line x1="99" y1="4" x2="99" y2="48" stroke={dark ? '#475569' : '#ffffff'} strokeWidth="2" />
        <line x1="82" y1="26" x2="116" y2="26" stroke={dark ? '#475569' : '#ffffff'} strokeWidth="2" />
        <circle cx="107" cy="44" r="10" fill={dark ? '#243a4d' : '#a9cfa3'} />
        <circle cx="93" cy="47" r="7" fill={dark ? '#1e3345' : '#96c292'} />
        {/* Bookshelf on left */}
        <rect x="6" y="22" width="28" height="2.5" rx="1" fill={dark ? '#695448' : '#cfb08f'} />
        <rect x="8" y="13" width="4" height="9" rx="0.8" fill={dark ? '#8d5b4c' : '#c67a5c'} />
        <rect x="13" y="15" width="3.5" height="7" rx="0.8" fill={dark ? '#4c7a82' : '#5e969e'} />
        <rect x="18" y="14" width="4" height="8" rx="0.8" fill={dark ? '#7a6c56' : '#c7a46b'} />
        <rect x="6" y="38" width="28" height="2.5" rx="1" fill={dark ? '#695448' : '#cfb08f'} />
        <path d="M12 38 C10 30 16 28 15 38 M15 38 C17 31 22 32 18 38" stroke={dark ? '#4c7e62' : '#5fa173'} strokeWidth="2" fill="none" strokeLinecap="round" />
        {/* Warm desk */}
        <rect x="0" y="50" width="120" height="18" fill={dark ? '#4a382c' : '#b78c66'} />
        <rect x="0" y="50" width="120" height="2" fill={dark ? '#5c4738' : '#cca37c'} />
      </svg>
    )
  }
  if (room === 'library') {
    const spines = dark
      ? ['#5a3d34', '#39555e', '#6b573c', '#4b3f5e', '#6d4838', '#3c5e4e', '#785e40', '#48526e', '#684038', '#3f5a60', '#63513a', '#523e4a']
      : ['#c9876b', '#769fa8', '#d2b27c', '#9888b3', '#cc946e', '#7ea88f', '#d7ba84', '#8697b8', '#c6826b', '#7ba4aa', '#c9ab78', '#a88496']
    return (
      <svg viewBox="0 0 120 68" className="studio-voice-cc-room-svg" aria-hidden="true">
        <rect width="120" height="68" fill={dark ? '#33261d' : '#e6d3b8'} />
        {[6, 22, 38].map((y, row) => (
          <g key={y}>
            <rect x="0" y={y + 13} width="120" height="3" fill={dark ? '#4d3a2c' : '#c8ab86'} />
            {spines.map((color, i) => {
              const h = 10 + ((i + row) % 3)
              return (
                <rect
                  key={i}
                  x={4 + i * 9.4}
                  y={y + 13 - h}
                  width="7.2"
                  height={h}
                  rx="1"
                  fill={color}
                />
              )
            })}
          </g>
        ))}
        <rect x="0" y="52" width="120" height="16" fill={dark ? '#4c3423' : '#966c45'} />
      </svg>
    )
  }
  if (room === 'city') {
    const buildings = [
      { x: 4, w: 14, h: 36 },
      { x: 20, w: 18, h: 46 },
      { x: 40, w: 14, h: 30 },
      { x: 56, w: 20, h: 48 },
      { x: 78, w: 15, h: 38 },
      { x: 95, w: 20, h: 42 },
    ]
    return (
      <svg viewBox="0 0 120 68" className="studio-voice-cc-room-svg" aria-hidden="true">
        <rect width="120" height="68" fill={dark ? '#111a2e' : '#d8e6ef'} />
        {buildings.map((b, idx) => (
          <g key={idx}>
            <rect
              x={b.x}
              y={52 - b.h}
              width={b.w}
              height={b.h}
              fill={dark ? (idx % 2 === 0 ? '#1e2c49' : '#26385c') : (idx % 2 === 0 ? '#a7c0d1' : '#93b0c4')}
            />
            {[0, 1, 2, 3].map(r => (
              <g key={r}>
                <rect
                  x={b.x + 3}
                  y={52 - b.h + 5 + r * 8}
                  width="3"
                  height="4"
                  rx="0.5"
                  fill={dark ? ((idx + r) % 2 === 0 ? '#f6d379' : '#4a628d') : '#e5f0f7'}
                />
                <rect
                  x={b.x + b.w - 6}
                  y={52 - b.h + 5 + r * 8}
                  width="3"
                  height="4"
                  rx="0.5"
                  fill={dark ? ((idx + r) % 3 === 0 ? '#f6d379' : '#3a5078') : '#e5f0f7'}
                />
              </g>
            ))}
          </g>
        ))}
        <rect x="0" y="52" width="120" height="16" fill={dark ? '#252b3b' : '#c9c4bc'} />
      </svg>
    )
  }
  // Plain
  return (
    <svg viewBox="0 0 120 68" className="studio-voice-cc-room-svg" aria-hidden="true">
      <rect width="120" height="68" fill={dark ? '#1e2538' : '#efebe4'} />
      <rect x="0" y="52" width="120" height="16" fill={dark ? '#313746' : '#c4bab0'} />
    </svg>
  )
}

export function CompanionCallMenu({
  backgroundOnly = false,
  open,
  pack,
  choices,
  names,
  voiceId,
  room,
  darkTheme,
  onSelectCompanion,
  onSelectVoice,
  onSelectRoom,
  onClose,
}: CompanionCallMenuProps) {
  const [failedPortraits, setFailedPortraits] = useState<Readonly<Record<string, boolean>>>({})
  const [playingVoice, setPlayingVoice] = useState<string | null>(null)
  const previewAudioRef = useRef<HTMLAudioElement | null>(null)

  const stopPreview = () => {
    const audio = previewAudioRef.current
    if (audio) {
      try {
        audio.pause()
        audio.currentTime = 0
      } catch {
        /* ignore audio teardown error */
      }
      previewAudioRef.current = null
    }
    setPlayingVoice(null)
  }

  // Stop any playing voice preview when closing or unmounting
  useEffect(() => {
    if (!open) stopPreview()
    return () => stopPreview()
  }, [open])

  // Escape closes menu cleanly without disturbing the live call
  useEffect(() => {
    if (!open || typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        stopPreview()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const labelFor = (choice: string): string => {
    const custom = myCompanionName(names, choice) ?? (names && Object.prototype.hasOwnProperty.call(names, choice) ? names[choice] : null)
    if (custom) return custom
    return companionName(choice)
  }

  const toggleVoicePreview = (id: string, event: React.MouseEvent) => {
    event.stopPropagation()
    if (playingVoice === id) {
      stopPreview()
      return
    }
    stopPreview()
    if (typeof Audio === 'undefined') return
    try {
      const audio = new Audio((STUDIO_VOICE_SUCCESSION_ENABLED && successorSampleUrl(id)) || voiceSampleUrl(id)) // VOICE-SUCCESSION
      previewAudioRef.current = audio
      setPlayingVoice(id)
      const clear = () => {
        if (previewAudioRef.current === audio) {
          previewAudioRef.current = null
          setPlayingVoice(null)
        }
      }
      audio.onended = clear
      audio.onerror = clear
      const maybePromise = audio.play()
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(clear)
      }
    } catch {
      setPlayingVoice(null)
    }
  }

  return (
    <>
      <button
        type="button"
        className="studio-voice-cc-backdrop"
        data-studio-voice-cc-backdrop="true"
        aria-label="Close change companion menu"
        onClick={() => {
          stopPreview()
          onClose()
        }}
      />
      <div
        className="studio-voice-cc-sheet studio-voice-cc-menu"
        data-studio-voice-cc-menu="true"
        role="dialog"
        aria-label={CHAT_V2_FIX_K_CALL_TITLE /* CHAT-V2-FIX-K */}
      >
        <div className="studio-voice-cc-sheet-head">
          <h2 className="studio-voice-cc-sheet-title">{CHAT_V2_FIX_K_CALL_TITLE /* CHAT-V2-FIX-K */}</h2>
          <button
            type="button"
            className="studio-voice-cc-close"
            onClick={() => {
              stopPreview()
              onClose()
            }}
            aria-label="Close menu"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        {!backgroundOnly && <>
        <div className="studio-voice-cc-companions" role="group" aria-label="Companions">
          {choices.map(choice => {
            const active = choice === pack
            const label = labelFor(choice)
            const portrait = portraitUrl(choice)
            const showFallback = Boolean(failedPortraits[choice])
            return (
              <button
                key={choice}
                type="button"
                className="studio-voice-cc-companion-btn"
                data-studio-voice-cc-companion={choice}
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                onClick={() => onSelectCompanion(choice)}
              >
                <span className="studio-voice-cc-avatar-ring">
                  {!showFallback ? (
                    <img
                      src={portrait}
                      alt=""
                      className="studio-voice-cc-avatar-img"
                      onError={() => setFailedPortraits(prev => ({ ...prev, [choice]: true }))}
                    />
                  ) : (
                    <span className="studio-voice-cc-avatar-fallback" aria-hidden="true">
                      {choice.startsWith('u-') ? 'You' : initialsFor(label)}
                    </span>
                  )}
                </span>
                <span className="studio-voice-cc-companion-label">{label}</span>
              </button>
            )
          })}
        </div>

        <div className="studio-voice-cc-section">
          <p className="studio-voice-cc-section-label">Voice</p>
          <div className="studio-voice-cc-voices" role="group" aria-label="Voice">
            {(STUDIO_VOICE_SUCCESSION_ENABLED ? liveCallVoiceEntries(VOICE_CALL_MENU_VOICES, successor => ({ name: successor.name, trait: successor.trait })) : VOICE_CALL_MENU_VOICES).map(voice => { // VOICE-SUCCESSION
              const active = voiceId === voice.id
              const isPlaying = playingVoice === voice.id
              return (
                <div
                  key={voice.id}
                  role="button"
                  tabIndex={0}
                  className="studio-voice-cc-voice-card"
                  data-studio-voice-cc-voice={voice.id}
                  data-active={active ? 'true' : 'false'}
                  aria-pressed={active}
                  onClick={() => {
                    stopPreview()
                    onSelectVoice(voice.id)
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      stopPreview()
                      onSelectVoice(voice.id)
                    }
                  }}
                >
                  <button
                    type="button"
                    className="studio-voice-cc-voice-play"
                    data-studio-voice-cc-preview={voice.id}
                    aria-label={isPlaying ? `Stop ${voice.name} voice sample` : `Play ${voice.name} voice sample`}
                    aria-pressed={isPlaying}
                    onClick={event => toggleVoicePreview(voice.id, event)}
                  >
                    {isPlaying ? (
                      <Square aria-hidden="true" className="h-2.5 w-2.5 fill-current" />
                    ) : (
                      <Play aria-hidden="true" className="h-3 w-3 fill-current" />
                    )}
                  </button>
                  <span className="studio-voice-cc-voice-meta">
                    <span className="studio-voice-cc-voice-name">{voice.name}</span>
                    <span className="studio-voice-cc-voice-trait">{voice.trait}</span>
                  </span>
                  {active ? (
                    <Check aria-hidden="true" className="studio-voice-cc-voice-check h-3.5 w-3.5" />
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>

        </>}
        <div className="studio-voice-cc-section">
          <p className="studio-voice-cc-section-label">Background</p>
          <div className="studio-voice-cc-rooms" role="group" aria-label="Background">
            {VOICE_CALL_ROOMS.map(entry => {
              const active = room === entry.id
              return (
                <button
                  key={entry.id}
                  type="button"
                  className="studio-voice-cc-room-btn"
                  data-studio-voice-cc-room={entry.id}
                  data-active={active ? 'true' : 'false'}
                  aria-pressed={active}
                  onClick={() => onSelectRoom(entry.id)}
                >
                  <span className="studio-voice-cc-room-frame">
                    <RoomThumb room={entry.id} dark={darkTheme} />
                  </span>
                  <span className="studio-voice-cc-room-label">{entry.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="studio-voice-cc-footer">
          <span className="studio-voice-cc-footer-note">Changes show straight away. The call carries on.</span>
          <a
            href="/settings/profile#companions"
            target="_blank"
            rel="noopener noreferrer"
            className="studio-voice-cc-footer-link"
            data-studio-voice-cc-all-settings="true"
          >
            All settings ↗
          </a>
        </div>
      </div>
    </>
  )
}
