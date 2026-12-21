"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, RotateCcw, Square } from 'lucide-react'
import { PILOT_ENTRIES, PILOT_REVISION, pilotAssetRoot, type PilotRecording } from '@/lib/avatar-pilot'
import type { PilotPackContext } from '@/lib/avatar-pilot-pack'
import {
  buildArticulationPlan, CMUDICT_COMPACT_URL, parseCompactCmuDict, type ArticulationPlanV2,
} from '@/lib/avatar-speech-shapes'
import {
  createUtteranceTimingSignal, extractAmplitudeEnvelope, mixChannelsToMono,
  type UtteranceTimingEnvelope, type UtteranceTimingSignal,
} from '@/lib/studio-voice-timing'
import { BEAT_MS, type CompanionScene } from '@/lib/studio-voice-call-ui'
import { CompanionPlayer } from './companion-player'
import styles from './stock-avatar-pilot.module.css'

type PilotTier = 'motion' | 'face'
type SpeechMode = 'current' | 'revised'
type RunState = 'idle' | 'starting' | 'playing' | 'gesture'
type ArtState = 'loading' | 'pack' | 'fallback'

interface PreparedRecording {
  url: string
  envelope: UtteranceTimingEnvelope
  plan: ArticulationPlanV2 | null
}

const MAX_RECORDING_BYTES = 8 * 1024 * 1024
const tiers = [{ id: 'motion', label: 'Motion' }, { id: 'face', label: 'Face' }] as const
const modes = [
  { id: 'current', label: 'Current speech' },
  { id: 'revised', label: 'Revised speech' },
] as const

async function prepareRecording(recording: PilotRecording, signal: AbortSignal): Promise<PreparedRecording> {
  if (recording.url !== '/api/avatar/pilot/audio' || !/^[a-f0-9]{64}$/.test(recording.sha256)) {
    throw new Error('Invalid pilot sample.')
  }
  const response = await fetch(recording.url, {
    signal, credentials: 'same-origin', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer',
  })
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_RECORDING_BYTES) {
    throw new Error('Pilot sample unavailable.')
  }
  const bytes = await response.arrayBuffer()
  if (!bytes.byteLength || bytes.byteLength > MAX_RECORDING_BYTES) throw new Error('Invalid pilot sample size.')
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')
  if (hex !== recording.sha256) throw new Error('Pilot sample did not match the reviewed recording.')
  const type = response.headers.get('content-type')?.split(';', 1)[0]
  if (!type?.startsWith('audio/')) throw new Error('Invalid pilot sample type.')
  const blob = new Blob([bytes], { type })
  signal.throwIfAborted()

  const context = new AudioContext()
  let decoded: AudioBuffer
  try {
    decoded = await context.decodeAudioData(bytes)
  } finally {
    await context.close()
  }
  signal.throwIfAborted()
  const pcm = mixChannelsToMono(Array.from({ length: decoded.numberOfChannels }, (_, channel) => decoded.getChannelData(channel)))
  const envelope = extractAmplitudeEnvelope(pcm, decoded.sampleRate)
  if (!envelope.durationMs || !envelope.frames.some(frame => frame.amplitude > 0)) {
    throw new Error('Pilot sample has no audible speech.')
  }

  let plan: ArticulationPlanV2 | null = null
  try {
    const dictionary = await fetch(CMUDICT_COMPACT_URL, { signal, credentials: 'omit', redirect: 'error' })
    if (dictionary.ok) {
      const candidate = buildArticulationPlan(recording.text, pcm, decoded.sampleRate, parseCompactCmuDict(await dictionary.text()))
      if (candidate.schema === 2 && candidate.status === 'aligned' && candidate.events.some(event => event.kind !== 'rest')) {
        plan = candidate
      }
    }
  } catch {
    // The current amplitude-based preview can still use the verified sample.
  }
  signal.throwIfAborted()
  return { url: URL.createObjectURL(blob), envelope, plan }
}

export function StockAvatarPilot({ recording }: { recording: PilotRecording | null }) {
  const [entry, setEntry] = useState<(typeof PILOT_ENTRIES)[number]>(PILOT_ENTRIES[0])
  const [tier, setTier] = useState<PilotTier>('motion')
  const [mode, setMode] = useState<SpeechMode>('current')
  const [run, setRun] = useState<RunState>('idle')
  const [sample, setSample] = useState<PreparedRecording | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [notice, setNotice] = useState('')
  const [reducedMotion, setReducedMotion] = useState(true)
  const [width, setWidth] = useState(360)
  const [art, setArt] = useState<{ selection: string; state: ArtState } | null>(null)

  const stage = useRef<HTMLDivElement>(null)
  const media = useRef<HTMLAudioElement | null>(null)
  const signal = useRef<UtteranceTimingSignal | null>(null)
  const nextUtterance = useRef(0)
  const gestureTimer = useRef<number | null>(null)
  const preparation = useRef<AbortController | null>(null)
  const objectUrl = useRef<string | null>(null)

  const packContext = useMemo<PilotPackContext>(
    () => ({ entry, revision: PILOT_REVISION, service: false, pilot: true }),
    [entry],
  )
  const selection = entry.id + ':' + tier
  const artState = art?.selection === selection ? art.state : 'loading'
  const scene: CompanionScene = run === 'playing' ? 'speaking' : run === 'gesture' ? 'reporting' : 'idle'
  const revisedUnavailable = mode === 'revised' && sample !== null && !sample.plan

  const releasePlayback = useCallback(() => {
    if (gestureTimer.current !== null) {
      window.clearTimeout(gestureTimer.current)
      gestureTimer.current = null
    }
    signal.current = null
    const audio = media.current
    media.current = null
    if (!audio) return
    audio.onplaying = audio.onwaiting = audio.onpause = audio.onended = audio.onerror = null
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }, [])

  const releaseSample = useCallback(() => {
    preparation.current?.abort()
    preparation.current = null
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current)
    objectUrl.current = null
  }, [])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(preference.matches)
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const container = stage.current
    if (!container) return
    const observer = new ResizeObserver(([measurement]) => {
      if (measurement) setWidth(Math.max(1, Math.floor(measurement.contentRect.width)))
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const container = stage.current
    if (!container) return
    const observeArt = () => {
      const state = container.querySelector('[data-studio-voice-companion]')?.getAttribute('data-studio-voice-companion')
      const next = state === 'pack' || state === 'fallback' ? state : 'loading'
      setArt(previous => previous?.selection === selection && previous.state === next ? previous : { selection, state: next })
    }
    const observer = new MutationObserver(observeArt)
    observer.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-studio-voice-companion'] })
    observeArt()
    return () => observer.disconnect()
  }, [selection])

  useEffect(() => () => {
    releasePlayback()
    releaseSample()
  }, [releasePlayback, releaseSample])

  const stop = () => {
    releasePlayback()
    setRun('idle')
    setNotice('')
  }

  const prepare = async () => {
    if (!recording || preparation.current) return
    const request = new AbortController()
    preparation.current = request
    setPreparing(true)
    setNotice('')
    try {
      const prepared = await prepareRecording(recording, request.signal)
      if (request.signal.aborted) {
        URL.revokeObjectURL(prepared.url)
        return
      }
      objectUrl.current = prepared.url
      setSample(prepared)
    } catch {
      if (!request.signal.aborted) setNotice('The speech sample could not be prepared.')
    } finally {
      if (preparation.current === request) preparation.current = null
      if (!request.signal.aborted) setPreparing(false)
    }
  }

  const play = () => {
    if (!sample || revisedUnavailable || artState !== 'pack') return
    stop()
    const audio = new Audio(sample.url)
    media.current = audio
    let playing = false
    const active = () => media.current === audio && playing && !audio.paused && !audio.ended && !audio.seeking &&
      !audio.muted && audio.volume > 0 && audio.readyState >= 2 && !document.hidden
    const timing = createUtteranceTimingSignal({
      utteranceId: `pilot-${++nextUtterance.current}`,
      ...sample.envelope,
      getAudioTimeMs: () => audio.currentTime * 1000,
      isActive: active,
    })
    timing.mediaTimeSec = () => audio.currentTime
    timing.speechMode = mode === 'revised' ? 'aligned' : 'level'
    if (mode === 'revised' && sample.plan) timing.articulationPlan = sample.plan
    signal.current = timing

    const finish = (reason: string) => {
      if (media.current !== audio) return
      releasePlayback()
      setRun('idle')
      setNotice(reason)
    }
    audio.onplaying = () => {
      playing = true
      setRun('playing')
    }
    audio.onwaiting = () => {
      playing = false
      setRun('starting')
    }
    audio.onended = () => finish('Preview finished.')
    audio.onpause = () => { if (!audio.ended) finish('Preview paused.') }
    audio.onerror = () => finish('The speech sample could not play.')
    setRun('starting')
    void audio.play().catch(() => finish('The speech sample could not play.'))
  }

  const previewGesture = () => {
    stop()
    setRun('gesture')
    gestureTimer.current = window.setTimeout(() => {
      gestureTimer.current = null
      setRun('idle')
    }, BEAT_MS.reporting)
  }

  const reset = () => {
    stop()
    releaseSample()
    setSample(null)
    setPreparing(false)
    setEntry(PILOT_ENTRIES[0])
    setTier('motion')
    setMode('current')
  }

  const getTimingSignal = useCallback(() => signal.current, [])
  const getLevel = useCallback(() => {
    const current = signal.current
    return current?.active ? current.getAmplitudeAt(current.getAudioTimeMs()) : 0
  }, [])
  const playing = run === 'starting' || run === 'playing'
  const status = notice || (artState === 'fallback'
    ? `${entry.displayName}’s ${tier === 'face' ? 'Face' : 'Motion'} preview could not load.`
    : revisedUnavailable ? 'Revised speech timing is unavailable for this sample.' : '')

  return (
    <main className={styles.pilot} data-stock-avatar-pilot data-pilot-preview={mode} data-pilot-tier={tier} data-pilot-scene={scene}>
      <header className={styles.header}>
        <h1>Presenter preview</h1>
        <p>Try Bob, Tao, and Maya in Motion or Face.</p>
      </header>
      <div className={styles.workspace}>
        <section className={styles.viewer} aria-label="Presenter preview">
          <div className={styles.stage} ref={stage} aria-busy={artState === 'loading'}>
            <div className={styles.stageLabel}>
              <strong>{entry.displayName}</strong>
              <span>{tier === 'face' ? 'Face' : 'Motion'}</span>
            </div>
            <CompanionPlayer
              key={selection}
              pack={entry.id}
              packContext={packContext}
              pilotSpeechMode={mode}
              scene={scene}
              dance={false}
              framing={tier === 'face' ? 'disc' : 'chest'}
              size={Math.min(tier === 'face' ? 324 : 450, width * (tier === 'face' ? 0.72 : 0.94))}
              maxWidth={width - Math.min(32, width / 5)}
              reducedMotion={reducedMotion}
              getTimingSignal={getTimingSignal}
              getLevel={getLevel}
            />
            {artState === 'loading' && <span className={styles.stageStatus}>Loading preview…</span>}
          </div>
          <div className={styles.transport}>
            {recording ? (
              <button
                type="button" className={styles.action} onClick={sample ? play : () => void prepare()}
                disabled={preparing || revisedUnavailable || playing || artState !== 'pack'}
              >
                <Play size={15} aria-hidden="true" />
                {preparing ? 'Preparing…' : sample ? 'Play sample' : 'Prepare sample'}
              </button>
            ) : (
              <button type="button" className={styles.action} onClick={previewGesture} disabled={artState !== 'pack' || run === 'gesture'}>
                <Play size={15} aria-hidden="true" />
                Preview gesture
              </button>
            )}
            <button type="button" className={styles.utility} onClick={stop} disabled={run === 'idle'}>
              <Square size={14} aria-hidden="true" /> Stop
            </button>
            <button type="button" className={styles.utility} onClick={reset}>
              <RotateCcw size={14} aria-hidden="true" /> Reset
            </button>
          </div>
          <p className={styles.status} role="status">{status}</p>
        </section>
        <div className={styles.controls}>
          <fieldset className={styles.group}>
            <legend>Presenter</legend>
            <div className={styles.cast}>
              {PILOT_ENTRIES.map(presenter => (
                <button
                  key={presenter.id}
                  type="button"
                  className={styles.presenter}
                  aria-pressed={entry.id === presenter.id}
                  onClick={() => { stop(); setEntry(presenter) }}
                >
                  <img
                    src={pilotAssetRoot(presenter.id) + '/' + presenter.portrait}
                    alt="" width={48} height={48} draggable={false}
                  />
                  {presenter.displayName}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className={styles.group}>
            <legend>Preview format</legend>
            <div className={styles.options}>
              {tiers.map(option => (
                <button
                  key={option.id} type="button" aria-pressed={tier === option.id}
                  onClick={() => { stop(); setTier(option.id) }}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className={styles.group} disabled={!recording}>
            <legend>Speech preview</legend>
            <div className={styles.options}>
              {modes.map(option => (
                <button
                  key={option.id} type="button" aria-pressed={mode === option.id}
                  onClick={() => { stop(); setMode(option.id) }}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <p className={styles.detail}>
              {recording ? 'Both modes use the same recording.' : 'Speech comparison is unavailable until a sample is cleared for UAT.'}
            </p>
          </fieldset>
        </div>
      </div>
    </main>
  )
}
