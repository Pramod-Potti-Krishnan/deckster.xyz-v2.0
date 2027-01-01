"use client"

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getPresentationForNotesV2,
  updateSlideNarrationV2,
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
  // ONLY ever relays to the exact same current trusted edit frame.
  const frameInstanceByGenRef = useRef<{ frameGen: number; iframe: HTMLIFrameElement | null }>({
    frameGen: 0,
    iframe: null,
  })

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
      updateSlideNarration: (deckId, slideId, fields, expectedUpdatedAt, opts) =>
        updateSlideNarrationV2(deckId, slideId, fields, expectedUpdatedAt, opts),
      readFrameState: () => {
        const cur = latestRef.current
        const frame = iframeRef.current
        if (!frame) return Promise.reject(new Error('Iframe not ready'))
        return cur.sendCommand(frame, 'composeGetState', {}, { timeoutMs: READ_FRAME_ORDER_TIMEOUT_MS })
      },
      getCurrentFrameToken: () => iframeRef.current,
      relayDeckVersionStep: (step: DeckVersionStepRelay) => {
        const cur = latestRef.current
        const frame = iframeRef.current
        if (!frame || !cur.viewerOrigin || cur.layoutUrlConfigError) return
        if (!step.deckId || step.deckId !== cur.presentationId) return
        if (!step.before || !step.after || step.before === step.after) return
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
    frameInstanceByGenRef.current = { frameGen: frameInstanceByGenRef.current.frameGen + 1, iframe: iframeRef.current }
    controllerRef.current.setActiveDeck(presentationId, { ready: latestRef.current.viewerIsReady })
  }, [enabled, presentationId, iframeRef])

  // Track automatic frame address changes on the SAME deck (NEVER clears drafts or conflicts).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const prev = prevUrlRef.current
    prevUrlRef.current = { deckId: presentationId, url: approvedIframeNavigationUrl }
    if (!presentationId || prev.deckId !== presentationId) return
    if (prev.url !== null && prev.url !== approvedIframeNavigationUrl) {
      frameInstanceByGenRef.current = { frameGen: frameInstanceByGenRef.current.frameGen + 1, iframe: iframeRef.current }
      controllerRef.current.onAutomaticFrameAddressChange(latestRef.current.viewerIsReady)
    }
  }, [enabled, presentationId, approvedIframeNavigationUrl, iframeRef])

  // Confirm frame when viewer becomes ready (initialize with initial viewerIsReady so mount doesn't double-fire).
  useEffect(() => {
    if (!enabled || !controllerRef.current) return
    const wasReady = prevReadyRef.current
    prevReadyRef.current = viewerIsReady
    if (viewerIsReady && !wasReady && presentationId) {
      frameInstanceByGenRef.current = { frameGen: frameInstanceByGenRef.current.frameGen + 1, iframe: iframeRef.current }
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
        frameInstanceByGenRef.current = {
          frameGen: frameInstanceByGenRef.current.frameGen + 1,
          iframe: iframeRef.current,
        }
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
