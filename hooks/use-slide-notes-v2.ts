"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getPresentationForNotesV2,
  updateSlideNarrationV2,
  type SlideNarrationUpdateV2Result,
} from '@/lib/layout-service-client'
import {
  createNotesSaveV2Controller,
  type DeckVersionStepRelay,
  type NotesSaveV2Controller,
  type NotesV2Snapshot,
  type StructuralMutationHandle,
} from '@/lib/studio-notes-save-v2'
import { CHAT_ELEMENT_EDIT_ENABLED, NOTES_UPDATED_EVENT } from '@/lib/chat-element-edit-wire'

const READ_FRAME_ORDER_TIMEOUT_MS = 8_000
const ACQUIRE_DECK_WRITE_TURN_TIMEOUT_MS = 15_000
const RELEASE_DECK_WRITE_TURN_TIMEOUT_MS = 5_000

const ISO_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(?:Z|([+-])(\d{2}):?(\d{2}))?$/i

/** Parse an ISO timestamp with Layout's exact microsecond precision without truncating to ms. */
function parseDeckVersionInstant(value: string | null | undefined): { seconds: number; micros: number } | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  const match = ISO_TIMESTAMP_RE.exec(trimmed)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2]) - 1
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  const frac = (match[7] || '').padEnd(6, '0').slice(0, 6)
  const micros = Number(frac)
  let utcMs = Date.UTC(year, month, day, hour, minute, second)
  if (!Number.isFinite(utcMs) || !Number.isFinite(micros)) return null
  if (match[8]) {
    const sign = match[8] === '+' ? 1 : -1
    const offsetMinutes = Number(match[9]) * 60 + Number(match[10])
    utcMs -= sign * offsetMinutes * 60000
  }
  return { seconds: utcMs / 1000, micros }
}

function compareDeckVersionInstants(a: string | null | undefined, b: string | null | undefined): number | null {
  const parsedA = parseDeckVersionInstant(a)
  const parsedB = parseDeckVersionInstant(b)
  if (!parsedA || !parsedB) return null
  if (parsedA.seconds !== parsedB.seconds) return parsedA.seconds > parsedB.seconds ? 1 : -1
  if (parsedA.micros !== parsedB.micros) return parsedA.micros > parsedB.micros ? 1 : -1
  return 0
}

export interface NotesV2ViewerBridge {
  beginStructuralChange: (kind: 'move' | 'add' | 'duplicate' | 'delete') => StructuralMutationHandle
  beginSelectionChange: () => number
  confirmSelectionChange: (navigationToken?: number) => void
  onFrameLoaded: () => void
  onBuildOrChatChange: () => void
  confirmReloadDeck: (deckId?: string | null) => Promise<void>
}

export interface UseSlideNotesV2Options {
  /** Strictly `process.env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'`. When false, completely inert. */
  enabled: boolean
  presentationId: string | null
  approvedIframeNavigationUrl: string | null
  iframeRef: React.RefObject<HTMLIFrameElement | null>
  viewerIsReady: boolean
  currentSlideIndex: number
  slideStructure?: unknown
  canvasDirtyOrInFlight: boolean
  viewerOrigin: string | null
  layoutUrlConfigError: unknown
  sendCommand: (
    iframe: HTMLIFrameElement | null,
    action: string,
    params?: Record<string, any>,
    optionsOrTimeout?: number | { timeoutMs?: number; requireRequestId?: boolean },
  ) => Promise<any>
  postCommand: (
    iframe: HTMLIFrameElement | null,
    action: string,
    params?: Record<string, any>,
  ) => void
  onGoToSlide: (slideIndex: number) => void | Promise<void>
  toast: (t: { title: string; description: string; variant?: 'default' | 'destructive' }) => void
}

export interface UseSlideNotesV2Result {
  controller: NotesSaveV2Controller
  snapshot: NotesV2Snapshot
  bridge: NotesV2ViewerBridge
  unsavedForCurrentDeck: boolean
  unsavedAnyDeck: boolean
}

/**
 * Lives in PresentationViewer ABOVE SlideNotesPanelV2 so collapsing the panel
 * or entering fullscreen never unmounts the controller or loses work.
 * When `enabled` is false: zero reads, relays, timers, listeners, or commands.
 */
export function useSlideNotesV2(options: UseSlideNotesV2Options): UseSlideNotesV2Result | null {
  const {
    enabled,
    presentationId,
    approvedIframeNavigationUrl,
    iframeRef,
    viewerIsReady,
    currentSlideIndex,
    slideStructure,
    canvasDirtyOrInFlight,
    viewerOrigin,
    layoutUrlConfigError,
    sendCommand,
    postCommand,
    onGoToSlide,
    toast,
  } = options

  const latestRef = useRef({
    presentationId,
    approvedIframeNavigationUrl,
    viewerIsReady,
    currentSlideIndex,
    viewerOrigin,
    layoutUrlConfigError,
    sendCommand,
    postCommand,
    onGoToSlide,
    toast,
    canvasDirtyOrInFlight,
  })
  latestRef.current = {
    presentationId,
    approvedIframeNavigationUrl,
    viewerIsReady,
    currentSlideIndex,
    viewerOrigin,
    layoutUrlConfigError,
    sendCommand,
    postCommand,
    onGoToSlide,
    toast,
    canvasDirtyOrInFlight,
  }

  // Track exact iframe instance bound to each frame generation so recordDeckVersionStep
  // and Piece 060 write turns ONLY ever communicate with the exact same current trusted edit frame.
  const frameInstanceByGenRef = useRef<{ frameGen: number; iframe: HTMLIFrameElement | null }>({
    frameGen: 0,
    iframe: null,
  })
  const frameWriteTurnRef = useRef<{
    frameGen: number
    deckId: string | null
    iframe: HTMLIFrameElement | null
    capable: boolean
    pendingCancels: Set<() => void>
  }>({
    frameGen: 0,
    deckId: null,
    iframe: null,
    capable: false,
    pendingCancels: new Set(),
  })
  const turnSeqRef = useRef(0)
  const turnRecordedStepsRef = useRef<Set<string>>(new Set())

  const rotateFrameGeneration = (nextIframe: HTMLIFrameElement | null, nextDeckId: string | null) => {
    const prevCancels = Array.from(frameWriteTurnRef.current.pendingCancels)
    frameWriteTurnRef.current.pendingCancels.clear()
    for (const cancel of prevCancels) {
      try {
        cancel()
      } catch {
        // ignore cancel listener errors
      }
    }
    const nextGen = frameInstanceByGenRef.current.frameGen + 1
    frameInstanceByGenRef.current = { frameGen: nextGen, iframe: nextIframe }
    frameWriteTurnRef.current = {
      frameGen: nextGen,
      deckId: nextDeckId,
      iframe: nextIframe,
      capable: false,
      pendingCancels: new Set(),
    }
    turnRecordedStepsRef.current.clear()
  }

  const hasTrustedWriteTurnCapability = (deckId: string): boolean => {
    const cur = latestRef.current
    const frame = iframeRef.current
    const state = frameWriteTurnRef.current
    return Boolean(
      frame
      && cur.viewerOrigin
      && !cur.layoutUrlConfigError
      && deckId
      && deckId === cur.presentationId
      && state.capable === true
      && state.iframe === frame
      && state.deckId === deckId
      && state.frameGen === frameInstanceByGenRef.current.frameGen
    )
  }

  const controllerRef = useRef<NotesSaveV2Controller | null>(null)
  const [snapshotState, setSnapshotState] = useState<{
    ctrl: NotesSaveV2Controller
    snap: NotesV2Snapshot
  } | null>(null)
  const [notesDirtyAny, setNotesDirtyAny] = useState(false)
  const [canvasPendingChanges, setCanvasPendingChanges] = useState(false)
  const effectiveCanvasDirty = canvasDirtyOrInFlight || canvasPendingChanges
  latestRef.current.canvasDirtyOrInFlight = effectiveCanvasDirty

  const createController = (): NotesSaveV2Controller => {
    let created: NotesSaveV2Controller
    created = createNotesSaveV2Controller({
      getPresentation: (deckId) => getPresentationForNotesV2(deckId),
      updateSlideNarration: async (deckId, slideId, fields, expectedUpdatedAt, opts): Promise<SlideNarrationUpdateV2Result> => {
        if (opts?.keepalive === true || !hasTrustedWriteTurnCapability(deckId)) {
          return updateSlideNarrationV2(deckId, slideId, fields, expectedUpdatedAt, opts)
        }

        const capturedFrame = iframeRef.current
        const capturedGen = frameInstanceByGenRef.current.frameGen
        const capturedTurnState = frameWriteTurnRef.current
        const turnId = `notes-turn-${++turnSeqRef.current}-${capturedGen}`

        const isStillSameFrame = (): boolean => {
          const now = latestRef.current
          return Boolean(
            capturedFrame
            && iframeRef.current === capturedFrame
            && frameInstanceByGenRef.current.frameGen === capturedGen
            && now.presentationId === deckId
            && now.viewerOrigin
            && !now.layoutUrlConfigError
          )
        }

        const raceWithFrameInvalidation = async <T,>(
          work: Promise<T>,
        ): Promise<{ cancelled: true } | { cancelled: false; value: T }> => {
          if (!isStillSameFrame()) return { cancelled: true }
          let cancelResolver: (() => void) | null = null
          const cancelPromise = new Promise<{ cancelled: true }>((resolve) => {
            cancelResolver = () => resolve({ cancelled: true })
          })
          const cancelFn = () => cancelResolver?.()
          capturedTurnState.pendingCancels.add(cancelFn)
          try {
            return await Promise.race([
              work.then((value) => ({ cancelled: false as const, value })),
              cancelPromise,
            ])
          } finally {
            capturedTurnState.pendingCancels.delete(cancelFn)
          }
        }

        const acquireTimeoutMs = opts?.timeoutMs ?? ACQUIRE_DECK_WRITE_TURN_TIMEOUT_MS
        let grant: any
        try {
          const raced = await raceWithFrameInvalidation(
            latestRef.current.sendCommand(
              capturedFrame,
              'acquireDeckWriteTurn',
              { deckId, turnId, frameGen: capturedGen },
              { timeoutMs: acquireTimeoutMs, requireRequestId: true },
            ),
          )
          if (raced.cancelled || !isStillSameFrame()) {
            return {
              kind: 'uncertain',
              code: 'FRAME_REPLACED',
              message: 'The presentation frame reloaded before the note could be saved. Your text was kept.',
            }
          }
          grant = raced.value
        } catch (error: any) {
          if (!isStillSameFrame()) {
            return {
              kind: 'uncertain',
              code: 'FRAME_REPLACED',
              message: 'The presentation frame reloaded before the note could be saved. Your text was kept.',
            }
          }
          if (error && typeof error === 'object' && (error.code === 'DECK_CHANGED' || error.deckChanged === true)) {
            return { kind: 'conflict', status: 409 }
          }
          latestRef.current.postCommand(capturedFrame, 'releaseDeckWriteTurn', {
            deckId,
            turnId,
            frameGen: capturedGen,
            outcome: 'cancelled',
          })
          const msg = typeof error?.message === 'string' ? error.message : ''
          return {
            kind: 'uncertain',
            timedOut: /timeout/i.test(msg),
            code: 'WRITE_TURN_UNAVAILABLE',
            message: 'Could not confirm the deck write turn. Your text was kept.',
          }
        }

        const validGrant = Boolean(
          grant
          && typeof grant === 'object'
          && grant.success === true
          && grant.action === 'acquireDeckWriteTurn'
          && grant.deckId === deckId
          && grant.turnId === turnId
          && grant.frameGen === capturedGen
        )

        const releaseTurn = async (
          outcome: 'success' | 'failure' | 'uncertain' | 'cancelled',
          step?: { before: string; after: string },
        ): Promise<boolean> => {
          if (!isStillSameFrame()) return false
          try {
            const raced = await raceWithFrameInvalidation(
              latestRef.current.sendCommand(
                capturedFrame,
                'releaseDeckWriteTurn',
                {
                  deckId,
                  turnId,
                  frameGen: capturedGen,
                  outcome,
                  ...(step ? { before: step.before, after: step.after } : {}),
                },
                { timeoutMs: RELEASE_DECK_WRITE_TURN_TIMEOUT_MS, requireRequestId: true },
              ),
            )
            if (raced.cancelled || !isStillSameFrame()) return false
            const rel = raced.value
            return Boolean(rel && typeof rel === 'object' && rel.success === true && rel.recorded === true)
          } catch {
            if (isStillSameFrame()) {
              latestRef.current.postCommand(capturedFrame, 'releaseDeckWriteTurn', {
                deckId,
                turnId,
                frameGen: capturedGen,
                outcome: outcome === 'success' ? 'failure' : outcome,
              })
            }
            return false
          }
        }

        if (!validGrant) {
          await releaseTurn('cancelled')
          return {
            kind: 'uncertain',
            code: 'WRITE_TURN_MISMATCH',
            message: 'Could not verify the deck write turn. Your text was kept.',
          }
        }

        // CA2-2560 §B.4: Compare frameVersion and expectedUpdatedAt as points in time with Layout's
        // microsecond precision. ONLY a strictly later frame sends 055 back to read and compare.
        // For an older or equal-instant frame, proceed with 055's checked expectedUpdatedAt on PATCH.
        const frameVersion = typeof grant.currentVersion === 'string' && grant.currentVersion.trim()
          ? grant.currentVersion.trim()
          : null
        const frameVsExpected = frameVersion && expectedUpdatedAt
          ? compareDeckVersionInstants(frameVersion, expectedUpdatedAt)
          : null
        if (frameVersion && expectedUpdatedAt && frameVsExpected !== null && frameVsExpected > 0) {
          await releaseTurn('cancelled')
          return { kind: 'conflict', status: 409, currentUpdatedAt: frameVersion }
        }
        const frameMatchesBase = Boolean(frameVersion && expectedUpdatedAt && frameVersion === expectedUpdatedAt)

        let patchResult: SlideNarrationUpdateV2Result
        try {
          patchResult = await updateSlideNarrationV2(deckId, slideId, fields, expectedUpdatedAt, opts)
        } catch (error: any) {
          await releaseTurn('failure')
          return {
            kind: 'uncertain',
            code: 'WRITE_ERROR',
            message: typeof error?.message === 'string' && error.message
              ? error.message
              : 'Could not confirm the note save. Your text was kept.',
          }
        }

        if (patchResult.kind === 'ok') {
          if (expectedUpdatedAt && patchResult.updatedAt && expectedUpdatedAt !== patchResult.updatedAt) {
            const stepKey = `${capturedGen}|${deckId}|${expectedUpdatedAt}|${patchResult.updatedAt}`
            // Suppress the separate legacy recordDeckVersionStep relay on both paths:
            // - matching base: releaseDeckWriteTurn records the verified before/after step once before unlocking;
            // - older/unmatched frame: release without a version step so the stale canvas never advances across another tab's edit.
            turnRecordedStepsRef.current.add(stepKey)
            if (frameMatchesBase) {
              await releaseTurn('success', { before: expectedUpdatedAt, after: patchResult.updatedAt })
            } else {
              await releaseTurn('success')
            }
          } else {
            await releaseTurn('success')
          }
          return patchResult
        }

        if (
          patchResult.kind === 'conflict'
          || patchResult.kind === 'not_found'
          || patchResult.kind === 'refused'
          || patchResult.kind === 'too_large'
        ) {
          await releaseTurn('failure')
          return patchResult
        }

        // CA2-2560 §B.3: an unanswered note ends the turn like failure (no version step, no frame lock).
        await releaseTurn('failure')
        return patchResult
      },
      readFrameState: async () => {
        const cur = latestRef.current
        const frame = iframeRef.current
        if (!frame) throw new Error('Iframe not ready')
        const capturedGen = frameInstanceByGenRef.current.frameGen
        const capturedDeckId = cur.presentationId
        const reply = await cur.sendCommand(frame, 'composeGetState', {}, { timeoutMs: READ_FRAME_ORDER_TIMEOUT_MS })
        const now = latestRef.current
        if (
          iframeRef.current === frame
          && frameInstanceByGenRef.current.frameGen === capturedGen
          && now.presentationId === capturedDeckId
          && Boolean(now.viewerOrigin)
          && !now.layoutUrlConfigError
          && frameWriteTurnRef.current.frameGen === capturedGen
        ) {
          frameWriteTurnRef.current.capable = Boolean(
            reply
            && typeof reply === 'object'
            && (reply as Record<string, unknown>).deck_write_serialization === true
          )
          frameWriteTurnRef.current.iframe = frame
          frameWriteTurnRef.current.deckId = capturedDeckId
        }
        return reply
      },
      getCurrentFrameToken: () => iframeRef.current,
      relayDeckVersionStep: (step: DeckVersionStepRelay) => {
        const cur = latestRef.current
        const frame = iframeRef.current
        if (!frame || !cur.viewerOrigin || cur.layoutUrlConfigError) return
        if (!step.deckId || step.deckId !== cur.presentationId) return
        if (!step.before || !step.after || step.before === step.after) return
        const stepKey = `${frameInstanceByGenRef.current.frameGen}|${step.deckId}|${step.before}|${step.after}`
        if (turnRecordedStepsRef.current.delete(stepKey)) {
          return
        }
        // Only relay to the exact same current trusted edit frame!
        if (
          frameInstanceByGenRef.current.iframe !== null
          && frameInstanceByGenRef.current.iframe !== frame
        ) {
          return
        }
        cur.postCommand(frame, 'recordDeckVersionStep', {
          deckId: step.deckId,
          before: step.before,
          after: step.after,
        })
      },
      navigateToVisualIndex: (visualIndex: number) => {
        void latestRef.current.onGoToSlide(visualIndex)
      },
      onStateChange: (next) => {
        if (controllerRef.current === created) {
          setSnapshotState({ ctrl: created, snap: next })
        }
      },
      onDirtyChange: (dirtyAny) => {
        if (controllerRef.current === created) {
          setNotesDirtyAny(dirtyAny)
        }
      },
      onToast: (t) => {
        if (controllerRef.current === created) {
          latestRef.current.toast(t)
        }
      },
    })
    return created
  }

  if (enabled && !controllerRef.current) {
    controllerRef.current = createController()
  }

  // Remembered prop refs (reset on cleanup so React StrictMode's second mount with a fresh
  // controller always receives its active deck and signals properly).
  const prevDeckIdRef = useRef<string | null | undefined>(undefined)
  const prevUrlRef = useRef<{ deckId: string | null; url: string | null }>({
    deckId: null,
    url: null,
  })
  const prevReadyRef = useRef<boolean>(viewerIsReady)
  const prevSlideIdxRef = useRef<{ deckId: string | null; index: number }>({
    deckId: null,
    index: currentSlideIndex,
  })
  const prevStructureRef = useRef<{ deckId: string | null; structure: unknown }>({
    deckId: null,
    structure: undefined,
  })

  // Flush writable decks once and dispose timers on viewer unmount (only when enabled).
  // Under reactStrictMode (cleanup -> remount without re-rendering first), recreate the
  // controller in setup and reset remembered refs in cleanup so the second mount stays alive.
  useEffect(() => {
    if (!enabled) return
    if (!controllerRef.current) {
      const fresh = createController()
      controllerRef.current = fresh
      setSnapshotState({ ctrl: fresh, snap: fresh.getSnapshot() })
    }
    return () => {
      rotateFrameGeneration(null, null)
      controllerRef.current?.dispose()
      controllerRef.current = null
      prevDeckIdRef.current = undefined
      prevUrlRef.current = { deckId: null, url: null }
      prevReadyRef.current = latestRef.current.viewerIsReady
      prevSlideIdxRef.current = { deckId: null, index: latestRef.current.currentSlideIndex }
      prevStructureRef.current = { deckId: null, structure: undefined }
    }
  }, [enabled])

  // Sync active presentationId (deck switches keep prior deck isolated and draining).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    if (prevDeckIdRef.current === presentationId) return
    prevDeckIdRef.current = presentationId
    rotateFrameGeneration(iframeRef.current, presentationId)
    controllerRef.current.setActiveDeck(presentationId, { ready: latestRef.current.viewerIsReady })
  }, [enabled, presentationId, iframeRef])

  // Track automatic frame address changes on the SAME deck (NEVER clears drafts or conflicts).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const prev = prevUrlRef.current
    prevUrlRef.current = { deckId: presentationId, url: approvedIframeNavigationUrl }
    if (!presentationId || prev.deckId !== presentationId) return
    if (prev.url !== null && prev.url !== approvedIframeNavigationUrl) {
      rotateFrameGeneration(iframeRef.current, presentationId)
      controllerRef.current.onAutomaticFrameAddressChange(latestRef.current.viewerIsReady)
    }
  }, [enabled, presentationId, approvedIframeNavigationUrl, iframeRef])

  // Confirm frame when viewer becomes ready (initialize with initial viewerIsReady so mount doesn't double-fire).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const wasReady = prevReadyRef.current
    prevReadyRef.current = viewerIsReady
    if (viewerIsReady && !wasReady && presentationId) {
      rotateFrameGeneration(iframeRef.current, presentationId)
      controllerRef.current.onFrameReady('ready')
    }
  }, [enabled, viewerIsReady, presentationId, iframeRef])

  // Confirm frame on selection changes (from polls, arrows, or external slide updates).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const prev = prevSlideIdxRef.current
    prevSlideIdxRef.current = { deckId: presentationId, index: currentSlideIndex }
    if (!presentationId || prev.deckId !== presentationId) return
    if (prev.index !== currentSlideIndex) {
      controllerRef.current.confirmSelectionChange()
    }
  }, [enabled, presentationId, currentSlideIndex])

  // Build or chat change (slideStructure updated) -> confirm actual frame & refresh clean fields.
  // NEVER assigns a field to a different slide ID from slideStructure or slide count!
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const prev = prevStructureRef.current
    prevStructureRef.current = { deckId: presentationId, structure: slideStructure }
    if (!presentationId || prev.deckId !== presentationId) return
    if (slideStructure && slideStructure !== prev.structure) {
      controllerRef.current.onBuildOrChatChange()
    }
  }, [enabled, presentationId, slideStructure])

  // External script/chat note writes -> fresh deck GET (never clobbers dirty/conflicted fields).
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const onScriptWritten = () => {
      const pid = latestRef.current.presentationId
      if (pid) void controllerRef.current?.fetchDeck(pid, { reason: 'external-write' })
    }
    window.addEventListener('deckster:narration-script-written', onScriptWritten)
    return () => window.removeEventListener('deckster:narration-script-written', onScriptWritten)
  }, [enabled])

  useEffect(() => {
    if (!enabled || !CHAT_ELEMENT_EDIT_ENABLED || typeof window === 'undefined') return
    const onNotesUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ presentationId?: unknown }>).detail
      const pid = latestRef.current.presentationId
      if (!pid || !detail || detail.presentationId !== pid) return
      void controllerRef.current?.fetchDeck(pid, { reason: 'external-write' })
    }
    window.addEventListener(NOTES_UPDATED_EVENT, onNotesUpdated)
    return () => window.removeEventListener(NOTES_UPDATED_EVENT, onNotesUpdated)
  }, [enabled])

  // Track explicit canvas saveStatusChanged hasPendingChanges without conflating entering Edit Mode.
  useEffect(() => {
    if (!enabled) return
    setCanvasPendingChanges(false)
  }, [enabled, presentationId, approvedIframeNavigationUrl])

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const onSaveStatusMessage = (event: MessageEvent) => {
      const origin = latestRef.current.viewerOrigin
      if (!origin || latestRef.current.layoutUrlConfigError) return
      const win = iframeRef.current?.contentWindow
      if (!win || event.source !== win || event.origin !== origin) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      const type = (data as Record<string, unknown>).type
      if (type !== 'save_status' && type !== 'saveStatusChanged') return
      const hasPending = (data as Record<string, unknown>).hasPendingChanges
      if (typeof hasPending === 'boolean') {
        setCanvasPendingChanges(hasPending)
      }
    }
    window.addEventListener('message', onSaveStatusMessage)
    return () => window.removeEventListener('message', onSaveStatusMessage)
  }, [enabled, iframeRef])

  // Hidden tab keepalive flush (at most ONE idle, compared, ready notes PATCH < 60,000 bytes)
  // and resume draining remaining slides / newer edits when the tab returns visible.
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void controllerRef.current?.handleVisibilityHidden()
      } else if (document.visibilityState === 'visible') {
        controllerRef.current?.handleVisibilityVisible()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [enabled])

  // Warn before leaving while EITHER canvas saver OR notes V2 saver has unresolved/in-flight work.
  const shouldWarnBeforeUnload = enabled && (effectiveCanvasDirty || notesDirtyAny)
  useEffect(() => {
    if (!shouldWarnBeforeUnload || typeof window === 'undefined') return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const ctrl = controllerRef.current
      const stillDirty =
        latestRef.current.canvasDirtyOrInFlight || Boolean(ctrl?.hasAnyUnsavedOrInFlight())
      if (!stillDirty) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [shouldWarnBeforeUnload])

  const bridge = useMemo<NotesV2ViewerBridge | null>(() => {
    if (!enabled) return null
    return {
      beginStructuralChange: (kind) =>
        controllerRef.current!.beginStructuralChange(kind),
      beginSelectionChange: () =>
        controllerRef.current!.beginSelectionChange(),
      confirmSelectionChange: (token) =>
        controllerRef.current!.confirmSelectionChange(token),
      onFrameLoaded: () => {
        prevReadyRef.current = true
        setCanvasPendingChanges(false)
        rotateFrameGeneration(iframeRef.current, latestRef.current.presentationId)
        controllerRef.current?.onFrameReady('ready')
      },
      onBuildOrChatChange: () => {
        controllerRef.current?.onBuildOrChatChange()
      },
      confirmReloadDeck: async (deckId) => {
        const target = deckId ?? latestRef.current.presentationId
        if (target) {
          await controllerRef.current?.confirmReloadDeck(target)
        }
      },
    }
  }, [enabled, iframeRef])

  if (!enabled || !controllerRef.current || !bridge) {
    return null
  }

  const currentSnapshot =
    snapshotState && snapshotState.ctrl === controllerRef.current
      ? snapshotState.snap
      : controllerRef.current.getSnapshot()
  return {
    controller: controllerRef.current,
    snapshot: currentSnapshot,
    bridge,
    unsavedForCurrentDeck: currentSnapshot.hasUnsavedOrInFlightCurrentDeck,
    unsavedAnyDeck: currentSnapshot.hasUnsavedOrInFlightAnyDeck,
  }
}
