"use client"

// CHAT CLEAN (NEXT_PUBLIC_STUDIO_CHAT_CLEAN, default off): what the Director chat draws under the flag, in PK's v3 design
// (streams/frontend1/chat-design/v3, composer per v3.1). Presentation only: every decision is lib/studio-chat-clean.ts (pure); the
// page owns the state and the sends (stop / resume through sendBuildControl, new directions through the flow hook). Nothing here
// is mounted with the flag off: MessageList, ChatInput and the Builder page reach these through props that travel in one spread each.
//   StudioChatCleanJob      the thread's tail: the notes (stopped / resumed / applied, the user's directions) and the inline job card,
//                           or Director's one muted status line when no build narration is active
//   StudioChatCleanBar      the slim bar above the composer while a build is held: "Stopped at slide 5 · slides 1–4 kept" + Continue
//   StudioChatCleanSendSide the model picker (FRONTEND-2's slider variant: its own gauge button and slider popover) and the square Stop button beside Send;
//                           the research toggle chips of the v3 study stay behind CHAT_CLEAN_CHOICES.research ('menu' in v3.1: the
//                           composer's own research options button, moved next to Send by the stylesheet, holds the three switches)
//   useStudioChatCleanNotes the notes, kept per session by the page, and Director's acknowledgement of the last directions (applied_to),
//                           read from the page's build_phase handler (wrapped here, so no flow flag is needed)
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Brush, Check, Clock, Compass, Globe, ListOrdered, Pause, Play, Search, Square } from 'lucide-react'
import { ModelPicker } from '@/components/model-choice/model-picker'
import { LevelPicker, type LevelPickerProps } from '@/components/builder/thinking-levels/level-picker' // THINKING-LEVELS (NEXT_PUBLIC_STUDIO_THINKING_LEVELS, default off)
import {
  CHAT_CLEAN_CHOICES,
  CHAT_CLEAN_WORDS,
  chatCleanAckReduce,
  chatCleanAckState,
  chatCleanDirectionsNote,
  chatCleanCommandNote, // CHAT-PARITY-VIEWER
  chatCleanElapsed,
  chatCleanJobModel,
  chatCleanNotesReduce,
  chatCleanStatusLine,
  type ChatCleanAck,
  type ChatCleanAckKey,
  type ChatCleanComposerState,
  type ChatCleanJobIcon,
  type ChatCleanNarrationSnapshot,
  type ChatCleanNote,
  type ChatCleanThreadProps,
} from '@/lib/studio-chat-clean'
import { chatCleanDirectionsFrom, chatCleanDirectionsLabel, chatCleanStampDirectionsFrom } from '@/lib/studio-chat-clean' // CHAT-V2-MID-C: PK-2012-L slice C (NEXT_PUBLIC_STUDIO_CHAT_V2, default off)
import { STUDIO_STRAWMAN_CHAT_ENABLED } from '@/lib/studio-strawman-chat' // STRAWMAN-CHAT
import { RESEARCH_COPY, STUDIO_RESEARCH_SWITCH_ENABLED, researchSwitchNext, researchSwitchOn } from '@/lib/studio-research-switch' // RESEARCH-SWITCH (NEXT_PUBLIC_STUDIO_RESEARCH_SWITCH, default off)
/** PK-2012-L slice C: the switch (NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, exact "true", build-time); off, nothing below that reads it draws or does anything. */ // CHAT-V2-MID-C
export const CHAT_CLEAN_V2_NOTES = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' // CHAT-V2-MID-C

// ---------------------------------------------------------------------------------------------------------------------
// The notes, kept by the page (one hook call, inert with the flag off)
// ---------------------------------------------------------------------------------------------------------------------

type BuildPhaseHandler = (payload: unknown, ownerSessionId?: string) => void
type BuildPhaseHandlers = { onBuildPhase?: BuildPhaseHandler }

export interface UseStudioChatCleanNotesInput {
  enabled: boolean
  sessionKey: string | null | undefined
  narration: ChatCleanNarrationSnapshot
  /** The page's narration handlers ref (the socket hook calls its onBuildPhase): the acknowledgement of the directions is read through it. */
  handlers?: { current: BuildPhaseHandlers | Record<string, never> } | null
}

export interface StudioChatCleanNotesApi {
  notes: readonly ChatCleanNote[]
  /** The user's new directions went to Director as instructions (never a chat message): keep them in the thread. */
  addDirections: (text: string) => void
  /** Chat parity, viewer commands: one short note of what a "/" command did, kept in the thread like the others. */ // CHAT-PARITY-VIEWER
  addNote: (text: string) => void // CHAT-PARITY-VIEWER
  /** Director's acknowledgement of the last directions, while it shows (applied / nothing left to build), else null key. */
  ack: { key: ChatCleanAckKey | null; line: string }
}

const NO_NOTES: readonly ChatCleanNote[] = Object.freeze([])
const NO_ACK = Object.freeze({ key: null, line: '' }) as { key: ChatCleanAckKey | null; line: string }
const WRAPPED = Symbol.for('deckster.studio-chat-clean.onBuildPhase')

export function useStudioChatCleanNotes(input: UseStudioChatCleanNotesInput): StudioChatCleanNotesApi {
  const [notes, setNotes] = useState<readonly ChatCleanNote[]>(NO_NOTES)
  const [ackState, setAckState] = useState<ChatCleanAck | null>(null)
  const [ackTick, setAckTick] = useState(0)
  const previousRef = useRef<ChatCleanNarrationSnapshot | null>(null)
  const latestRef = useRef(input)
  latestRef.current = input
  const { enabled, sessionKey } = input
  const { active, buildId, phase, control, slidesDone, slideCount } = input.narration
  const ackNow = enabled ? chatCleanAckState(ackState, Date.now()) : null
  const amendKey = ackNow?.key ?? null, amendLine = ackNow?.line ?? ''

  useEffect(() => {
    if (!enabled) return
    previousRef.current = null
    setNotes(NO_NOTES)
    setAckState(null)
  }, [enabled, sessionKey])

  // Director's build_phase frames reach the page's handlers ref from the socket hook; the page's own effect fills that ref whenever its inputs
  // change, so this runs after every commit (no deps, declared after the page's effect) and wraps the handler again when the page replaced it.
  useEffect(() => {
    const ref = latestRef.current.handlers
    if (!latestRef.current.enabled || !ref) return
    const current = ref.current as BuildPhaseHandlers
    const previous = current.onBuildPhase as (BuildPhaseHandler & { [WRAPPED]?: true }) | undefined
    if (previous?.[WRAPPED]) return
    const wrapped: BuildPhaseHandler & { [WRAPPED]?: true } = (payload, ownerSessionId) => {
      previous?.(payload, ownerSessionId)
      if (!latestRef.current.enabled) return
      setAckState(before => chatCleanAckReduce(before, payload as Parameters<typeof chatCleanAckReduce>[1], Date.now()))
    }
    wrapped[WRAPPED] = true
    ref.current = { ...current, onBuildPhase: wrapped }
  })

  // "Applied to slides 5–8." is a moment, not a state: it leaves the hint when its hold runs out.
  useEffect(() => {
    if (!enabled || !ackState) return
    const left = (ackState.appliedTo.length ? 8000 : 20000) - (Date.now() - ackState.at)
    const timer = setTimeout(() => setAckTick(tick => tick + 1), Math.max(0, left))
    return () => clearTimeout(timer)
  }, [enabled, ackState, ackTick])

  useEffect(() => {
    if (!enabled) return
    const next: ChatCleanNarrationSnapshot = { active, buildId, phase, control, slidesDone, slideCount }
    const previous = previousRef.current
    previousRef.current = next
    setNotes(current => chatCleanNotesReduce(current, previous, next, Date.now(), { key: amendKey, line: amendLine }))
  }, [enabled, active, buildId, phase, control, slidesDone, slideCount, amendKey, amendLine])

  const addDirections = useCallback((text: string) => {
    if (!latestRef.current.enabled) return
    const id = latestRef.current.narration.buildId
    setNotes(current => chatCleanDirectionsNote(current, text, id, Date.now()))
    if (CHAT_CLEAN_V2_NOTES) { const held = latestRef.current.narration, from = chatCleanDirectionsFrom(held.slidesDone, held.slideCount); setNotes(current => chatCleanStampDirectionsFrom(current, from)) } // CHAT-V2-MID-C: the slide they apply from, for their label
  }, [])
  const addNote = useCallback((text: string) => { // CHAT-PARITY-VIEWER
    if (!latestRef.current.enabled) return // CHAT-PARITY-VIEWER
    setNotes(current => chatCleanCommandNote(current, text, Date.now())) // CHAT-PARITY-VIEWER
  }, []) // CHAT-PARITY-VIEWER

  return { notes: enabled ? notes : NO_NOTES, addDirections, addNote, ack: enabled && ackNow ? ackNow : NO_ACK } // CHAT-PARITY-VIEWER
}

// ---------------------------------------------------------------------------------------------------------------------
// The thread's tail: notes + the job card (or Director's status line)
// ---------------------------------------------------------------------------------------------------------------------

function useNow(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!ticking) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [ticking])
  return now
}

function JobIcon({ icon }: { icon: ChatCleanJobIcon }) {
  const props = { size: 13, 'aria-hidden': true as const }
  switch (icon) {
    case 'stop': return <Square {...props} fill="currentColor" />
    case 'pause': return <Pause {...props} fill="currentColor" />
    case 'clock': return <Clock {...props} />
    case 'check': return <Check {...props} />
    case 'alert': return <AlertCircle {...props} />
    case 'compass': return <Compass {...props} />
    case 'list': return <ListOrdered {...props} />
    default: return <Brush {...props} />
  }
}

function NoteGlyph({ kind }: { kind: ChatCleanNote['kind'] }) {
  if (kind === 'stopped') return <Square size={11} fill="currentColor" aria-hidden="true" />
  if (kind === 'paused') return <Pause size={11} fill="currentColor" aria-hidden="true" />
  if (kind === 'not_applied') return <AlertCircle size={11} aria-hidden="true" />
  return <Play size={11} aria-hidden="true" />
}

export interface StudioChatCleanJobProps extends ChatCleanThreadProps {
  currentStatus?: { status?: string; text?: string } | null
}

/** The notes and the job card at the end of the thread. While the build is held the newest stop note stays out: the slim bar above the composer carries it. */
export function StudioChatCleanJob({ narration, notes, composer, currentStatus }: StudioChatCleanJobProps) {
  const latest = narration.deckEvents.length ? narration.deckEvents[narration.deckEvents.length - 1] : null
  const model = chatCleanJobModel({
    phase: narration.phase, control: narration.control, phaseLabel: narration.phaseLabel, slidesDone: narration.slidesDone, slideCount: narration.slideCount,
    latestEventText: latest?.text ?? null, latestEventStatus: latest?.status ?? null,
  })
  const now = useNow(narration.active && !model.clockFrozen)
  const elapsed = narration.active ? chatCleanElapsed(narration.startedAt, now) : null
  const held = composer.mode === 'held' || composer.mode === 'resuming'
  const shown = held && notes.length && (notes[notes.length - 1].kind === 'stopped' || notes[notes.length - 1].kind === 'paused') ? notes.slice(0, -1) : notes
  const status = chatCleanStatusLine(narration.active, currentStatus)
  if (CHAT_CLEAN_V2_NOTES && shown.length > 0) return <><ChatV2CleanNotes notes={shown} /><StudioChatCleanJob narration={narration} notes={NO_NOTES} composer={composer} currentStatus={currentStatus} /></> // CHAT-V2-MID-C: the notes in the approved design, then the rest as it is
  return (
    <>
      {shown.length > 0 && (
        <div data-studio-chat-clean-notes="true">
          {shown.map(note => note.kind === 'directions'
            ? <div key={note.id} data-studio-chat-clean-directions="true"><p>{note.text}</p></div>
            : <p key={note.id} data-studio-chat-clean-note={note.kind}><NoteGlyph kind={note.kind} />{note.text}</p>)}
        </div>
      )}
      {narration.active ? (
        STUDIO_STRAWMAN_CHAT_ENABLED ? null : ( // STRAWMAN-CHAT: no Plan / Outline / Build / Check / Package card in the chat (F-09); the page draws the one quiet status line
        <section data-studio-chat-clean-job={model.halted ? 'held' : narration.phase} aria-label={model.title} role="status" aria-live="polite">
          <div data-studio-chat-clean-job-part="head">
            <h3><JobIcon icon={model.icon} />{model.title}</h3>
            <span data-studio-chat-clean-job-part="meta">{[model.tally, elapsed].filter(Boolean).join(' · ')}</span>
          </div>
          <div data-studio-chat-clean-job-part="steps" aria-hidden="true">
            {model.segments.map(segment => (
              <span key={segment.label} data-studio-chat-clean-step={segment.state} style={{ '--scc-fill': `${Math.round(segment.fill * 100)}%` } as React.CSSProperties}>{segment.label}</span>
            ))}
          </div>
          <p data-studio-chat-clean-job-part="line">{model.line}</p>
        </section>
        ) // STRAWMAN-CHAT
      ) : status ? (
        <p data-studio-chat-clean-status="true" role="status" aria-live="polite"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />{status}</p>
      ) : null}
    </>
  )
}
/** PK-2012-L slice C (U9): the notes of a held build in the approved design. A note line (its first part in bold); your directions as your own bubble under "Directions from slide N", with the time; directions that were not applied in amber, with no button (PK, 21 Dec). */ // CHAT-V2-MID-C
export function ChatV2CleanNotes({ notes }: { notes: readonly ChatCleanNote[] }) { // CHAT-V2-MID-C
  return <div data-cv2m-notes="">{notes.map(note => <ChatV2CleanNote key={note.id} note={note} />)}</div> // CHAT-V2-MID-C
} // CHAT-V2-MID-C
function ChatV2CleanNote({ note }: { note: ChatCleanNote }) { // CHAT-V2-MID-C
  if (note.kind === 'directions') { const label = chatCleanDirectionsLabel(note); return <div data-cv2m-directions="">{label ? <p data-cv2m-label="">{label}</p> : null}<p data-cv2m-bubble="">{note.text}</p>{Number.isFinite(note.at) ? <time dateTime={new Date(note.at).toISOString()}>{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(note.at))}</time> : null}</div> } // CHAT-V2-MID-C
  const cut = note.kind === 'not_applied' ? -1 : note.text.indexOf(' · ') // CHAT-V2-MID-C
  return <p data-cv2m-note={note.kind} role={note.kind === 'not_applied' ? 'note' : undefined}><ChatV2NoteIcon kind={note.kind} />{cut > 0 ? <span><b>{note.text.slice(0, cut)}</b>{note.text.slice(cut)}</span> : <span>{note.text}</span>}</p> // CHAT-V2-MID-C
} // CHAT-V2-MID-C
function ChatV2NoteIcon({ kind }: { kind: ChatCleanNote['kind'] }) { // CHAT-V2-MID-C
  const props = { size: 13, strokeWidth: 1.8, 'aria-hidden': true as const } // CHAT-V2-MID-C
  if (kind === 'stopped') return <Square {...props} /> // CHAT-V2-MID-C
  if (kind === 'paused') return <Pause {...props} /> // CHAT-V2-MID-C
  if (kind === 'not_applied') return <AlertCircle {...props} size={15} /> // CHAT-V2-MID-C
  if (kind === 'applied') return <Check {...props} /> // CHAT-V2-MID-C
  return <Play {...props} /> // CHAT-V2-MID-C
} // CHAT-V2-MID-C

// ---------------------------------------------------------------------------------------------------------------------
// The slim bar above the composer while the build is held
// ---------------------------------------------------------------------------------------------------------------------

export function StudioChatCleanBar({ composer, onContinue }: { composer: ChatCleanComposerState; onContinue: () => void }) {
  if (!composer.barText) return null
  return (
    <div data-studio-chat-clean-bar={composer.mode} role="status" aria-live="polite">
      <Square size={11} fill="currentColor" aria-hidden="true" />
      <span><b>{composer.barText}</b>{composer.barDetail ? <> · {composer.barDetail}</> : null}</span>
      {composer.showContinue && (
        <button type="button" onClick={onContinue} disabled={!composer.continueEnabled} data-studio-chat-clean-continue="true">
          <Play size={11} aria-hidden="true" />{CHAT_CLEAN_WORDS.continueLabel}
        </button>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------------
// The composer's send side: the research chips (v3 study only), the model button, Stop
// ---------------------------------------------------------------------------------------------------------------------

export interface ChatCleanResearchProps {
  deep: boolean
  onDeep: (enabled: boolean) => void
  web: boolean
  onWeb: (enabled: boolean) => void
  /** Research settings are spent at strawman generation; after that they are frozen for the deck. */
  locked: boolean
}

export interface StudioChatCleanSendSideProps {
  composer: ChatCleanComposerState
  onStop: () => void
  research: ChatCleanResearchProps
  picker: { sessionId: string | null; disabled: boolean }
  levels?: LevelPickerProps // THINKING-LEVELS: the level picker's props, passed only with the flag on; it takes the model gauge's place
}

/** The model picker (FRONTEND-2's slider variant, as it ships: a gauge button opening the slider) and Stop while a build runs. With CHAT_CLEAN_CHOICES.research = 'chips' (the v3 study), "Web search" and "Deep research" toggle chips stand before them. */
export function StudioChatCleanSendSide({ composer, onStop, research, picker, levels }: StudioChatCleanSendSideProps) { // THINKING-LEVELS: levels
  const chips = CHAT_CLEAN_CHOICES.research === 'chips'
  return (
    <>
      {chips && (
        <button type="button" aria-pressed={research.web} disabled={research.locked} onClick={() => research.onWeb(!research.web)} data-studio-chat-clean-toggle="web"
          title={research.locked ? CHAT_CLEAN_WORDS.lockedNote : undefined}>
          <Globe size={11} aria-hidden="true" />{CHAT_CLEAN_WORDS.webSearchItem}
        </button>
      )}
      {chips && (
        <button type="button" aria-pressed={research.deep} disabled={research.locked} onClick={() => research.onDeep(!research.deep)} data-studio-chat-clean-toggle="deep"
          title={research.locked ? CHAT_CLEAN_WORDS.lockedNote : CHAT_CLEAN_WORDS.deepResearchNote}>
          <Search size={11} aria-hidden="true" />{CHAT_CLEAN_WORDS.deepResearchItem}
        </button>
      )}
      {STUDIO_RESEARCH_SWITCH_ENABLED && !chips ? <button type="button" aria-pressed={researchSwitchOn(research)} disabled={research.locked} onClick={() => { const next = researchSwitchNext(research); if (next !== null) research.onWeb(next) }} data-studio-chat-clean-toggle="research" title={research.locked ? RESEARCH_COPY.lockedNote : RESEARCH_COPY.note}><Search size={11} aria-hidden="true" />{RESEARCH_COPY.label}</button> : null}{/* RESEARCH-SWITCH (NEXT_PUBLIC_STUDIO_RESEARCH_SWITCH, M4): Research on / off beside the model / level button; it is the composer's web-search state (deep research implies it), nothing new on the wire; off, null */}
      {levels ? <LevelPicker {...levels} className="studio-chat-clean-model" /> : <ModelPicker variant="slider" sessionId={picker.sessionId} disabled={picker.disabled} className="studio-chat-clean-model" />}{/* THINKING-LEVELS: with the flag on the gauge IS the level picker (Auto / Fast / Balanced / Best / Max); off, the model picker as before */}
      {composer.showStop && (
        <button type="button" onClick={onStop} disabled={!composer.stopEnabled} aria-label={CHAT_CLEAN_WORDS.stopLabel} title={CHAT_CLEAN_WORDS.stopLabel} data-studio-chat-clean-stop="true">
          <Square size={12} fill="currentColor" aria-hidden="true" />
        </button>
      )}
    </>
  )
}
