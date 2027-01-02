"use client"

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { DeckQaInbox } from '@/components/deck-qa-inbox'
import { SlideScriptPreview } from '@/components/slide-script-preview'
import {
  tabKeyToFieldKey,
  type NotesSaveV2Controller,
  type NotesTabKey,
  type NotesV2ConflictView,
  type NotesV2Snapshot,
} from '@/lib/studio-notes-save-v2'
import './studio-slide-notes.css'

// UI-only preferences (collapsed state & active tab).
// Drafts, conflicts, baselines, and submissions are NEVER stored outside tab memory.
const COLLAPSED_STORAGE_KEY = 'deckster.notesPanel.collapsed'
const TAB_STORAGE_KEY = 'deckster.notesPanel.tab'
const NOTES_TABS: NotesTabKey[] = ['script', 'notes', 'references', 'qa']
// CA2-2542 §A.1: show "Reload deck" during saving ONLY after waiting strictly more than 10 seconds (> 10,000 ms).
const NOTES_V2_SLOW_SAVE_RELOAD_MS = 10_001

export interface SlideNotesPanelV2Props {
  controller: NotesSaveV2Controller
  snapshot: NotesV2Snapshot
  presentationId: string | null
  sessionId?: string | null
  /** Optional host deck reload callback invoked ONLY after explicit user confirmation of Reload deck. */
  onRequestDeckReload?: () => void
}

/**
 * SlideNotesPanelV2 — Piece 055 V2 view component mounted beside untouched
 * SlideNotesPanel when NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'.
 * All deck/draft/save/conflict state lives above this panel in useSlideNotesV2
 * so collapsing this panel or entering fullscreen never loses work.
 */
export function SlideNotesPanelV2({
  controller,
  snapshot,
  presentationId,
  sessionId = null,
  onRequestDeckReload,
}: SlideNotesPanelV2Props) {
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
  const [expanded, setExpanded] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === 'false'
  })
  const [activeTab, setActiveTab] = useState<NotesTabKey>(() => {
    if (typeof window === 'undefined') return 'notes'
    const stored = window.localStorage.getItem(TAB_STORAGE_KEY) as NotesTabKey | null
    return stored && NOTES_TABS.includes(stored) ? stored : 'notes'
  })
  const [unansweredQuestions, setUnansweredQuestions] = useState(0)
  const [confirmingReload, setConfirmingReload] = useState(false)
  const [slowSaveWaiting, setSlowSaveWaiting] = useState(false)

  // A closed panel doesn't keep asking the picture for its slide ids; opening it asks once more.
  useEffect(() => {
    controller.setNotesPanelOpen(expanded)
    return () => controller.setNotesPanelOpen(false)
  }, [controller, expanded])

  // Reset inline reload confirmation prompt if user switches decks.
  useEffect(() => {
    setConfirmingReload(false)
  }, [presentationId])

  const handleToggleExpanded = useCallback(() => {
    setExpanded((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(COLLAPSED_STORAGE_KEY, String(!next))
      } catch {
        /* storage unavailable — non-fatal */
      }
      return next
    })
  }, [])

  // Preserve chat-parity workspace /notes show|hide bus compatibility.
  const chatParityWorkspaceOn =
    studioShell
    && process.env.NEXT_PUBLIC_STUDIO_CHAT_COMMANDS === 'true'
    && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true'
    && process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS === 'true'
  const chatParityWorkspaceLive = useRef<import('@/lib/studio-chat-parity-workspace').WorkspacePart | null>(null)
  const chatParityWorkspaceMod = useRef<typeof import('@/lib/studio-chat-parity-workspace') | null>(null)
  chatParityWorkspaceLive.current = !chatParityWorkspaceOn
    ? null
    : { state: { notes: { shown: expanded } }, actions: { toggleNotes: handleToggleExpanded } }
  useEffect(() => {
    if (!chatParityWorkspaceOn) return
    let off: (() => void) | null = null
    let live = true
    void import('@/lib/studio-chat-parity-workspace').then((mod) => {
      if (!live) return
      chatParityWorkspaceMod.current = mod
      off = mod.registerWorkspacePart('notes', () => chatParityWorkspaceLive.current)
    })
    return () => {
      live = false
      off?.()
    }
  }, [chatParityWorkspaceOn])
  useEffect(() => {
    if (chatParityWorkspaceOn) chatParityWorkspaceMod.current?.publishWorkspaceState()
  })

  const handleTabChange = useCallback((value: string) => {
    const tab = value as NotesTabKey
    setActiveTab(tab)
    try {
      window.localStorage.setItem(TAB_STORAGE_KEY, tab)
    } catch {
      /* storage unavailable — non-fatal */
    }
  }, [])

  const handleFieldChange = useCallback(
    (tab: 'script' | 'notes' | 'references', value: string) => {
      controller.editActiveField(tabKeyToFieldKey(tab), value)
    },
    [controller],
  )

  const handleKeepMine = useCallback(
    (conflict: NotesV2ConflictView) => {
      controller.resolveKeepMine(conflict.deckId, conflict.slideId, conflict.field)
    },
    [controller],
  )

  const handleUseOther = useCallback(
    (conflict: NotesV2ConflictView) => {
      controller.resolveUseOther(conflict.deckId, conflict.slideId, conflict.field)
    },
    [controller],
  )

  const handleGoToConflict = useCallback(
    (conflict: NotesV2ConflictView) => {
      setActiveTab(conflict.tab)
      controller.goToConflictSlide(conflict.slideId)
    },
    [controller],
  )

  const handleConfirmReload = useCallback(async () => {
    setConfirmingReload(false)
    if (!presentationId) return
    const completed = await controller.confirmReloadDeck(presentationId)
    if (completed) {
      onRequestDeckReload?.()
    }
  }, [controller, presentationId, onRequestDeckReload])

  const fieldHelpId = useId()
  const disabled = snapshot.inputDisabled
  const readOnly = snapshot.inputReadOnly
  const waitingForFirstRead = snapshot.waitingForFirstRead
  const isPlaceholderSlide = snapshot.isPlaceholderSlide
  const displaySlideNumber =
    (snapshot.selectionStatus === 'confirmed' || snapshot.selectionStatus === 'placeholder')
    && snapshot.confirmedVisualIndex !== null
      ? snapshot.confirmedVisualIndex + 1
      : null

  const otherSlideConflicts = snapshot.allConflicts.filter(
    (c) => !c.isOnActiveSlide || c.tab !== activeTab,
  )
  const hasConflicts = snapshot.allConflicts.length > 0
  const hasFailedSave = snapshot.saveState === 'error' && snapshot.hasUnsavedOrInFlightCurrentDeck
  const isSavingWaiting =
    Boolean(presentationId)
    && snapshot.hasUnsavedOrInFlightCurrentDeck
    && (snapshot.saveState === 'saving' || snapshot.saveState === 'syncing')

  // CA2-2542 §A.1 / REPAIR-GEMINI-C.md: wait strictly >10s of continuous saving per deck before offering Reload deck;
  // keyed strictly by deck and continuous saving (never slide switch or draft text), cleared on settle/deck-switch/unmount.
  useEffect(() => {
    setSlowSaveWaiting(false)
    if (!isSavingWaiting) return
    const timer = setTimeout(() => {
      setSlowSaveWaiting(true)
    }, NOTES_V2_SLOW_SAVE_RELOAD_MS)
    return () => clearTimeout(timer)
  }, [isSavingWaiting, presentationId])

  const showReloadAction =
    Boolean(presentationId) && (hasConflicts || hasFailedSave || (isSavingWaiting && slowSaveWaiting))

  useEffect(() => {
    if (!showReloadAction) setConfirmingReload(false)
  }, [showReloadAction])

  const saveHelp =
    snapshot.selectionStatus === 'error'
      ? snapshot.selectionError || 'Could not confirm which slide is on screen.'
      : snapshot.deckMissing
        ? snapshot.lastError || 'This deck could not be found. Your drafts were kept so you can copy them.'
        : snapshot.saveState === 'error'
          ? snapshot.lastError || (snapshot.hasUnsavedOrInFlightCurrentDeck
            ? 'Changes are not saved yet. Retry to confirm and save.'
            : 'Could not load notes from server. Retry to try again.')
          : snapshot.saveState === 'syncing'
            ? 'Changes are still waiting to save.'
            : null

  const describedBy = (field: string) =>
    studioShell
      ? `${fieldHelpId}-${field}${saveHelp && activeTab !== 'qa' ? ` ${fieldHelpId}-save` : ''}`
      : undefined

  const renderConflictCard = (conflict: NotesV2ConflictView, inStatusArea = false) => (
    <div
      key={`${conflict.slideId}:${conflict.field}`}
      data-studio-notes-field-conflict={inStatusArea ? undefined : conflict.tab}
      data-studio-notes-status-conflict={inStatusArea ? conflict.slideId : undefined}
      role="alert"
      className="shrink-0 mt-2 mb-2 rounded-md border border-amber-300 bg-amber-50/90 p-2 text-xs text-slate-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-slate-100"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
        <span>{conflict.title}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-studio-notes-conflict-action="keep-mine"
            data-studio-notes-conflict-field={conflict.tab}
            data-studio-notes-conflict-slide={conflict.slideId}
            onClick={() => handleKeepMine(conflict)}
            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
          >
            Keep mine
          </button>
          <button
            type="button"
            data-studio-notes-conflict-action="use-other"
            data-studio-notes-conflict-field={conflict.tab}
            data-studio-notes-conflict-slide={conflict.slideId}
            onClick={() => handleUseOther(conflict)}
            className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800"
          >
            Use the other text
          </button>
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        <div className="rounded border border-slate-200 bg-white/80 p-1.5 dark:border-slate-700 dark:bg-slate-900/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Your draft</div>
          <div
            data-studio-notes-conflict-yours={conflict.tab}
            className="mt-0.5 whitespace-pre-wrap break-words select-text"
          >
            {conflict.draftText}
          </div>
        </div>
        <div className="rounded border border-slate-200 bg-white/80 p-1.5 dark:border-slate-700 dark:bg-slate-900/60">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Other text</div>
          <div
            data-studio-notes-conflict-theirs={conflict.tab}
            className="mt-0.5 whitespace-pre-wrap break-words select-text"
          >
            {conflict.serverText}
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <div
        data-studio-notes-handle={studioShell ? 'true' : undefined}
        className="relative h-0 flex-shrink-0 z-10"
      >
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? 'Hide script and notes' : 'Show script and notes'}
          onClick={handleToggleExpanded}
          className={cn(
            'absolute left-1/2 -translate-x-1/2 bottom-0',
            'px-3 py-0.5 rounded-t-md shadow-sm border border-b-0',
            'flex items-center justify-center gap-1 cursor-pointer transition-colors',
            expanded
              ? 'bg-indigo-200 hover:bg-indigo-300 border-indigo-400 text-indigo-700 dark:bg-indigo-900/50 dark:hover:bg-indigo-800/60 dark:border-indigo-700 dark:text-indigo-200'
              : 'bg-indigo-100 hover:bg-indigo-200 border-indigo-300 text-indigo-600 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-indigo-300',
          )}
          title={expanded ? 'Hide script & notes' : 'Show script & notes'}
        >
          {expanded ? <ChevronDown className="h-2.5 w-2.5" /> : <ChevronUp className="h-2.5 w-2.5" />}
          <span className="text-[9px] font-semibold uppercase tracking-wider select-none leading-none">
            Notes
          </span>
        </button>
      </div>

      {expanded && (
        <div
          data-studio-slide-notes={studioShell ? 'true' : undefined}
          data-studio-notes-v2="true"
          data-studio-notes-tab={studioShell ? activeTab : undefined}
          className={cn(
            'flex-shrink-0 border-t border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900 flex flex-col',
            activeTab === 'qa' ? 'h-96' : 'h-60',
          )}
        >
          <Tabs
            value={activeTab}
            onValueChange={handleTabChange}
            className="flex-1 flex flex-col min-h-0 px-4 pt-2 pb-3"
          >
            <div
              data-studio-notes-header={studioShell ? 'true' : undefined}
              className="flex-shrink-0 flex items-center justify-between gap-2"
            >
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

              <div
                data-studio-notes-status={studioShell ? 'true' : undefined}
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center gap-2 text-xs text-slate-400 dark:text-slate-500"
              >
                {snapshot.selectionStatus === 'placeholder' && (
                  <span
                    data-studio-notes-placeholder-status="true"
                    className="text-slate-500 dark:text-slate-400"
                  >
                    Building slide…
                  </span>
                )}
                {snapshot.selectionStatus === 'confirming' && (
                  <span className="text-slate-500 dark:text-slate-400">
                    {waitingForFirstRead ? 'Loading notes…' : 'Checking slide…'}
                  </span>
                )}
                {snapshot.selectionStatus === 'confirmed' && waitingForFirstRead && !snapshot.hasUnsavedOrInFlightCurrentDeck && (
                  <span className="text-slate-500 dark:text-slate-400">Loading notes…</span>
                )}
                {snapshot.selectionStatus === 'error' && (
                  <>
                    <span className="text-amber-600 dark:text-amber-400">Slide order unavailable</span>
                    <button
                      type="button"
                      data-studio-notes-order-retry="true"
                      onClick={() => controller.retryFrameConfirmation()}
                      className="underline text-xs font-medium text-indigo-600 dark:text-indigo-300"
                    >
                      Retry
                    </button>
                  </>
                )}
                {snapshot.selectionStatus !== 'error' && snapshot.saveState === 'saving' && (
                  <span className="flex items-center gap-1">
                    <span className="h-3 w-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    Saving…
                  </span>
                )}
                {snapshot.selectionStatus !== 'error' && snapshot.saveState === 'saved' && !hasConflicts && (
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <Check className="h-3 w-3" />
                    Saved
                  </span>
                )}
                {snapshot.selectionStatus !== 'error' && snapshot.saveState === 'syncing' && (
                  <span className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <span className="h-3 w-3 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
                    Syncing…
                  </span>
                )}
                {snapshot.selectionStatus !== 'error' && snapshot.saveState === 'error' && snapshot.hasUnsavedOrInFlightCurrentDeck && (
                  <span className="text-amber-600 dark:text-amber-400">Not saved</span>
                )}
                {snapshot.selectionStatus !== 'error' && snapshot.canRetrySync && presentationId && (
                  <button
                    type="button"
                    data-studio-notes-retry="true"
                    onClick={() => controller.retryDeckSync(presentationId)}
                    className="underline text-xs font-medium text-indigo-600 dark:text-indigo-300"
                  >
                    Retry
                  </button>
                )}
                {hasConflicts && (
                  <span className="text-amber-700 dark:text-amber-300">
                    {snapshot.allConflicts[0].title}
                  </span>
                )}
                {showReloadAction && !confirmingReload && (
                  <button
                    type="button"
                    data-studio-notes-reload-trigger="true"
                    onClick={() => setConfirmingReload(true)}
                    className="underline text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Reload deck
                  </button>
                )}
                <span>{displaySlideNumber !== null ? `Slide ${displaySlideNumber}` : 'Slide —'}</span>
              </div>
            </div>

            <div
              data-studio-notes-body={studioShell ? 'true' : undefined}
              className={cn(
                'flex-1 min-h-0 flex flex-col',
                activeTab !== 'qa' && 'overflow-y-auto',
              )}
            >
            {confirmingReload && (
              <div
                data-studio-notes-reload-confirmation="true"
                role="alert"
                className="shrink-0 mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-slate-100"
              >
                <span>Reload deck? This clears unsaved notes and conflicts for this deck.</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-studio-notes-reload-confirm="true"
                    onClick={handleConfirmReload}
                    className="rounded border border-amber-500 bg-amber-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-700"
                  >
                    Reload deck
                  </button>
                  <button
                    type="button"
                    data-studio-notes-reload-cancel="true"
                    onClick={() => setConfirmingReload(false)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {studioShell && activeTab !== 'qa' && saveHelp && (
              <p
                id={`${fieldHelpId}-save`}
                data-studio-notes-save-help={snapshot.selectionStatus === 'error' ? 'error' : snapshot.saveState}
                role={snapshot.saveState === 'error' || snapshot.selectionStatus === 'error' ? 'alert' : undefined}
              >
                {saveHelp}
              </p>
            )}

            {/* Rule 4: Conflicts on other slides (Go to slide by ID, or full choices in status area if absent from frame). */}
            {activeTab !== 'qa' && otherSlideConflicts.length > 0 && (
              <div data-studio-notes-other-conflicts="true" className="shrink-0 mt-2 space-y-1.5">
                {otherSlideConflicts.map((conflict) =>
                  conflict.frameVisualIndex !== null ? (
                    <div
                      key={`${conflict.slideId}:${conflict.field}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs text-slate-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-slate-100"
                    >
                      <span>{conflict.title}</span>
                      <button
                        type="button"
                        data-studio-notes-conflict-goto={conflict.slideId}
                        onClick={() => handleGoToConflict(conflict)}
                        className="underline text-xs font-medium text-indigo-700 dark:text-indigo-300"
                      >
                        Go to slide
                      </button>
                    </div>
                  ) : (
                    renderConflictCard(conflict, true)
                  ),
                )}
              </div>
            )}

            {/* Rule 4: Confirmed slide removal notices (selectable unsaved text until dismissed). */}
            {activeTab !== 'qa' && snapshot.removedNotices.length > 0 && (
              <div className="shrink-0 mt-1.5 space-y-1.5">
                {snapshot.removedNotices.map((notice) => (
                  <div
                    key={notice.slideId}
                    data-studio-notes-removed-notice={notice.slideId}
                    role="alert"
                    className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-slate-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-slate-100"
                  >
                    <div className="flex items-center justify-between gap-2 font-medium">
                      <span>Slide removed. Your text was not saved.</span>
                      {presentationId && (
                        <button
                          type="button"
                          data-studio-notes-removed-dismiss={notice.slideId}
                          onClick={() => controller.dismissRemovedNotice(presentationId, notice.slideId)}
                          className="underline text-xs text-slate-600 dark:text-slate-300"
                        >
                          Dismiss
                        </button>
                      )}
                    </div>
                    <div className="mt-1 space-y-1">
                      {notice.fields.map((f) => (
                        <div key={f.field} className="rounded bg-white/80 p-1.5 dark:bg-slate-900/60">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">{f.label}</div>
                          <div
                            data-studio-notes-removed-text={`${notice.slideId}:${f.field}`}
                            className="whitespace-pre-wrap break-words select-text"
                          >
                            {f.text}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Rule 4: Whole deck missing -> automatic retries stopped, drafts kept copyable, offer Retry. */}
            {activeTab !== 'qa' && snapshot.deckMissing && (
              <div
                data-studio-notes-deck-missing="true"
                role="alert"
                className="shrink-0 mt-1.5 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-slate-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-slate-100"
              >
                <div className="flex items-center justify-between gap-2 font-medium">
                  <span>This deck could not be found. Copy your unsaved text or retry.</span>
                  {presentationId && (
                    <button
                      type="button"
                      data-studio-notes-retry="true"
                      onClick={() => controller.retryDeckSync(presentationId)}
                      className="underline text-xs font-medium text-indigo-700 dark:text-indigo-300"
                    >
                      Retry
                    </button>
                  )}
                </div>
                {snapshot.copyableDrafts.length > 0 && (
                  <div className="mt-1 space-y-1">
                    {snapshot.copyableDrafts.map((item) => (
                      <div
                        key={`${item.slideId}:${item.field}`}
                        data-studio-notes-copyable-draft={`${item.slideId}:${item.field}`}
                        className="rounded bg-white/80 p-1.5 select-text dark:bg-slate-900/60"
                      >
                        <div className="text-[10px] font-semibold uppercase text-slate-500">
                          {item.frameSlideNumber ? `Slide ${item.frameSlideNumber} · ` : ''}
                          {item.label}
                        </div>
                        <div className="whitespace-pre-wrap break-words select-text">{item.text}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <TabsContent
              value="script"
              data-studio-notes-editor={studioShell ? 'true' : undefined}
              className="grow shrink-0 mt-2 flex flex-col"
            >
              {studioShell && (
                <p id={`${fieldHelpId}-script`} data-studio-notes-field-help="true">
                  {isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : waitingForFirstRead
                      ? 'Loading notes…'
                      : disabled || readOnly
                        ? 'Confirming the slide on screen…'
                        : `Spoken words for slide ${displaySlideNumber}. Changes save automatically.`}
                </p>
              )}
              {snapshot.activeFieldConflicts.script && renderConflictCard(snapshot.activeFieldConflicts.script)}
              <SlideScriptPreview
                presentationId={presentationId}
                slideId={snapshot.activeSlideId}
                refreshToken={0}
              />
              <Textarea
                aria-label="Slide script"
                aria-describedby={describedBy('script')}
                value={waitingForFirstRead ? 'Loading notes…' : snapshot.activeDraft.script}
                onChange={(e) => handleFieldChange('script', e.target.value)}
                disabled={disabled}
                readOnly={readOnly}
                placeholder={
                  isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : 'Write the spoken narration for this slide…'
                }
                className={cn(
                  'flex-1 min-h-[80px] resize-none text-sm',
                  isPlaceholderSlide && 'bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400',
                )}
              />
            </TabsContent>

            <TabsContent
              value="notes"
              data-studio-notes-editor={studioShell ? 'true' : undefined}
              className="grow shrink-0 mt-2 flex flex-col"
            >
              {studioShell && (
                <p id={`${fieldHelpId}-notes`} data-studio-notes-field-help="true">
                  {isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : waitingForFirstRead
                      ? 'Loading notes…'
                      : disabled || readOnly
                        ? 'Confirming the slide on screen…'
                        : `Cues and talking points for slide ${displaySlideNumber}. Changes save automatically.`}
                </p>
              )}
              {snapshot.activeFieldConflicts.notes && renderConflictCard(snapshot.activeFieldConflicts.notes)}
              <Textarea
                aria-label="Speaker notes"
                aria-describedby={describedBy('notes')}
                value={waitingForFirstRead ? 'Loading notes…' : snapshot.activeDraft.notes}
                onChange={(e) => handleFieldChange('notes', e.target.value)}
                disabled={disabled}
                readOnly={readOnly}
                placeholder={
                  isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : 'Speaker notes for this slide…'
                }
                className={cn(
                  'flex-1 min-h-[80px] resize-none text-sm',
                  isPlaceholderSlide && 'bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400',
                )}
              />
            </TabsContent>

            <TabsContent
              value="references"
              data-studio-notes-editor={studioShell ? 'true' : undefined}
              className="grow shrink-0 mt-2 flex flex-col"
            >
              {studioShell && (
                <p id={`${fieldHelpId}-references`} data-studio-notes-field-help="true">
                  {isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : waitingForFirstRead
                      ? 'Loading notes…'
                      : disabled || readOnly
                        ? 'Confirming the slide on screen…'
                        : 'One source or citation per line. Changes save automatically.'}
                </p>
              )}
              {snapshot.activeFieldConflicts.references &&
                renderConflictCard(snapshot.activeFieldConflicts.references)}
              <Textarea
                aria-label="Slide references"
                aria-describedby={describedBy('references')}
                value={waitingForFirstRead ? 'Loading notes…' : snapshot.activeDraft.references}
                onChange={(e) => handleFieldChange('references', e.target.value)}
                disabled={disabled}
                readOnly={readOnly}
                placeholder={
                  isPlaceholderSlide
                    ? 'This slide is still being built…'
                    : 'Sources and citations for this slide — one per line…'
                }
                className={cn(
                  'flex-1 min-h-[80px] resize-none text-sm',
                  isPlaceholderSlide && 'bg-slate-50 text-slate-500 dark:bg-slate-800/50 dark:text-slate-400',
                )}
              />
            </TabsContent>

            <TabsContent
              forceMount
              value="qa"
              className="flex-1 min-h-0 mt-2 data-[state=inactive]:hidden"
            >
              <DeckQaInbox sessionId={sessionId} onUnansweredChange={setUnansweredQuestions} />
            </TabsContent>
            </div>
          </Tabs>
        </div>
      )}
    </>
  )
}
