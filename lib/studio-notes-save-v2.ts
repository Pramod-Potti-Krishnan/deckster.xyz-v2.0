/**
 * Piece 055 V2 — Keep speaker notes with the slide on screen.
 *
 * Strictly gated behind NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true' (default OFF).
 * Pure, DOM-free state machine and per-deck single-writer controller:
 *   - One map per open deck, keyed by stable slide ID and field (script, speaker_notes, references).
 *   - Rule 1: The picture decides the order (composeGetState + parseStudioNativeSlideOrder only).
 *   - Rule 2: Old reads cannot replace text (confirmed-save counter, frame generation, read number,
 *             compare every pending field on every slide before adopting any server stamp).
 *   - Rule 3: A draft survives until saved or explicitly discarded (exact 4-row precedence table,
 *             unanswered submission history, 15 s request bound, confirmed-only Reload deck).
 *   - Rule 4: Every conflict has a way out (current frame number + field name, Go to slide by ID,
 *             status-area fallback when absent from frame, Keep mine re-comparison, Use the other
 *             text per-field, confirmed slide deletion notice, whole-deck-missing stop + Retry).
 *   - Existing save contract: verified PATCH only relays recordDeckVersionStep once to the same
 *     current trusted edit frame; hidden tab flushes at most one idle, compared, ready PATCH
 *     with keepalive when complete UTF-8 body < 60,000 bytes.
 */

import {
  NARRATION_KEEPALIVE_MAX_BYTES,
  NOTES_V2_REQUEST_TIMEOUT_MS,
  narrationPayloadByteLength,
  validatePresentationPayloadForNotesV2,
  type PresentationNotesReadV2Result,
  type SlideNarrationFields,
  type SlideNarrationUpdateV2Result,
} from '@/lib/layout-service-client'

export const STUDIO_NOTES_SAVE_V2_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'

export function isStudioNotesSaveV2Enabled(): boolean {
  return process.env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'
}

export const NOTES_V2_DEBOUNCE_MS = 800
export const NOTES_V2_SAVED_INDICATOR_MS = 2000
export const NOTES_V2_CONFLICT_BACKOFF_BASE_MS = 600
export const NOTES_V2_ERROR_BACKOFF_BASE_MS = 1000
export const NOTES_V2_MAX_BACKOFF_MS = 30_000
// CA2-2646 §C: Layout paints the slides first and gives them their ids about 0.3 s later, without a signal.
// While the picture is right apart from the missing ids, ask again after these waits (the last one repeats) ...
export const NOTES_V2_ASK_AGAIN_MS: readonly number[] = [300, 600, 1200, 2400, 4800, 5000]
// ... and give up with the ordinary error and Retry this long after the first unfinished answer.
export const NOTES_V2_ASK_AGAIN_LIMIT_MS = 30_000

export interface NotesV2FrameState {
  realSlideCount: number
  visualSectionCount: number
  currentVisualIndex: number
  /** Visual-slot slide IDs (length = visualSectionCount); null marks a placeholder or unnumbered slot. */
  visualSlideIds: Array<string | null>
  /** Valid, unique slide_id currently on screen, or null when on a placeholder. */
  activeSlideId: string | null
  /** True when the slide currently on screen is a placeholder under construction. */
  activeIsPlaceholder: boolean
  activePlaceholderJobId: string | null
}

function frameRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function isValidFrameSlideId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value === value.trim()
}

/**
 * V2-only reader of `composeGetState` (CA2-2482 §C.3): accepts placeholders under construction
 * so finished slides remain editable while another slide is building, and locks ONLY when the
 * placeholder itself is on screen. Leaves `lib/studio-native-slide-order.ts` untouched.
 */
export function parseNotesV2FrameState(receipt: unknown): NotesV2FrameState | null {
  const value = frameRecord(receipt)
  if (
    !value
    || value.success !== true
    || value.action !== 'composeGetState'
    || !Number.isSafeInteger(value.real_slide_count)
    || (value.real_slide_count as number) < 0
    || !Number.isSafeInteger(value.visual_section_count)
    || (value.visual_section_count as number) < 1
    || (value.total_visual_sections !== undefined
      && value.total_visual_sections !== value.visual_section_count)
    || !Array.isArray(value.slides)
    || value.slides.length !== (value.real_slide_count as number)
    || !Array.isArray(value.placeholders)
    || (value.real_slide_count as number) + value.placeholders.length !== (value.visual_section_count as number)
    || !Number.isSafeInteger(value.current_visual_index)
    || (value.current_visual_index as number) < 0
    || (value.current_visual_index as number) >= (value.visual_section_count as number)
  ) {
    return null
  }

  const visualSectionCount = value.visual_section_count as number
  const realSlideCount = value.real_slide_count as number
  const currentVisualIndex = value.current_visual_index as number
  const visualSlideIds: Array<string | null> = new Array(visualSectionCount).fill(null)
  const occupiedVisual = new Set<number>()
  const placeholderByVisual = new Map<number, string>()
  const seenSlideIds = new Set<string>()

  for (let i = 0; i < value.placeholders.length; i += 1) {
    const ph = frameRecord(value.placeholders[i])
    if (!ph) return null
    const vIdx = ph.visual_index
    const jobId = ph.job_id
    if (
      !Number.isSafeInteger(vIdx)
      || (vIdx as number) < 0
      || (vIdx as number) >= visualSectionCount
      || typeof jobId !== 'string'
      || jobId.trim().length === 0
      || occupiedVisual.has(vIdx as number)
    ) {
      return null
    }
    occupiedVisual.add(vIdx as number)
    placeholderByVisual.set(vIdx as number, jobId)
  }

  for (let layoutIndex = 0; layoutIndex < value.slides.length; layoutIndex += 1) {
    const slide = frameRecord(value.slides[layoutIndex])
    if (!slide) return null
    const vIdx = slide.visual_index
    if (
      !Number.isSafeInteger(vIdx)
      || (vIdx as number) < 0
      || (vIdx as number) >= visualSectionCount
      || slide.layout_index !== layoutIndex
      || occupiedVisual.has(vIdx as number)
    ) {
      return null
    }
    occupiedVisual.add(vIdx as number)
    const sid = slide.slide_id
    if (isValidFrameSlideId(sid)) {
      if (seenSlideIds.has(sid)) return null
      seenSlideIds.add(sid)
      visualSlideIds[vIdx as number] = sid
    } else if (sid !== null && sid !== undefined && sid !== '') {
      return null
    }
  }

  if (occupiedVisual.size !== visualSectionCount) return null

  const activePlaceholderJob = placeholderByVisual.get(currentVisualIndex) ?? null
  if (activePlaceholderJob !== null) {
    if (
      value.current_placeholder_job_id !== null
      && value.current_placeholder_job_id !== undefined
      && value.current_placeholder_job_id !== activePlaceholderJob
    ) {
      return null
    }
    return {
      realSlideCount,
      visualSectionCount,
      currentVisualIndex,
      visualSlideIds,
      activeSlideId: null,
      activeIsPlaceholder: true,
      activePlaceholderJobId: activePlaceholderJob,
    }
  }

  if (
    value.current_placeholder_job_id !== null
    && value.current_placeholder_job_id !== undefined
  ) {
    return null
  }
  const activeSlideId = visualSlideIds[currentVisualIndex]
  if (!activeSlideId) return null

  return {
    realSlideCount,
    visualSectionCount,
    currentVisualIndex,
    visualSlideIds,
    activeSlideId,
    activeIsPlaceholder: false,
    activePlaceholderJobId: null,
  }
}

/**
 * True ONLY for an answer that is right apart from missing slide ids, or that has no slide painted yet.
 * Everything else `parseNotesV2FrameState` refuses stays an error at once.
 */
export function isNotesV2FrameStillPainting(receipt: unknown): boolean {
  const value = frameRecord(receipt)
  if (!value || !Array.isArray(value.slides) || !Array.isArray(value.placeholders)) return false
  if (parseNotesV2FrameState(value)) return false
  if (value.visual_section_count === 0) {
    return (
      value.success === true
      && value.action === 'composeGetState'
      && value.real_slide_count === 0
      && (value.total_visual_sections === undefined || value.total_visual_sections === 0)
      && value.slides.length === 0
      && value.placeholders.length === 0
      && value.current_visual_index === 0
      && (value.current_placeholder_job_id === null || value.current_placeholder_job_id === undefined)
    )
  }
  const known = new Set(value.slides.map((slide) => frameRecord(slide)?.slide_id))
  let missing = 0
  const slides = value.slides.map((slide, index) => {
    const record = frameRecord(slide)
    const sid = record?.slide_id
    if (!record || (sid !== null && sid !== undefined && sid !== '')) return slide
    missing += 1
    let standIn = `no-id-yet-${index}`
    while (known.has(standIn)) standIn = `${standIn}-`
    known.add(standIn)
    return { ...record, slide_id: standIn }
  })
  return missing > 0 && parseNotesV2FrameState({ ...value, slides }) !== null
}

export type NotesFieldKey = 'script' | 'speaker_notes' | 'references'
export type NotesTabKey = 'script' | 'notes' | 'references' | 'qa'

export const NOTES_FIELD_KEYS: readonly NotesFieldKey[] = [
  'script',
  'speaker_notes',
  'references',
] as const

export function fieldKeyToTabKey(field: NotesFieldKey): 'script' | 'notes' | 'references' {
  return field === 'speaker_notes' ? 'notes' : field
}

export function tabKeyToFieldKey(tab: 'script' | 'notes' | 'references'): NotesFieldKey {
  return tab === 'notes' ? 'speaker_notes' : tab
}

export function fieldDisplayLabel(field: NotesFieldKey): string {
  switch (field) {
    case 'script':
      return 'Slide script'
    case 'speaker_notes':
      return 'Speaker notes'
    case 'references':
      return 'References'
  }
}

/** References may arrive as an array (canonical) or legacy free text. */
export function referencesToTextV2(value: unknown): string {
  if (Array.isArray(value)) return value.filter(Boolean).join('\n')
  if (typeof value === 'string') return value
  return ''
}

export function textToReferencesV2(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export type FieldWireValue = string | string[]

export function fieldWireValue(field: NotesFieldKey, text: string): FieldWireValue {
  return field === 'references' ? textToReferencesV2(text) : text
}

export function fieldValuesEqual(
  field: NotesFieldKey,
  a: FieldWireValue,
  b: FieldWireValue,
): boolean {
  if (field === 'references') {
    const arrA = Array.isArray(a) ? a : textToReferencesV2(String(a ?? ''))
    const arrB = Array.isArray(b) ? b : textToReferencesV2(String(b ?? ''))
    if (arrA.length !== arrB.length) return false
    for (let i = 0; i < arrA.length; i += 1) {
      if (arrA[i] !== arrB[i]) return false
    }
    return true
  }
  return String(a ?? '') === String(b ?? '')
}

export function isFieldWireValueEmpty(field: NotesFieldKey, value: FieldWireValue): boolean {
  if (field === 'references') {
    const arr = Array.isArray(value) ? value : textToReferencesV2(String(value ?? ''))
    return arr.length === 0
  }
  return String(value ?? '') === ''
}

export interface ExtractedStoredSlide {
  slideId: string
  script: string
  speaker_notes: string
  references: string[]
  referencesText: string
}

/**
 * Extract slide narration fields from a Layout GET slide object.
 * Rule 2: Use top-level speaker_notes string even when empty ("").
 * Fall back to content.speaker_notes ONLY when top-level speaker_notes is absent.
 */
export function extractStoredSlideFields(slide: Record<string, any>): ExtractedStoredSlide | null {
  const slideId =
    typeof slide?.slide_id === 'string' && slide.slide_id.trim().length > 0
      ? slide.slide_id
      : null
  if (!slideId) return null

  const script = typeof slide?.script === 'string' ? slide.script : ''
  const speaker_notes =
    typeof slide?.speaker_notes === 'string'
      ? slide.speaker_notes
      : typeof slide?.content?.speaker_notes === 'string'
        ? slide.content.speaker_notes
        : ''
  const referencesText = referencesToTextV2(slide?.references)
  const references = textToReferencesV2(referencesText)
  return { slideId, script, speaker_notes, references, referencesText }
}

export interface UnansweredSubmission {
  attemptId: number
  revision: number
  draftText: string
  wireValue: FieldWireValue
  expectedUpdatedAt: string
}

export interface FieldConflict {
  serverText: string
  serverWireValue: FieldWireValue
  inspectedUpdatedAt: string
}

export interface KeepMineIntent {
  expectedServerWire: FieldWireValue
  expectedServerText: string
  expectedInspectedStamp: string
  requestedAtRevision: number
}

export interface FieldEntry {
  baselineKnown: boolean
  baselineText: string
  baselineWireValue: FieldWireValue
  draftText: string
  revision: number
  cleanRevision: number
  dirty: boolean
  unanswered: UnansweredSubmission[]
  conflict: FieldConflict | null
  keepMineIntent: KeepMineIntent | null
}

type SlideRevisionSnapshot = Record<NotesFieldKey, number>

function createFieldEntry(field: NotesFieldKey): FieldEntry {
  const emptyWire: FieldWireValue = field === 'references' ? [] : ''
  return {
    baselineKnown: false,
    baselineText: '',
    baselineWireValue: emptyWire,
    draftText: '',
    revision: 0,
    cleanRevision: 0,
    dirty: false,
    unanswered: [],
    conflict: null,
    keepMineIntent: null,
  }
}

export interface RemovedSlideNotice {
  slideId: string
  fields: Array<{
    field: NotesFieldKey
    label: string
    text: string
  }>
}

export type SaveUiState = 'idle' | 'saving' | 'saved' | 'syncing' | 'error'
export type SelectionStatus = 'idle' | 'confirming' | 'confirmed' | 'placeholder' | 'error'

export interface DeckState {
  deckId: string
  slides: Map<string, Record<NotesFieldKey, FieldEntry>>
  /** Last compared/confirmed server updated_at stamp for this deck. */
  updatedAt: string | null
  /** Incremented on each confirmed PATCH acknowledgement. */
  confirmedSaveSeq: number
  /** Incremented on each GET request started for this deck. */
  latestReadSeq: number
  /** Incremented on each explicit confirmed Reload deck for this deck. */
  reloadGen: number
  /** Frame generation currently associated with this deck when on screen. */
  frameGen: number
  /** True after an uncertain result (timeout, lost reply, 5xx, unacked 200) or 404/409 needing fresh read. */
  needsReadBeforeWrite: boolean
  /** Stamp refused by 409; GET returning this exact stamp must not trigger an immediate retry. */
  refusedStamp: string | null
  /** Slides explicitly refused (422/400/401/403/405); rest until their next edit or Retry (CA2-2482 §C.1). */
  refusedSlides: Set<string>
  /** Most recent refusal message kept while any slide remains resting in refusedSlides. */
  refusedLastError: string | null
  /** Slides that hit an uncertain write result; tried LAST after other slides (CA2-2482 §C.1). */
  deferredSlides: string[]
  /** True while single writer for this deck is active. */
  isWriting: boolean
  /** Active GET promise metadata so drain-pre-read coalesces with an already in-flight read of the same context. */
  inFlightRead: {
    saveSeq: number
    frameGen: number
    reloadGen: number
    promise: Promise<'ok' | 'stale' | 'stale_refused_stamp' | 'not_found' | 'error'>
  } | null
  /** Active write promise so confirmed reload and leave flush wait for any in-flight write to settle. */
  inFlightWritePromise: Promise<void> | null
  /** True while an explicit confirmed reload is waiting/fetching. */
  reloading: boolean
  /** True when fresh GET returned 404 (whole deck missing); stops automatic retries (new picture or build reads once more). */
  deckMissing: boolean
  /** Last read or write error message for status/Retry UI. */
  lastError: string | null
  /** True when a valid complete read has succeeded at least once for this deck (since last reload). */
  hasCompletedRead: boolean
  /** Confirmed deleted slides whose unsaved text is kept selectable until dismissed. */
  removedNotices: RemovedSlideNotice[]
  /** Debounce timer (800 ms) for this deck. */
  debounceTimer: ReturnType<typeof setTimeout> | null
  /** Backoff retry timer for this deck. */
  retryTimer: ReturnType<typeof setTimeout> | null
  /** Saved indicator clear timer for this deck. */
  savedIndicatorTimer: ReturnType<typeof setTimeout> | null
  /** Consecutive backoff steps (reset on confirmed save or clean settle). */
  backoffAttempts: number
  /** Whether this save cycle already spent its single immediate 409 retry. */
  immediate409RetryUsed: boolean
  /** Current save status shown when this deck is active. */
  saveState: SaveUiState
  /** Error toast dedup per outage. */
  errorToastShown: boolean
}

function createDeckState(deckId: string, frameGen: number): DeckState {
  return {
    deckId,
    slides: new Map(),
    updatedAt: null,
    confirmedSaveSeq: 0,
    latestReadSeq: 0,
    reloadGen: 0,
    frameGen,
    needsReadBeforeWrite: false,
    refusedStamp: null,
    refusedSlides: new Set(),
    refusedLastError: null,
    deferredSlides: [],
    isWriting: false,
    inFlightRead: null,
    inFlightWritePromise: null,
    reloading: false,
    deckMissing: false,
    lastError: null,
    hasCompletedRead: false,
    removedNotices: [],
    debounceTimer: null,
    retryTimer: null,
    savedIndicatorTimer: null,
    backoffAttempts: 0,
    immediate409RetryUsed: false,
    saveState: 'idle',
    errorToastShown: false,
  }
}

export interface NotesV2ConflictView {
  deckId: string
  slideId: string
  field: NotesFieldKey
  tab: 'script' | 'notes' | 'references'
  fieldLabel: string
  /** 1-based slide number in the current confirmed frame, or null if absent from the frame. */
  frameSlideNumber: number | null
  /** 0-based visual index in the current confirmed frame, or null if absent from the frame. */
  frameVisualIndex: number | null
  /** Exact conflict title, e.g. "Slide 3 · Speaker notes changed elsewhere". */
  title: string
  draftText: string
  serverText: string
  inspectedUpdatedAt: string
  isOnActiveSlide: boolean
}

export interface NotesV2Snapshot {
  presentationId: string | null
  selectionStatus: SelectionStatus
  selectionError: string | null
  confirmedSlideIds: Array<string | null>
  confirmedVisualIndex: number | null
  activeSlideId: string | null
  activeDraft: {
    script: string
    notes: string
    references: string
  }
  activeFieldConflicts: {
    script: NotesV2ConflictView | null
    notes: NotesV2ConflictView | null
    references: NotesV2ConflictView | null
  }
  allConflicts: NotesV2ConflictView[]
  removedNotices: RemovedSlideNotice[]
  saveState: SaveUiState
  lastError: string | null
  deckMissing: boolean
  reloading: boolean
  hasCompletedRead: boolean
  hasUnsavedOrInFlightCurrentDeck: boolean
  hasUnsavedOrInFlightAnyDeck: boolean
  canRetrySync: boolean
  canRetryOrder: boolean
  inputDisabled: boolean
  inputReadOnly: boolean
  waitingForFirstRead: boolean
  isPlaceholderSlide: boolean
  copyableDrafts: Array<{
    slideId: string
    frameSlideNumber: number | null
    field: NotesFieldKey
    label: string
    text: string
  }>
}

export interface DeckVersionStepRelay {
  deckId: string
  before: string
  after: string
  frameGen: number
}

export interface NotesSaveV2ControllerDeps {
  getPresentation: (presentationId: string) => Promise<PresentationNotesReadV2Result>
  updateSlideNarration: (
    presentationId: string,
    slideId: string,
    fields: SlideNarrationFields,
    expectedUpdatedAt: string,
    options?: { keepalive?: boolean; timeoutMs?: number },
  ) => Promise<SlideNarrationUpdateV2Result>
  /** Read live frame state via trusted composeGetState command. */
  readFrameState: () => Promise<unknown>
  /** Relay a verified local PATCH version step once to the exact same current trusted edit frame. */
  relayDeckVersionStep: (step: DeckVersionStepRelay) => void
  /** Optional identity token for the currently mounted edit iframe (must match between dispatch and ack). */
  getCurrentFrameToken?: () => unknown
  /** Navigate the viewer to a 0-based visual index (for conflict "Go to slide" by ID). */
  navigateToVisualIndex?: (visualIndex: number) => void
  onStateChange?: (snapshot: NotesV2Snapshot) => void
  onDirtyChange?: (dirtyAnyDeck: boolean, dirtyCurrentDeck: boolean) => void
  onToast?: (toast: { title: string; description: string; variant?: 'default' | 'destructive' }) => void
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void
  debounceMs?: number
  savedIndicatorMs?: number
}

export interface StructuralMutationHandle {
  succeeded: () => void
  failed: (options: { refused: boolean; ambiguous?: boolean }) => void
}

/**
 * Pure 4-row per-field reconciliation table (Rule 3).
 * Mutates `entry` in place against `storedText`/`storedWire` at `serverStamp`.
 */
export function reconcileFieldAgainstStored(
  field: NotesFieldKey,
  entry: FieldEntry,
  storedText: string,
  storedWire: FieldWireValue,
  serverStamp: string,
): 'clean_match' | 'adopted_unanswered' | 'keep_queued' | 'conflict' {
  // Handle an active Keep-Mine intent first: compare server value against the exact value the user inspected.
  if (entry.keepMineIntent) {
    const intent = entry.keepMineIntent
    entry.keepMineIntent = null
    if (fieldValuesEqual(field, storedWire, fieldWireValue(field, entry.draftText))) {
      entry.baselineKnown = true
      entry.baselineText = storedText
      entry.baselineWireValue = storedWire
      entry.cleanRevision = entry.revision
      entry.dirty = false
      entry.unanswered = []
      entry.conflict = null
      return 'clean_match'
    }
    if (fieldValuesEqual(field, storedWire, intent.expectedServerWire)) {
      // Server still has the exact inspected value: promote it as baseline so Keep mine may write!
      entry.baselineKnown = true
      entry.baselineText = storedText
      entry.baselineWireValue = storedWire
      entry.conflict = null
      entry.dirty = true
      return 'keep_queued'
    }
    // Server changed AGAIN since user inspected the conflict: show the NEW choice!
    entry.conflict = {
      serverText: storedText,
      serverWireValue: storedWire,
      inspectedUpdatedAt: serverStamp,
    }
    entry.dirty = true
    return 'conflict'
  }

  const draftWire = fieldWireValue(field, entry.draftText)

  // Row 1: Stored equals current draft -> mark ONLY the matching revision clean.
  // A GET proves equality but NEVER a local version step.
  if (fieldValuesEqual(field, storedWire, draftWire)) {
    entry.baselineKnown = true
    entry.baselineText = storedText
    entry.baselineWireValue = storedWire
    entry.cleanRevision = entry.revision
    entry.dirty = false
    entry.unanswered = []
    entry.conflict = null
    return 'clean_match'
  }

  // Row 2: Stored equals any unanswered submission for this field -> adopt as baseline, keep later edits queued.
  let matchedSubmissionRev = -1
  for (const sub of entry.unanswered) {
    if (fieldValuesEqual(field, storedWire, sub.wireValue)) {
      if (sub.revision > matchedSubmissionRev) {
        matchedSubmissionRev = sub.revision
      }
    }
  }
  if (matchedSubmissionRev >= 0) {
    entry.baselineKnown = true
    entry.baselineText = storedText
    entry.baselineWireValue = storedWire
    entry.cleanRevision = Math.max(entry.cleanRevision, matchedSubmissionRev)
    entry.unanswered = entry.unanswered.filter((sub) => sub.revision > matchedSubmissionRev)
    entry.conflict = null
    entry.dirty = entry.revision > entry.cleanRevision
    return 'adopted_unanswered'
  }

  // Row 3: Stored equals baseline, OR (baseline unknown AND stored value empty) -> keep current edit queued.
  if (
    (entry.baselineKnown && fieldValuesEqual(field, storedWire, entry.baselineWireValue))
    || (!entry.baselineKnown && isFieldWireValueEmpty(field, storedWire))
  ) {
    entry.baselineKnown = true
    entry.baselineText = storedText
    entry.baselineWireValue = storedWire
    entry.conflict = null
    entry.dirty = true
    return 'keep_queued'
  }

  // Row 4: Anything else -> retain both texts, lock ONLY this field, omit from writes, continue other fields.
  entry.conflict = {
    serverText: storedText,
    serverWireValue: storedWire,
    inspectedUpdatedAt: serverStamp,
  }
  entry.dirty = true
  return 'conflict'
}

const NOTES_V2_FRAME_UNCONFIRMED_MESSAGE =
  'Could not confirm which slide is on screen. Retry to continue editing.'

/** One question to the picture; only the newest one for the same deck and the same frame counts. */
interface FrameQuestion {
  deckId: string
  frameGen: number
  requestSeq: number
  /** The deck GET already went out with the first ask. */
  deckReadRequested: boolean
}

export class NotesSaveV2Controller {
  private readonly deps: NotesSaveV2ControllerDeps
  private readonly setTimer: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
  private readonly clearTimer: (id: ReturnType<typeof setTimeout>) => void
  private readonly debounceMs: number
  private readonly savedIndicatorMs: number

  private readonly decks = new Map<string, DeckState>()
  private disposed = false
  private attemptSeq = 0
  private pageHidden = false

  // Active viewport / frame tracking (Rule 1: picture decides the order)
  private activeDeckId: string | null = null
  private frameGen = 0
  private frameReady = false
  private confirmSeq = 0
  // Waiting for a picture that has no ids yet (CA2-2646 §C). Both timers belong to the newest question only.
  private askAgainTimer: ReturnType<typeof setTimeout> | null = null
  private askAgainLimitTimer: ReturnType<typeof setTimeout> | null = null
  private askAgainWhenOpened = false
  private notesPanelOpen = true
  private selectionStatus: SelectionStatus = 'idle'
  private selectionError: string | null = null
  private confirmedOrder: NotesV2FrameState | null = null
  private structuralInFlightCount = 0
  private pendingNavigationToken = 0
  private activeNavigationToken: number | null = null

  private lastReportedDirtyAny: boolean | null = null
  private lastReportedDirtyCurrent: boolean | null = null

  constructor(deps: NotesSaveV2ControllerDeps) {
    this.deps = deps
    this.setTimer = deps.setTimeoutFn ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
    this.clearTimer = deps.clearTimeoutFn ?? ((id: ReturnType<typeof setTimeout>) => clearTimeout(id))
    this.debounceMs = deps.debounceMs ?? NOTES_V2_DEBOUNCE_MS
    this.savedIndicatorMs = deps.savedIndicatorMs ?? NOTES_V2_SAVED_INDICATOR_MS
  }

  private getOrCreateDeck(deckId: string): DeckState {
    let deck = this.decks.get(deckId)
    if (!deck) {
      deck = createDeckState(deckId, deckId === this.activeDeckId ? this.frameGen : 0)
      this.decks.set(deckId, deck)
    }
    return deck
  }

  private getOrCreateSlideEntries(
    deck: DeckState,
    slideId: string,
  ): Record<NotesFieldKey, FieldEntry> {
    let slide = deck.slides.get(slideId)
    if (!slide) {
      slide = {
        script: createFieldEntry('script'),
        speaker_notes: createFieldEntry('speaker_notes'),
        references: createFieldEntry('references'),
      }
      deck.slides.set(slideId, slide)
    }
    return slide
  }

  private snapshotSlideRevisions(
    entries: Record<NotesFieldKey, FieldEntry>,
  ): SlideRevisionSnapshot {
    return {
      script: entries.script.revision,
      speaker_notes: entries.speaker_notes.revision,
      references: entries.references.revision,
    }
  }

  private slideRevisionsMatch(
    deck: DeckState,
    slideId: string,
    snapshot: SlideRevisionSnapshot,
  ): boolean {
    const curSlide = deck.slides.get(slideId)
    if (!curSlide) return false
    for (const key of NOTES_FIELD_KEYS) {
      if (curSlide[key].revision !== snapshot[key]) return false
    }
    return true
  }

  private isDeckUnsavedOrInFlight(deck: DeckState): boolean {
    if (deck.isWriting || deck.reloading) return true
    for (const fields of deck.slides.values()) {
      for (const key of NOTES_FIELD_KEYS) {
        const e = fields[key]
        if (e.dirty || e.conflict !== null || e.unanswered.length > 0 || e.keepMineIntent !== null) {
          return true
        }
      }
    }
    return false
  }

  private deferSlide(deck: DeckState, slideId: string): void {
    const idx = deck.deferredSlides.indexOf(slideId)
    if (idx >= 0) deck.deferredSlides.splice(idx, 1)
    deck.deferredSlides.push(slideId)
  }

  private removeDeferredSlide(deck: DeckState, slideId: string): void {
    const idx = deck.deferredSlides.indexOf(slideId)
    if (idx >= 0) deck.deferredSlides.splice(idx, 1)
  }

  private pruneSlideErrorTracking(deck: DeckState, slideId: string): void {
    const fields = deck.slides.get(slideId)
    if (!fields) {
      deck.refusedSlides.delete(slideId)
      this.removeDeferredSlide(deck, slideId)
      if (deck.refusedSlides.size === 0) deck.refusedLastError = null
      return
    }
    let hasPending = false
    for (const key of NOTES_FIELD_KEYS) {
      const e = fields[key]
      if (e.dirty || e.conflict !== null || e.unanswered.length > 0 || e.keepMineIntent !== null) {
        hasPending = true
        break
      }
    }
    if (!hasPending) {
      deck.refusedSlides.delete(slideId)
      this.removeDeferredSlide(deck, slideId)
      if (deck.refusedSlides.size === 0) deck.refusedLastError = null
    }
  }

  private isSlideRefusedPending(deck: DeckState, slideId: string): boolean {
    if (!deck.refusedSlides.has(slideId)) return false
    const fields = deck.slides.get(slideId)
    if (!fields) return false
    for (const key of NOTES_FIELD_KEYS) {
      const e = fields[key]
      if (e.dirty && e.conflict === null) return true
    }
    return false
  }

  private hasDeckRefusedPending(deck: DeckState): boolean {
    for (const slideId of deck.refusedSlides) {
      if (this.isSlideRefusedPending(deck, slideId)) return true
    }
    return false
  }

  private hasDeckWritablePending(deck: DeckState): boolean {
    if (deck.reloading || deck.deckMissing) return false
    for (const [slideId, fields] of deck.slides.entries()) {
      if (deck.refusedSlides.has(slideId)) continue
      for (const key of NOTES_FIELD_KEYS) {
        const e = fields[key]
        if (e.keepMineIntent !== null) return true
        if (e.dirty && e.conflict === null) return true
      }
    }
    return false
  }

  private hasNonDeferredWritableSlide(deck: DeckState, excludeSlideIds?: ReadonlySet<string>): boolean {
    if (deck.reloading || deck.deckMissing) return false
    const deferred = new Set(deck.deferredSlides)
    for (const [slideId, fields] of deck.slides.entries()) {
      if (deck.refusedSlides.has(slideId) || deferred.has(slideId)) continue
      if (excludeSlideIds?.has(slideId)) continue
      for (const key of NOTES_FIELD_KEYS) {
        const e = fields[key]
        if (e.keepMineIntent !== null) return true
        if (e.dirty && e.conflict === null) return true
      }
    }
    return false
  }

  private hasUnknownBaselineDirty(deck: DeckState): boolean {
    for (const [slideId, fields] of deck.slides.entries()) {
      if (deck.refusedSlides.has(slideId)) continue
      for (const key of NOTES_FIELD_KEYS) {
        const e = fields[key]
        if (e.dirty && e.conflict === null && !e.baselineKnown) return true
      }
    }
    return false
  }

  private hasDeckConflicts(deck: DeckState): boolean {
    for (const fields of deck.slides.values()) {
      for (const key of NOTES_FIELD_KEYS) {
        if (fields[key].conflict !== null) return true
      }
    }
    return false
  }

  public hasAnyUnsavedOrInFlight(): boolean {
    for (const deck of this.decks.values()) {
      if (this.isDeckUnsavedOrInFlight(deck)) return true
    }
    return false
  }

  public hasDeckUnsavedOrInFlight(deckId: string | null): boolean {
    if (!deckId) return false
    const deck = this.decks.get(deckId)
    return deck ? this.isDeckUnsavedOrInFlight(deck) : false
  }

  public getDeckStateForTest(deckId: string): DeckState | undefined {
    return this.decks.get(deckId)
  }

  private emit(): void {
    if (this.disposed) return
    const snapshot = this.getSnapshot()
    const dirtyAny = snapshot.hasUnsavedOrInFlightAnyDeck
    const dirtyCurrent = snapshot.hasUnsavedOrInFlightCurrentDeck
    if (dirtyAny !== this.lastReportedDirtyAny || dirtyCurrent !== this.lastReportedDirtyCurrent) {
      this.lastReportedDirtyAny = dirtyAny
      this.lastReportedDirtyCurrent = dirtyCurrent
      this.deps.onDirtyChange?.(dirtyAny, dirtyCurrent)
    }
    this.deps.onStateChange?.(snapshot)
  }

  public getSnapshot(): NotesV2Snapshot {
    const deckId = this.activeDeckId
    const deck = deckId ? this.decks.get(deckId) ?? null : null
    const confirmedSlideIds = this.confirmedOrder ? [...this.confirmedOrder.visualSlideIds] : []
    const confirmedVisualIndex = this.confirmedOrder ? this.confirmedOrder.currentVisualIndex : null
    const activeSlideId =
      this.selectionStatus === 'confirmed' && this.confirmedOrder && !this.confirmedOrder.activeIsPlaceholder
        ? this.confirmedOrder.activeSlideId
        : null

    const activeEntries =
      deck && activeSlideId ? deck.slides.get(activeSlideId) ?? null : null

    const activeDraft = {
      script: activeEntries?.script.draftText ?? '',
      notes: activeEntries?.speaker_notes.draftText ?? '',
      references: activeEntries?.references.draftText ?? '',
    }

    const allConflicts: NotesV2ConflictView[] = []
    const activeFieldConflicts: NotesV2Snapshot['activeFieldConflicts'] = {
      script: null,
      notes: null,
      references: null,
    }
    const copyableDrafts: NotesV2Snapshot['copyableDrafts'] = []

    if (deck) {
      for (const [slideId, fields] of deck.slides.entries()) {
        const frameIdx = confirmedSlideIds.indexOf(slideId)
        const frameSlideNumber = frameIdx >= 0 ? frameIdx + 1 : null
        for (const key of NOTES_FIELD_KEYS) {
          const entry = fields[key]
          if (entry.dirty || entry.conflict !== null) {
            copyableDrafts.push({
              slideId,
              frameSlideNumber,
              field: key,
              label: fieldDisplayLabel(key),
              text: entry.draftText,
            })
          }
          if (entry.conflict) {
            const label = fieldDisplayLabel(key)
            const tab = fieldKeyToTabKey(key)
            const title =
              frameSlideNumber !== null
                ? `Slide ${frameSlideNumber} · ${label} changed elsewhere`
                : `${label} changed elsewhere`
            const view: NotesV2ConflictView = {
              deckId: deck.deckId,
              slideId,
              field: key,
              tab,
              fieldLabel: label,
              frameSlideNumber,
              frameVisualIndex: frameIdx >= 0 ? frameIdx : null,
              title,
              draftText: entry.draftText,
              serverText: entry.conflict.serverText,
              inspectedUpdatedAt: entry.conflict.inspectedUpdatedAt,
              isOnActiveSlide: activeSlideId !== null && slideId === activeSlideId,
            }
            allConflicts.push(view)
            if (view.isOnActiveSlide) {
              activeFieldConflicts[tab] = view
            }
          }
        }
      }
    }

    const saveState: SaveUiState = deck ? deck.saveState : 'idle'
    const deckMissing = Boolean(deck?.deckMissing)
    const reloading = Boolean(deck?.reloading)
    const hasCompletedRead = Boolean(deck?.hasCompletedRead)
    const lastError = deck?.lastError ?? null
    const hasUnsavedCurrent = deck ? this.isDeckUnsavedOrInFlight(deck) : false
    const hasUnsavedAny = this.hasAnyUnsavedOrInFlight()

    const isPlaceholderSlide = this.selectionStatus === 'placeholder'
    const canRetryOrder = Boolean(deckId && this.selectionStatus === 'error')
    const canRetrySync = Boolean(
      deck
      && (deck.deckMissing
        || deck.saveState === 'error'
        || deck.lastError !== null
        || deck.needsReadBeforeWrite
        || this.hasDeckRefusedPending(deck)),
    )

    // CA2-2482 §C.3, §C.4, §C.7:
    // - Hard disable ONLY for missing deck, placeholder slide (calm grey without Retry), or order error.
    // - Short waits (selection confirming, structural op, new picture, reload) AND before first good read
    //   use readOnly (NOT disabled) so the cursor stays; before first good read shows "Loading notes…".
    const waitingForFirstRead = Boolean(
      deckId
      && !hasCompletedRead
      && !deckMissing
      && !reloading
      && this.selectionStatus !== 'error'
      && !isPlaceholderSlide,
    )
    const inputDisabled =
      !deckId
      || this.selectionStatus === 'error'
      || isPlaceholderSlide
      || deckMissing
    const inputReadOnly =
      !inputDisabled
      && (this.selectionStatus === 'confirming'
        || reloading
        || !hasCompletedRead
        || !activeSlideId)

    return {
      presentationId: deckId,
      selectionStatus: this.selectionStatus,
      selectionError: this.selectionError,
      confirmedSlideIds,
      confirmedVisualIndex,
      activeSlideId,
      activeDraft,
      activeFieldConflicts,
      allConflicts,
      removedNotices: deck ? deck.removedNotices.map((n) => ({ ...n, fields: n.fields.map((f) => ({ ...f })) })) : [],
      saveState,
      lastError,
      deckMissing,
      reloading,
      hasCompletedRead,
      hasUnsavedOrInFlightCurrentDeck: hasUnsavedCurrent,
      hasUnsavedOrInFlightAnyDeck: hasUnsavedAny,
      canRetrySync,
      canRetryOrder,
      inputDisabled,
      inputReadOnly,
      waitingForFirstRead,
      isPlaceholderSlide,
      copyableDrafts,
    }
  }

  // ==========================================================================
  // Rule 1: Frame & Lifecycle Coordination
  // ==========================================================================

  /**
   * Switch active deck (e.g. presentationId prop changed).
   * Keeps the previous deck completely isolated and triggers flush if it has pending work.
   */
  public setActiveDeck(nextDeckId: string | null, options?: { ready?: boolean }): void {
    if (this.disposed) return
    const prevDeckId = this.activeDeckId
    if (prevDeckId === nextDeckId) {
      if (options?.ready !== undefined && options.ready !== this.frameReady) {
        this.frameReady = options.ready
        if (nextDeckId && this.frameReady) {
          void this.confirmFrame('ready', { alsoReadDeck: true })
        }
      }
      return
    }

    // Flush the outgoing deck's debounced timer straight away (isolated on its own DeckState!)
    if (prevDeckId) {
      const prevDeck = this.decks.get(prevDeckId)
      if (prevDeck) {
        if (prevDeck.debounceTimer !== null) {
          this.clearTimer(prevDeck.debounceTimer)
          prevDeck.debounceTimer = null
        }
        if (this.hasDeckWritablePending(prevDeck)) {
          void this.drainDeck(prevDeckId)
        } else if (
          !prevDeck.hasCompletedRead
          && !prevDeck.needsReadBeforeWrite
          && prevDeck.retryTimer !== null
        ) {
          // CA2-2488 §B.2: Stop first-read backoff when the deck leaves the screen.
          this.clearTimer(prevDeck.retryTimer)
          prevDeck.retryTimer = null
        }
      }
    }

    this.activeDeckId = nextDeckId
    this.frameGen += 1
    this.confirmSeq += 1
    this.stopAskingAgain()
    this.confirmedOrder = null
    this.selectionError = null
    this.structuralInFlightCount = 0
    this.activeNavigationToken = null
    this.frameReady = Boolean(options?.ready)

    if (!nextDeckId) {
      this.selectionStatus = 'idle'
      this.emit()
      return
    }

    const nextDeck = this.getOrCreateDeck(nextDeckId)
    nextDeck.frameGen = this.frameGen
    this.selectionStatus = 'confirming'
    this.emit()

    if (this.frameReady) {
      void this.confirmFrame('deck-switch', { alsoReadDeck: true, forceReadEvenIfMissing: true })
    } else {
      // Even before iframe ready, kick off initial deck GET if not yet read so texts are ready.
      if (!nextDeck.hasCompletedRead) {
        void this.fetchDeck(nextDeckId, { reason: 'initial', forceEvenIfMissing: true })
      }
    }
  }

  /**
   * Called when the editing iframe loads / becomes ready (new frame lifetime or automatic URL change).
   * NEVER discards drafts or conflicts — a new frame confirms its own selection and refreshes clean fields.
   * CA2-2482 §C.5: 404 is not final — a new picture reads once more (no timer).
   */
  public onFrameReady(reason: 'ready' | 'automatic-refresh' = 'ready'): void {
    if (this.disposed) return
    this.frameReady = true
    this.frameGen += 1
    this.confirmSeq += 1
    this.stopAskingAgain()
    this.confirmedOrder = null
    this.selectionError = null
    this.structuralInFlightCount = 0
    this.activeNavigationToken = null

    if (!this.activeDeckId) {
      this.selectionStatus = 'idle'
      this.emit()
      return
    }

    const deck = this.getOrCreateDeck(this.activeDeckId)
    deck.frameGen = this.frameGen
    this.selectionStatus = 'confirming'
    this.emit()

    void this.confirmFrame(reason, { alsoReadDeck: true, forceReadEvenIfMissing: true })
  }

  /**
   * Called when approvedIframeNavigationUrl changes on the SAME deck (automatic refresh / chat reload).
   * Increments frame generation and locks readOnly until the new frame loads and confirms its own selection.
   * NEVER clears drafts or conflicts!
   */
  public onAutomaticFrameAddressChange(isReadyNow = false): void {
    if (this.disposed) return
    this.frameGen += 1
    this.confirmSeq += 1
    this.stopAskingAgain()
    this.confirmedOrder = null
    this.selectionError = null
    this.structuralInFlightCount = 0
    this.activeNavigationToken = null
    this.frameReady = isReadyNow
    if (this.activeDeckId) {
      const deck = this.getOrCreateDeck(this.activeDeckId)
      deck.frameGen = this.frameGen
      this.selectionStatus = 'confirming'
      this.emit()
      if (isReadyNow) {
        void this.confirmFrame('automatic-refresh', { alsoReadDeck: true, forceReadEvenIfMissing: true })
      }
    } else {
      this.selectionStatus = 'idle'
      this.emit()
    }
  }

  /**
   * Called when Director slideStructure / build / chat updates arrive.
   * NEVER reassigns activeSlideId from slideStructure or slide count!
   * CA2-2482 §C.4: Keep the confirmed slide and keep the box OPEN until the picture answers differently.
   * CA2-2482 §C.5: 404 is not final — a build/chat message reads once more (no timer).
   */
  public onBuildOrChatChange(): void {
    if (this.disposed || !this.activeDeckId) return
    if (this.frameReady && this.structuralInFlightCount === 0 && this.activeNavigationToken === null) {
      void this.confirmFrame('build-or-chat', {
        alsoReadDeck: true,
        lockWhileConfirming: false,
        forceReadEvenIfMissing: true,
      })
    } else {
      void this.fetchDeck(this.activeDeckId, {
        reason: 'build-or-chat',
        forceEvenIfMissing: true,
      })
    }
  }

  /**
   * Called before dispatching goToSlide from the viewer.
   * Freezes input while navigating and suppresses stale intermediate confirm replies.
   */
  public beginSelectionChange(): number {
    this.pendingNavigationToken += 1
    const token = this.pendingNavigationToken
    this.activeNavigationToken = token
    this.confirmSeq += 1
    this.stopAskingAgain()
    if (this.activeDeckId) {
      this.selectionStatus = 'confirming'
      this.selectionError = null
      this.emit()
    }
    return token
  }

  /**
   * Called after goToSlide settles (or on an external selection change reported by the frame).
   */
  public confirmSelectionChange(navigationToken?: number): void {
    if (this.disposed || !this.activeDeckId) return
    if (navigationToken !== undefined) {
      if (this.activeNavigationToken !== navigationToken) return
      this.activeNavigationToken = null
    } else if (this.activeNavigationToken !== null) {
      // A goToSlide navigation is currently in flight; wait for its completion confirm.
      return
    }
    if (this.structuralInFlightCount > 0) return
    if (!this.frameReady) {
      this.selectionStatus = 'confirming'
      this.emit()
      return
    }
    void this.confirmFrame('selection', { alsoReadDeck: false })
  }

  /**
   * Called when a structural viewer command starts (move, add, duplicate, delete).
   * Freezes input during uncertain selection, keeps drafts, and NEVER blocks slide movement.
   */
  public beginStructuralChange(
    kind: 'move' | 'add' | 'duplicate' | 'delete',
  ): StructuralMutationHandle {
    const startDeckId = this.activeDeckId
    const startFrameGen = this.frameGen
    const previousConfirmed: NotesV2FrameState | null = this.confirmedOrder
      ? {
          ...this.confirmedOrder,
          visualSlideIds: [...this.confirmedOrder.visualSlideIds],
        }
      : null
    const previousStatus = this.selectionStatus
    const previousError = this.selectionError
    const wasAskingAgain = this.isAskingAgain()
    let settled = false

    this.structuralInFlightCount += 1
    this.confirmSeq += 1
    this.stopAskingAgain()
    const startConfirmSeq = this.confirmSeq

    if (this.activeDeckId) {
      this.selectionStatus = 'confirming'
      this.selectionError = null
      this.emit()
    }

    return {
      succeeded: () => {
        if (settled) return
        settled = true
        this.structuralInFlightCount = Math.max(0, this.structuralInFlightCount - 1)
        if (this.disposed) return
        // If frame changed or deck changed or a newer structural mutation superseded us, ignore.
        if (this.activeDeckId !== startDeckId || this.frameGen !== startFrameGen) return
        if (this.structuralInFlightCount > 0 || this.confirmSeq !== startConfirmSeq) return
        void this.confirmFrame(kind, { alsoReadDeck: true })
      },
      failed: ({ refused, ambiguous }) => {
        if (settled) return
        settled = true
        this.structuralInFlightCount = Math.max(0, this.structuralInFlightCount - 1)
        if (this.disposed) return
        if (this.activeDeckId !== startDeckId || this.frameGen !== startFrameGen) return
        if (this.structuralInFlightCount > 0 || this.confirmSeq !== startConfirmSeq) return

        if (refused && !ambiguous) {
          if (wasAskingAgain) {
            // The picture had no ids yet when the command started: go on asking instead of giving up.
            void this.confirmFrame(`${kind}-recovery`, { alsoReadDeck: false })
            return
          }
          // Rule 1: On refusal retain previous confirmed selection if frame is unchanged.
          // Never claim confirmed if selection was NOT previously confirmed!
          if ((previousStatus === 'confirmed' || previousStatus === 'placeholder') && previousConfirmed) {
            this.confirmedOrder = previousConfirmed
            this.selectionStatus = previousStatus
            this.selectionError = null
          } else {
            this.confirmedOrder = null
            this.selectionStatus = 'error'
            this.selectionError = previousError ?? 'Could not confirm which slide is shown.'
          }
          this.emit()
          return
        }

        // Ambiguous failure or timeout: read the actual frame again to be certain.
        void this.confirmFrame(`${kind}-recovery`, { alsoReadDeck: false })
      },
    }
  }

  /**
   * Request `composeGetState` from the trusted viewer command path and validate via
   * `parseNotesV2FrameState` (accepts placeholders; leaves `lib/studio-native-slide-order.ts` untouched).
   * Tagged with (deckId, frameGen, requestSeq); late replies ignored.
   */
  public async confirmFrame(
    reason: string,
    options?: {
      alsoReadDeck?: boolean
      lockWhileConfirming?: boolean
      forceReadEvenIfMissing?: boolean
    },
  ): Promise<boolean> {
    if (this.disposed || !this.activeDeckId) return false
    const deckId = this.activeDeckId
    const frameGen = this.frameGen
    const requestSeq = ++this.confirmSeq
    this.stopAskingAgain()

    const keepCurrentWithoutLocking =
      options?.lockWhileConfirming === false
      && (this.selectionStatus === 'confirmed' || this.selectionStatus === 'placeholder')
      && this.confirmedOrder !== null

    if (!keepCurrentWithoutLocking) {
      this.selectionStatus = 'confirming'
      this.selectionError = null
      this.emit()
    }

    const deck = this.getOrCreateDeck(deckId)
    if (options?.alsoReadDeck && !deck.reloading) {
      void this.fetchDeck(deckId, {
        reason,
        forceEvenIfMissing: options.forceReadEvenIfMissing,
      })
    }

    return this.askFrame(
      { deckId, frameGen, requestSeq, deckReadRequested: Boolean(options?.alsoReadDeck) },
      0,
    )
  }

  /**
   * One question to the picture. `attempt` counts the unfinished answers this question already got;
   * asking again never reads the deck from Layout a second time.
   */
  private async askFrame(question: FrameQuestion, attempt: number): Promise<boolean> {
    let receipt: unknown = null
    let failedMessage: string | null = null
    try {
      receipt = await this.deps.readFrameState()
    } catch (error) {
      failedMessage = error instanceof Error ? error.message : 'Slide identity request failed'
    }

    // Ignore late or retired replies (different deck, frame generation, or superseded request number).
    if (!this.isNewestQuestion(question)) return false

    const order = parseNotesV2FrameState(receipt)
    if (!order) {
      if (failedMessage === null && isNotesV2FrameStillPainting(receipt)) {
        this.askAgainLater(question, attempt)
        return false
      }
      this.giveUpOnFrame(
        failedMessage
          ? `Could not confirm the slide on screen (${failedMessage}).`
          : NOTES_V2_FRAME_UNCONFIRMED_MESSAGE,
      )
      return false
    }

    this.stopAskingAgain()
    this.confirmedOrder = order
    this.selectionStatus = order.activeIsPlaceholder ? 'placeholder' : 'confirmed'
    this.selectionError = null
    this.emit()

    // Ensure at least one initial deck GET has been requested for this deck.
    const deck = this.getOrCreateDeck(question.deckId)
    if (!deck.hasCompletedRead && !deck.reloading && !deck.deckMissing && !question.deckReadRequested) {
      void this.fetchDeck(question.deckId, { reason: 'after-confirm' })
    }
    return true
  }

  private isNewestQuestion(question: FrameQuestion): boolean {
    return (
      !this.disposed
      && this.activeDeckId === question.deckId
      && this.frameGen === question.frameGen
      && this.confirmSeq === question.requestSeq
    )
  }

  private giveUpOnFrame(message: string): void {
    this.stopAskingAgain()
    this.confirmedOrder = null
    this.selectionStatus = 'error'
    this.selectionError = message
    this.emit()
  }

  /** The picture has no ids yet: keep the field locked and the text, and ask the same question again later. */
  private askAgainLater(question: FrameQuestion, attempt: number): void {
    const alreadyWaiting = this.selectionStatus === 'confirming' && this.confirmedOrder === null
    this.confirmedOrder = null
    this.selectionStatus = 'confirming'
    this.selectionError = null
    if (!alreadyWaiting) this.emit()

    if (!this.notesPanelOpen) {
      this.stopAskingAgain()
      this.askAgainWhenOpened = true
      return
    }
    if (this.askAgainLimitTimer === null) {
      this.askAgainLimitTimer = this.setTimer(() => {
        this.askAgainLimitTimer = null
        if (!this.isNewestQuestion(question)) return
        this.confirmSeq += 1 // an answer still on its way no longer counts
        this.giveUpOnFrame(NOTES_V2_FRAME_UNCONFIRMED_MESSAGE)
      }, NOTES_V2_ASK_AGAIN_LIMIT_MS)
    }
    this.askAgainTimer = this.setTimer(() => {
      this.askAgainTimer = null
      if (!this.isNewestQuestion(question)) return
      void this.askFrame(question, attempt + 1)
    }, NOTES_V2_ASK_AGAIN_MS[Math.min(attempt, NOTES_V2_ASK_AGAIN_MS.length - 1)])
  }

  private isAskingAgain(): boolean {
    return this.askAgainLimitTimer !== null || this.askAgainWhenOpened
  }

  private stopAskingAgain(): void {
    this.askAgainWhenOpened = false
    if (this.askAgainTimer !== null) {
      this.clearTimer(this.askAgainTimer)
      this.askAgainTimer = null
    }
    if (this.askAgainLimitTimer !== null) {
      this.clearTimer(this.askAgainLimitTimer)
      this.askAgainLimitTimer = null
    }
  }

  /** A closed notes panel asks nothing again; opening it takes the question up once more. */
  public setNotesPanelOpen(open: boolean): void {
    if (this.disposed || this.notesPanelOpen === open) return
    this.notesPanelOpen = open
    if (!this.isAskingAgain()) return
    if (!open) {
      this.confirmSeq += 1
      this.stopAskingAgain()
      this.askAgainWhenOpened = true
    } else {
      void this.confirmFrame('panel-open', { alsoReadDeck: false })
    }
  }

  public retryFrameConfirmation(): void {
    if (this.disposed || !this.activeDeckId) return
    void this.confirmFrame('retry', { alsoReadDeck: true, forceReadEvenIfMissing: true })
  }

  // ==========================================================================
  // User Editing (increment revision, 800 ms debounce, stable ID only)
  // ==========================================================================

  public editActiveField(field: NotesFieldKey, value: string): boolean {
    if (this.disposed) return false
    if (
      !this.activeDeckId
      || this.selectionStatus !== 'confirmed'
      || !this.confirmedOrder
      || this.confirmedOrder.activeIsPlaceholder
    ) {
      return false
    }
    const deck = this.decks.get(this.activeDeckId)
    // CA2-2482 §C.7: Before the first good read the box is readOnly and rejects UI edits.
    if (!deck || deck.reloading || deck.deckMissing || !deck.hasCompletedRead) return false
    const slideId = this.confirmedOrder.activeSlideId
    if (!slideId) return false
    return this.editField(this.activeDeckId, slideId, field, value)
  }

  public editField(deckId: string, slideId: string, field: NotesFieldKey, value: string): boolean {
    if (this.disposed || !deckId || !slideId) return false
    const deck = this.getOrCreateDeck(deckId)
    if (deck.reloading || deck.deckMissing) return false

    const slide = this.getOrCreateSlideEntries(deck, slideId)
    const entry = slide[field]

    entry.draftText = value
    entry.revision += 1
    entry.dirty = true
    // CA2-2482 §C.1: A new edit on a previously refused slide wakes it up to send again.
    if (deck.refusedSlides.delete(slideId) && deck.refusedSlides.size === 0) {
      deck.refusedLastError = null
    }
    // If the user edits a field that was previously in a keepMineIntent, clear stale intent
    // (the field remains locked if conflict !== null so they can explicitly click Keep mine).
    if (entry.conflict !== null) {
      entry.keepMineIntent = null
    }

    // Cancel any "Saved" fade timer on new edit.
    if (deck.savedIndicatorTimer !== null) {
      this.clearTimer(deck.savedIndicatorTimer)
      deck.savedIndicatorTimer = null
    }
    if (deck.saveState === 'saved') {
      deck.saveState = 'idle'
    }
    deck.immediate409RetryUsed = false

    this.emit()

    // Only schedule debounced save if this field is NOT locked in a conflict
    // (or if other unlocked fields on this deck are dirty).
    if (entry.conflict === null) {
      this.scheduleDebounce(deckId)
    }
    return true
  }

  private scheduleDebounce(deckId: string): void {
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading || deck.deckMissing) return
    if (deck.debounceTimer !== null) {
      this.clearTimer(deck.debounceTimer)
      deck.debounceTimer = null
    }
    const expectedReloadGen = deck.reloadGen
    deck.debounceTimer = this.setTimer(() => {
      deck.debounceTimer = null
      if (this.disposed || deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) {
        return
      }
      void this.drainDeck(deckId)
    }, this.debounceMs)
  }

  private scheduleBackoffRetry(deckId: string, baseMs: number): void {
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading || deck.deckMissing) return
    if (deck.retryTimer !== null) {
      this.clearTimer(deck.retryTimer)
      deck.retryTimer = null
    }
    // CA2-2482 §C.8: Exponential backoff grows up to 30,000 ms (NOT 2,000 ms).
    const delay = Math.min(
      NOTES_V2_MAX_BACKOFF_MS,
      baseMs * Math.pow(2, Math.min(deck.backoffAttempts, 6)),
    )
    deck.backoffAttempts += 1
    const expectedReloadGen = deck.reloadGen
    deck.retryTimer = this.setTimer(() => {
      deck.retryTimer = null
      if (this.disposed || deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) {
        return
      }
      if (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite) {
        void this.drainDeck(deckId)
      } else if (!deck.hasCompletedRead && this.activeDeckId === deckId) {
        // CA2-2488 §B.2: While a deck on screen has never been read well, auto-retry the first read.
        void this.fetchDeck(deckId, { reason: 'initial-read-retry' })
      }
    }, delay)
  }

  // ==========================================================================
  // Rule 2: Authoritative Deck Read (discard stale, compare ALL pending fields)
  // ==========================================================================

  public async fetchDeck(
    deckId: string,
    options?: {
      reason?: string
      forceEvenIfMissing?: boolean
      allowCoalesce?: boolean
      allowDuringLeave?: boolean
    },
  ): Promise<'ok' | 'stale' | 'stale_refused_stamp' | 'not_found' | 'error'> {
    if (this.disposed && !options?.allowDuringLeave) return 'stale'
    const deck = this.getOrCreateDeck(deckId)
    if (deck.reloading && options?.reason !== 'confirmed-reload') return 'stale'
    if (deck.deckMissing && !options?.forceEvenIfMissing) return 'not_found'

    // If caller only needs an initial read (not a fresh post-409/structural read) and an identical
    // read is already in flight for the exact same (saveSeq, frameGen, reloadGen), coalesce onto it.
    if (
      options?.allowCoalesce
      && deck.inFlightRead
      && deck.inFlightRead.saveSeq === deck.confirmedSaveSeq
      && deck.inFlightRead.frameGen === deck.frameGen
      && deck.inFlightRead.reloadGen === deck.reloadGen
    ) {
      return deck.inFlightRead.promise
    }

    // Rule 2: Record confirmed-save counter, frame generation, reload generation, and read number at GET start.
    const startSaveSeq = deck.confirmedSaveSeq
    const startFrameGen = deck.frameGen
    const startReloadGen = deck.reloadGen
    const readSeq = ++deck.latestReadSeq

    const runRead = async (): Promise<'ok' | 'stale' | 'stale_refused_stamp' | 'not_found' | 'error'> => {
      const result = await this.deps.getPresentation(deckId)

      // Discard entire reply if context retired (confirmed reload or frame change) or superseded by newer GET.
      if (deck.reloadGen !== startReloadGen) return 'stale'
      if (deck.latestReadSeq !== readSeq) return 'stale'
      if (deck.frameGen !== startFrameGen) {
        // Frame generation moved while GET was in flight: discard and re-read if still active/needed.
        if (!this.disposed && this.activeDeckId === deckId && !deck.reloading) {
          void this.fetchDeck(deckId, { reason: 'after-retired-frame-get' })
        }
        return 'stale'
      }
      if (deck.confirmedSaveSeq !== startSaveSeq) {
        // Rule 2: Overtaken by an acknowledged save -> discard ENTIRE reply including stamp!
        // Request one fresh read if still needed (e.g. structural refresh or needsReadBeforeWrite).
        const stillNeedsFreshRead =
          deck.needsReadBeforeWrite
          || options?.reason === 'move'
          || options?.reason === 'add'
          || options?.reason === 'duplicate'
          || options?.reason === 'delete'
          || options?.reason === 'build-or-chat'
          || options?.reason === 'automatic-refresh'
          || options?.reason === 'ready'
          || options?.reason === 'retry'
          || options?.reason === 'external-write'
        if (!this.disposed && stillNeedsFreshRead && !deck.reloading) {
          void this.fetchDeck(deckId, { reason: 'after-overtaken-get' })
        }
        return 'stale'
      }

      if (result.kind === 'not_found') {
        // Rule 4: Whole deck missing -> stop automatic retries, keep drafts selectable to copy, offer Retry.
        deck.deckMissing = true
        deck.lastError = 'This deck could not be found. Your drafts were kept so you can copy them.'
        deck.saveState = 'error'
        if (deck.debounceTimer !== null) {
          this.clearTimer(deck.debounceTimer)
          deck.debounceTimer = null
        }
        if (deck.retryTimer !== null) {
          this.clearTimer(deck.retryTimer)
          deck.retryTimer = null
        }
        this.emit()
        return 'not_found'
      }

      const failRead = (message: string): 'error' => {
        // Incomplete or failed read NEVER proves deletion!
        // Preserve ALL fields, unanswered attempts, conflicts, dirty count, active selection,
        // beforeunload, updatedAt, refusedStamp, and needsReadBeforeWrite!
        deck.lastError = message
        deck.saveState = 'error'
        // CA2-2488 §B.2: While a deck on screen has never been read well, read again with
        // exponential backoff up to 30 s; stop when the person leaves or a read succeeds.
        if (
          !this.disposed
          && !options?.allowDuringLeave
          && !deck.hasCompletedRead
          && !deck.reloading
          && !deck.deckMissing
          && !deck.isWriting
          && this.activeDeckId === deckId
        ) {
          this.scheduleBackoffRetry(deckId, NOTES_V2_ERROR_BACKOFF_BASE_MS)
        }
        this.emit()
        return 'error'
      }

      if (result.kind === 'error') {
        return failRead(
          result.timedOut
            ? 'Timed out reading notes from server.'
            : result.message || 'Could not load notes from server.',
        )
      }

      // ORDER-LEAD ("An incomplete read is not a deletion") + CA2-2482 §C.6:
      // Validate the entire presentation reply and build the complete unique slide_id map
      // BEFORE changing ANY field, stamp, deckMissing, or removal notice!
      // Never skip an unreadable row or overwrite a duplicate map entry!
      const presentation = result.presentation
      if (
        result.status !== 200
        || !validatePresentationPayloadForNotesV2(presentation, deckId)
      ) {
        return failRead('Incomplete presentation payload')
      }
      const serverStamp = presentation.updated_at as string
      const rawSlides = presentation.slides as Array<Record<string, any>>
      const serverSlidesById = new Map<string, ExtractedStoredSlide>()
      for (let i = 0; i < rawSlides.length; i += 1) {
        const raw = rawSlides[i]
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          return failRead('Incomplete presentation payload')
        }
        const extracted = extractStoredSlideFields(raw)
        if (!extracted || serverSlidesById.has(extracted.slideId)) {
          return failRead('Incomplete presentation payload')
        }
        serverSlidesById.set(extracted.slideId, extracted)
      }

      // Rule 2: If GET still returns the exact stamp refused by 409, do NOT retry that write!
      if (deck.refusedStamp !== null && serverStamp === deck.refusedStamp) {
        deck.deckMissing = false
        deck.lastError = null
        deck.saveState = 'syncing'
        this.emit()
        return 'stale_refused_stamp'
      }

      // Complete, validated deck read succeeded.
      deck.deckMissing = false
      deck.lastError = null

      // Rule 4 + CA2-2482 §C.6: Fresh complete validated deck read (every slide has a unique valid ID)
      // confirming slide deletion -> stop that ID's writes, remove its locks and dirty count,
      // and show "Slide removed. Your text was not saved." with selectable unsaved text until dismissed.
      for (const [existingSlideId, fields] of [...deck.slides.entries()]) {
        if (serverSlidesById.has(existingSlideId)) continue
        const unsavedFields: RemovedSlideNotice['fields'] = []
        for (const key of NOTES_FIELD_KEYS) {
          const entry = fields[key]
          if (entry.dirty || entry.conflict !== null || entry.unanswered.length > 0) {
            unsavedFields.push({
              field: key,
              label: fieldDisplayLabel(key),
              text: entry.draftText,
            })
          }
        }
        deck.slides.delete(existingSlideId)
        deck.refusedSlides.delete(existingSlideId)
        this.removeDeferredSlide(deck, existingSlideId)
        if (deck.refusedSlides.size === 0) deck.refusedLastError = null
        if (unsavedFields.length > 0) {
          const existingIdx = deck.removedNotices.findIndex((n) => n.slideId === existingSlideId)
          if (existingIdx >= 0) {
            deck.removedNotices[existingIdx] = { slideId: existingSlideId, fields: unsavedFields }
          } else {
            deck.removedNotices.push({ slideId: existingSlideId, fields: unsavedFields })
          }
        }
      }

      // Rule 2 & Rule 3: Compare EVERY pending field on EVERY slide BEFORE adopting the server stamp!
      // (Synchronous after await, rechecking current revision & draftText on every field.)
      for (const [slideId, storedSlide] of serverSlidesById.entries()) {
        const slideEntries = this.getOrCreateSlideEntries(deck, slideId)
        for (const key of NOTES_FIELD_KEYS) {
          const entry = slideEntries[key]
          const storedText = key === 'references' ? storedSlide.referencesText : storedSlide[key]
          const storedWire: FieldWireValue = key === 'references' ? storedSlide.references : storedSlide[key]
          const isPending =
            entry.dirty
            || entry.conflict !== null
            || entry.unanswered.length > 0
            || entry.keepMineIntent !== null

          if (!isPending) {
            entry.baselineKnown = true
            entry.baselineText = storedText
            entry.baselineWireValue = storedWire
            entry.draftText = storedText
            entry.cleanRevision = entry.revision
            entry.dirty = false
            entry.conflict = null
          } else {
            reconcileFieldAgainstStored(key, entry, storedText, storedWire, serverStamp)
          }
        }
        this.pruneSlideErrorTracking(deck, slideId)
      }

      // Adopt the compared server stamp AFTER comparing every pending field on every slide.
      deck.updatedAt = serverStamp
      deck.refusedStamp = null
      deck.needsReadBeforeWrite = false
      deck.hasCompletedRead = true

      if (!this.hasDeckWritablePending(deck) && !deck.isWriting) {
        if (deck.deferredSlides.length === 0) {
          deck.backoffAttempts = 0
          if (deck.retryTimer !== null) {
            this.clearTimer(deck.retryTimer)
            deck.retryTimer = null
          }
        }
        if (this.hasDeckRefusedPending(deck)) {
          deck.saveState = 'error'
          deck.lastError = deck.refusedLastError ?? 'Some notes could not be saved.'
        } else if (deck.saveState === 'error' || deck.saveState === 'syncing') {
          deck.saveState = 'idle'
        }
      }

      this.emit()

      // If clean/safe pending edits exist and writer is idle (and no debounce timer is waiting), drain.
      if (
        !this.disposed
        && !deck.isWriting
        && !deck.reloading
        && !deck.deckMissing
        && deck.debounceTimer === null
        && this.hasDeckWritablePending(deck)
        && options?.reason !== 'drain-pre-read'
        && options?.reason !== 'drain-409'
        && options?.reason !== 'drain-404'
        && options?.reason !== 'keep-mine-read'
        && options?.reason !== 'leave-pre-read'
        && options?.reason !== 'leave-409'
        && options?.reason !== 'leave-404'
        && options?.reason !== 'leave-keep-mine-read'
      ) {
        void this.drainDeck(deckId)
      }

      return 'ok'
    }

    const readPromise = runRead().finally(() => {
      if (deck.inFlightRead?.promise === readPromise) {
        deck.inFlightRead = null
      }
    })
    deck.inFlightRead = {
      saveSeq: startSaveSeq,
      frameGen: startFrameGen,
      reloadGen: startReloadGen,
      promise: readPromise,
    }
    return readPromise
  }

  // ==========================================================================
  // Single Writer Per Deck (Rule 2, Rule 3, Existing Save Contract)
  // ==========================================================================

  private buildSlideJob(
    deck: DeckState,
    slideId: string,
    entries: Record<NotesFieldKey, FieldEntry>,
  ): {
    slideId: string
    fields: SlideNarrationFields
    sentFields: Array<{
      field: NotesFieldKey
      draftText: string
      wireValue: FieldWireValue
      revision: number
      attemptId: number
    }>
    requiresKeepMineRead: boolean
  } | null {
    // If any field on this slide has a keepMineIntent waiting for stamp/value check, handle it first.
    for (const key of NOTES_FIELD_KEYS) {
      const e = entries[key]
      if (e.keepMineIntent) {
        const intent = e.keepMineIntent
        const needsRead =
          deck.needsReadBeforeWrite
          || !deck.updatedAt
          || deck.updatedAt !== intent.expectedInspectedStamp
        if (needsRead) {
          return { slideId, fields: {}, sentFields: [], requiresKeepMineRead: true }
        }
        // Current stamp matches inspected stamp exactly: promote inspected value as baseline and unlock!
        e.baselineKnown = true
        e.baselineText = intent.expectedServerText
        e.baselineWireValue = intent.expectedServerWire
        e.conflict = null
        e.keepMineIntent = null
        e.dirty = !fieldValuesEqual(key, intent.expectedServerWire, fieldWireValue(key, e.draftText))
        if (!e.dirty) {
          e.cleanRevision = e.revision
          e.unanswered = []
        }
      }
    }

    const payload: SlideNarrationFields = {}
    const sentFields: Array<{
      field: NotesFieldKey
      draftText: string
      wireValue: FieldWireValue
      revision: number
      attemptId: number
    }> = []

    for (const key of NOTES_FIELD_KEYS) {
      const entry = entries[key]
      if (!entry.dirty || entry.conflict !== null) continue
      const wire = fieldWireValue(key, entry.draftText)
      if (key === 'script') payload.script = wire as string
      else if (key === 'speaker_notes') payload.speaker_notes = wire as string
      else payload.references = wire as string[]
      sentFields.push({
        field: key,
        draftText: entry.draftText,
        wireValue: wire,
        revision: entry.revision,
        attemptId: ++this.attemptSeq,
      })
    }

    if (sentFields.length > 0) {
      return { slideId, fields: payload, sentFields, requiresKeepMineRead: false }
    }
    return null
  }

  /**
   * CA2-2482 §C.1: One bad slide never holds the others.
   * - Skips slides resting in `deck.refusedSlides` (until their next edit or Retry).
   * - Tries non-deferred slides FIRST, and `deck.deferredSlides` (after uncertain errors) LAST!
   */
  private pickNextSafeSlideJob(
    deck: DeckState,
    excludeSlideIds?: ReadonlySet<string>,
  ): {
    slideId: string
    fields: SlideNarrationFields
    sentFields: Array<{
      field: NotesFieldKey
      draftText: string
      wireValue: FieldWireValue
      revision: number
      attemptId: number
    }>
    requiresKeepMineRead: boolean
  } | null {
    const deferredSet = new Set(deck.deferredSlides)

    // Pass 1: healthy / non-deferred slides FIRST
    for (const [slideId, entries] of deck.slides.entries()) {
      if (deck.refusedSlides.has(slideId) || deferredSet.has(slideId)) continue
      if (excludeSlideIds?.has(slideId)) continue
      const job = this.buildSlideJob(deck, slideId, entries)
      if (job) return job
    }

    // Pass 2: deferred slides (after uncertain failures) LAST, oldest failure first
    for (const slideId of deck.deferredSlides) {
      if (deck.refusedSlides.has(slideId)) continue
      if (excludeSlideIds?.has(slideId)) continue
      const entries = deck.slides.get(slideId)
      if (!entries) continue
      const job = this.buildSlideJob(deck, slideId, entries)
      if (job) return job
    }

    return null
  }

  public async drainDeck(deckId: string): Promise<void> {
    if (this.disposed) return
    const deck = this.decks.get(deckId)
    if (!deck || deck.isWriting || deck.reloading || deck.deckMissing) return
    if (!this.hasDeckWritablePending(deck) && !deck.needsReadBeforeWrite) return

    deck.isWriting = true
    if (deck.retryTimer !== null) {
      this.clearTimer(deck.retryTimer)
      deck.retryTimer = null
    }
    if (deck.savedIndicatorTimer !== null) {
      this.clearTimer(deck.savedIndicatorTimer)
      deck.savedIndicatorTimer = null
    }

    const expectedReloadGen = deck.reloadGen
    const isReloadValid = () => deck.reloadGen === expectedReloadGen && !deck.reloading
    const isValid = () => !this.disposed && isReloadValid()

    const run = async (): Promise<void> => {
      let anyConfirmedSaveInPass = false
      let shouldScheduleBackoff: number | null = null
      const uncertainInThisPass = new Set<string>()
      let uncertainLastError: string | null = null

      try {
        while (isValid() && !deck.deckMissing) {
          // Rule 2 & 3: Always read & compare before dispatching if we lack a stamp, have never
          // completed a read, have a refused stamp awaiting fresh GET, have any dirty field with an
          // unknown baseline, or had an uncertain result / 404 recovery.
          if (
            !deck.updatedAt
            || !deck.hasCompletedRead
            || deck.needsReadBeforeWrite
            || deck.refusedStamp !== null
            || this.hasUnknownBaselineDirty(deck)
          ) {
            const coalesceInitial = !deck.hasCompletedRead && !deck.needsReadBeforeWrite && deck.refusedStamp === null
            deck.saveState = 'syncing'
            this.emit()
            const readOutcome = await this.fetchDeck(deckId, {
              reason: 'drain-pre-read',
              allowCoalesce: coalesceInitial,
            })
            if (!isValid() || deck.deckMissing) return
            if (readOutcome === 'stale') {
              // Superseded or overtaken — loop will recheck.
              continue
            }
            if (readOutcome === 'stale_refused_stamp') {
              shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'error') {
              deck.saveState = 'error'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              return
            }
            if (!deck.updatedAt) {
              deck.saveState = 'error'
              deck.lastError = 'Missing presentation version stamp.'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              return
            }
          }

          const job = this.pickNextSafeSlideJob(deck, uncertainInThisPass)
          if (!job) break

          if (job.requiresKeepMineRead) {
            deck.saveState = 'syncing'
            this.emit()
            const readOutcome = await this.fetchDeck(deckId, { reason: 'keep-mine-read' })
            if (!isValid() || deck.deckMissing) return
            if (readOutcome === 'stale') continue
            if (readOutcome === 'stale_refused_stamp') {
              shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'error') {
              deck.saveState = 'error'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              return
            }
            continue
          }

          const expectedStamp = deck.updatedAt
          const dispatchFrameGen = deck.frameGen
          const dispatchFrameToken = this.deps.getCurrentFrameToken?.()
          const slideEntries = deck.slides.get(job.slideId)
          if (!slideEntries) continue

          // Rule 3: Record each sent value and revision BEFORE dispatch.
          // ORDER-LEAD late-422: Snapshot revision numbers of ALL THREE fields on this slide
          // (including fields outside the submitted body) immediately before dispatch.
          const dispatchRevisions = this.snapshotSlideRevisions(slideEntries)
          for (const sf of job.sentFields) {
            slideEntries[sf.field].unanswered.push({
              attemptId: sf.attemptId,
              revision: sf.revision,
              draftText: sf.draftText,
              wireValue: sf.wireValue,
              expectedUpdatedAt: expectedStamp,
            })
          }

          deck.saveState = 'saving'
          deck.lastError = null
          this.emit()

          const patchResult = await this.deps.updateSlideNarration(
            deckId,
            job.slideId,
            job.fields,
            expectedStamp,
            { timeoutMs: NOTES_V2_REQUEST_TIMEOUT_MS },
          )

          if (!isReloadValid()) {
            // Confirmed reload invalidated this write's callbacks! Never touch state or relay step!
            return
          }

          const retireAttemptIds = () => {
            const curSlide = deck.slides.get(job.slideId)
            if (!curSlide) return
            const ids = new Set(job.sentFields.map((s) => s.attemptId))
            for (const sf of job.sentFields) {
              curSlide[sf.field].unanswered = curSlide[sf.field].unanswered.filter(
                (u) => !ids.has(u.attemptId),
              )
            }
          }

          if (patchResult.kind === 'ok') {
            // Strict confirmed success: ok === true, matching slide_id, real updated_at.
            deck.confirmedSaveSeq += 1
            deck.updatedAt = patchResult.updatedAt
            deck.refusedStamp = null
            deck.immediate409RetryUsed = false
            deck.errorToastShown = false
            deck.lastError = null
            deck.refusedSlides.delete(job.slideId)
            this.removeDeferredSlide(deck, job.slideId)
            if (uncertainInThisPass.size === 0 && deck.deferredSlides.length === 0) {
              deck.backoffAttempts = 0
            }
            if (deck.refusedSlides.size === 0) deck.refusedLastError = null
            anyConfirmedSaveInPass = true

            const curSlide = deck.slides.get(job.slideId)
            if (curSlide) {
              for (const sf of job.sentFields) {
                const entry = curSlide[sf.field]
                entry.baselineKnown = true
                entry.baselineText = sf.draftText
                entry.baselineWireValue = sf.wireValue
                entry.cleanRevision = Math.max(entry.cleanRevision, sf.revision)
                // Retire submissions through that revision; keep any newer typing!
                entry.unanswered = entry.unanswered.filter((u) => u.revision > sf.revision)
                entry.dirty = entry.revision > entry.cleanRevision
                if (!entry.dirty) {
                  entry.unanswered = []
                }
              }
            }

            if (this.disposed) {
              // Viewer unmounted while PATCH was in flight: state updated cleanly, NO relay/emit/timers;
              // yield immediately to flushDeckOnLeave for any remaining slides.
              return
            }

            // Existing save contract: relay recordDeckVersionStep ONCE to the exact same current trusted edit frame.
            const currentFrameToken = this.deps.getCurrentFrameToken?.()
            if (
              expectedStamp
              && patchResult.updatedAt
              && expectedStamp !== patchResult.updatedAt
              && this.activeDeckId === deckId
              && this.frameGen === dispatchFrameGen
              && (this.deps.getCurrentFrameToken === undefined || currentFrameToken === dispatchFrameToken)
            ) {
              this.deps.relayDeckVersionStep({
                deckId,
                before: expectedStamp,
                after: patchResult.updatedAt,
                frameGen: dispatchFrameGen,
              })
            }

            this.emit()

            // If user typed newer characters while PATCH was in flight and debounce is running,
            // stop immediate loop if debounce timer is pending so rapid typing stays debounced;
            // otherwise continue draining other dirty slides immediately!
            if (deck.debounceTimer !== null) {
              const nextJob = this.pickNextSafeSlideJob(deck, uncertainInThisPass)
              if (!nextJob || nextJob.slideId === job.slideId) {
                break
              }
            }
            continue
          }

          if (patchResult.kind === 'conflict') {
            // 409: Explicitly refused -> retire THIS attempt, require fresh read, never replay using 409 stamp alone!
            retireAttemptIds()
            deck.refusedStamp = expectedStamp
            deck.needsReadBeforeWrite = true
            if (this.disposed) return
            deck.saveState = 'syncing'
            this.emit()

            const readOutcome = await this.fetchDeck(deckId, { reason: 'drain-409' })
            if (!isValid() || deck.deckMissing) return

            if (readOutcome === 'stale_refused_stamp') {
              // Rule 2: Read still returned the refused stamp -> do NOT retry that write; back off!
              shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'error') {
              deck.saveState = 'error'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'stale') {
              continue
            }

            // Rule 3: After a 409 read and compare again. Retry a safe save ONCE immediately, then back off.
            if (!this.hasDeckWritablePending(deck)) {
              break
            }
            if (!deck.immediate409RetryUsed) {
              deck.immediate409RetryUsed = true
              continue
            }
            deck.saveState = 'syncing'
            shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
            return
          }

          if (patchResult.kind === 'not_found') {
            // Rule 4 + ORDER-LEAD + CA2-2488 §B.1: Slide 404 alone proves nothing! Retire refused
            // attempt, require a valid complete read before any further write, and do a fresh read.
            retireAttemptIds()
            deck.needsReadBeforeWrite = true
            if (this.disposed) return
            deck.saveState = 'syncing'
            this.emit()

            const readOutcome = await this.fetchDeck(deckId, { reason: 'drain-404' })
            if (!isValid() || deck.deckMissing) return
            if (readOutcome === 'error') {
              // Failed or incomplete read NEVER proves deletion! Keep draft & needsReadBeforeWrite, offer Retry.
              deck.saveState = 'error'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'stale_refused_stamp') {
              shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              return
            }
            if (readOutcome === 'ok' && deck.slides.has(job.slideId)) {
              // CA2-2488 §B.1: Good deck read STILL holds this slide after PATCH 404.
              // Treat like an uncertain result: defer slide to the back, try other slides first,
              // then normal exponential backoff up to 30 s — NEVER spin in a tight loop!
              this.deferSlide(deck, job.slideId)
              uncertainInThisPass.add(job.slideId)
              uncertainLastError = patchResult.message || 'Could not confirm slide state. Your text was kept.'
              deck.saveState = 'error'
              deck.lastError = uncertainLastError
              if (!deck.errorToastShown) {
                deck.errorToastShown = true
                this.deps.onToast?.({
                  title: 'Failed to save notes',
                  description: deck.lastError,
                  variant: 'destructive',
                })
              }
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              this.emit()
              if (this.hasNonDeferredWritableSlide(deck, uncertainInThisPass)) {
                continue
              }
              return
            }
            // If slide was confirmed deleted by the fresh complete GET, fetchDeck removed it & posted the notice.
            // Continue draining any remaining slides if present.
            continue
          }

          if (patchResult.kind === 'refused') {
            // CA2-2482 §C.1 + ORDER-LEAD late-422: Explicit non-409/404 client refusal (400/401/403/405/422):
            // Retire ONLY this attempt. Park this slide in refusedSlides ONLY when all 3 field
            // revisions on the slide still match the pre-dispatch snapshot! If a newer edit exists
            // on ANY of the 3 fields, leave the slide writable, never restore old text, and let
            // the single writer continue with the latest safe values after debounce (or immediately
            // on release if the debounce timer already fired while busy).
            retireAttemptIds()
            const revisionUnchanged = this.slideRevisionsMatch(deck, job.slideId, dispatchRevisions)
            if (revisionUnchanged) {
              deck.refusedSlides.add(job.slideId)
              deck.refusedLastError = patchResult.message || 'Your latest edits could not be saved.'
            }
            if (this.disposed) return
            if (revisionUnchanged) {
              deck.saveState = 'error'
              deck.lastError = deck.refusedLastError
              this.emit()
              if (!deck.errorToastShown) {
                deck.errorToastShown = true
                this.deps.onToast?.({
                  title: 'Failed to save notes',
                  description: deck.refusedLastError ?? 'Your latest edits could not be saved.',
                  variant: 'destructive',
                })
              }
              continue
            }
            if (deck.debounceTimer !== null) {
              const nextJob = this.pickNextSafeSlideJob(deck, uncertainInThisPass)
              if (!nextJob || nextJob.slideId === job.slideId) {
                break
              }
            }
            continue
          }

          // Uncertain result (timeout, lost reply, network error, 5xx, unacknowledged 200):
          // Rule 3 + CA2-2482 §C.1: Keep ALL unanswered attempts, read before further dispatch,
          // move this slide to the back (other slides FIRST, this one LAST), show "Not saved" + Retry!
          deck.needsReadBeforeWrite = true
          this.deferSlide(deck, job.slideId)
          uncertainInThisPass.add(job.slideId)
          uncertainLastError = patchResult.kind === 'uncertain' && patchResult.timedOut
            ? 'Save timed out. Your text was kept.'
            : patchResult.message || 'Could not confirm whether your notes saved.'
          if (this.disposed) return
          deck.saveState = 'error'
          deck.lastError = uncertainLastError
          if (!deck.errorToastShown) {
            deck.errorToastShown = true
            this.deps.onToast?.({
              title: 'Failed to save notes',
              description: deck.lastError,
              variant: 'destructive',
            })
          }
          shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
          this.emit()
          // If other non-deferred slides are waiting right now, continue so the loop reads first
          // and saves those other slides immediately while backing off this failing slide.
          if (this.hasNonDeferredWritableSlide(deck, uncertainInThisPass)) {
            continue
          }
          return
        }
      } finally {
        deck.isWriting = false
        deck.inFlightWritePromise = null

        if (isValid() && !deck.deckMissing) {
          if (shouldScheduleBackoff !== null && (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite)) {
            this.scheduleBackoffRetry(deckId, shouldScheduleBackoff)
          }
          if (uncertainInThisPass.size > 0) {
            deck.saveState = 'error'
            deck.lastError = uncertainLastError ?? deck.lastError
          } else if (this.hasDeckRefusedPending(deck)) {
            deck.saveState = 'error'
            deck.lastError = deck.refusedLastError ?? deck.lastError ?? 'Some notes could not be saved.'
          } else if (
            shouldScheduleBackoff === null
            && anyConfirmedSaveInPass
            && !this.hasDeckWritablePending(deck)
            && !deck.needsReadBeforeWrite
          ) {
            deck.saveState = 'saved'
            deck.savedIndicatorTimer = this.setTimer(() => {
              deck.savedIndicatorTimer = null
              if (!this.disposed && deck.reloadGen === expectedReloadGen && deck.saveState === 'saved') {
                deck.saveState = 'idle'
                this.emit()
              }
            }, this.savedIndicatorMs)
          } else if (
            shouldScheduleBackoff === null
            && !this.hasDeckWritablePending(deck)
            && !deck.needsReadBeforeWrite
            && deck.saveState !== 'error'
          ) {
            deck.saveState = 'idle'
          } else if (shouldScheduleBackoff === null && deck.saveState === 'saving') {
            deck.saveState = 'idle'
          }
          this.emit()
        }
      }
    }

    const promise = run()
    deck.inFlightWritePromise = promise
    await promise
  }

  // ==========================================================================
  // Rule 4: Conflict Resolution, Go To Slide, Removed Notices, Retry
  // ==========================================================================

  public resolveKeepMine(deckId: string, slideId: string, field: NotesFieldKey): void {
    if (this.disposed) return
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading || deck.deckMissing) return
    const slide = deck.slides.get(slideId)
    if (!slide) return
    const entry = slide[field]
    if (!entry.conflict) return

    if (deck.refusedSlides.delete(slideId) && deck.refusedSlides.size === 0) {
      deck.refusedLastError = null
    }
    entry.keepMineIntent = {
      expectedServerWire: entry.conflict.serverWireValue,
      expectedServerText: entry.conflict.serverText,
      expectedInspectedStamp: entry.conflict.inspectedUpdatedAt,
      requestedAtRevision: entry.revision,
    }
    this.emit()
    void this.drainDeck(deckId)
  }

  public resolveUseOther(deckId: string, slideId: string, field: NotesFieldKey): void {
    if (this.disposed) return
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading) return
    const slide = deck.slides.get(slideId)
    if (!slide) return
    const entry = slide[field]
    if (!entry.conflict) return

    // Rule 4: Take ONLY this field's displayed server value, clear its lock, keep unrelated edits & leave warning.
    const chosenText = entry.conflict.serverText
    const chosenWire = entry.conflict.serverWireValue
    entry.baselineKnown = true
    entry.baselineText = chosenText
    entry.baselineWireValue = chosenWire
    entry.draftText = chosenText
    entry.cleanRevision = entry.revision
    entry.dirty = false
    entry.unanswered = []
    entry.conflict = null
    entry.keepMineIntent = null
    this.pruneSlideErrorTracking(deck, slideId)

    if (
      !this.hasDeckWritablePending(deck)
      && !this.hasDeckRefusedPending(deck)
      && !deck.isWriting
      && !this.hasDeckConflicts(deck)
      && !deck.needsReadBeforeWrite
    ) {
      deck.saveState = 'idle'
    }
    this.emit()
  }

  public goToConflictSlide(slideId: string): boolean {
    if (this.disposed || !this.confirmedOrder) return false
    const idx = this.confirmedOrder.visualSlideIds.indexOf(slideId)
    if (idx < 0) return false
    this.deps.navigateToVisualIndex?.(idx)
    return true
  }

  public dismissRemovedNotice(deckId: string, slideId: string): void {
    if (this.disposed) return
    const deck = this.decks.get(deckId)
    if (!deck) return
    deck.removedNotices = deck.removedNotices.filter((n) => n.slideId !== slideId)
    this.emit()
  }

  public retryDeckSync(deckId: string): void {
    if (this.disposed) return
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading) return
    if (deck.retryTimer !== null) {
      this.clearTimer(deck.retryTimer)
      deck.retryTimer = null
    }
    deck.backoffAttempts = 0
    deck.immediate409RetryUsed = false
    deck.lastError = null
    // CA2-2482 §C.1: Retry wakes up refused slides.
    deck.refusedSlides.clear()
    deck.refusedLastError = null

    if (deck.deckMissing) {
      void this.fetchDeck(deckId, { reason: 'retry', forceEvenIfMissing: true }).then((outcome) => {
        if (outcome === 'ok' && !this.disposed && this.hasDeckWritablePending(deck)) {
          void this.drainDeck(deckId)
        }
      })
      return
    }

    if (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite) {
      void this.drainDeck(deckId)
    } else {
      void this.fetchDeck(deckId, { reason: 'retry' })
    }
  }

  // ==========================================================================
  // Rule 3: Explicit Confirmed Reload Deck (ONLY thing that clears drafts/conflicts)
  // ==========================================================================

  public async confirmReloadDeck(deckId: string): Promise<boolean> {
    if (this.disposed || !deckId) return false
    const deck = this.getOrCreateDeck(deckId)

    // 1. Invalidate ALL old callbacks and timers for THIS deck only.
    deck.reloadGen += 1
    const myReloadGen = deck.reloadGen
    if (deck.debounceTimer !== null) {
      this.clearTimer(deck.debounceTimer)
      deck.debounceTimer = null
    }
    if (deck.retryTimer !== null) {
      this.clearTimer(deck.retryTimer)
      deck.retryTimer = null
    }
    if (deck.savedIndicatorTimer !== null) {
      this.clearTimer(deck.savedIndicatorTimer)
      deck.savedIndicatorTimer = null
    }

    const pendingInFlight = deck.inFlightWritePromise

    // 2. Clear this deck's drafts, conflicts, unanswered submissions, and removed notices together.
    deck.slides.clear()
    deck.removedNotices = []
    deck.updatedAt = null
    deck.needsReadBeforeWrite = false
    deck.refusedStamp = null
    deck.refusedSlides.clear()
    deck.refusedLastError = null
    deck.deferredSlides = []
    deck.deckMissing = false
    deck.lastError = null
    deck.hasCompletedRead = false
    deck.backoffAttempts = 0
    deck.immediate409RetryUsed = false
    deck.errorToastShown = false
    deck.reloading = true
    deck.saveState = 'syncing'
    this.emit()

    // 3. Wait for any in-flight write for this deck to settle before reading current saved state.
    if (pendingInFlight) {
      try {
        await pendingInFlight
      } catch {
        /* ignore settled error from discarded generation */
      }
    }

    if (this.disposed || deck.reloadGen !== myReloadGen) return false

    // 4. Reload current saved state from server (retry if superseded/stale so saveState never strands in 'syncing').
    let outcome = await this.fetchDeck(deckId, {
      reason: 'confirmed-reload',
      forceEvenIfMissing: true,
    })
    let staleRetries = 0
    while (
      outcome === 'stale'
      && staleRetries < 3
      && !this.disposed
      && deck.reloadGen === myReloadGen
    ) {
      staleRetries += 1
      outcome = await this.fetchDeck(deckId, {
        reason: 'confirmed-reload',
        forceEvenIfMissing: true,
      })
    }

    if (this.disposed || deck.reloadGen !== myReloadGen) return false

    deck.reloading = false
    if (outcome === 'ok') {
      deck.saveState = 'idle'
    } else if (outcome === 'error' || outcome === 'not_found') {
      deck.saveState = 'error'
      if (
        outcome === 'error'
        && !deck.hasCompletedRead
        && !deck.deckMissing
        && this.activeDeckId === deckId
      ) {
        this.scheduleBackoffRetry(deckId, NOTES_V2_ERROR_BACKOFF_BASE_MS)
      }
    } else {
      // 'stale' or 'stale_refused_stamp' after bounded retries: never leave saveState stranded in 'syncing'.
      if (deck.hasCompletedRead) {
        deck.saveState = 'idle'
      } else {
        deck.saveState = 'error'
        if (!deck.lastError) {
          deck.lastError = 'Reload was interrupted. Retry to load the latest notes.'
        }
        if (!deck.deckMissing && this.activeDeckId === deckId) {
          this.scheduleBackoffRetry(deckId, NOTES_V2_ERROR_BACKOFF_BASE_MS)
        }
      }
    }
    this.emit()

    if (this.activeDeckId === deckId && this.frameReady) {
      void this.confirmFrame('confirmed-reload', { alsoReadDeck: false })
    }
    return true
  }

  // ==========================================================================
  // Existing Save Contract: Hidden-Tab Keepalive Flush (at most 1, < 60,000 bytes)
  // ==========================================================================

  public handleVisibilityVisible(): void {
    if (this.disposed) return
    this.pageHidden = false
    for (const [deckId, deck] of this.decks.entries()) {
      if (deck.isWriting || deck.reloading || deck.deckMissing) continue
      if (deck.debounceTimer !== null || deck.retryTimer !== null) continue
      if (deck.needsReadBeforeWrite || deck.refusedStamp !== null) {
        if (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite) {
          this.scheduleBackoffRetry(
            deckId,
            deck.refusedStamp !== null
              ? NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              : NOTES_V2_ERROR_BACKOFF_BASE_MS,
          )
        }
      } else if (this.hasDeckWritablePending(deck)) {
        // ORDER-LEAD late-422: Allow writer to resume for ANY writable pending slide
        // even when saveState === 'error' due to another slide parked in refusedSlides.
        this.scheduleDebounce(deckId)
      }
    }
  }

  public handleVisibilityHidden(): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false)
    this.pageHidden = true

    // Choose at most ONE idle, compared, ready notes PATCH across open decks (prefer active deck).
    const candidateIds: string[] = []
    if (this.activeDeckId && this.decks.has(this.activeDeckId)) {
      candidateIds.push(this.activeDeckId)
    }
    for (const id of this.decks.keys()) {
      if (id !== this.activeDeckId) candidateIds.push(id)
    }

    for (const deckId of candidateIds) {
      const deck = this.decks.get(deckId)
      if (!deck) continue
      // Must be strictly IDLE (no second writer!), compared (hasCompletedRead + updatedAt), and not uncertain!
      if (
        deck.isWriting
        || deck.reloading
        || deck.deckMissing
        || deck.needsReadBeforeWrite
        || !deck.hasCompletedRead
        || !deck.updatedAt
        || deck.refusedStamp !== null
      ) {
        continue
      }

      // Find ready slides (safe dirty fields with known baseline, no conflict, no unanswered submissions, no keepMineIntent).
      let candidateSlideId: string | null = null
      let candidateFields: SlideNarrationFields | null = null
      let candidateSent: Array<{
        field: NotesFieldKey
        draftText: string
        wireValue: FieldWireValue
        revision: number
        attemptId: number
      }> = []

      for (const [slideId, entries] of deck.slides.entries()) {
        if (deck.refusedSlides.has(slideId)) continue
        const payload: SlideNarrationFields = {}
        const sent: typeof candidateSent = []
        let hasUncertainOnSlide = false

        for (const key of NOTES_FIELD_KEYS) {
          const entry = entries[key]
          if (!entry.dirty) continue
          if (entry.conflict !== null || entry.keepMineIntent !== null) continue
          if (!entry.baselineKnown || entry.unanswered.length > 0) {
            hasUncertainOnSlide = true
            break
          }
          const wire = fieldWireValue(key, entry.draftText)
          if (key === 'script') payload.script = wire as string
          else if (key === 'speaker_notes') payload.speaker_notes = wire as string
          else payload.references = wire as string[]
          sent.push({
            field: key,
            draftText: entry.draftText,
            wireValue: wire,
            revision: entry.revision,
            attemptId: ++this.attemptSeq,
          })
        }

        if (hasUncertainOnSlide) continue
        if (sent.length > 0) {
          candidateSlideId = slideId
          candidateFields = payload
          candidateSent = sent
          break
        }
      }

      if (!candidateSlideId || !candidateFields || candidateSent.length === 0) continue

      const expectedStamp = deck.updatedAt
      // Strictly under 60,000 UTF-8 bytes (59,999 sends, 60,000 stays pending!).
      const bodyBytes = narrationPayloadByteLength(candidateFields, expectedStamp)
      if (bodyBytes >= NARRATION_KEEPALIVE_MAX_BYTES) {
        // Keep larger work pending; send ZERO keepalive fetches!
        return Promise.resolve(false)
      }

      // Acquire single writer lock BEFORE dispatching — no second writer!
      if (deck.debounceTimer !== null) {
        this.clearTimer(deck.debounceTimer)
        deck.debounceTimer = null
      }
      deck.isWriting = true
      const expectedReloadGen = deck.reloadGen
      const dispatchFrameGen = deck.frameGen
      const dispatchFrameToken = this.deps.getCurrentFrameToken?.()
      const slideEntries = deck.slides.get(candidateSlideId)!
      // ORDER-LEAD late-422: Snapshot revision numbers of ALL THREE fields on this slide
      // immediately before keepalive dispatch.
      const dispatchRevisions = this.snapshotSlideRevisions(slideEntries)
      for (const sf of candidateSent) {
        slideEntries[sf.field].unanswered.push({
          attemptId: sf.attemptId,
          revision: sf.revision,
          draftText: sf.draftText,
          wireValue: sf.wireValue,
          expectedUpdatedAt: expectedStamp,
        })
      }
      deck.saveState = 'saving'
      this.emit()

      const runKeepalive = async (): Promise<boolean> => {
        let shouldScheduleBackoff: number | null = null
        let succeededAllClean = false
        try {
          const patchResult = await this.deps.updateSlideNarration(
            deckId,
            candidateSlideId!,
            candidateFields!,
            expectedStamp,
            { keepalive: true, timeoutMs: NOTES_V2_REQUEST_TIMEOUT_MS },
          )

          if (deck.reloadGen !== expectedReloadGen || deck.reloading) {
            return false
          }

          if (patchResult.kind === 'ok') {
            deck.confirmedSaveSeq += 1
            deck.updatedAt = patchResult.updatedAt
            deck.refusedStamp = null
            deck.lastError = null
            deck.refusedSlides.delete(candidateSlideId!)
            this.removeDeferredSlide(deck, candidateSlideId!)
            if (deck.deferredSlides.length === 0) {
              deck.backoffAttempts = 0
            }
            if (deck.refusedSlides.size === 0) deck.refusedLastError = null
            const curSlide = deck.slides.get(candidateSlideId!)
            if (curSlide) {
              for (const sf of candidateSent) {
                const entry = curSlide[sf.field]
                entry.baselineKnown = true
                entry.baselineText = sf.draftText
                entry.baselineWireValue = sf.wireValue
                entry.cleanRevision = Math.max(entry.cleanRevision, sf.revision)
                entry.unanswered = entry.unanswered.filter((u) => u.revision > sf.revision)
                entry.dirty = entry.revision > entry.cleanRevision
                if (!entry.dirty) entry.unanswered = []
              }
            }
            if (this.disposed) {
              return true
            }
            const currentFrameToken = this.deps.getCurrentFrameToken?.()
            if (
              expectedStamp !== patchResult.updatedAt
              && this.activeDeckId === deckId
              && this.frameGen === dispatchFrameGen
              && (this.deps.getCurrentFrameToken === undefined || currentFrameToken === dispatchFrameToken)
            ) {
              this.deps.relayDeckVersionStep({
                deckId,
                before: expectedStamp,
                after: patchResult.updatedAt,
                frameGen: dispatchFrameGen,
              })
            }
            if (!this.hasDeckWritablePending(deck) && !this.hasDeckRefusedPending(deck) && !deck.needsReadBeforeWrite) {
              deck.saveState = 'saved'
              succeededAllClean = true
            } else if (this.hasDeckRefusedPending(deck)) {
              deck.saveState = 'error'
              deck.lastError = deck.refusedLastError ?? 'Some notes could not be saved.'
            } else {
              deck.saveState = 'idle'
            }
            this.emit()
            return true
          }

          if (patchResult.kind === 'conflict' || patchResult.kind === 'not_found' || patchResult.kind === 'refused') {
            const curSlide = deck.slides.get(candidateSlideId!)
            if (curSlide) {
              const ids = new Set(candidateSent.map((s) => s.attemptId))
              for (const sf of candidateSent) {
                curSlide[sf.field].unanswered = curSlide[sf.field].unanswered.filter(
                  (u) => !ids.has(u.attemptId),
                )
              }
            }
            if (patchResult.kind === 'conflict') {
              deck.refusedStamp = expectedStamp
              deck.needsReadBeforeWrite = true
              deck.lastError = 'Notes changed elsewhere. Retrying…'
              shouldScheduleBackoff = NOTES_V2_CONFLICT_BACKOFF_BASE_MS
              deck.saveState = 'error'
            } else if (patchResult.kind === 'not_found') {
              deck.needsReadBeforeWrite = true
              this.deferSlide(deck, candidateSlideId!)
              deck.lastError = patchResult.message || 'Could not confirm slide state.'
              shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
              deck.saveState = 'error'
            } else {
              const revisionUnchanged = this.slideRevisionsMatch(deck, candidateSlideId!, dispatchRevisions)
              if (revisionUnchanged) {
                deck.refusedSlides.add(candidateSlideId!)
                deck.refusedLastError = patchResult.message || 'Your latest edits could not be saved.'
                deck.lastError = deck.refusedLastError
                deck.saveState = 'error'
              } else if (this.hasDeckRefusedPending(deck)) {
                deck.saveState = 'error'
                deck.lastError = deck.refusedLastError ?? 'Some notes could not be saved.'
              } else {
                deck.saveState = 'idle'
                deck.lastError = null
              }
            }
            if (this.disposed) return false
            this.emit()
            return false
          }

          // Uncertain / network / unacknowledged / too_large: keep unanswered & pending, NEVER mark saved!
          deck.needsReadBeforeWrite = true
          this.deferSlide(deck, candidateSlideId!)
          deck.saveState = 'error'
          deck.lastError = patchResult.kind === 'uncertain' && patchResult.timedOut
            ? 'Save timed out. Your text was kept.'
            : patchResult.message || 'Could not confirm whether your notes saved.'
          shouldScheduleBackoff = NOTES_V2_ERROR_BACKOFF_BASE_MS
          if (this.disposed) return false
          this.emit()
          return false
        } finally {
          deck.isWriting = false
          deck.inFlightWritePromise = null
          const stillValid = !this.disposed && deck.reloadGen === expectedReloadGen && !deck.reloading
          let resumeDrainNow = false
          if (stillValid && !deck.deckMissing) {
            if (succeededAllClean) {
              if (deck.savedIndicatorTimer !== null) {
                this.clearTimer(deck.savedIndicatorTimer)
              }
              deck.savedIndicatorTimer = this.setTimer(() => {
                deck.savedIndicatorTimer = null
                if (!this.disposed && deck.reloadGen === expectedReloadGen && deck.saveState === 'saved') {
                  deck.saveState = 'idle'
                  this.emit()
                }
              }, this.savedIndicatorMs)
            } else if (!this.pageHidden) {
              // Tab returned visible while keepalive was in flight: resume remaining slides, newer edits, or retry backoff.
              // ORDER-LEAD late-422: allow writer to resume for ANY writable pending slide even when
              // saveState === 'error' due to a parked ID (no second hidden send, respect read requirement & timers).
              if (shouldScheduleBackoff !== null && (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite)) {
                this.scheduleBackoffRetry(deckId, shouldScheduleBackoff)
              } else if (
                (this.hasDeckWritablePending(deck) || deck.needsReadBeforeWrite)
                && deck.debounceTimer === null
                && deck.retryTimer === null
              ) {
                if (deck.needsReadBeforeWrite || deck.refusedStamp !== null) {
                  this.scheduleBackoffRetry(
                    deckId,
                    deck.refusedStamp !== null
                      ? NOTES_V2_CONFLICT_BACKOFF_BASE_MS
                      : NOTES_V2_ERROR_BACKOFF_BASE_MS,
                  )
                } else {
                  resumeDrainNow = true
                }
              }
            }
          }
          if (stillValid) {
            this.emit()
            if (resumeDrainNow) {
              void this.drainDeck(deckId)
            }
          }
        }
      }

      const p = runKeepalive()
      deck.inFlightWritePromise = p.then(() => {})
      return p
    }

    return Promise.resolve(false)
  }

  /**
   * CA2-2482 §C.2: Leaving sends.
   * Gives one pass to a deck with writable text when the viewer goes away (reading first wherever
   * the rules ask for it). Zero picture queries, zero version relays, zero UI messages/toasts,
   * and zero retry/debounce timers after dispose.
   */
  private async flushDeckOnLeave(deckId: string): Promise<void> {
    const deck = this.decks.get(deckId)
    if (!deck || deck.reloading || deck.deckMissing) return

    const expectedReloadGen = deck.reloadGen
    if (deck.inFlightWritePromise) {
      try {
        await deck.inFlightWritePromise
      } catch {
        /* ignore settled error */
      }
    }

    if (deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) return
    if (deck.isWriting) return
    if (!this.hasDeckWritablePending(deck)) return

    deck.isWriting = true
    const attemptedSlideIds = new Set<string>()
    const retried409Slides = new Set<string>()

    const runLeavePass = async (): Promise<void> => {
      try {
        while (deck.reloadGen === expectedReloadGen && !deck.reloading && !deck.deckMissing) {
          if (
            !deck.updatedAt
            || !deck.hasCompletedRead
            || deck.needsReadBeforeWrite
            || deck.refusedStamp !== null
            || this.hasUnknownBaselineDirty(deck)
          ) {
            const readOutcome = await this.fetchDeck(deckId, {
              reason: 'leave-pre-read',
              allowDuringLeave: true,
              allowCoalesce:
                !deck.hasCompletedRead && !deck.needsReadBeforeWrite && deck.refusedStamp === null,
            })
            if (deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) return
            if (readOutcome !== 'ok' || !deck.updatedAt) return
          }

          const job = this.pickNextSafeSlideJob(deck, attemptedSlideIds)
          if (!job) break

          if (job.requiresKeepMineRead) {
            const readOutcome = await this.fetchDeck(deckId, {
              reason: 'leave-keep-mine-read',
              allowDuringLeave: true,
            })
            if (deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) return
            if (readOutcome !== 'ok' || !deck.updatedAt) return
            continue
          }

          attemptedSlideIds.add(job.slideId)

          const expectedStamp = deck.updatedAt
          const slideEntries = deck.slides.get(job.slideId)
          if (!slideEntries) continue

          const dispatchRevisions = this.snapshotSlideRevisions(slideEntries)
          for (const sf of job.sentFields) {
            slideEntries[sf.field].unanswered.push({
              attemptId: sf.attemptId,
              revision: sf.revision,
              draftText: sf.draftText,
              wireValue: sf.wireValue,
              expectedUpdatedAt: expectedStamp,
            })
          }

          const patchResult = await this.deps.updateSlideNarration(
            deckId,
            job.slideId,
            job.fields,
            expectedStamp,
            { timeoutMs: NOTES_V2_REQUEST_TIMEOUT_MS },
          )

          if (deck.reloadGen !== expectedReloadGen || deck.reloading) return

          const retireAttemptIds = () => {
            const curSlide = deck.slides.get(job.slideId)
            if (!curSlide) return
            const ids = new Set(job.sentFields.map((s) => s.attemptId))
            for (const sf of job.sentFields) {
              curSlide[sf.field].unanswered = curSlide[sf.field].unanswered.filter(
                (u) => !ids.has(u.attemptId),
              )
            }
          }

          if (patchResult.kind === 'ok') {
            deck.confirmedSaveSeq += 1
            deck.updatedAt = patchResult.updatedAt
            deck.refusedStamp = null
            deck.refusedSlides.delete(job.slideId)
            this.removeDeferredSlide(deck, job.slideId)
            const curSlide = deck.slides.get(job.slideId)
            if (curSlide) {
              for (const sf of job.sentFields) {
                const entry = curSlide[sf.field]
                entry.baselineKnown = true
                entry.baselineText = sf.draftText
                entry.baselineWireValue = sf.wireValue
                entry.cleanRevision = Math.max(entry.cleanRevision, sf.revision)
                entry.unanswered = entry.unanswered.filter((u) => u.revision > sf.revision)
                entry.dirty = entry.revision > entry.cleanRevision
                if (!entry.dirty) entry.unanswered = []
              }
            }
            continue
          }

          if (patchResult.kind === 'conflict') {
            retireAttemptIds()
            deck.refusedStamp = expectedStamp
            deck.needsReadBeforeWrite = true
            const readOutcome = await this.fetchDeck(deckId, {
              reason: 'leave-409',
              allowDuringLeave: true,
            })
            if (deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) return
            if (readOutcome !== 'ok' || !deck.updatedAt) return
            if (!retried409Slides.has(job.slideId)) {
              retried409Slides.add(job.slideId)
              attemptedSlideIds.delete(job.slideId)
            }
            continue
          }

          if (patchResult.kind === 'not_found') {
            retireAttemptIds()
            deck.needsReadBeforeWrite = true
            const readOutcome = await this.fetchDeck(deckId, {
              reason: 'leave-404',
              allowDuringLeave: true,
            })
            if (deck.reloadGen !== expectedReloadGen || deck.reloading || deck.deckMissing) return
            if (readOutcome !== 'ok' || !deck.updatedAt) return
            continue
          }

          if (patchResult.kind === 'refused') {
            retireAttemptIds()
            if (this.slideRevisionsMatch(deck, job.slideId, dispatchRevisions)) {
              deck.refusedSlides.add(job.slideId)
            }
            continue
          }

          // Uncertain: keep unanswered attempt, defer slide, read before any remaining other slides.
          deck.needsReadBeforeWrite = true
          this.deferSlide(deck, job.slideId)
          continue
        }
      } finally {
        deck.isWriting = false
        deck.inFlightWritePromise = null
      }
    }

    const p = runLeavePass()
    deck.inFlightWritePromise = p
    await p
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopAskingAgain()
    for (const deck of this.decks.values()) {
      if (deck.debounceTimer !== null) {
        this.clearTimer(deck.debounceTimer)
        deck.debounceTimer = null
      }
      if (deck.retryTimer !== null) {
        this.clearTimer(deck.retryTimer)
        deck.retryTimer = null
      }
      if (deck.savedIndicatorTimer !== null) {
        this.clearTimer(deck.savedIndicatorTimer)
        deck.savedIndicatorTimer = null
      }
    }

    // CA2-2482 §C.2: Give every deck with writable text ONE pass on unmount (no picture, relay,
    // message, or retry timer after that).
    for (const [deckId, deck] of this.decks.entries()) {
      if (deck.reloading || deck.deckMissing) continue
      if (this.hasDeckWritablePending(deck) || deck.isWriting) {
        void this.flushDeckOnLeave(deckId)
      }
    }
  }
}

export function createNotesSaveV2Controller(
  deps: NotesSaveV2ControllerDeps,
): NotesSaveV2Controller {
  return new NotesSaveV2Controller(deps)
}
