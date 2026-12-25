"use client"

/**
 * Choose the voice this deck is narrated in.
 *
 * Sits beside the Script tab because that is where narration is written — you
 * write the words in Script, you choose who reads them here. It is not in the
 * publish dialog: that modal already carries visibility, passcode, downloads,
 * Q&A settings and source permissions, and a listening task does not belong
 * behind three clicks in a crowded sheet.
 *
 * The design constraint that shapes everything below: **cost and wait are shown
 * before the choice, not after it.** The voices differ by 120× in price and 26×
 * in latency, and the model behind a voice is deliberately invisible — so if
 * those two numbers were not on the card, a publisher could pick a voice and
 * silently multiply their narration bill, or make every spoken answer arrive
 * nine seconds late.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, FileText, Loader2, Pause, Play, Volume2, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { STUDIO_VOICE_SUCCESSION_ENABLED, type RetiredVoiceReport } from '@/lib/studio-voice-succession' // VOICE-SUCCESSION (NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED, default off)
import { NarrationVoiceRetiredNote } from '@/components/narration-voice-retired-note' // VOICE-SUCCESSION

// NEXT_PUBLIC_STUDIO_JOB_DEADLINES (P3-4, default off): a narration request that hangs is aborted at its deadline (script / render 315 s,
// the voice 30 s) and ends in the toast and button state the request already has. Off: the plain fetch, and nothing extra is loaded.
async function narrationFetch(input: string, init: RequestInit | undefined, kind: 'long' | 'voice'): Promise<Response> {
  if (process.env.NEXT_PUBLIC_STUDIO_JOB_DEADLINES !== 'true') return fetch(input, init)
  const jobs = await import('@/lib/studio-job-deadlines')
  const ms = kind === 'long' ? jobs.NARRATION_LONG_DEADLINE_MS : jobs.NARRATION_VOICE_DEADLINE_MS
  const deadline = jobs.startJobDeadline(ms)
  try {
    return await fetch(input, { ...init, signal: deadline.signal })
  } catch (error) {
    if (deadline.timedOut()) throw new Error(jobs.jobDeadlineMessage(kind === 'long' ? 'Narration' : 'Loading the voice', ms))
    throw error
  } finally {
    deadline.clear()
  }
}

const STUDIO_NARRATION = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
// NEXT_PUBLIC_STUDIO_LAUNCH_WORDING (default off): launched wording instead of promises and developer-speak; off, this file is exactly as before.
const LAUNCH_WORDING = process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === 'true'

interface VoiceOption {
  id: string
  name: string
  description: string
  costPerMinuteUsd: number
  firstAudioSeconds: number
  liveAnswers: boolean
  sampleUrl: string
}

interface ScriptResult {
  written: number
  total: number
  narrationMinutes: number
  qaReserveMinutes: number
  results: { slide: number; status: string; detail?: string }[]
}

interface RenderResult {
  rendered: number
  reused: number
  total: number
  spentCents: number
  results: { slide: number; variant: string; status: string; detail?: string }[]
}

interface RenderEstimate {
  toRender: number
  alreadyRendered: number
  estimatedCents: number
  estimatedMinutes: number
}

interface Props {
  sessionId: string | null
  /** Published slug — required to draft a script, since the budget and the
   *  ownership check both live on the published deck. Absent = not published
   *  yet, and the control says so rather than failing on click. */
  slug?: string | null
  /** Whether a session length has been set. Without one there is nothing to fit
   *  a script to, and the button would only produce an error. */
  hasBudget?: boolean
  /** Slides in the deck, used only to estimate cost. Absent → no estimate
   *  shown, rather than an estimate built on a guess. */
  slideCount?: number | null
}

/** Rough narration length per slide. Only ever used for an estimate that is
 *  labelled as one — the real figure arrives once scripts exist and carry
 *  Researcher's own `duration_seconds_estimate`. */
const MINUTES_PER_SLIDE = 0.5
const COMPRESSED_RATIO = 0.55
const CLOSING_MINUTES = 0.67

function estimateDeckCost(voice: VoiceOption, slideCount: number): number {
  const runtime = slideCount * MINUTES_PER_SLIDE
  const total = runtime * (1 + COMPRESSED_RATIO) + CLOSING_MINUTES
  return voice.costPerMinuteUsd * total
}

function formatCost(usd: number): string {
  if (usd < 0.01) return '<1¢'
  return `$${usd.toFixed(2)}`
}

export function NarrationVoicePicker({ sessionId, slideCount, slug, hasBudget }: Props) {
  const { toast } = useToast()
  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [effective, setEffective] = useState<string | null>(null)
  const [persistenceReady, setPersistenceReady] = useState(true)
  const [samplesReady, setSamplesReady] = useState(true)
  const [storage, setStorage] = useState<{ ok: boolean; reason?: string }>({ ok: true })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [loadingAudio, setLoadingAudio] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [drafting, setDrafting] = useState(false)
  const [scriptResult, setScriptResult] = useState<ScriptResult | null>(null)
  const [rendering, setRendering] = useState(false)
  const [estimate, setEstimate] = useState<RenderEstimate | null>(null)
  const [renderResult, setRenderResult] = useState<RenderResult | null>(null)
  const [retiredVoice, setRetiredVoice] = useState<RetiredVoiceReport | null>(null) // VOICE-SUCCESSION: the deck's voice when it is retired (the voice answer says so)

  useEffect(() => {
    if (!sessionId) {
      setLoading(false)
      return
    }
    let cancelled = false
    ;(async () => {
      try {
        const response = await narrationFetch(`/api/narration/voice?sessionId=${sessionId}`, undefined, 'voice')
        const data = await response.json()
        if (cancelled || !response.ok) return
        setVoices(data.voices ?? [])
        setSelected(data.selectedVoiceId ?? null)
        setEffective(data.effectiveVoiceId ?? null)
        setPersistenceReady(data.persistenceReady !== false)
        setSamplesReady(data.samplesReady !== false)
        if (data.storage) setStorage(data.storage)
        if (STUDIO_VOICE_SUCCESSION_ENABLED) setRetiredVoice(data.retiredVoice ?? null) // VOICE-SUCCESSION
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [sessionId])

  // One clip at a time — auditioning voices means comparing them, and two
  // playing at once compares nothing.
  const preview = useCallback(
    (voice: VoiceOption) => {
      if (playing === voice.id) {
        audioRef.current?.pause()
        setPlaying(null)
        return
      }
      audioRef.current?.pause()
      const audio = new Audio(voice.sampleUrl)
      audioRef.current = audio
      setLoadingAudio(voice.id)
      audio.addEventListener('playing', () => setLoadingAudio(null))
      audio.addEventListener('ended', () => setPlaying(null))
      audio.addEventListener('error', () => {
        setLoadingAudio(null)
        setPlaying(null)
        toast({ title: `Could not play the ${voice.name} sample`, variant: 'destructive' })
      })
      setPlaying(voice.id)
      void audio.play().catch(() => {
        setLoadingAudio(null)
        setPlaying(null)
      })
    },
    [playing, toast]
  )

  useEffect(() => () => audioRef.current?.pause(), [])

  const choose = useCallback(
    async (voice: VoiceOption) => {
      if (!sessionId) return
      setSaving(voice.id)
      const previous = selected
      setSelected(voice.id)
      setEffective(voice.id)
      try {
        const response = await narrationFetch('/api/narration/voice', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId, voiceId: voice.id }),
        }, 'voice')
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.error || 'Could not save that voice')
        setPersistenceReady(data.persistenceReady !== false)
        if (data.persistenceReady === false) {
          toast({
            title: LAUNCH_WORDING ? `${voice.name} selected, but not saved` : `${voice.name} selected, but not saved yet`,
            description: LAUNCH_WORDING ? 'Your voice choice was not saved. Choose it again later.' : STUDIO_NARRATION ? 'Your voice choice is not saved yet. Choose it again when saving is available.' : 'Narration storage is still being set up. Re-pick after it lands.',
          })
        }
      } catch (error) {
        setSelected(previous)
        setEffective(previous)
        toast({
          title: error instanceof Error ? error.message : 'Could not save that voice',
          variant: 'destructive',
        })
      } finally {
        setSaving(null)
      }
    },
    [sessionId, selected, toast]
  )

  const generateScript = async (overwrite: boolean) => {
    if (!slug) return
    setDrafting(true)
    setScriptResult(null)
    try {
      const response = await narrationFetch('/api/narration/script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, overwrite }),
      }, 'long')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not generate the script')
      setScriptResult(data as ScriptResult)
      // The Script tab is a different component with no shared ancestor holding
      // this state; without the nudge it keeps showing the empty box the author
      // left behind before opening this dialog.
      window.dispatchEvent(new CustomEvent('deckster:narration-script-written'))
      const covered = (data.results ?? []).filter(
        (r: { status: string }) => r.status === 'written' || r.status === 'kept'
      ).length
      toast({
        title:
          covered === data.total
            ? `All ${data.total} slides have a script`
            : `${covered} of ${data.total} slides have a script`,
        description: 'Open the Script tab under any slide to read or edit it.',
      })
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Could not generate the script',
        variant: 'destructive',
      })
    } finally {
      setDrafting(false)
    }
  }

  /**
   * Price first, then spend.
   *
   * Changing the voice invalidates every segment at once, so the difference
   * between "3 slides" and "the whole deck" is the difference between a cent and
   * a dollar. The publisher meets that number here rather than on an invoice.
   */
  const runRender = async (confirmed: boolean) => {
    if (!slug) return
    setRendering(true)
    if (!confirmed) setRenderResult(null)
    try {
      const response = await narrationFetch('/api/narration/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, estimate: !confirmed }),
      }, 'long')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Could not render the narration')
      if (confirmed) {
        setEstimate(null)
        setRenderResult(data as RenderResult)
        toast({ title: `Rendered ${data.rendered} segment${data.rendered === 1 ? '' : 's'}` })
      } else {
        setEstimate(data as RenderEstimate)
        if (STUDIO_VOICE_SUCCESSION_ENABLED && data.voiceRetired && data.toRender > 0) { setEstimate(null); toast({ title: String(data.voiceRetired.message ?? '') }) } // VOICE-SUCCESSION: a retired voice records nothing new; the note above offers the switch
      }
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Could not render the narration',
        variant: 'destructive',
      })
    } finally {
      setRendering(false)
    }
  }

  if (!sessionId) {
    return (
      <p className="flex h-full items-center justify-center text-xs text-slate-400">
        Open a deck to choose its narration voice.
      </p>
    )
  }

  if (loading) {
    return (
      <p className="flex h-full items-center justify-center text-xs text-slate-400" role={STUDIO_NARRATION ? 'status' : undefined} aria-busy={STUDIO_NARRATION ? true : undefined}>
        <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> Loading voices…
      </p>
    )
  }

  const slides = typeof slideCount === 'number' && slideCount > 0 ? slideCount : null
  const retiredNext = STUDIO_VOICE_SUCCESSION_ENABLED && retiredVoice && selected === retiredVoice.id ? voices.find((v) => v.id === retiredVoice.successor.id) ?? null : null // VOICE-SUCCESSION: the successor, while the deck is still on its retired voice

  return (
    <div className="flex h-full flex-col" data-studio-v4-shell={STUDIO_NARRATION} data-studio-narration={STUDIO_NARRATION}>
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 pb-1.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {selected
            ? `Narrated by ${voices.find((v) => v.id === effective)?.name ?? (STUDIO_VOICE_SUCCESSION_ENABLED && retiredVoice?.id === effective ? retiredVoice.name : effective)}` // VOICE-SUCCESSION: a retired voice is no longer in the list, its name comes from the voice answer
            : 'No voice chosen — the default will be used'}
        </span>
        {slides && <span>Estimated for {slides} slides</span>}
      </div>
      {retiredVoice && retiredNext ? <NarrationVoiceRetiredNote retiredName={retiredVoice.name} successorName={retiredNext.name} cost={slides ? `est. ${formatCost(estimateDeckCost(retiredNext, slides))}` : `$${retiredNext.costPerMinuteUsd.toFixed(4)} per minute of audio`} saving={saving !== null} onSwitch={() => void choose(retiredNext)} /> : null /* VOICE-SUCCESSION */}

      {!samplesReady && (
        <p data-narration-warning="samples" className="studio-narration-warning mb-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
          <AlertTriangle className="mt-px h-3 w-3 flex-shrink-0" />
          <span>
            {STUDIO_NARRATION || LAUNCH_WORDING ? 'Voice samples are unavailable right now. You can compare descriptions and the estimated prices and start-up times below.' : <>Samples can&apos;t play on this deployment — <code>OPENROUTER_API_KEY</code> isn&apos;t set. Costs and speeds below are still accurate.</>}
          </span>
        </p>
      )}

      {!storage.ok && (
        <p data-narration-warning="storage" className="studio-narration-warning mb-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
          <AlertTriangle className="mt-px h-3 w-3 flex-shrink-0" />
          <span>
            {LAUNCH_WORDING ? "Recording is unavailable right now. Audio can't be saved, so nothing will be generated or charged." : STUDIO_NARRATION ? "Recording is unavailable right now. Audio can't be saved, so nothing will be generated or charged. Try recording again when it is available." : <>Recording is unavailable — {storage.reason ?? 'the media store is unreachable'}. Audio can&apos;t be stored, so nothing will be generated or charged.</>}
          </span>
        </p>
      )}

      {!persistenceReady && (
        <p data-narration-warning="persistence" className="studio-narration-warning mb-1.5 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-400">
          <AlertTriangle className="mt-px h-3 w-3 flex-shrink-0" />
          <span>
            {LAUNCH_WORDING ? "Your voice choice isn't saved. You can compare the voices; choose it again later." : STUDIO_NARRATION ? "Your voice choice isn't saved yet. You can compare the voices; choose it again when saving is available." : <>You can listen and pick, but the choice won&apos;t stick until narration storage is set up.</>}
          </span>
        </p>
      )}

      <div className={`flex-1 space-y-1.5 overflow-y-auto pr-1${STUDIO_NARRATION ? ' studio-narration-voices' : ''}`}>
        {voices.map((voice) => {
          const isSelected = selected === voice.id
          const cost = slides ? estimateDeckCost(voice, slides) : null
          return (
            <div
              key={voice.id}
              data-studio-voice-card={STUDIO_NARRATION}
              data-selected={STUDIO_NARRATION ? String(isSelected) : undefined}
              className={`flex items-center gap-2.5 rounded-md border px-2.5 py-2 transition-colors ${
                isSelected
                  ? 'border-indigo-400 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-950/30'
                  : 'border-gray-200 dark:border-slate-700'
              }`}
            >
              <button
                type="button"
                data-studio-voice-preview={STUDIO_NARRATION ? 'true' : undefined}
                onClick={() => preview(voice)}
                disabled={!samplesReady}
                aria-label={STUDIO_NARRATION && playing === voice.id ? `Pause the ${voice.name} sample` : `Play the ${voice.name} sample`}
                title={STUDIO_NARRATION && !samplesReady ? 'Voice samples are unavailable right now' : undefined}
                className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-gray-200 text-slate-500 transition-colors hover:text-slate-900 dark:border-slate-600 dark:hover:text-slate-100"
              >
                {loadingAudio === voice.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : playing === voice.id ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>

              <div className={`min-w-0 flex-1${STUDIO_NARRATION ? ' studio-narration-info' : ''}`}>
                <div className={`flex items-center gap-1.5${STUDIO_NARRATION ? ' studio-narration-name-line' : ''}`}>
                  <span className={`text-sm font-medium text-slate-800 dark:text-slate-100${STUDIO_NARRATION ? ' studio-narration-name' : ''}`}>
                    {voice.name}
                  </span>
                  {voice.liveAnswers ? (
                    <span
                      data-studio-voice-capability={STUDIO_NARRATION ? 'true' : undefined}
                      className="inline-flex items-center gap-0.5 rounded-sm bg-emerald-100 px-1 py-px text-[10px] text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"
                      title={STUDIO_NARRATION ? `Recorded start-up time: ${voice.firstAudioSeconds.toFixed(1)}s. This voice supports spoken answers.` : `Starts speaking in ${voice.firstAudioSeconds.toFixed(1)}s — fast enough to answer questions out loud`}
                    >
                      <Zap className="h-2.5 w-2.5" /> live answers
                    </span>
                  ) : (
                    <span
                      data-studio-voice-capability={STUDIO_NARRATION ? 'true' : undefined}
                      className="rounded-sm bg-slate-100 px-1 py-px text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      title={STUDIO_NARRATION ? `Recorded start-up time: ${voice.firstAudioSeconds.toFixed(1)}s. Viewer questions are answered in writing with this voice.` : `Takes ${voice.firstAudioSeconds.toFixed(1)}s to start speaking — too slow to answer questions out loud, so answers stay written`}
                    >
                      narration only
                    </span>
                  )}
                </div>
                <p className={`${STUDIO_NARRATION ? 'studio-narration-description' : 'truncate'} text-[11px] text-slate-500 dark:text-slate-400`} title={voice.description}>
                  {voice.description}
                </p>
              </div>

              {/* The two numbers that must be visible BEFORE the choice. */}
              <div className={`flex flex-shrink-0 flex-col items-end tabular-nums${STUDIO_NARRATION ? ' studio-narration-cost' : ''}`}>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {cost !== null ? formatCost(cost) : `$${voice.costPerMinuteUsd.toFixed(4)}`}
                </span>
                <span className="text-[10px] text-slate-400">
                  {cost !== null ? STUDIO_NARRATION ? 'est. deck' : 'this deck' : 'per min'} · {voice.firstAudioSeconds.toFixed(1)}s
                  {STUDIO_NARRATION ? ' est. wait' : ' wait'}
                </span>
              </div>

              <button
                type="button"
                data-studio-voice-choice={STUDIO_NARRATION ? 'true' : undefined}
                onClick={() => choose(voice)}
                disabled={saving !== null || isSelected}
                aria-label={STUDIO_NARRATION ? isSelected ? `${voice.name} selected` : `Use ${voice.name}` : undefined}
                className={`flex-shrink-0 rounded-md px-2 py-1 text-xs transition-colors ${
                  isSelected
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'border border-gray-200 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {saving === voice.id ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : isSelected ? (
                  <span className="flex items-center gap-1">
                    <Check className="h-3 w-3" /> Using
                  </span>
                ) : (
                  'Use'
                )}
              </button>
            </div>
          )
        })}
      </div>

      {/* The script section sits BELOW the voices, in reading order: you pick who
          speaks, then you give them something to say. */}
      <div className="mt-2 flex-shrink-0 space-y-1.5 border-t border-gray-200 pt-2.5 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
              <FileText className="h-3.5 w-3.5 text-slate-400" />
              What the deck says
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {!slug
                ? 'Publish the deck first — the script is written to fit its session length.'
                : !hasBudget
                  ? 'Set how long the session is under Sharing, and the script will be written to fit it.'
                  : 'Drafted from each slide, sized to the time it has. Edit any of it in the Script tab.'}
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => void generateScript(false)}
            disabled={drafting || !slug || !hasBudget}
            className="flex-shrink-0"
          >
            {drafting ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : null}
            {drafting ? 'Writing…' : 'Write the script'}
          </Button>
        </div>

        {scriptResult && (
          <div className="rounded-md border border-gray-200 px-2.5 py-2 text-[11px] dark:border-slate-700">
            {/* Lead with COVERAGE, not with the write count. "Wrote 5 of 6"
                beside "Slide 3: kept" reads as one slide missing when in fact
                every slide has a script — the kept one just already had yours. */}
            {(() => {
              const covered = scriptResult.results.filter(
                (r) => r.status === 'written' || r.status === 'kept'
              ).length
              const missing = scriptResult.results.filter(
                (r) => r.status !== 'written' && r.status !== 'kept'
              )
              return (
                <p className="text-slate-700 dark:text-slate-200">
                  {covered === scriptResult.total ? (
                    <>
                      <b>All {scriptResult.total} slides</b> have a script
                      {scriptResult.written < covered &&
                        ` — wrote ${scriptResult.written}, kept ${covered - scriptResult.written} you had already written`}
                      .
                    </>
                  ) : (
                    <>
                      <b>
                        {covered} of {scriptResult.total}
                      </b>{' '}
                      slides have a script — {missing.length} still{' '}
                      {missing.length === 1 ? 'needs' : 'need'} one.
                    </>
                  )}{' '}
                  <span className="text-slate-500 dark:text-slate-400">
                    {scriptResult.narrationMinutes} min of talking, {scriptResult.qaReserveMinutes}{' '}
                    min for questions. Read them in the Script tab under each slide.
                  </span>
                </p>
              )
            })()}
            {/* Slides that were kept or failed are named individually. A summary
                count would hide the fact that a slide was skipped because its
                draft invented a figure — which is the thing worth knowing. */}
            {scriptResult.results.some(
              (r) => r.status !== 'written' && r.status !== 'kept'
            ) && (
              <ul className="mt-1 space-y-0.5 text-amber-700 dark:text-amber-400">
                {scriptResult.results
                  .filter((r) => r.status !== 'written' && r.status !== 'kept')
                  .slice(0, 6)
                  .map((r) => (
                    <li key={r.slide}>
                      Slide {r.slide}: {r.status}
                      {r.detail ? ` — ${r.detail}` : ''}
                    </li>
                  ))}
              </ul>
            )}
            {scriptResult.results.some((r) => r.status === 'kept') && (
              <button
                type="button"
                onClick={() => void generateScript(true)}
                disabled={drafting}
                className="mt-1 underline hover:text-slate-700 dark:hover:text-slate-200"
              >
                Rewrite the ones I&apos;d already written too
              </button>
            )}
          </div>
        )}
        {/* Rendering comes after the script, in the order the work happens:
            choose a voice, write the words, then pay to have them spoken. */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 dark:border-slate-800">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
              <Volume2 className="h-3.5 w-3.5 text-slate-400" />
              Record the narration
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {estimate
                ? estimate.toRender === 0
                  ? 'Everything is already recorded in this voice — nothing to pay for.'
                  : `${estimate.toRender} segment${estimate.toRender === 1 ? '' : 's'} to record · about ${estimate.estimatedMinutes} min of audio · ${estimate.estimatedCents}¢. Nothing has been charged yet.`
                : 'Turns each slide\u2019s script into audio in the voice above. You see the price before anything is charged, and only what has changed is recorded.'}
            </p>
          </div>
          {estimate && estimate.toRender > 0 ? (
            <div className="flex flex-shrink-0 items-center gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setEstimate(null)} disabled={rendering}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => void runRender(true)} disabled={rendering}>
                {rendering ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : null}
                Record for {estimate.estimatedCents}¢
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void runRender(false)}
              disabled={rendering || !slug || !storage.ok}
              className="flex-shrink-0"
            >
              {rendering ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : null}
              {rendering ? 'Checking…' : 'Record the narration'}
            </Button>
          )}
        </div>

        {renderResult && (
          <div className="rounded-md border border-gray-200 px-2.5 py-2 text-[11px] dark:border-slate-700">
            <p className="text-slate-700 dark:text-slate-200">
              Recorded <b>{renderResult.rendered}</b>
              {renderResult.reused > 0 && `, reused ${renderResult.reused} already done`} ·{' '}
              {renderResult.spentCents}¢
            </p>
            {renderResult.results.some((r) => r.status !== 'rendered') && (
              <ul className="mt-1 space-y-0.5 text-slate-500 dark:text-slate-400">
                {renderResult.results
                  .filter((r) => r.status !== 'rendered')
                  .slice(0, 5)
                  .map((r) => (
                    <li key={`${r.slide}-${r.variant}`}>
                      Slide {r.slide} ({r.variant}): {r.status}
                      {r.detail ? ` — ${r.detail}` : ''}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <p className="flex-shrink-0 pt-1.5 text-[10px] text-slate-400">
        {STUDIO_NARRATION ? 'Prices and start-up times are estimates based on recorded measurements. Your recording estimate appears before you confirm recording. Voices marked “narration only” answer viewer questions in writing.' : <>Cost and wait are measured from real renders. &ldquo;Narration only&rdquo; voices sound great but start too slowly to answer a viewer&apos;s question out loud — those answers stay written.</>}
      </p>
    </div>
  )
}
