"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import {
  getPresentation,
  narrationPayloadByteLength,
  NARRATION_KEEPALIVE_MAX_BYTES,
  SlideNarrationFields,
  updateSlideNarration,
} from '@/lib/layout-service-client'
import { DeckQaInbox } from '@/components/deck-qa-inbox'
import { SlideScriptPreview } from '@/components/slide-script-preview'
import { CHAT_ELEMENT_EDIT_ENABLED, NOTES_UPDATED_EVENT } from '@/lib/chat-element-edit-wire' // CHAT-ELEMENT-EDIT (NEXT_PUBLIC_STUDIO_CHAT_ELEMENT_EDIT, default off): Director wrote a slide's notes from chat
import './studio-slide-notes.css'

// localStorage keys for panel UI state (shared across sessions)
const COLLAPSED_STORAGE_KEY = 'deckster.notesPanel.collapsed'
const TAB_STORAGE_KEY = 'deckster.notesPanel.tab'

// Debounced autosave interval for textarea edits
const SAVE_DEBOUNCE_MS = 800
// How long the "Saved" affordance stays visible after a successful save
const SAVED_INDICATOR_MS = 2000
// Single-worker drain: how many save passes before we stop looping and lean on
// the scheduled fallback retry; the backoff between passes that left a conflict
// or error; and the fallback-retry delay that recovers a persistent backlog even
// after the user stops typing.
const MAX_DRAIN_PASSES = 4
const DRAIN_BACKOFF_MS = 600
const DRAIN_RETRY_MS = 3000

type NotesTab = 'script' | 'notes' | 'references' | 'qa'
type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'syncing' | 'conflict'

export interface SlideNotesDeckVersionStep {
  deckId: string
  before: string
  after: string
}

export interface SlideNotesOrderState {
  revision: number
  presentationId: string | null
  frameScope: string
  status: 'idle' | 'reordering' | 'verifying' | 'unconfirmed'
  verifiedOrder: string[] | null
  selectedSlideId: string | null
}

const NOTES_TABS: NotesTab[] = ['script', 'notes', 'references', 'qa']

// Per-slide editable content. References are edited as one-per-line text
// and converted to/from the Layout Service's string array on the wire.
interface SlideNarrationDraft {
  script: string
  notes: string
  references: string
}

type DirtyField = keyof SlideNarrationDraft

const ALL_DIRTY_FIELDS: DirtyField[] = ['script', 'notes', 'references']

interface FieldConflictInfo {
  serverValue: string | string[]
  inspectedUpdatedAt: string
}

interface NarrationSaveJob {
  slideId: string
  fields: SlideNarrationFields
  revisions: Partial<Record<DirtyField, number>>
  expectedOverride?: string
}

// Per-presentation save state. Everything a drain worker touches lives here and
// is keyed by presentationId (see saversRef), so a drain bound to deck A only
// ever reads/writes A's sub-state and only ever PATCHes A — cross-deck
// contamination is structurally impossible even while a deck swap is mid-flight.
interface SaverState {
  // Dirty fields awaiting a save, keyed by stable slide_id (globally unique).
  pending: Map<string, Set<DirtyField>>
  // Conflicted fields awaiting user resolution, keyed by stable slide_id -> field -> conflict info.
  conflicted: Map<string, Map<DirtyField, FieldConflictInfo>>
  // Initial server values per stable slide_id for THIS deck (updated from authoritative
  // reads for unedited fields and after each confirmed save).
  baselines: Map<string, SlideNarrationBaseline>
  // Last unacknowledged submitted field value (network / unacked error), keyed by `${slideId}:${field}`.
  unackedSent: Map<string, string | string[]>
  // Explicit expected_updated_at override for "Keep mine" resolution, keyed by `${slideId}:${field}`.
  expectedOverrides: Map<string, string>
  // At most one active drain per presentation (guards this deck's updated_at token
  // against concurrent debounce/retry fires racing each other).
  isSaving: boolean
  // This deck's updated_at from its last authoritative read/save — the optimistic
  // concurrency token threaded into every narration PATCH for THIS deck.
  updatedAt: string | null
  // Fallback retry timer recovering THIS deck's stuck backlog after the user stops.
  retryTimer: ReturnType<typeof setTimeout> | null
  // Per-outage hard-error toast de-dup for THIS deck (reset on a successful save).
  errorToastShown: boolean
  // Per-conflict toast de-dup for THIS deck (reset on a successful save).
  conflictToastShown: boolean
}

function createSaverState(): SaverState {
  return {
    pending: new Map(),
    conflicted: new Map(),
    baselines: new Map(),
    unackedSent: new Map(),
    expectedOverrides: new Map(),
    isSaving: false,
    updatedAt: null,
    retryTimer: null,
    errorToastShown: false,
    conflictToastShown: false,
  }
}

interface SlideNarrationBaseline {
  script?: string
  notes?: string
  references?: string[]
}

function extractServerBaseline(slide: any): Required<SlideNarrationBaseline> {
  const references = Array.isArray(slide?.references)
    ? slide.references.filter((item: unknown): item is string => typeof item === 'string' && Boolean(item))
    : typeof slide?.references === 'string'
      ? textToReferences(slide.references)
      : []
  return {
    script: typeof slide?.script === 'string' ? slide.script : '',
    notes:
      (typeof slide?.speaker_notes === 'string' && slide.speaker_notes) ||
      (typeof slide?.content?.speaker_notes === 'string' && slide.content.speaker_notes) ||
      '',
    references,
  }
}

function arraysEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function fieldValueFromWire(fields: SlideNarrationFields, field: DirtyField): string | string[] | undefined {
  if (field === 'script') return fields.script
  if (field === 'notes') return fields.speaker_notes
  return fields.references
}

function setFieldOnWire(fields: SlideNarrationFields, field: DirtyField, value: string | string[]) {
  if (field === 'script') fields.script = value as string
  else if (field === 'notes') fields.speaker_notes = value as string
  else fields.references = [...(value as string[])]
}

function deleteFieldFromWire(fields: SlideNarrationFields, field: DirtyField) {
  if (field === 'script') delete fields.script
  else if (field === 'notes') delete fields.speaker_notes
  else delete fields.references
}

function fieldValueFromDraft(draft: SlideNarrationDraft, field: DirtyField): string | string[] {
  if (field === 'script') return draft.script
  if (field === 'notes') return draft.notes
  return textToReferences(draft.references)
}

function cloneFieldValue(value: string | string[]): string | string[] {
  return Array.isArray(value) ? [...value] : value
}

function fieldValuesEqual(field: DirtyField, a: string | string[], b: string | string[]): boolean {
  if (field === 'references') {
    return Array.isArray(a) && Array.isArray(b) && arraysEqual(a, b)
  }
  return a === b
}

function isServerFieldEmpty(field: DirtyField, value: string | string[]): boolean {
  if (field === 'references') return Array.isArray(value) && value.length === 0
  return value === ''
}

function conflictOtherPreview(field: DirtyField, value: string | string[]): string {
  if (field === 'references') {
    return Array.isArray(value) ? value.join(', ') : String(value ?? '')
  }
  return typeof value === 'string' ? value : ''
}

type FieldInspectionOutcome =
  | { kind: 'already-saved'; serverValue: string | string[] }
  | { kind: 'safe-retry'; recoveredUnacked?: string | string[] }
  | { kind: 'conflict'; serverValue: string | string[] }

function inspectFieldAgainstServer(
  saver: SaverState,
  slideId: string,
  field: DirtyField,
  submittedValue: string | string[],
  serverSlide: any,
): FieldInspectionOutcome {
  const server = extractServerBaseline(serverSlide)
  const serverValue = server[field]
  if (fieldValuesEqual(field, serverValue, submittedValue)) {
    return { kind: 'already-saved', serverValue: cloneFieldValue(serverValue) }
  }
  const unacked = saver.unackedSent.get(`${slideId}:${field}`)
  if (unacked !== undefined && fieldValuesEqual(field, serverValue, unacked)) {
    return { kind: 'safe-retry', recoveredUnacked: cloneFieldValue(serverValue) }
  }
  const initial = saver.baselines.get(slideId)?.[field]
  if (initial !== undefined) {
    if (fieldValuesEqual(field, serverValue, initial)) {
      return { kind: 'safe-retry' }
    }
    return { kind: 'conflict', serverValue: cloneFieldValue(serverValue) }
  }
  if (isServerFieldEmpty(field, serverValue)) {
    return { kind: 'safe-retry' }
  }
  return { kind: 'conflict', serverValue: cloneFieldValue(serverValue) }
}

function commitSavedBaseline(
  baselines: Map<string, SlideNarrationBaseline>,
  slideId: string,
  fields: SlideNarrationFields,
) {
  const entry: SlideNarrationBaseline = { ...(baselines.get(slideId) ?? {}) }
  if (fields.script !== undefined) entry.script = fields.script
  if (fields.speaker_notes !== undefined) entry.notes = fields.speaker_notes
  if (fields.references !== undefined) entry.references = [...fields.references]
  baselines.set(slideId, entry)
}

function hasAnyConflictedFields(saver: SaverState | undefined): boolean {
  if (!saver) return false
  for (const map of saver.conflicted.values()) {
    if (map.size > 0) return true
  }
  return false
}

interface SlideNotesPanelProps {
  /** The presentation currently shown in the viewer (writes go here) */
  presentationId: string | null
  /**
   * The chat session, used to resolve this deck's PUBLISHED record for the Q&A
   * inbox. Absent (or unpublished) simply means the Q&A tab has nothing to show
   * — it never blocks the narration tabs, which are the panel's main job.
   */
  sessionId?: string | null
  /** 0-based index of the slide currently on screen */
  currentSlideIndex: number
  /** SlideUpdate payload from the WebSocket — speaker_notes fallback source */
  slideStructure?: any
  /** Hide visually while remaining mounted (e.g. fullscreen Present mode). */
  hidden?: boolean
  /** Changes when the viewer explicitly reloads the same deck (e.g. Reload deck). */
  deckReloadKey?: string | null
  /** Live verified slide order and revision from PresentationViewer after a reorder. */
  slideOrderState?: SlideNotesOrderState | null
  /** Requests PresentationViewer to re-verify live frame order and re-fetch deck. */
  onRequestOrderRefresh?: () => void
  /** Reports whether this deck currently has unresolved placeholder edits (blocks reorder). */
  onUnresolvedDraftsChange?: (hasUnresolved: boolean) => void
  /** Reports authoritative Layout slide IDs after a clean GET. */
  onAuthoritativeOrder?: (presentationId: string, slideIds: string[]) => void
  /** Reports when a post-reorder order revision is confirmed against a matching fresh GET. */
  onOrderConfirmed?: (presentationId: string, frameScope: string, revision: number, slideIds: string[]) => void
  /** Called after every acknowledged narration PATCH with (deckId, before, after). */
  onDeckVersionStep?: (step: SlideNotesDeckVersionStep) => void
  /** Reports whenever any notes saver becomes dirty/in-flight/conflicted or settles clean. */
  onDirtyStateChange?: (dirtyOrInFlight: boolean) => void
}

function emptyDraft(): SlideNarrationDraft {
  return { script: '', notes: '', references: '' }
}

// Synthetic placeholder id for a slide whose stable slide_id hasn't resolved yet
// (deck fetch / WS still pending). NAMESPACED BY PRESENTATION: a real slide_id is
// globally unique, but a bare `idx:N` is NOT — deck A's index 0 would collide with
// deck B's. Prefixing the presentation id (with a `::idx:` delimiter that cannot
// appear in a real slide_id) makes `A::idx:0` and `B::idx:0` distinct, so a parked
// placeholder edit can never render as, or fold into, another deck's slide.
function placeholderId(presentationId: string | null, index: number): string {
  return `${presentationId ?? ''}::idx:${index}`
}

// True for the synthetic placeholder ids above, for ANY presentation namespace.
// Replaces the old bare `startsWith('idx:')` check.
function isPlaceholder(id: string): boolean {
  return id.includes('::idx:')
}

/** references may arrive as an array (canonical) or legacy free text */
function referencesToText(value: unknown): string {
  if (Array.isArray(value)) return value.filter(Boolean).join('\n')
  if (typeof value === 'string') return value
  return ''
}

function textToReferences(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * SlideNotesPanel — collapsible Script | Notes | References panel below the
 * slide canvas. Collapsed = a slim handle bar (Thumbnails-handle style);
 * expanded = Radix tabs with per-slide textareas and debounced autosave to the
 * Layout Service via the concurrency-guarded narration PATCH
 * (PATCH /api/presentations/{id}/slides/{slide_id}/narration).
 */
export function SlideNotesPanel({
  presentationId,
  currentSlideIndex,
  slideStructure,
  sessionId = null,
  hidden = false,
  deckReloadKey = null,
  slideOrderState = null,
  onRequestOrderRefresh,
  onUnresolvedDraftsChange,
  onAuthoritativeOrder,
  onOrderConfirmed,
  onDeckVersionStep,
  onDirtyStateChange,
}: SlideNotesPanelProps) {
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
  const { toast } = useToast()

  // --- UI state (persisted) ---------------------------------------------
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'false'
  })
  const [activeTab, setActiveTab] = useState<NotesTab>(() => {
    if (typeof window === 'undefined') return 'notes'
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY) as NotesTab | null
    // A stored tab that no longer exists — 'voice' moved to the publish dialog —
    // falls back rather than leaving the panel on a tab with no content.
    return stored && NOTES_TABS.includes(stored) ? stored : 'notes'
  })

  const handleToggleExpanded = useCallback(() => {
    setExpanded((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(!next))
      } catch { /* storage unavailable — non-fatal */ }
      return next
    })
  }, [])
  // CHAT-PARITY-WORKSPACE (NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS, default off, with NEXT_PUBLIC_STUDIO_CHAT_COMMANDS, NEXT_PUBLIC_STUDIO_CHAT_CLEAN and the Studio shell): the Notes bar for /notes show|hide. The composer reaches it through ONE small bus (lib/studio-chat-parity-workspace.ts): this panel registers a getter of what the bar reads (open or not) and its own handler. Flag off: null, and neither effect does anything.
  const chatParityWorkspaceOn = studioShell && process.env.NEXT_PUBLIC_STUDIO_CHAT_COMMANDS === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS === 'true' // CHAT-PARITY-WORKSPACE
  const chatParityWorkspaceLive = useRef<import('@/lib/studio-chat-parity-workspace').WorkspacePart | null>(null) // CHAT-PARITY-WORKSPACE
  const chatParityWorkspaceMod = useRef<typeof import('@/lib/studio-chat-parity-workspace') | null>(null) // CHAT-PARITY-WORKSPACE: the bus module, once the gated effect below has loaded it
  chatParityWorkspaceLive.current = !chatParityWorkspaceOn ? null : { state: { notes: { shown: expanded } }, actions: { toggleNotes: handleToggleExpanded } } // CHAT-PARITY-WORKSPACE: the bar's own handler; the command passes no value, it asks only when the bar is not already as wanted
  useEffect(() => { if (!chatParityWorkspaceOn) return; let off: (() => void) | null = null; let live = true; void import('@/lib/studio-chat-parity-workspace').then(mod => { if (!live) return; chatParityWorkspaceMod.current = mod; off = mod.registerWorkspacePart('notes', () => chatParityWorkspaceLive.current) }); return () => { live = false; off?.() } }, [chatParityWorkspaceOn]) // CHAT-PARITY-WORKSPACE
  useEffect(() => { if (chatParityWorkspaceOn) chatParityWorkspaceMod.current?.publishWorkspaceState() }) // CHAT-PARITY-WORKSPACE: after every commit; the bus tells the composer only when the merged state it shows changed

  // Questions waiting on the owner. Lives here rather than in the inbox so the
  // count can badge the tab while the tab is closed — which is the only way a
  // publisher learns a viewer is waiting without going looking.
  const [unansweredQuestions, setUnansweredQuestions] = useState(0)
  // Bumped to force an authoritative re-read after a script is written elsewhere.
  const [reloadToken, setReloadToken] = useState(0)

  const handleTabChange = useCallback((value: string) => {
    const tab = value as NotesTab
    setActiveTab(tab)
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, tab)
    } catch { /* storage unavailable — non-fatal */ }
  }, [])

  // --- Per-slide content -------------------------------------------------
  // Drafts are keyed by the slide's STABLE slide_id (not numeric index) so a
  // draft follows its slide across add / delete / reorder / async-compose,
  // which all shift indices. The PUT still targets the numeric index (the
  // Layout Service is index-based); we map slide_id → current index at save time.
  const [drafts, setDrafts] = useState<Record<string, SlideNarrationDraft>>({})
  // index → slide_id, from the authoritative deck fetch
  const [slideIds, setSlideIds] = useState<string[]>([])
  // Fields the user has touched — the authoritative fetch must not clobber these.
  // Keyed by `${slide_id}:${field}`; slide_ids are globally unique, so this safely
  // persists across deck switches (it is NOT reset on presentation change).
  const editedFieldsRef = useRef<Set<string>>(new Set())
  // Monotonic per-field edit revision so save / keepalive confirmations only clear
  // fields that were not re-edited while the PATCH was in flight.
  const fieldRevisionRef = useRef<Map<string, number>>(new Map())
  const [, setConflictUiRevision] = useState(0)
  const bumpConflictUi = useCallback(() => setConflictUiRevision((v) => v + 1), [])
  const onDeckVersionStepRef = useRef(onDeckVersionStep)
  onDeckVersionStepRef.current = onDeckVersionStep
  const onDirtyStateChangeRef = useRef(onDirtyStateChange)
  onDirtyStateChangeRef.current = onDirtyStateChange
  const onUnresolvedDraftsChangeRef = useRef(onUnresolvedDraftsChange)
  onUnresolvedDraftsChangeRef.current = onUnresolvedDraftsChange
  const onAuthoritativeOrderRef = useRef(onAuthoritativeOrder)
  onAuthoritativeOrderRef.current = onAuthoritativeOrder
  const onOrderConfirmedRef = useRef(onOrderConfirmed)
  onOrderConfirmedRef.current = onOrderConfirmed
  const lastDirtyReportedRef = useRef(false)
  const lastUnresolvedReportedRef = useRef(false)
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  // Latest presentation id — so an in-flight save for a since-swapped deck never
  // folds its fresh drafts back onto the deck now on screen (updated_at is now
  // per-deck, so only the shared drafts/slideIds still need this guard).
  const presentationIdRef = useRef(presentationId)
  presentationIdRef.current = presentationId
  const activeOrderState = slideOrderState && slideOrderState.presentationId === presentationId
    ? slideOrderState
    : null
  const orderRevision = activeOrderState?.revision ?? 0
  const orderFrameScope = activeOrderState?.frameScope ?? ''
  const orderStatus = activeOrderState?.status ?? 'idle'
  const latestOrderRevisionRef = useRef(orderRevision)
  latestOrderRevisionRef.current = orderRevision
  const latestOrderFrameScopeRef = useRef(orderFrameScope)
  latestOrderFrameScopeRef.current = orderFrameScope
  const [orderVerification, setOrderVerification] = useState<{
    presentationId: string | null
    frameScope: string
    revision: number
    status: 'idle' | 'confirmed' | 'mismatch'
    confirmedOrder: string[] | null
  }>({
    presentationId: null,
    frameScope: '',
    revision: 0,
    status: 'idle',
    confirmedOrder: null,
  })
  const prevReloadKeyRef = useRef<{ pid: string | null; key: string | null }>({
    pid: presentationId,
    key: deckReloadKey ?? null,
  })
  const lastConfirmedOrderRef = useRef<{ pid: string; frameScope: string; revision: number } | null>(null)
  const isOrderBlockedRef = useRef(false)

  // Save orchestration is PER-PRESENTATION: each deck gets its own SaverState
  // (pending / isSaving / updatedAt / retryTimer / errorToastShown). A drain is
  // bound to one presentationId and only ever touches that id's SaverState and
  // PATCHes that id, so a mid-flight deck swap can neither discard nor misroute a
  // queued edit. Drafts stay a single map keyed by globally-unique slide_id.
  const saversRef = useRef<Map<string, SaverState>>(new Map())
  const getSaver = useCallback((id: string): SaverState => {
    let saver = saversRef.current.get(id)
    if (!saver) {
      saver = createSaverState()
      saversRef.current.set(id, saver)
    }
    return saver
  }, [])

  const hasAnyDirtyOrInFlight = useCallback((): boolean => {
    for (const saver of saversRef.current.values()) {
      if (saver.isSaving) return true
      if (hasAnyConflictedFields(saver)) return true
      for (const dirty of saver.pending.values()) {
        if (dirty.size > 0) return true
      }
    }
    return false
  }, [])

  const syncDirtyState = useCallback(() => {
    const dirty = hasAnyDirtyOrInFlight()
    if (dirty !== lastDirtyReportedRef.current) {
      lastDirtyReportedRef.current = dirty
      onDirtyStateChangeRef.current?.(dirty)
    }
  }, [hasAnyDirtyOrInFlight])

  const syncUnresolvedDrafts = useCallback(() => {
    const pid = presentationIdRef.current
    let hasUnresolved = false
    if (pid) {
      const saver = saversRef.current.get(pid)
      if (saver) {
        for (const [slideId, dirty] of saver.pending) {
          if (isPlaceholder(slideId) && dirty.size > 0) { hasUnresolved = true; break }
        }
      }
      if (!hasUnresolved) {
        const prefix = `${pid}::idx:`
        for (const key of editedFieldsRef.current) {
          if (key.startsWith(prefix)) { hasUnresolved = true; break }
        }
      }
    }
    if (hasUnresolved !== lastUnresolvedReportedRef.current) {
      lastUnresolvedReportedRef.current = hasUnresolved
      onUnresolvedDraftsChangeRef.current?.(hasUnresolved)
    }
  }, [])

  const [saveState, setSaveState] = useState<SaveState>('idle')
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const savedIndicatorRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Late-bound handle to the drain, so the retry scheduler can invoke it without
  // a useCallback dependency cycle (scheduler ↔ drain).
  const drainSavesRef = useRef<((targetPresentationId: string) => void) | null>(null)

  // WS fallback: speaker_notes already travel on slideStructure (index-keyed —
  // this only ever backs the slide currently on screen)
  const wsNotesByIndex = useMemo(() => {
    const map: Record<number, string> = {}
    const slides = slideStructure?.slides
    if (Array.isArray(slides)) {
      slides.forEach((slide: any, index: number) => {
        if (typeof slide?.speaker_notes === 'string' && slide.speaker_notes) {
          map[index] = slide.speaker_notes
        }
      })
    }
    return map
  }, [slideStructure])

  // index → slide_id from the WS SlideUpdate payload — the fallback id map
  // until the authoritative deck fetch resolves.
  const wsSlideIds = useMemo(() => {
    const slides = slideStructure?.slides
    if (!Array.isArray(slides)) return [] as string[]
    return slides.map((slide: any, index: number) =>
      typeof slide?.slide_id === 'string' && slide.slide_id
        ? slide.slide_id
        : placeholderId(presentationId, index)
    )
  }, [slideStructure, presentationId])

  // Number of slides in the current deck — a change (add/delete) re-triggers the
  // authoritative read so drafts pick up new slides. (A reorder keeps the count
  // the same, so it won't refetch — that's fine: the live WS order below already
  // reflects it and drafts are keyed by slide_id, so content follows regardless.)
  const slideListLength = wsSlideIds.length

  // Effective index→id map. Prefer Layout's authoritative fetch order (so manual
  // reorders never stay pinned to stale Director WS order), falling back to live
  // WS order / synthetic placeholder before the authoritative fetch resolves.
  const effectiveSlideIds = useMemo(() => {
    if (slideIds.length > 0) {
      if (wsSlideIds.length > slideIds.length && orderRevision === 0) {
        const out: string[] = [...slideIds]
        for (let i = slideIds.length; i < wsSlideIds.length; i++) {
          out.push(wsSlideIds[i] ?? placeholderId(presentationId, i))
        }
        return out
      }
      return slideIds
    }
    if (orderRevision > 0 && orderStatus === 'idle' && activeOrderState?.verifiedOrder?.length) {
      return activeOrderState.verifiedOrder
    }
    const len = wsSlideIds.length
    const out: string[] = []
    for (let i = 0; i < len; i++)
      out.push(wsSlideIds[i] ?? placeholderId(presentationId, i))
    return out
  }, [activeOrderState?.verifiedOrder, orderStatus, wsSlideIds, slideIds, presentationId, orderRevision])
  const slideIdsRef = useRef(effectiveSlideIds)
  slideIdsRef.current = effectiveSlideIds

  const isOrderBlocked = Boolean(
    presentationId && (
      orderStatus === 'reordering'
      || orderStatus === 'unconfirmed'
      || (
        orderStatus === 'verifying'
        && !(
          orderVerification.presentationId === presentationId
          && orderVerification.frameScope === orderFrameScope
          && orderVerification.revision === orderRevision
          && orderVerification.status === 'confirmed'
        )
      )
    )
  )
  isOrderBlockedRef.current = isOrderBlocked
  const orderMismatch = Boolean(
    presentationId && (
      orderStatus === 'unconfirmed'
      || (
        orderStatus === 'verifying'
        && orderVerification.presentationId === presentationId
        && orderVerification.frameScope === orderFrameScope
        && orderVerification.revision === orderRevision
        && orderVerification.status === 'mismatch'
      )
    )
  )

  // On a presentation change we set up FRESH on-screen state for the NEW deck but
  // deliberately DO NOT clear the OLD deck's work:
  //   • The old deck's SaverState (pending / updatedAt / retry timer / isSaving)
  //     stays in saversRef, owned by its own drain. The flush-on-change cleanup
  //     below kicks that drain so it finishes saving to the OLD deck independently.
  //   • drafts and editedFieldsRef are keyed by globally-unique slide_id, so the
  //     old deck's entries coexist harmlessly with the new deck's — and clearing
  //     them would strand the in-flight old-deck drain (it reads drafts by id).
  // We only reset the on-screen id map and the shared save indicator.
  useEffect(() => {
    setSlideIds([])
    setOrderVerification({
      presentationId,
      frameScope: latestOrderFrameScopeRef.current,
      revision: latestOrderRevisionRef.current,
      status: 'idle',
      confirmedOrder: null,
    })
    const existing = presentationId ? saversRef.current.get(presentationId) : undefined
    setSaveState(hasAnyConflictedFields(existing) ? 'conflict' : 'idle')
    syncUnresolvedDrafts()
  }, [presentationId, syncUnresolvedDrafts])

  // Explicit deck reload on the SAME presentation (e.g. Studio's "Reload deck"):
  // clear conflicted locks so the fresh authoritative GET loads server text and
  // unlocks the panel cleanly, while keeping any unconflicted local drafts intact.
  useEffect(() => {
    const prev = prevReloadKeyRef.current
    const nextKey = deckReloadKey ?? null
    prevReloadKeyRef.current = { pid: presentationId, key: nextKey }
    if (!presentationId || prev.pid !== presentationId || !prev.key || !nextKey || prev.key === nextKey) {
      return
    }
    const saver = saversRef.current.get(presentationId)
    if (saver && hasAnyConflictedFields(saver)) {
      saver.conflicted.forEach((fieldMap, slideId) => {
        fieldMap.forEach((_info, field) => {
          const key = `${slideId}:${field}`
          editedFieldsRef.current.delete(key)
          saver.unackedSent.delete(key)
          saver.expectedOverrides.delete(key)
          fieldRevisionRef.current.set(key, (fieldRevisionRef.current.get(key) ?? 0) + 1)
        })
      })
      saver.conflicted.clear()
      saver.conflictToastShown = false
      bumpConflictUi()
      syncDirtyState()
      let hasPending = false
      for (const dirty of saver.pending.values()) {
        if (dirty.size > 0) { hasPending = true; break }
      }
      setSaveState(hasPending ? 'syncing' : 'idle')
    }
    setReloadToken((token) => token + 1)
  }, [presentationId, deckReloadKey, bumpConflictUi, syncDirtyState])

  // Merge a freshly-fetched deck into local state: refresh the id map and fill
  // any field the user hasn't edited (keyed by stable slide_id). Returns the
  // deck's updated_at so callers can advance the concurrency token — the caller
  // decides whether to store it (it must NOT for a deck no longer on screen).
  const mergeDeck = useCallback(
    (
      presentation: Record<string, any>,
      forPresentationId: string,
      options?: { allowPlaceholderMigration?: boolean },
    ): { ids: string[]; updatedAt: string | null } => {
      const allowPlaceholderMigration = options?.allowPlaceholderMigration ?? true
      const slides = Array.isArray(presentation.slides) ? presentation.slides : []
      const ids = slides.map((slide: any, index: number) =>
        typeof slide?.slide_id === 'string' && slide.slide_id
          ? slide.slide_id
          : placeholderId(forPresentationId, index)
      )
      setSlideIds(ids)

      // idx:N → real slide_id migration (F4): an edit made before a stable id
      // resolved was parked under this deck's synthetic placeholder key
      // (`placeholderId(forPresentationId, N)`) across drafts, editedFields, and the
      // pending queue. Now that this GET resolved the real id for index N, move those
      // entries onto the real id so the previously-stuck edit can drain — NEVER across
      // a slide reorder (`allowPlaceholderMigration === false`).
      const saver = getSaver(forPresentationId)
      const migrations = new Map<
        string,
        {
          placeholder: string
          fields: Record<DirtyField, { realHadEdit: boolean; placeholderHadEdit: boolean }>
        }
      >()
      if (allowPlaceholderMigration) {
        ids.forEach((realId, index) => {
          if (isPlaceholder(realId)) return
          const placeholder = placeholderId(forPresentationId, index)

          const fields = {} as Record<DirtyField, { realHadEdit: boolean; placeholderHadEdit: boolean }>
          ALL_DIRTY_FIELDS.forEach((field) => {
            fields[field] = {
              realHadEdit: editedFieldsRef.current.has(`${realId}:${field}`),
              placeholderHadEdit: editedFieldsRef.current.has(`${placeholder}:${field}`),
            }
          })
          migrations.set(realId, { placeholder, fields })

          // pending union (unchanged): both the parked and any real dirty fields stay
          // queued so nothing the user typed is dropped.
          const parkedPending = saver.pending.get(placeholder)
          if (parkedPending && parkedPending.size > 0) {
            const target = saver.pending.get(realId) ?? new Set<DirtyField>()
            parkedPending.forEach((field) => target.add(field))
            saver.pending.set(realId, target)
          }
          saver.pending.delete(placeholder)
          // editedFields union (unchanged): a placeholder edit keeps the field protected
          // from the server refill under the real id too.
          ALL_DIRTY_FIELDS.forEach((field) => {
            if (editedFieldsRef.current.has(`${placeholder}:${field}`)) {
              editedFieldsRef.current.add(`${realId}:${field}`)
              editedFieldsRef.current.delete(`${placeholder}:${field}`)
            }
            const placeholderRev = fieldRevisionRef.current.get(`${placeholder}:${field}`)
            if (placeholderRev !== undefined) {
              const realRev = fieldRevisionRef.current.get(`${realId}:${field}`) ?? 0
              fieldRevisionRef.current.set(`${realId}:${field}`, Math.max(realRev, placeholderRev))
              fieldRevisionRef.current.delete(`${placeholder}:${field}`)
            }
          })
        })
      }

      // Record initial server baselines for unedited fields on resolved slides.
      // Never overwrite the baseline of a field the user is already editing so a 409
      // refetch still compares against the pre-edit server value.
      slides.forEach((slide: any, index: number) => {
        const id = ids[index]
        if (isPlaceholder(id)) return
        const serverBase = extractServerBaseline(slide)
        const existing: SlideNarrationBaseline = { ...(saver.baselines.get(id) ?? {}) }
        if (!editedFieldsRef.current.has(`${id}:script`)) existing.script = serverBase.script
        if (!editedFieldsRef.current.has(`${id}:notes`)) existing.notes = serverBase.notes
        if (!editedFieldsRef.current.has(`${id}:references`)) existing.references = [...serverBase.references]
        saver.baselines.set(id, existing)
      })

      setDrafts((prev) => {
        const next: Record<string, SlideNarrationDraft> = { ...prev }
        // Field-aware idx:N → real id draft migration (BUG 2): the NEWEST edit per
        // field wins, driven by the pre-migration edited state captured above.
        migrations.forEach(({ placeholder, fields }, realId) => {
          const parkedDraft = next[placeholder]
          if (!parkedDraft) return
          const merged: SlideNarrationDraft = { ...(next[realId] ?? emptyDraft()) }
          ALL_DIRTY_FIELDS.forEach((field) => {
            const { realHadEdit, placeholderHadEdit } = fields[field]
            if (realHadEdit) return
            if (placeholderHadEdit) merged[field] = parkedDraft[field]
          })
          next[realId] = merged
          delete next[placeholder]
        })
        slides.forEach((slide: any, index: number) => {
          const id = ids[index]
          const draft = { ...(next[id] ?? emptyDraft()) }
          const edited = editedFieldsRef.current
          if (!edited.has(`${id}:script`)) {
            draft.script = typeof slide?.script === 'string' ? slide.script : ''
          }
          if (!edited.has(`${id}:notes`)) {
            // Lazy migration: lift content.speaker_notes when top-level is empty
            draft.notes =
              (typeof slide?.speaker_notes === 'string' && slide.speaker_notes) ||
              (typeof slide?.content?.speaker_notes === 'string' && slide.content.speaker_notes) ||
              ''
          }
          if (!edited.has(`${id}:references`)) {
            draft.references = referencesToText(slide?.references)
          }
          next[id] = draft
        })
        return next
      })
      syncUnresolvedDrafts()
      return {
        ids,
        updatedAt: typeof presentation.updated_at === 'string' ? presentation.updated_at : null,
      }
    },
    [getSaver, syncUnresolvedDrafts]
  )

  // Authoritative read: GET the deck JSON from the Layout Service on mount,
  // presentation change, slide count change, explicit reload, or post-reorder
  // order verification (even when slideListLength is unchanged). Drops replies
  // for an older revision, deck, or frame.
  useEffect(() => {
    if (!presentationId) return
    if (orderStatus === 'reordering' || orderStatus === 'unconfirmed') return

    let cancelled = false
    const reqPid = presentationId
    const reqFrameScope = orderFrameScope
    const reqOrderRevision = orderRevision
    const alreadyConfirmed = Boolean(
      lastConfirmedOrderRef.current
      && lastConfirmedOrderRef.current.pid === reqPid
      && lastConfirmedOrderRef.current.frameScope === reqFrameScope
      && lastConfirmedOrderRef.current.revision === reqOrderRevision
    )
    const expectedOrder = (orderStatus === 'verifying' && !alreadyConfirmed)
      ? (activeOrderState?.verifiedOrder ?? null)
      : null

    getPresentation(reqPid).then((presentation) => {
      if (cancelled) return
      if (
        presentationIdRef.current !== reqPid
        || latestOrderFrameScopeRef.current !== reqFrameScope
        || latestOrderRevisionRef.current !== reqOrderRevision
      ) {
        return
      }
      if (!presentation) {
        if (expectedOrder) {
          setOrderVerification({
            presentationId: reqPid,
            frameScope: reqFrameScope,
            revision: reqOrderRevision,
            status: 'mismatch',
            confirmedOrder: null,
          })
        }
        return
      }

      const slides = Array.isArray(presentation.slides) ? presentation.slides : []
      const freshIds = slides.map((slide: any, index: number) =>
        typeof slide?.slide_id === 'string' && slide.slide_id
          ? slide.slide_id
          : placeholderId(reqPid, index)
      )

      if (expectedOrder) {
        if (!arraysEqual(freshIds, expectedOrder)) {
          setOrderVerification({
            presentationId: reqPid,
            frameScope: reqFrameScope,
            revision: reqOrderRevision,
            status: 'mismatch',
            confirmedOrder: null,
          })
          return
        }
        const { updatedAt } = mergeDeck(presentation, reqPid, { allowPlaceholderMigration: false })
        lastConfirmedOrderRef.current = {
          pid: reqPid,
          frameScope: reqFrameScope,
          revision: reqOrderRevision,
        }
        setOrderVerification({
          presentationId: reqPid,
          frameScope: reqFrameScope,
          revision: reqOrderRevision,
          status: 'confirmed',
          confirmedOrder: freshIds,
        })
        if (freshIds.every((id) => !isPlaceholder(id))) {
          onAuthoritativeOrderRef.current?.(reqPid, freshIds)
          onOrderConfirmedRef.current?.(reqPid, reqFrameScope, reqOrderRevision, freshIds)
        }
        if (updatedAt) {
          const saver = getSaver(reqPid)
          let hasPending = false
          for (const dirty of saver.pending.values()) {
            if (dirty.size > 0) { hasPending = true; break }
          }
          if (!saver.updatedAt || (!saver.isSaving && !hasAnyConflictedFields(saver) && !hasPending)) {
            saver.updatedAt = updatedAt
          }
        }
        return
      }

      const { ids, updatedAt } = mergeDeck(presentation, reqPid, {
        allowPlaceholderMigration: reqOrderRevision === 0,
      })
      if (ids.length > 0 && ids.every((id) => !isPlaceholder(id))) {
        onAuthoritativeOrderRef.current?.(reqPid, ids)
      }
      // Store into THIS presentation's saver ONLY when seeding an unset baseline
      // or while the saver has no pending, in-flight, or conflicted edits.
      // Fast-forwarding updatedAt while dirty would bypass the 409 conflict guard
      // and could silently overwrite a foreign-tab edit.
      if (updatedAt) {
        const saver = getSaver(reqPid)
        let hasPending = false
        for (const dirty of saver.pending.values()) {
          if (dirty.size > 0) { hasPending = true; break }
        }
        if (!saver.updatedAt || (!saver.isSaving && !hasAnyConflictedFields(saver) && !hasPending)) {
          saver.updatedAt = updatedAt
        }
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    presentationId,
    slideListLength,
    reloadToken,
    orderRevision,
    orderFrameScope,
    orderStatus,
    activeOrderState?.verifiedOrder,
    mergeDeck,
    getSaver,
  ])

  // Scripts can be written from somewhere else entirely — the publish dialog's
  // "Write the script" drafts all of them at once. This panel has no idea that
  // happened, so without this the author closes the dialog, opens the Script
  // tab, and sees the empty box they left behind. A window event is the honest
  // mechanism here: the two components have no shared ancestor holding this
  // state, and inventing one to carry a refresh signal would be worse.
  useEffect(() => {
    const onExternalWrite = () => setReloadToken((token) => token + 1)
    window.addEventListener('deckster:narration-script-written', onExternalWrite)
    return () => window.removeEventListener('deckster:narration-script-written', onExternalWrite)
  }, [])
  // CHAT-ELEMENT-EDIT: Director wrote a slide's notes (deck_mutation notes_updated, routed by the Director socket hook as a window event). The deck is read again, which fills every field the user
  // CHAT-ELEMENT-EDIT: has not edited; a notes field the user edited and has no unsaved change in is let go first, so Director's notes show (an unsaved edit of the user's stays). Flag off: no listener.
  useEffect(() => { // CHAT-ELEMENT-EDIT
    if (!CHAT_ELEMENT_EDIT_ENABLED) return // CHAT-ELEMENT-EDIT
    const onNotesUpdated = (event: Event) => { // CHAT-ELEMENT-EDIT
      const detail = (event as CustomEvent<{ presentationId?: unknown; slideIndex?: unknown }>).detail // CHAT-ELEMENT-EDIT
      const pid = presentationIdRef.current // CHAT-ELEMENT-EDIT
      if (!pid || !detail || detail.presentationId !== pid || typeof detail.slideIndex !== 'number') return // CHAT-ELEMENT-EDIT
      const slideId = slideIdsRef.current[detail.slideIndex] // CHAT-ELEMENT-EDIT
      if (slideId && !saversRef.current.get(pid)?.pending.get(slideId)?.has('notes')) editedFieldsRef.current.delete(`${slideId}:notes`) // CHAT-ELEMENT-EDIT
      setReloadToken((token) => token + 1) // CHAT-ELEMENT-EDIT
    } // CHAT-ELEMENT-EDIT
    window.addEventListener(NOTES_UPDATED_EVENT, onNotesUpdated) // CHAT-ELEMENT-EDIT
    return () => window.removeEventListener(NOTES_UPDATED_EVENT, onNotesUpdated) // CHAT-ELEMENT-EDIT
  }, []) // CHAT-ELEMENT-EDIT
  // CHAT-PARITY (rows 106 / 108): Director's notes_updated may name a slide's script or references (its `fields`); the socket hook raises 'deckster:chat-notes-fields' with them just before #522's
  // CHAT-PARITY: event above, so those saved drafts are let go the same way as the notes and #522's reload then shows Director's text. No reload here, no second import: the name and the flag are inlined.
  useEffect(() => { // CHAT-PARITY
    if (process.env.NEXT_PUBLIC_STUDIO_CHAT_ELEMENT_EDIT !== 'true') return // CHAT-PARITY
    const onNotesFields = (event: Event) => { // CHAT-PARITY
      const detail = (event as CustomEvent<{ presentationId?: unknown; slideIndex?: unknown; fields?: unknown }>).detail // CHAT-PARITY
      const pid = presentationIdRef.current // CHAT-PARITY
      if (!pid || !detail || detail.presentationId !== pid || typeof detail.slideIndex !== 'number' || !Array.isArray(detail.fields)) return // CHAT-PARITY
      const slideId = slideIdsRef.current[detail.slideIndex] // CHAT-PARITY
      if (slideId) for (const field of ['script', 'references'] as const) if (detail.fields.includes(field) && !saversRef.current.get(pid)?.pending.get(slideId)?.has(field)) editedFieldsRef.current.delete(`${slideId}:${field}`) // CHAT-PARITY
    } // CHAT-PARITY
    window.addEventListener('deckster:chat-notes-fields', onNotesFields) // CHAT-PARITY
    return () => window.removeEventListener('deckster:chat-notes-fields', onNotesFields) // CHAT-PARITY
  }, []) // CHAT-PARITY

  // --- Saving --------------------------------------------------------------
  // Re-queue a slide's dirty fields onto ITS presentation's saver so a later drain
  // pass / retry re-attempts them (never leaks into another deck's queue).
  const requeue = useCallback(
    (saver: SaverState, slideId: string, fields: SlideNarrationFields) => {
      const conflicted = saver.conflicted.get(slideId)
      const set = saver.pending.get(slideId) ?? new Set<DirtyField>()
      if (fields.script !== undefined && !conflicted?.has('script')) set.add('script')
      if (fields.speaker_notes !== undefined && !conflicted?.has('notes')) set.add('notes')
      if (fields.references !== undefined && !conflicted?.has('references')) set.add('references')
      if (set.size > 0) saver.pending.set(slideId, set)
    },
    [],
  )

  const requeueSingleField = useCallback(
    (saver: SaverState, slideId: string, field: DirtyField) => {
      if (saver.conflicted.get(slideId)?.has(field)) return
      const set = saver.pending.get(slideId) ?? new Set<DirtyField>()
      set.add(field)
      saver.pending.set(slideId, set)
    },
    [],
  )

  const markFieldConflicted = useCallback(
    (
      saver: SaverState,
      slideId: string,
      field: DirtyField,
      serverValue: string | string[],
      inspectedUpdatedAt: string,
    ) => {
      const map = saver.conflicted.get(slideId) ?? new Map<DirtyField, FieldConflictInfo>()
      map.set(field, { serverValue: cloneFieldValue(serverValue), inspectedUpdatedAt })
      saver.conflicted.set(slideId, map)
      const pending = saver.pending.get(slideId)
      pending?.delete(field)
      if (pending && pending.size === 0) saver.pending.delete(slideId)
      saver.unackedSent.delete(`${slideId}:${field}`)
      saver.expectedOverrides.delete(`${slideId}:${field}`)
    },
    [],
  )

  const showConflictToastOnce = useCallback(
    (saver: SaverState) => {
      if (!saver.conflictToastShown) {
        saver.conflictToastShown = true
        toast({
          title: 'Notes conflict — draft kept',
          description:
            'These notes changed elsewhere before your edit saved. Your draft was kept — choose Keep mine or Use the other text to resolve the conflict.',
          variant: 'destructive',
        })
      }
    },
    [toast],
  )

  const confirmSavedFields = useCallback(
    (
      saver: SaverState,
      slideId: string,
      fields: SlideNarrationFields,
      revisions: Partial<Record<DirtyField, number>>,
    ) => {
      commitSavedBaseline(saver.baselines, slideId, fields)
      ALL_DIRTY_FIELDS.forEach((field) => {
        if (fieldValueFromWire(fields, field) === undefined) return
        const key = `${slideId}:${field}`
        saver.unackedSent.delete(key)
        saver.expectedOverrides.delete(key)
        const savedRev = revisions[field]
        const currentRev = fieldRevisionRef.current.get(key) ?? 0
        // Row 5: clear the "edited" mark once confirmed and nothing newer was typed.
        if (savedRev !== undefined && currentRev === savedRev) {
          editedFieldsRef.current.delete(key)
        }
      })
    },
    [],
  )

  const advanceConflictInspectedStamp = useCallback(
    (saver: SaverState, fromUpdatedAt: string, toUpdatedAt: string) => {
      saver.conflicted.forEach((fieldMap) => {
        fieldMap.forEach((info) => {
          if (info.inspectedUpdatedAt === fromUpdatedAt) {
            info.inspectedUpdatedAt = toUpdatedAt
          }
        })
      })
    },
    [],
  )

  const recordUnackedFailure = useCallback(
    (saver: SaverState, slideId: string, fields: SlideNarrationFields, status?: number, code?: string) => {
      if (status && status >= 400 && status < 500 && code !== 'UNACKNOWLEDGED_RESPONSE') return
      ALL_DIRTY_FIELDS.forEach((field) => {
        const val = fieldValueFromWire(fields, field)
        if (val !== undefined) {
          saver.unackedSent.set(`${slideId}:${field}`, cloneFieldValue(val))
        }
      })
    },
    [],
  )

  const dropDeletedSlide = useCallback(
    (saver: SaverState, slideId: string) => {
      saver.pending.delete(slideId)
      const hadConflicted = saver.conflicted.delete(slideId)
      saver.baselines.delete(slideId)
      ALL_DIRTY_FIELDS.forEach((field) => {
        const key = `${slideId}:${field}`
        editedFieldsRef.current.delete(key)
        saver.unackedSent.delete(key)
        saver.expectedOverrides.delete(key)
      })
      setDrafts((prev) => {
        if (!(slideId in prev)) return prev
        const next = { ...prev }
        delete next[slideId]
        return next
      })
      if (hadConflicted) bumpConflictUi()
      syncDirtyState()
      syncUnresolvedDrafts()
    },
    [bumpConflictUi, syncDirtyState, syncUnresolvedDrafts],
  )

  const isFieldRevisionSuperseded = useCallback(
    (
      slideId: string,
      field: DirtyField,
      revisions: Partial<Record<DirtyField, number>>,
    ): boolean => {
      const jobRev = revisions[field]
      if (jobRev === undefined) return false
      return (fieldRevisionRef.current.get(`${slideId}:${field}`) ?? 0) !== jobRev
    },
    [],
  )

  const requeueUnsuperseded = useCallback(
    (
      saver: SaverState,
      slideId: string,
      fields: SlideNarrationFields,
      revisions: Partial<Record<DirtyField, number>>,
    ) => {
      const activeFields: SlideNarrationFields = {}
      ALL_DIRTY_FIELDS.forEach((field) => {
        const val = fieldValueFromWire(fields, field)
        if (val === undefined) return
        if (isFieldRevisionSuperseded(slideId, field, revisions)) return
        setFieldOnWire(activeFields, field, val)
      })
      if (Object.keys(activeFields).length > 0) {
        requeue(saver, slideId, activeFields)
      }
    },
    [isFieldRevisionSuperseded, requeue],
  )

  // Row 4: before adopting a foreign updated_at stamp, inspect ALL other waiting
  // slides (remaining jobs in this pass AND everything in saver.pending) plus
  // any already-conflicted fields against the fresh deck.
  const reconcileOtherWaitingSlides = useCallback(
    (
      saver: SaverState,
      fresh: Record<string, any>,
      freshUpdatedAt: string,
      remainingJobs: NarrationSaveJob[],
    ): { foundConflict: boolean; savedAny: boolean } => {
      const freshSlides = Array.isArray(fresh.slides) ? fresh.slides : []
      let foundConflict = false
      let savedAny = false
      let conflictUiChanged = false

      for (const laterJob of remainingJobs) {
        const slide = freshSlides.find((s: any) => s?.slide_id === laterJob.slideId)
        if (!slide) continue
        ALL_DIRTY_FIELDS.forEach((field) => {
          const submitted = fieldValueFromWire(laterJob.fields, field)
          if (submitted === undefined) return
          if (isFieldRevisionSuperseded(laterJob.slideId, field, laterJob.revisions)) {
            deleteFieldFromWire(laterJob.fields, field)
            return
          }
          const outcome = inspectFieldAgainstServer(saver, laterJob.slideId, field, submitted, slide)
          if (outcome.kind === 'already-saved') {
            const singleWire: SlideNarrationFields = {}
            setFieldOnWire(singleWire, field, submitted)
            confirmSavedFields(saver, laterJob.slideId, singleWire, laterJob.revisions)
            deleteFieldFromWire(laterJob.fields, field)
            savedAny = true
            const key = `${laterJob.slideId}:${field}`
            const currentRev = fieldRevisionRef.current.get(key) ?? 0
            if (laterJob.revisions[field] !== undefined && currentRev === laterJob.revisions[field]) {
              const p = saver.pending.get(laterJob.slideId)
              p?.delete(field)
              if (p && p.size === 0) saver.pending.delete(laterJob.slideId)
            }
          } else if (outcome.kind === 'safe-retry') {
            if (outcome.recoveredUnacked !== undefined) {
              const recWire: SlideNarrationFields = {}
              setFieldOnWire(recWire, field, outcome.recoveredUnacked)
              commitSavedBaseline(saver.baselines, laterJob.slideId, recWire)
              saver.unackedSent.delete(`${laterJob.slideId}:${field}`)
            }
          } else {
            deleteFieldFromWire(laterJob.fields, field)
            markFieldConflicted(saver, laterJob.slideId, field, outcome.serverValue, freshUpdatedAt)
            foundConflict = true
            conflictUiChanged = true
          }
        })
      }

      for (const [pendingSlideId, pendingSet] of [...saver.pending.entries()]) {
        if (isPlaceholder(pendingSlideId) || pendingSet.size === 0) continue
        const draft = draftsRef.current[pendingSlideId]
        if (!draft) continue
        const slide = freshSlides.find((s: any) => s?.slide_id === pendingSlideId)
        if (!slide) continue
        for (const field of [...pendingSet]) {
          const submitted = fieldValueFromDraft(draft, field)
          const currentRev = fieldRevisionRef.current.get(`${pendingSlideId}:${field}`) ?? 0
          const outcome = inspectFieldAgainstServer(saver, pendingSlideId, field, submitted, slide)
          if (outcome.kind === 'already-saved') {
            const singleWire: SlideNarrationFields = {}
            setFieldOnWire(singleWire, field, submitted)
            confirmSavedFields(saver, pendingSlideId, singleWire, { [field]: currentRev })
            pendingSet.delete(field)
            savedAny = true
          } else if (outcome.kind === 'safe-retry') {
            if (outcome.recoveredUnacked !== undefined) {
              const recWire: SlideNarrationFields = {}
              setFieldOnWire(recWire, field, outcome.recoveredUnacked)
              commitSavedBaseline(saver.baselines, pendingSlideId, recWire)
              saver.unackedSent.delete(`${pendingSlideId}:${field}`)
            }
          } else {
            markFieldConflicted(saver, pendingSlideId, field, outcome.serverValue, freshUpdatedAt)
            foundConflict = true
            conflictUiChanged = true
          }
        }
        if (pendingSet.size === 0) saver.pending.delete(pendingSlideId)
      }

      saver.conflicted.forEach((fieldMap, confSlideId) => {
        const slide = freshSlides.find((s: any) => s?.slide_id === confSlideId)
        if (!slide) return
        const server = extractServerBaseline(slide)
        fieldMap.forEach((info, field) => {
          if (fieldValuesEqual(field, server[field], info.serverValue)) {
            info.inspectedUpdatedAt = freshUpdatedAt
          } else {
            info.serverValue = cloneFieldValue(server[field])
            info.inspectedUpdatedAt = freshUpdatedAt
            conflictUiChanged = true
          }
        })
      })

      if (conflictUiChanged) bumpConflictUi()
      if (foundConflict) showConflictToastOnce(saver)
      return { foundConflict, savedAny }
    },
    [bumpConflictUi, confirmSavedFields, isFieldRevisionSuperseded, markFieldConflicted, showConflictToastOnce],
  )

  // Persist queued narration edits via the concurrency-guarded PATCH (addressed
  // by stable slide_id). Runs SEQUENTIALLY so each save's fresh updated_at threads
  // into the next — parallel writes would race the deck's updated_at and 409 each
  // other. `targetPresentationId` is passed so a flush-on-presentation-change
  // writes to the deck it queued for, not whatever deck is on screen now.
  const runNarrationSaves = useCallback(
    async (
      targetPresentationId: string,
      saver: SaverState,
      jobs: NarrationSaveJob[],
    ): Promise<{ hadError: boolean; hadConflict: boolean; hadRetryableConflict: boolean; savedAny: boolean }> => {
      // The updated_at token now lives on THIS deck's saver, so it is always safe
      // to advance regardless of what's on screen. isCurrent() still gates mergeDeck
      // because that folds fresh state into the SHARED on-screen drafts/slideIds.
      const isCurrent = () => targetPresentationId === presentationIdRef.current
      let hadError = false
      let hadConflict = false
      let hadRetryableConflict = false
      let savedAny = false

      const handleDeleted404 = async (
        slideId: string,
        remainingJobs: NarrationSaveJob[],
      ): Promise<boolean> => {
        const fresh = await getPresentation(targetPresentationId)
        const freshSlides = fresh && Array.isArray(fresh.slides) ? fresh.slides : null
        const stillExists = freshSlides
          ? freshSlides.some((s: any) => s?.slide_id === slideId)
          : true
        if (fresh && freshSlides && !stillExists) {
          const freshUpdatedAt = typeof fresh.updated_at === 'string' ? fresh.updated_at : null
          dropDeletedSlide(saver, slideId)
          if (isCurrent()) mergeDeck(fresh, targetPresentationId, { allowPlaceholderMigration: false })
          for (const later of remainingJobs) {
            if (later.slideId === slideId) later.fields = {}
          }
          if (freshUpdatedAt && freshUpdatedAt !== saver.updatedAt) {
            const rec = reconcileOtherWaitingSlides(saver, fresh, freshUpdatedAt, remainingJobs)
            if (rec.foundConflict) hadConflict = true
            if (rec.savedAny) savedAny = true
            saver.updatedAt = freshUpdatedAt
          }
          return true
        }
        return false
      }

      for (let jobIndex = 0; jobIndex < jobs.length; jobIndex++) {
        const job = jobs[jobIndex]
        if (Object.keys(job.fields).length === 0) continue
        const remainingJobs = jobs.slice(jobIndex + 1)

        // Establish the expected updated_at (refetch to seed it if we lack one).
        let expected = job.expectedOverride ?? saver.updatedAt
        if (!expected) {
          const fresh = await getPresentation(targetPresentationId)
          if (fresh) {
            const updatedAt = typeof fresh.updated_at === 'string' ? fresh.updated_at : null
            if (isCurrent()) mergeDeck(fresh, targetPresentationId, { allowPlaceholderMigration: false })
            expected = updatedAt
            if (updatedAt) saver.updatedAt = updatedAt
          }
        }
        if (!expected) {
          // No baseline — the required guard can't be satisfied; retry next pass.
          requeueUnsuperseded(saver, job.slideId, job.fields, job.revisions)
          hadError = true
          continue
        }

        let attemptedExpected = expected
        let result = await updateSlideNarration(
          targetPresentationId,
          job.slideId,
          job.fields,
          attemptedExpected,
        )

        if (result.success) {
          saver.errorToastShown = false
          saver.conflictToastShown = false
          savedAny = true
          confirmSavedFields(saver, job.slideId, job.fields, job.revisions)
          if (result.updatedAt) {
            advanceConflictInspectedStamp(saver, attemptedExpected, result.updatedAt)
            saver.updatedAt = result.updatedAt
            onDeckVersionStepRef.current?.({
              deckId: targetPresentationId,
              before: attemptedExpected,
              after: result.updatedAt,
            })
          }
          continue
        }

        if (result.status === 404) {
          const dropped = await handleDeleted404(job.slideId, remainingJobs)
          if (dropped) continue
        }

        // 409 → the deck moved under us. Fetch fresh deck, check ALL waiting slides
        // before adopting the new stamp, classify THIS job per field:
        //   - server === submitted -> already saved (Row 1)
        //   - server === start value, OR unknown start value & empty server -> safe (Rows 2 & 3)
        //   - differs -> lock ONLY that differing field with Keep mine / Use the other text (Row 6)
        // Limit immediate retries to ONE; a second 409 where server still matches start value
        // re-queues with backoff instead of locking (Row 2).
        if (result.status === 409) {
          const fresh = await getPresentation(targetPresentationId)
          const freshUpdatedAt =
            result.currentUpdatedAt
            ?? (fresh && typeof fresh.updated_at === 'string' ? fresh.updated_at : null)
          if (!fresh || !freshUpdatedAt) {
            hadError = true
            requeueUnsuperseded(saver, job.slideId, job.fields, job.revisions)
            continue
          }

          if (isCurrent()) mergeDeck(fresh, targetPresentationId, { allowPlaceholderMigration: false })
          const rec1 = reconcileOtherWaitingSlides(saver, fresh, freshUpdatedAt, remainingJobs)
          if (rec1.foundConflict) hadConflict = true
          if (rec1.savedAny) savedAny = true

          const freshSlides = Array.isArray(fresh.slides) ? fresh.slides : []
          const targetSlide = freshSlides.find((s: any) => s?.slide_id === job.slideId)
          if (!targetSlide) {
            // Slide gone on 409: retain draft as conflicted so user can copy or resolve.
            ALL_DIRTY_FIELDS.forEach((field) => {
              if (fieldValueFromWire(job.fields, field) !== undefined) {
                markFieldConflicted(
                  saver,
                  job.slideId,
                  field,
                  field === 'references' ? [] : '',
                  freshUpdatedAt,
                )
              }
            })
            bumpConflictUi()
            showConflictToastOnce(saver)
            hadConflict = true
            saver.updatedAt = freshUpdatedAt
            continue
          }

          const alreadySavedFields: SlideNarrationFields = {}
          const safeRetryFields: SlideNarrationFields = {}
          const conflictedEntries: Array<{ field: DirtyField; serverValue: string | string[] }> = []

          ALL_DIRTY_FIELDS.forEach((field) => {
            const submitted = fieldValueFromWire(job.fields, field)
            if (submitted === undefined) return
            // Never retry or re-classify a field whose revision was superseded while in flight
            // (reconcileOtherWaitingSlides already reconciled the current revision in saver.pending).
            if (isFieldRevisionSuperseded(job.slideId, field, job.revisions)) return
            const outcome = inspectFieldAgainstServer(saver, job.slideId, field, submitted, targetSlide)
            if (outcome.kind === 'already-saved') {
              setFieldOnWire(alreadySavedFields, field, submitted)
            } else if (outcome.kind === 'safe-retry') {
              if (outcome.recoveredUnacked !== undefined) {
                const recWire: SlideNarrationFields = {}
                setFieldOnWire(recWire, field, outcome.recoveredUnacked)
                commitSavedBaseline(saver.baselines, job.slideId, recWire)
                saver.unackedSent.delete(`${job.slideId}:${field}`)
              }
              setFieldOnWire(safeRetryFields, field, submitted)
            } else {
              conflictedEntries.push({ field, serverValue: outcome.serverValue })
            }
          })

          if (Object.keys(alreadySavedFields).length > 0) {
            saver.errorToastShown = false
            saver.conflictToastShown = false
            savedAny = true
            confirmSavedFields(saver, job.slideId, alreadySavedFields, job.revisions)
          }

          if (conflictedEntries.length > 0) {
            conflictedEntries.forEach(({ field, serverValue }) => {
              markFieldConflicted(saver, job.slideId, field, serverValue, freshUpdatedAt)
            })
            bumpConflictUi()
            showConflictToastOnce(saver)
            hadConflict = true
          }

          // Safe to advance saver.updatedAt now that ALL waiting slides + current job were inspected.
          saver.updatedAt = freshUpdatedAt

          if (Object.keys(safeRetryFields).length === 0) {
            continue
          }

          // Exactly ONE immediate retry against freshUpdatedAt for the safe fields.
          attemptedExpected = freshUpdatedAt
          result = await updateSlideNarration(
            targetPresentationId,
            job.slideId,
            safeRetryFields,
            attemptedExpected,
          )

          if (result.success) {
            saver.errorToastShown = false
            saver.conflictToastShown = false
            savedAny = true
            confirmSavedFields(saver, job.slideId, safeRetryFields, job.revisions)
            if (result.updatedAt) {
              advanceConflictInspectedStamp(saver, attemptedExpected, result.updatedAt)
              saver.updatedAt = result.updatedAt
              onDeckVersionStepRef.current?.({
                deckId: targetPresentationId,
                before: attemptedExpected,
                after: result.updatedAt,
              })
            }
            continue
          }

          if (result.status === 404) {
            const dropped = await handleDeleted404(job.slideId, remainingJobs)
            if (dropped) continue
          }

          if (result.status === 409) {
            // Second 409 (e.g. concurrent canvas saves or running build):
            // inspect fresh2; if server still equals start value -> back into queue, NO lock!
            const fresh2 = await getPresentation(targetPresentationId)
            const fresh2UpdatedAt =
              result.currentUpdatedAt
              ?? (fresh2 && typeof fresh2.updated_at === 'string' ? fresh2.updated_at : null)
            if (!fresh2 || !fresh2UpdatedAt) {
              hadError = true
              requeueUnsuperseded(saver, job.slideId, safeRetryFields, job.revisions)
              continue
            }
            if (isCurrent()) mergeDeck(fresh2, targetPresentationId, { allowPlaceholderMigration: false })
            const rec2 = reconcileOtherWaitingSlides(saver, fresh2, fresh2UpdatedAt, remainingJobs)
            if (rec2.foundConflict) hadConflict = true
            if (rec2.savedAny) savedAny = true
            const fresh2Slides = Array.isArray(fresh2.slides) ? fresh2.slides : []
            const targetSlide2 = fresh2Slides.find((s: any) => s?.slide_id === job.slideId)
            if (!targetSlide2) {
              ALL_DIRTY_FIELDS.forEach((field) => {
                if (fieldValueFromWire(safeRetryFields, field) !== undefined) {
                  markFieldConflicted(
                    saver,
                    job.slideId,
                    field,
                    field === 'references' ? [] : '',
                    fresh2UpdatedAt,
                  )
                }
              })
              bumpConflictUi()
              showConflictToastOnce(saver)
              hadConflict = true
              saver.updatedAt = fresh2UpdatedAt
              continue
            }
            let anyConflicted2 = false
            ALL_DIRTY_FIELDS.forEach((field) => {
              const submitted = fieldValueFromWire(safeRetryFields, field)
              if (submitted === undefined) return
              if (isFieldRevisionSuperseded(job.slideId, field, job.revisions)) return
              const outcome = inspectFieldAgainstServer(saver, job.slideId, field, submitted, targetSlide2)
              if (outcome.kind === 'already-saved') {
                const singleWire: SlideNarrationFields = {}
                setFieldOnWire(singleWire, field, submitted)
                confirmSavedFields(saver, job.slideId, singleWire, job.revisions)
                saver.errorToastShown = false
                savedAny = true
              } else if (outcome.kind === 'safe-retry') {
                if (outcome.recoveredUnacked !== undefined) {
                  const recWire: SlideNarrationFields = {}
                  setFieldOnWire(recWire, field, outcome.recoveredUnacked)
                  commitSavedBaseline(saver.baselines, job.slideId, recWire)
                  saver.unackedSent.delete(`${job.slideId}:${field}`)
                }
                // Row 2: back into queue with fresh updatedAt, NO lock!
                requeueSingleField(saver, job.slideId, field)
                hadRetryableConflict = true
              } else {
                markFieldConflicted(saver, job.slideId, field, outcome.serverValue, fresh2UpdatedAt)
                anyConflicted2 = true
                hadConflict = true
              }
            })
            if (anyConflicted2) {
              bumpConflictUi()
              showConflictToastOnce(saver)
            }
            saver.updatedAt = fresh2UpdatedAt
            continue
          }

          // Retry failed with non-409/non-dropped error
          recordUnackedFailure(saver, job.slideId, safeRetryFields, result.status, result.error?.code)
          hadError = true
          requeueUnsuperseded(saver, job.slideId, safeRetryFields, job.revisions)
          if (!saver.errorToastShown) {
            saver.errorToastShown = true
            toast({
              title: 'Failed to save notes',
              description:
                result.error?.message ||
                'Your latest edits could not be saved. They will retry automatically.',
              variant: 'destructive',
            })
          }
          continue
        }

        // Non-409, non-dropped-404 error on initial attempt
        recordUnackedFailure(saver, job.slideId, job.fields, result.status, result.error?.code)
        hadError = true
        requeueUnsuperseded(saver, job.slideId, job.fields, job.revisions)
        // Toast once per outage — the drain retries every few seconds, so
        // toasting each failed pass would spam a destructive toast while the
        // server is down. Reset on the next successful save (above).
        if (!saver.errorToastShown) {
          saver.errorToastShown = true
          toast({
            title: 'Failed to save notes',
            description:
              result.error?.message ||
              'Your latest edits could not be saved. They will retry automatically.',
            variant: 'destructive',
          })
        }
      }

      // The drain loop owns the final save-state transition (and any retry) so
      // it can weigh the whole backlog across passes — return what this pass saw.
      return { hadError, hadConflict, hadRetryableConflict, savedAny }
    },
    [
      advanceConflictInspectedStamp,
      bumpConflictUi,
      confirmSavedFields,
      dropDeletedSlide,
      isFieldRevisionSuperseded,
      markFieldConflicted,
      mergeDeck,
      reconcileOtherWaitingSlides,
      recordUnackedFailure,
      requeueSingleField,
      requeueUnsuperseded,
      showConflictToastOnce,
      toast,
    ],
  )

  // Is there anything the drain can save right now? Drainable = a real slide_id
  // (not a synthetic idx: key, which means no stable id yet) with a materialized
  // draft. idx: entries stay parked until the authoritative fetch resolves them.
  const hasDrainablePending = useCallback((saver: SaverState) => {
    for (const [slideId, dirty] of saver.pending) {
      if (isPlaceholder(slideId) || dirty.size === 0) continue
      if (!draftsRef.current[slideId]) continue
      const conflicted = saver.conflicted.get(slideId)
      for (const field of dirty) {
        if (!conflicted?.has(field)) return true
      }
    }
    return false
  }, [])

  // Pull the drainable PATCH jobs out of the pending queue (payloads addressed by
  // stable slide_id), leaving idx: / not-yet-materialized entries parked for a
  // later pass. MOVES jobs out of pending so requeue-on-failure re-adds cleanly.
  const buildJobs = useCallback(
    (saver: SaverState): NarrationSaveJob[] => {
      const jobs: NarrationSaveJob[] = []
      const parked = new Map<string, Set<DirtyField>>()
      saver.pending.forEach((dirty, slideId) => {
        const draft = draftsRef.current[slideId]
        // A synthetic placeholder key means we lack a stable id yet (deck fetch / WS
        // still pending) — keep it queued so a later pass retries rather than dropping it.
        if (!draft || isPlaceholder(slideId)) {
          parked.set(slideId, dirty)
          return
        }
        const conflicted = saver.conflicted.get(slideId)
        const normalFields: SlideNarrationFields = {}
        const normalRevisions: Partial<Record<DirtyField, number>> = {}
        const overrideJobs: NarrationSaveJob[] = []

        ALL_DIRTY_FIELDS.forEach((field) => {
          if (!dirty.has(field) || conflicted?.has(field)) return
          const key = `${slideId}:${field}`
          const rev = fieldRevisionRef.current.get(key) ?? 0
          const val = fieldValueFromDraft(draft, field)
          const override = saver.expectedOverrides.get(key)
          if (override) {
            saver.expectedOverrides.delete(key)
            const fields: SlideNarrationFields = {}
            setFieldOnWire(fields, field, val)
            overrideJobs.push({
              slideId,
              fields,
              revisions: { [field]: rev },
              expectedOverride: override,
            })
          } else {
            setFieldOnWire(normalFields, field, val)
            normalRevisions[field] = rev
          }
        })

        for (const oj of overrideJobs) jobs.push(oj)
        if (Object.keys(normalFields).length > 0) {
          jobs.push({ slideId, fields: normalFields, revisions: normalRevisions })
        }
      })
      saver.pending = parked
      return jobs
    },
    [],
  )

  // Reschedule the drain after a persistent conflict/error so a stuck backlog
  // recovers even if the user stops typing (otherwise the panel would sit on
  // "Syncing…"/"Not saved" until the next edit or unmount).
  const scheduleDrainRetry = useCallback(
    (targetPresentationId: string) => {
      const saver = getSaver(targetPresentationId)
      if (saver.retryTimer) clearTimeout(saver.retryTimer)
      saver.retryTimer = setTimeout(() => {
        saver.retryTimer = null
        // Retry THIS deck regardless of what's on screen — its pending is isolated
        // and only ever PATCHes this deck, so a since-swapped deck still recovers.
        drainSavesRef.current?.(targetPresentationId)
      }, DRAIN_RETRY_MS)
    },
    [getSaver],
  )

  // Single-worker drain loop, bound to ONE presentationId. At most one runs per
  // deck at a time (the saver.isSaving guard), so concurrent debounce/retry fires
  // can't race that deck's updated_at token. It fully drains THIS deck's isolated
  // pending queue (safe to keep looping even after a deck swap — the queue only
  // ever holds this deck's slide_ids and every PATCH targets this deck). Each pass
  // uses the per-job logic (updated_at seeding, single 409 refetch+retry); a pass
  // that left a conflict/error backs off before the next.
  const drainSaves = useCallback(
    async (targetPresentationId: string) => {
      const saver = getSaver(targetPresentationId)
      if (saver.isSaving) return
      if (!hasDrainablePending(saver)) return
      saver.isSaving = true
      syncDirtyState()
      // Only drive the shared save indicator when this IS the on-screen deck; an
      // off-screen deck draining in the background must not hijack the UI.
      const ownsUi = () => targetPresentationId === presentationIdRef.current
      if (ownsUi()) setSaveState('saving')

      let hadError = false
      let savedAny = false
      try {
        for (let pass = 0; pass < MAX_DRAIN_PASSES; pass++) {
          const jobs = buildJobs(saver)
          if (jobs.length === 0) break
          const result = await runNarrationSaves(targetPresentationId, saver, jobs)
          hadError = result.hadError
          if (result.savedAny) savedAny = true
          if (result.hadError || result.hadRetryableConflict) {
            await new Promise((resolve) => setTimeout(resolve, DRAIN_BACKOFF_MS))
          }
        }
      } finally {
        saver.isSaving = false
        syncDirtyState()
      }

      const stillPending = hasDrainablePending(saver)
      const hasConflict = hasAnyConflictedFields(saver)
      let hasParkedPending = false
      for (const dirty of saver.pending.values()) {
        if (dirty.size > 0) { hasParkedPending = true; break }
      }

      // An off-screen deck never touches the on-screen UI, but still schedules a
      // fallback retry if it couldn't fully drain, so it recovers on its own.
      if (!ownsUi()) {
        if (stillPending) scheduleDrainRetry(targetPresentationId)
        return
      }

      if (hasConflict) {
        setSaveState('conflict')
        if (stillPending) scheduleDrainRetry(targetPresentationId)
      } else if (stillPending) {
        // Persistent error after the bounded passes — surface it and
        // schedule a fallback retry so it recovers without another edit.
        setSaveState(hadError ? 'error' : 'syncing')
        scheduleDrainRetry(targetPresentationId)
      } else if (hasParkedPending) {
        setSaveState('syncing')
      } else if (savedAny) {
        setSaveState('saved')
        if (savedIndicatorRef.current) clearTimeout(savedIndicatorRef.current)
        savedIndicatorRef.current = setTimeout(() => {
          setSaveState((prev) => (prev === 'saved' ? 'idle' : prev))
        }, SAVED_INDICATOR_MS)
      } else {
        setSaveState('idle')
      }
    },
    [getSaver, hasDrainablePending, buildJobs, runNarrationSaves, scheduleDrainRetry, syncDirtyState],
  )
  drainSavesRef.current = drainSaves

  // Entry point: ensure the single drain worker is running for this deck. A
  // second call while one is in flight is a no-op (the worker picks up newly
  // queued items on its next pass).
  const flushPending = useCallback(
    (targetPresentationId: string) => {
      void drainSaves(targetPresentationId)
    },
    [drainSaves],
  )

  const scheduleSave = useCallback(() => {
    if (!presentationId) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      // The debounced save always targets the on-screen presentation
      flushPending(presentationId)
    }, SAVE_DEBOUNCE_MS)
  }, [presentationId, flushPending])

  // Flush straight away when the presentation changes / panel unmounts. This runs
  // as the OLD presentationId's cleanup (BEFORE the reset effect body), kicking the
  // old deck's own drain so it finishes saving to the old deck independently. The
  // narration PATCH is addressed by stable slide_id and the drain reads the old
  // deck's isolated SaverState (never cleared on change), so it resolves against
  // the right deck (targetPresentationId) without an index map.
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      if (presentationId) flushPending(presentationId)
    }
  }, [presentationId, flushPending])

  // When an authoritative merge resolves synthetic idx:N keys into real slide_ids
  // the id map (slideIds) changes and mergeDeck migrates any parked idx:N edit onto
  // its real id (pending + editedFields synchronously, drafts via setDrafts). This
  // effect runs post-commit — so draftsRef is fresh — and kicks the on-screen
  // deck's drain to finally save that previously-stuck edit (F4).
  useEffect(() => {
    if (!presentationId) return
    const saver = saversRef.current.get(presentationId)
    if (saver && hasDrainablePending(saver)) {
      flushPending(presentationId)
    }
  }, [slideIds, presentationId, hasDrainablePending, flushPending])

  // Flush notes immediately on tab hide (visibilitychange -> hidden) using
  // layout-service-client keepalive for a SINGLE ready, idle PATCH under 60 KB.
  // Never clear pending or report success without server acknowledgement.
  const flushKeepaliveOnHidden = useCallback(() => {
    const dirtySavers: Array<[string, SaverState]> = []
    for (const entry of saversRef.current.entries()) {
      const saver = entry[1]
      if (saver.isSaving || hasAnyConflictedFields(saver)) return
      let hasPending = false
      for (const dirty of saver.pending.values()) {
        if (dirty.size > 0) { hasPending = true; break }
      }
      if (hasPending) dirtySavers.push(entry)
    }
    if (dirtySavers.length !== 1) return

    const [targetPresentationId, saver] = dirtySavers[0]
    const expected = saver.updatedAt
    if (!expected) return

    let singleJob: {
      slideId: string
      fields: SlideNarrationFields
      revisions: Partial<Record<DirtyField, number>>
    } | null = null

    for (const [slideId, dirty] of saver.pending.entries()) {
      if (dirty.size === 0) continue
      const draft = draftsRef.current[slideId]
      if (!draft || isPlaceholder(slideId)) return
      if (singleJob !== null) return
      const fields: SlideNarrationFields = {}
      const revisions: Partial<Record<DirtyField, number>> = {}
      if (dirty.has('script')) {
        fields.script = draft.script
        revisions.script = fieldRevisionRef.current.get(`${slideId}:script`) ?? 0
      }
      if (dirty.has('notes')) {
        fields.speaker_notes = draft.notes
        revisions.notes = fieldRevisionRef.current.get(`${slideId}:notes`) ?? 0
      }
      if (dirty.has('references')) {
        fields.references = textToReferences(draft.references)
        revisions.references = fieldRevisionRef.current.get(`${slideId}:references`) ?? 0
      }
      if (Object.keys(fields).length === 0) continue
      singleJob = { slideId, fields, revisions }
    }
    if (!singleJob) return

    if (narrationPayloadByteLength(singleJob.fields, expected) >= NARRATION_KEEPALIVE_MAX_BYTES) {
      return
    }

    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }

    saver.isSaving = true
    syncDirtyState()
    const ownsUi = () => targetPresentationId === presentationIdRef.current
    if (ownsUi()) setSaveState('saving')

    const job = singleJob
    void updateSlideNarration(
      targetPresentationId,
      job.slideId,
      job.fields,
      expected,
      { keepalive: true },
    ).then(async (result) => {
      let droppedDeleted = false
      if (result.success) {
        saver.errorToastShown = false
        saver.conflictToastShown = false
        confirmSavedFields(saver, job.slideId, job.fields, job.revisions)
        const pendingSet = saver.pending.get(job.slideId)
        if (pendingSet) {
          ALL_DIRTY_FIELDS.forEach((field) => {
            if (
              job.revisions[field] !== undefined
              && (fieldRevisionRef.current.get(`${job.slideId}:${field}`) ?? 0) === job.revisions[field]
            ) {
              pendingSet.delete(field)
            }
          })
          if (pendingSet.size === 0) saver.pending.delete(job.slideId)
        }
        if (result.updatedAt) {
          advanceConflictInspectedStamp(saver, expected, result.updatedAt)
          saver.updatedAt = result.updatedAt
          onDeckVersionStepRef.current?.({
            deckId: targetPresentationId,
            before: expected,
            after: result.updatedAt,
          })
        }
      } else if (result.status === 404) {
        const fresh = await getPresentation(targetPresentationId)
        const freshSlides = fresh && Array.isArray(fresh.slides) ? fresh.slides : null
        if (fresh && freshSlides && !freshSlides.some((s: any) => s?.slide_id === job.slideId)) {
          droppedDeleted = true
          dropDeletedSlide(saver, job.slideId)
          if (ownsUi()) mergeDeck(fresh, targetPresentationId, { allowPlaceholderMigration: false })
        } else {
          recordUnackedFailure(saver, job.slideId, job.fields, result.status, result.error?.code)
        }
      } else if (result.status !== 409) {
        recordUnackedFailure(saver, job.slideId, job.fields, result.status, result.error?.code)
      }

      saver.isSaving = false
      const stillPending = hasDrainablePending(saver)
      let hasAnyPending = false
      for (const dirty of saver.pending.values()) {
        if (dirty.size > 0) { hasAnyPending = true; break }
      }
      syncDirtyState()

      if (result.success || droppedDeleted) {
        if (stillPending) {
          drainSavesRef.current?.(targetPresentationId)
        } else if (ownsUi() && !hasAnyConflictedFields(saver) && !hasAnyPending) {
          setSaveState(droppedDeleted ? 'idle' : 'saved')
          if (!droppedDeleted) {
            if (savedIndicatorRef.current) clearTimeout(savedIndicatorRef.current)
            savedIndicatorRef.current = setTimeout(() => {
              setSaveState((prev) => (prev === 'saved' ? 'idle' : prev))
            }, SAVED_INDICATOR_MS)
          }
        }
      } else {
        if (ownsUi()) setSaveState(result.status === 409 ? 'syncing' : 'error')
        if (stillPending) scheduleDrainRetry(targetPresentationId)
      }
    }).catch(() => {
      recordUnackedFailure(saver, job.slideId, job.fields)
      saver.isSaving = false
      syncDirtyState()
      if (ownsUi()) setSaveState('error')
      if (hasDrainablePending(saver)) scheduleDrainRetry(targetPresentationId)
    })
  }, [
    advanceConflictInspectedStamp,
    confirmSavedFields,
    dropDeletedSlide,
    hasDrainablePending,
    mergeDeck,
    recordUnackedFailure,
    scheduleDrainRetry,
    syncDirtyState,
  ])

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushKeepaliveOnHidden()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [flushKeepaliveOnHidden])

  useEffect(() => {
    return () => {
      if (savedIndicatorRef.current) clearTimeout(savedIndicatorRef.current)
      // Clear EVERY presentation's fallback retry timer, not just the on-screen one.
      for (const saver of saversRef.current.values()) {
        if (saver.retryTimer) {
          clearTimeout(saver.retryTimer)
          saver.retryTimer = null
        }
      }
      syncDirtyState()
    }
  }, [syncDirtyState])

  const handleKeepMine = useCallback(
    (slideId: string, field: DirtyField) => {
      const pid = presentationIdRef.current
      if (!pid) return
      const saver = getSaver(pid)
      const slideConflicts = saver.conflicted.get(slideId)
      const conflict = slideConflicts?.get(field)
      if (!conflict) return

      // Approve overwriting ONLY the exact inspected serverValue against inspectedUpdatedAt.
      // If another foreign write changed this field again in the meantime, baseline !== new
      // server value and it will ask for a new choice instead of silently clobbering.
      const approvedWire: SlideNarrationFields = {}
      setFieldOnWire(approvedWire, field, conflict.serverValue)
      commitSavedBaseline(saver.baselines, slideId, approvedWire)

      slideConflicts?.delete(field)
      if (slideConflicts && slideConflicts.size === 0) saver.conflicted.delete(slideId)

      const key = `${slideId}:${field}`
      editedFieldsRef.current.add(key)
      saver.expectedOverrides.set(key, conflict.inspectedUpdatedAt)
      const pending = saver.pending.get(slideId) ?? new Set<DirtyField>()
      pending.add(field)
      saver.pending.set(slideId, pending)
      saver.conflictToastShown = false
      bumpConflictUi()
      syncDirtyState()
      flushPending(pid)
    },
    [bumpConflictUi, flushPending, getSaver, syncDirtyState],
  )

  const handleUseOtherText = useCallback(
    (slideId: string, field: DirtyField) => {
      const pid = presentationIdRef.current
      if (!pid) return
      const saver = getSaver(pid)
      const slideConflicts = saver.conflicted.get(slideId)
      const conflict = slideConflicts?.get(field)
      if (!conflict) return

      const adoptedWire: SlideNarrationFields = {}
      setFieldOnWire(adoptedWire, field, conflict.serverValue)
      commitSavedBaseline(saver.baselines, slideId, adoptedWire)

      slideConflicts?.delete(field)
      if (slideConflicts && slideConflicts.size === 0) saver.conflicted.delete(slideId)

      const pending = saver.pending.get(slideId)
      pending?.delete(field)
      if (pending && pending.size === 0) saver.pending.delete(slideId)

      const key = `${slideId}:${field}`
      editedFieldsRef.current.delete(key)
      saver.unackedSent.delete(key)
      saver.expectedOverrides.delete(key)
      fieldRevisionRef.current.set(key, (fieldRevisionRef.current.get(key) ?? 0) + 1)

      const adoptedText = field === 'references'
        ? referencesToText(conflict.serverValue)
        : (typeof conflict.serverValue === 'string' ? conflict.serverValue : '')
      setDrafts((prev) => ({
        ...prev,
        [slideId]: { ...(prev[slideId] ?? emptyDraft()), [field]: adoptedText },
      }))

      if (!saver.updatedAt) saver.updatedAt = conflict.inspectedUpdatedAt
      bumpConflictUi()
      syncDirtyState()
      if (!hasAnyConflictedFields(saver)) {
        saver.conflictToastShown = false
        let hasPending = false
        for (const dirty of saver.pending.values()) {
          if (dirty.size > 0) { hasPending = true; break }
        }
        setSaveState(saver.isSaving ? 'saving' : hasPending ? 'syncing' : 'idle')
      }
    },
    [bumpConflictUi, getSaver, syncDirtyState],
  )

  const handleOrderRetry = useCallback(() => {
    if (onRequestOrderRefresh) {
      onRequestOrderRefresh()
    } else {
      setReloadToken((token) => token + 1)
    }
  }, [onRequestOrderRefresh])

  const handleFieldChange = useCallback((field: DirtyField, value: string) => {
    if (isOrderBlockedRef.current) return
    const slideIndex = currentSlideIndex
    // The ON-SCREEN deck — the only deck the user can type into. Its id namespaces
    // any placeholder fallback so a pre-resolution edit can't collide across decks.
    const pid = presentationIdRef.current
    const slideId = slideIdsRef.current[slideIndex] ?? placeholderId(pid, slideIndex)
    const fieldKey = `${slideId}:${field}`
    editedFieldsRef.current.add(fieldKey)
    fieldRevisionRef.current.set(fieldKey, (fieldRevisionRef.current.get(fieldKey) ?? 0) + 1)
    let isConflictedField = false
    if (pid) {
      const saver = getSaver(pid)
      if (saver.conflicted.get(slideId)?.has(field)) {
        isConflictedField = true
      } else {
        const set = saver.pending.get(slideId) ?? new Set<DirtyField>()
        set.add(field)
        saver.pending.set(slideId, set)
      }
      syncDirtyState()
      syncUnresolvedDrafts()
    }
    setDrafts((prev) => ({
      ...prev,
      [slideId]: { ...(prev[slideId] ?? emptyDraft()), [field]: value },
    }))
    if (!isConflictedField) scheduleSave()
  }, [currentSlideIndex, getSaver, scheduleSave, syncDirtyState, syncUnresolvedDrafts])

  // --- Render ---------------------------------------------------------------
  // While slide order is unconfirmed or a move is in flight, never resolve by
  // index (which could show another slide's notes under the active slide).
  const hideUnconfirmedText = orderStatus === 'unconfirmed' || orderMismatch
  const currentSlideId = isOrderBlocked
    ? (activeOrderState?.selectedSlideId ?? placeholderId(presentationId, currentSlideIndex))
    : (effectiveSlideIds[currentSlideIndex] ?? placeholderId(presentationId, currentSlideIndex))
  const draft = hideUnconfirmedText ? emptyDraft() : (drafts[currentSlideId] ?? emptyDraft())
  const activeSaver = presentationId ? saversRef.current.get(presentationId) : undefined
  const slideConflicts = activeSaver?.conflicted.get(currentSlideId)
  const fieldConflictFor = (field: DirtyField): FieldConflictInfo | null =>
    slideConflicts?.get(field) ?? null
  const hasAuthoritativeNotes = activeSaver?.baselines.get(currentSlideId)?.notes !== undefined
  // WS fallback only applies while the user hasn't touched the field, no
  // authoritative baseline exists yet, and no manual reorder has shifted indices.
  const notesValue = (
    editedFieldsRef.current.has(`${currentSlideId}:notes`)
    || hasAuthoritativeNotes
    || isOrderBlocked
    || orderRevision > 0
  )
    ? draft.notes
    : draft.notes || wsNotesByIndex[currentSlideIndex] || ''
  const disabled = !presentationId || isOrderBlocked
  const fieldHelpId = useId()
  const saveHelp = !disabled && (saveState === 'error' || saveState === 'syncing' || saveState === 'conflict')
    ? saveState === 'conflict'
      ? 'These notes changed elsewhere. Your draft was kept — choose Keep mine or Use the other text to resolve the conflict.'
      : `${saveState === 'error' ? 'Changes are not saved yet.' : 'Changes are still waiting to save.'} Studio will retry while this workspace stays open.`
    : null
  const describedBy = (field: string) => studioShell
    ? `${fieldHelpId}-${field}${saveHelp && activeTab !== 'qa' ? ` ${fieldHelpId}-save` : ''}`
    : undefined

  const renderFieldConflict = (field: DirtyField) => {
    const conflict = fieldConflictFor(field)
    if (!conflict) return null
    const otherPreview = conflictOtherPreview(field, conflict.serverValue)
    return (
      <div
        data-studio-notes-field-conflict={field}
        role="alert"
        className="mb-1.5 flex flex-shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
      >
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            Changed elsewhere before your edit saved. Your draft was kept.
          </p>
          <p className="mt-0.5 truncate opacity-80" data-studio-notes-other-text={field}>
            {otherPreview ? `Other text: ${otherPreview}` : 'Other text is empty.'}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-studio-notes-conflict-action="keep-mine"
            data-studio-notes-conflict-field={field}
            onClick={() => handleKeepMine(currentSlideId, field)}
            className="rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-medium text-amber-950 hover:bg-amber-100 dark:border-amber-600 dark:bg-slate-900 dark:text-amber-100 dark:hover:bg-slate-800"
          >
            Keep mine
          </button>
          <button
            type="button"
            data-studio-notes-conflict-action="use-other"
            data-studio-notes-conflict-field={field}
            onClick={() => handleUseOtherText(currentSlideId, field)}
            className="rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-medium text-amber-950 hover:bg-amber-100 dark:border-amber-600 dark:bg-slate-900 dark:text-amber-100 dark:hover:bg-slate-800"
          >
            Use the other text
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Handle — zero-height context so the tab floats over the slide area */}
      <div data-studio-notes-handle={studioShell ? 'true' : undefined} hidden={hidden || undefined} aria-hidden={hidden || undefined} style={hidden ? { display: 'none' } : undefined} className={cn('relative h-0 flex-shrink-0 z-10', hidden && 'hidden')}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? 'Hide script and notes' : 'Show script and notes'}
          onClick={handleToggleExpanded}
          className={cn(
            "absolute left-1/2 -translate-x-1/2 bottom-0",
            "px-3 py-0.5 rounded-t-md shadow-sm border border-b-0",
            "flex items-center justify-center gap-1 cursor-pointer transition-colors",
            expanded
              ? "bg-indigo-200 hover:bg-indigo-300 border-indigo-400 text-indigo-700 dark:bg-indigo-900/50 dark:hover:bg-indigo-800/60 dark:border-indigo-700 dark:text-indigo-200"
              : "bg-indigo-100 hover:bg-indigo-200 border-indigo-300 text-indigo-600 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-indigo-300"
          )}
          title={expanded ? "Hide script & notes" : "Show script & notes"}
        >
          {expanded ? (
            <ChevronDown className="h-2.5 w-2.5" />
          ) : (
            <ChevronUp className="h-2.5 w-2.5" />
          )}
          <span className="text-[9px] font-semibold uppercase tracking-wider select-none leading-none">
            Notes
          </span>
        </button>
      </div>

      {/* Expanded panel — fixed height; the slide container's ResizeObserver
          fit-contain shrinks the 16:9 slide to make room. */}
      {expanded && (
        <div
          data-studio-slide-notes={studioShell ? 'true' : undefined}
          data-studio-notes-tab={studioShell ? activeTab : undefined}
          hidden={hidden || undefined}
          aria-hidden={hidden || undefined}
          style={hidden ? { display: 'none' } : undefined}
          className={cn(
            // The narration tabs are single textareas and 240px is plenty. A
            // question QUEUE is not — at that height it shows one item and a
            // scrollbar, which is the cramped-surface problem this panel exists
            // to avoid. The slide container's ResizeObserver fit-contain
            // absorbs the difference either way.
            'flex-shrink-0 border-t border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900 flex flex-col',
            activeTab === 'qa' ? 'h-96' : 'h-60',
            hidden && 'hidden'
          )}
        >
          <Tabs
            value={activeTab}
            onValueChange={handleTabChange}
            className="flex-1 flex flex-col min-h-0 px-4 pt-2 pb-3"
          >
            <div data-studio-notes-header={studioShell ? 'true' : undefined} className="flex-shrink-0 flex items-center justify-between gap-2">
              <TabsList className="h-8">
                <TabsTrigger value="script" className="text-xs px-2.5 py-1">Script</TabsTrigger>
                <TabsTrigger value="notes" className="text-xs px-2.5 py-1">Notes</TabsTrigger>
                <TabsTrigger value="references" className="text-xs px-2.5 py-1">References</TabsTrigger>
                <TabsTrigger value="qa" className="text-xs px-2.5 py-1">
                  Q&amp;A
                  {unansweredQuestions > 0 && (
                    <span
                      className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white"
                      aria-label={`${unansweredQuestions} questions waiting`}
                    >
                      {unansweredQuestions > 99 ? '99+' : unansweredQuestions}
                    </span>
                  )}
                </TabsTrigger>
              </TabsList>
              <div data-studio-notes-status={studioShell ? 'true' : undefined} role="status" aria-live="polite" className="flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500">
                {saveState === 'saving' && (
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    Saving…
                  </span>
                )}
                {saveState === 'saved' && (
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <Check className="h-3 w-3" />
                    Saved
                  </span>
                )}
                {saveState === 'syncing' && (
                  <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span className="h-3 w-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    Syncing…
                  </span>
                )}
                {saveState === 'error' && (
                  <span className="text-amber-600 dark:text-amber-400">Not saved</span>
                )}
                {saveState === 'conflict' && (
                  <span className="text-amber-600 dark:text-amber-400">Conflict — resolve to save</span>
                )}
                <span>Slide {currentSlideIndex + 1}</span>
              </div>
            </div>

            {orderMismatch && activeTab !== 'qa' && (
              <div
                data-studio-notes-order-banner="true"
                role="alert"
                className="mt-1.5 flex flex-shrink-0 items-center justify-between gap-2 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
              >
                <span>Slide order could not be confirmed. Your draft was kept — retry to sync before editing.</span>
                <button
                  type="button"
                  data-studio-notes-order-retry="true"
                  onClick={handleOrderRetry}
                  className="flex-shrink-0 rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-medium text-amber-950 hover:bg-amber-100 dark:border-amber-600 dark:bg-slate-900 dark:text-amber-100 dark:hover:bg-slate-800"
                >
                  Retry
                </button>
              </div>
            )}
            {studioShell && activeTab !== 'qa' && saveHelp && (
              <p
                id={`${fieldHelpId}-save`}
                data-studio-notes-save-help={saveState}
                role={saveState === 'error' || saveState === 'conflict' ? 'alert' : undefined}
              >
                {saveHelp}
              </p>
            )}
            <TabsContent value="script" data-studio-notes-editor={studioShell ? 'true' : undefined} className="flex-1 min-h-0 mt-2 flex flex-col">
              {studioShell && (
                <p id={`${fieldHelpId}-script`} data-studio-notes-field-help="true">
                  {disabled ? 'Open a presentation to write its slide script.' : `Spoken words for slide ${currentSlideIndex + 1}. Changes save automatically.`}
                </p>
              )}
              {renderFieldConflict('script')}
              {/* Above the words, not below: the question "does this sound
                  right?" occurs while reading them, and the answer should not
                  require leaving the tab. */}
              <SlideScriptPreview
                presentationId={presentationId}
                slideId={hideUnconfirmedText || isPlaceholder(currentSlideId) ? null : currentSlideId}
                refreshToken={reloadToken}
              />
              <Textarea
                aria-label="Slide script"
                aria-describedby={describedBy('script')}
                value={draft.script}
                onChange={(e) => handleFieldChange('script', e.target.value)}
                disabled={disabled}
                placeholder="Write the spoken narration for this slide…"
                className="flex-1 min-h-0 resize-none text-sm"
              />
            </TabsContent>
            <TabsContent value="notes" data-studio-notes-editor={studioShell ? 'true' : undefined} className="flex-1 min-h-0 mt-2 flex flex-col">
              {studioShell && (
                <p id={`${fieldHelpId}-notes`} data-studio-notes-field-help="true">
                  {disabled ? 'Open a presentation to write its speaker notes.' : `Cues and talking points for slide ${currentSlideIndex + 1}. Changes save automatically.`}
                </p>
              )}
              {renderFieldConflict('notes')}
              <Textarea
                aria-label="Speaker notes"
                aria-describedby={describedBy('notes')}
                value={notesValue}
                onChange={(e) => handleFieldChange('notes', e.target.value)}
                disabled={disabled}
                placeholder="Speaker notes for this slide…"
                className="flex-1 min-h-0 resize-none text-sm"
              />
            </TabsContent>
            <TabsContent value="references" data-studio-notes-editor={studioShell ? 'true' : undefined} className="flex-1 min-h-0 mt-2 flex flex-col">
              {studioShell && (
                <p id={`${fieldHelpId}-references`} data-studio-notes-field-help="true">
                  {disabled ? 'Open a presentation to add its sources and citations.' : 'One source or citation per line. Changes save automatically.'}
                </p>
              )}
              {renderFieldConflict('references')}
              <Textarea
                aria-label="Slide references"
                aria-describedby={describedBy('references')}
                value={draft.references}
                onChange={(e) => handleFieldChange('references', e.target.value)}
                disabled={disabled}
                placeholder={"Sources and citations for this slide — one per line…"}
                className="flex-1 min-h-0 resize-none text-sm"
              />
            </TabsContent>
            {/* Deck-scoped, not slide-scoped: a viewer asks about the deck, so
                the queue must not change as the owner clicks through slides.

                forceMount, because Radix unmounts an inactive tab — and an
                unmounted inbox never fetches, so the badge would only ever
                appear AFTER opening the tab, which is the one moment it is no
                longer needed. Hidden via CSS instead. */}
            <TabsContent
              forceMount
              value="qa"
              className="flex-1 min-h-0 mt-2 data-[state=inactive]:hidden"
            >
              <DeckQaInbox sessionId={sessionId} onUnansweredChange={setUnansweredQuestions} />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </>
  )
}
