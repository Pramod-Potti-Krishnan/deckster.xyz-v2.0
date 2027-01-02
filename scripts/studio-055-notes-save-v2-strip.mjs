// Piece 055 V2 (NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED, default off):
// Exact-once, idempotent strip helper recovering e3b918cf byte-for-byte for historical strip chains.
import assert from 'node:assert/strict'

export const NOTES_SAVE_V2_055_BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
export const NOTES_SAVE_V2_055_FILES = [
  'components/presentation-viewer.tsx',
  'lib/layout-service-client.ts',
]

export const NOTES_SAVE_V2_055_SCOPE_FILES = new Set([
  'components/presentation-viewer.tsx',
  'components/slide-notes-panel-v2.tsx',
  'hooks/use-slide-notes-v2.ts',
  'lib/layout-service-client.ts',
  'lib/studio-notes-save-v2.ts',
  'scripts/notes-save-v2-harness.mjs',
  'scripts/studio-055-notes-save-v2-strip.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-owner-chain-020.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-studio-row5-server-auth.mjs',
])

const SIGS = {
  'components/presentation-viewer.tsx': ['STUDIO_NOTES_SAVE_V2_ENABLED', 'SlideNotesPanelV2'],
  'lib/layout-service-client.ts': ['getPresentationForNotesV2', 'updateSlideNarrationV2'],
}

export const NOTES_SAVE_V2_055_PAIRS = {
  "components/presentation-viewer.tsx": [
    [
      "import { SlideThumbnailStrip, SlideThumbnail, type SlideComposeThumbnailJob } from './slide-thumbnail-strip'\nimport type { SlideRefineTarget } from '@/lib/slide-refinement'\nimport { SlideNotesPanel } from './slide-notes-panel'\nimport { SlideNotesPanelV2 } from './slide-notes-panel-v2'\nimport { useSlideNotesV2, type NotesV2ViewerBridge } from '@/hooks/use-slide-notes-v2'\nimport { CHAT_ELEMENT_EDIT_ENABLED } from '@/lib/chat-element-edit-wire' // CHAT-ELEMENT-EDIT (NEXT_PUBLIC_STUDIO_CHAT_ELEMENT_EDIT, default off): the viewer's save acks and edit mode, for an element edit from chat\nimport { publishViewerSaveEvent, registerChatEditViewer } from '@/lib/chat-element-edit-save' // CHAT-ELEMENT-EDIT\nimport { CHAT_STALE_VIEWER_GUARD_ENABLED } from '@/lib/chat-stale-viewer-guard' // CHAT-STALE-VIEWER-GUARD CHAT-PARITY (NEXT_PUBLIC_STUDIO_CHAT_STALE_VIEWER_GUARD, default off): a chat add or edit after a chat deck change; Reload deck ends a remembered save error",
      "import { SlideThumbnailStrip, SlideThumbnail, type SlideComposeThumbnailJob } from './slide-thumbnail-strip'\nimport type { SlideRefineTarget } from '@/lib/slide-refinement'\nimport { SlideNotesPanel } from './slide-notes-panel'\nimport { CHAT_ELEMENT_EDIT_ENABLED } from '@/lib/chat-element-edit-wire' // CHAT-ELEMENT-EDIT (NEXT_PUBLIC_STUDIO_CHAT_ELEMENT_EDIT, default off): the viewer's save acks and edit mode, for an element edit from chat\nimport { publishViewerSaveEvent, registerChatEditViewer } from '@/lib/chat-element-edit-save' // CHAT-ELEMENT-EDIT\nimport { CHAT_STALE_VIEWER_GUARD_ENABLED } from '@/lib/chat-stale-viewer-guard' // CHAT-STALE-VIEWER-GUARD CHAT-PARITY (NEXT_PUBLIC_STUDIO_CHAT_STALE_VIEWER_GUARD, default off): a chat add or edit after a chat deck change; Reload deck ends a remembered save error",
      "components/presentation-viewer.tsx:hunk-1"
    ],
    [
      "}: PresentationViewerProps) {\n  warmStudioFirstPaintConnections(VIEWER_ORIGIN) // STUDIO-FIRST-PAINT (NEXT_PUBLIC_STUDIO_FIRST_PAINT_ENABLED, default off): React hoists the preconnects for Layout and its CDNs into <head>; nothing with the flag off\n  const iframeRef = useRef<HTMLIFrameElement>(null)\n  const STUDIO_NOTES_SAVE_V2_ENABLED = process.env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'\n  const notesV2BridgeRef = useRef<NotesV2ViewerBridge | null>(null)\n  // STUDIO-COMP3-CALL-TILE: state begins\n  const studioCallCanvas = useStudioCallCanvas()\n  const studioCallRevisionRef = useRef(0)",
      "}: PresentationViewerProps) {\n  warmStudioFirstPaintConnections(VIEWER_ORIGIN) // STUDIO-FIRST-PAINT (NEXT_PUBLIC_STUDIO_FIRST_PAINT_ENABLED, default off): React hoists the preconnects for Layout and its CDNs into <head>; nothing with the flag off\n  const iframeRef = useRef<HTMLIFrameElement>(null)\n  // STUDIO-COMP3-CALL-TILE: state begins\n  const studioCallCanvas = useStudioCallCanvas()\n  const studioCallRevisionRef = useRef(0)",
      "components/presentation-viewer.tsx:hunk-2"
    ],
    [
      "    setIframeReady(true)\n    setPollingFailureCount(0) // Reset failure count on load\n    lastSlideInfoRef.current = null\n    if (typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onFrameLoaded()\n  }, [approvedIframeNavigationUrl, studioShell, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: load deps\n\n  // F8/S-03 (flag NEXT_PUBLIC_STUDIO_RAIL_SLIDE_IDENTITY_ENABLED, default off): when Layout serves",
      "    setIframeReady(true)\n    setPollingFailureCount(0) // Reset failure count on load\n    lastSlideInfoRef.current = null\n  }, [approvedIframeNavigationUrl, studioShell, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: load deps\n\n  // F8/S-03 (flag NEXT_PUBLIC_STUDIO_RAIL_SLIDE_IDENTITY_ENABLED, default off): when Layout serves",
      "components/presentation-viewer.tsx:hunk-3"
    ],
    [
      "  // existing effect-synced onSlideChangeRef instead; identity stays stable.\n  const handleGoToSlide = useCallback(async (slideIndex: number) => {\n    debugLog(`🎯 Navigating to slide ${slideIndex + 1}`)\n    const notesV2NavToken = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginSelectionChange() : undefined\n    try {\n    const navigation = beginStudioManualSlideNavigation(slideIndex)\n    const interaction = studioShell ? beginStudioViewerInteraction() : null\n    const nextSlide = slideIndex + 1",
      "  // existing effect-synced onSlideChangeRef instead; identity stays stable.\n  const handleGoToSlide = useCallback(async (slideIndex: number) => {\n    debugLog(`🎯 Navigating to slide ${slideIndex + 1}`)\n    const navigation = beginStudioManualSlideNavigation(slideIndex)\n    const interaction = studioShell ? beginStudioViewerInteraction() : null\n    const nextSlide = slideIndex + 1",
      "components/presentation-viewer.tsx:hunk-4"
    ],
    [
      "      await sendCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex }, { timeoutMs: 1500 })\n      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }\n      void navigation?.capture()\n      debugLog(`✅ Navigated to slide ${slideIndex + 1}`)\n    } catch (error) {\n      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }\n      console.warn('goToSlide response timed out; keeping optimistic slide state and sending fallback navigation.', error)\n      postCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex })\n      void navigation?.capture()\n    }\n    } finally {\n      if (notesV2NavToken !== undefined && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.confirmSelectionChange(notesV2NavToken)\n    }\n  }, [studioShell, beginStudioViewerInteraction, beginStudioManualSlideNavigation])\n\n  // Piece 055 V2 (NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED, strictly OFF by default):\n  // Controller lives above SlideNotesPanelV2 so closing the panel or entering fullscreen never loses work.\n  const canvasDirtyOrInFlight = isSaving || saveStatus !== 'saved'\n  const notesV2 = useSlideNotesV2({\n    enabled: STUDIO_NOTES_SAVE_V2_ENABLED,\n    presentationId,\n    approvedIframeNavigationUrl,\n    iframeRef,\n    viewerIsReady,\n    currentSlideIndex: Math.max(0, currentSlide - 1),\n    slideStructure,\n    canvasDirtyOrInFlight,\n    viewerOrigin: VIEWER_ORIGIN,\n    layoutUrlConfigError: LAYOUT_URL_CONFIG_ERROR,\n    sendCommand,\n    postCommand,\n    onGoToSlide: handleGoToSlide,\n    toast,\n  })\n  notesV2BridgeRef.current = notesV2?.bridge ?? null\n  useEffect(() => {\n    if (!STUDIO_NOTES_SAVE_V2_ENABLED || !STUDIO_DECK_CHANGED_NOTICE_ENABLED || !notesV2) return\n    reportViewerDeckState({\n      presentationId: presentationId ?? null,\n      slideCount: iframeReady && totalSlides > 0 ? totalSlides : null,\n      unsaved: saveStatus !== 'saved' || notesV2.unsavedForCurrentDeck,\n    })\n  }, [STUDIO_NOTES_SAVE_V2_ENABLED, presentationId, iframeReady, totalSlides, saveStatus, notesV2?.unsavedForCurrentDeck])\n\n  // Poll for slide info updates via postMessage (with exponential backoff)\n  useEffect(() => {\n    // Don't poll if iframe isn't ready",
      "      await sendCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex }, { timeoutMs: 1500 })\n      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }\n      void navigation?.capture()\n      debugLog(`✅ Navigated to slide ${slideIndex + 1}`)\n    } catch (error) {\n      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }\n      console.warn('goToSlide response timed out; keeping optimistic slide state and sending fallback navigation.', error)\n      postCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex })\n      void navigation?.capture()\n    }\n  }, [studioShell, beginStudioViewerInteraction, beginStudioManualSlideNavigation])\n\n  // Poll for slide info updates via postMessage (with exponential backoff)\n  useEffect(() => {\n    // Don't poll if iframe isn't ready",
      "components/presentation-viewer.tsx:hunk-5"
    ],
    [
      "    slideMutationPendingRef.current = true\n    if (studioShell) nativeSnapshotStructureEditedRef.current = true\n    commit<boolean>(setIsSlideMutationPending, true)\n    const notesV2AddOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('add') : null\n    const capturedNativeRevision = thumbnailNativeRevisionRef.current\n    const capturedMetadataRevision = thumbnailMetadataRef.current.revision\n    const invalidateThumbnails = studioShell ? captureThumbnailInvalidation(false) : () => {}",
      "    slideMutationPendingRef.current = true\n    if (studioShell) nativeSnapshotStructureEditedRef.current = true\n    commit<boolean>(setIsSlideMutationPending, true)\n    const capturedNativeRevision = thumbnailNativeRevisionRef.current\n    const capturedMetadataRevision = thumbnailMetadataRef.current.revision\n    const invalidateThumbnails = studioShell ? captureThumbnailInvalidation(false) : () => {}",
      "components/presentation-viewer.tsx:hunk-6"
    ],
    [
      "        },\n        mutationId,\n        { attempts: 12, delayMs: 250 },\n      ).catch((err) => {\n        notesV2AddOp?.failed({ refused: isDeckChangedError(err), ambiguous: layoutMutationStateIsAmbiguous(err) })\n        throw err\n      })\n      if (!isCurrentSlideMutation()) { notesV2AddOp?.failed({ refused: false, ambiguous: true }); reportRetiredAdd(); return }\n\n      if (result.success) {\n        // Backend sends slide_index and slide_count directly (not nested in data)",
      "        },\n        mutationId,\n        { attempts: 12, delayMs: 250 },\n      )\n      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }\n\n      if (result.success) {\n        // Backend sends slide_index and slide_count directly (not nested in data)",
      "components/presentation-viewer.tsx:hunk-7"
    ],
    [
      "            : `Slide ${newSlideNumber} was added. Select your slide again; do not add it again.`,\n        })\n\n        notesV2AddOp?.succeeded()\n        debugLog(`➕ Added ${layoutId} slide at position ${newSlideIndex + 1}`)\n      } else {\n        notesV2AddOp?.failed({ refused: true })\n      }\n    } catch (error) {\n      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }",
      "            : `Slide ${newSlideNumber} was added. Select your slide again; do not add it again.`,\n        })\n\n        debugLog(`➕ Added ${layoutId} slide at position ${newSlideIndex + 1}`)\n      }\n    } catch (error) {\n      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }",
      "components/presentation-viewer.tsx:hunk-8"
    ],
    [
      "        variant: 'destructive'\n      })\n    } finally {\n      notesV2AddOp?.failed({ refused: false, ambiguous: true })\n      if (!studioShell || slideMutationRequestRef.current === request) {\n        if (studioShell) slideMutationRequestRef.current = null\n        slideMutationPendingRef.current = false",
      "        variant: 'destructive'\n      })\n    } finally {\n      if (!studioShell || slideMutationRequestRef.current === request) {\n        if (studioShell) slideMutationRequestRef.current = null\n        slideMutationPendingRef.current = false",
      "components/presentation-viewer.tsx:hunk-9"
    ],
    [
      "    const mutation = beginStudioNativeSlideMutation('duplicate')\n    if (!mutation) return\n    const invalidateThumbnails = captureThumbnailInvalidation()\n    const notesV2DupOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('duplicate') : null\n\n    try {\n      try {\n      const result = await sendCommand(mutation.iframe, 'duplicateSlide', {\n        index: slideIndex,      // snake_case to match backend\n        insert_after: true\n      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {\n        notesV2DupOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })\n        throw err\n      })\n      if (!mutation.isCurrent()) { notesV2DupOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('duplicate'); return }\n\n      if (result.success) {\n        // Backend sends new_slide_index directly (not nested in data)",
      "    const mutation = beginStudioNativeSlideMutation('duplicate')\n    if (!mutation) return\n    const invalidateThumbnails = captureThumbnailInvalidation()\n\n    try {\n      const result = await sendCommand(mutation.iframe, 'duplicateSlide', {\n        index: slideIndex,      // snake_case to match backend\n        insert_after: true\n      }, studioShell ? { requireRequestId: true } : 5000)\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }\n\n      if (result.success) {\n        // Backend sends new_slide_index directly (not nested in data)",
      "components/presentation-viewer.tsx:hunk-10"
    ],
    [
      "          description: `Slide copied to position ${newSlideIndex + 1}`\n        })\n\n        notesV2DupOp?.succeeded()\n        debugLog(`📋 Duplicated slide ${slideIndex + 1} → ${newSlideIndex + 1}`)\n      } else {\n        notesV2DupOp?.failed({ refused: true })\n      }\n      } finally { notesV2DupOp?.failed({ refused: false, ambiguous: true }) }\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }",
      "          description: `Slide copied to position ${newSlideIndex + 1}`\n        })\n\n        debugLog(`📋 Duplicated slide ${slideIndex + 1} → ${newSlideIndex + 1}`)\n      }\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }",
      "components/presentation-viewer.tsx:hunk-11"
    ],
    [
      "    if (!mutation) return\n    if (studioShell && dialog) dialog.submitted = true\n    const invalidateThumbnails = captureThumbnailInvalidation()\n\n    mutation.commit<boolean>(setIsDeleting, true)\n    const notesV2DelOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('delete') : null\n    try {",
      "    if (!mutation) return\n    if (studioShell && dialog) dialog.submitted = true\n    const invalidateThumbnails = captureThumbnailInvalidation()\n\n    mutation.commit<boolean>(setIsDeleting, true)\n    try {",
      "components/presentation-viewer.tsx:hunk-12"
    ],
    [
      "      // Use bulk delete endpoint - pass all indices at once\n      const result = await sendCommand(mutation.iframe, 'deleteSlides', {\n        indices: slidesToDelete  // 0-based indices\n      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {\n        notesV2DelOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })\n        throw err\n      })\n      if (!mutation.isCurrent()) { notesV2DelOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('delete'); return }\n\n      debugLog('🗑️ Bulk delete response:', result)\n\n      if (!result.success) {\n        notesV2DelOp?.failed({ refused: true })\n        // Extract error message from various possible response formats\n        const errorMsg = result.message\n          || result.error",
      "      // Use bulk delete endpoint - pass all indices at once\n      const result = await sendCommand(mutation.iframe, 'deleteSlides', {\n        indices: slidesToDelete  // 0-based indices\n      }, studioShell ? { requireRequestId: true } : 5000)\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }\n\n      debugLog('🗑️ Bulk delete response:', result)\n\n      if (!result.success) {\n        // Extract error message from various possible response formats\n        const errorMsg = result.message\n          || result.error",
      "components/presentation-viewer.tsx:hunk-13"
    ],
    [
      "        description: message\n      })\n\n      notesV2DelOp?.succeeded()\n      debugLog(`🗑️ Bulk deleted ${deletedCount} slide(s), ${remainingCount} remaining`)\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }",
      "        description: message\n      })\n\n      debugLog(`🗑️ Bulk deleted ${deletedCount} slide(s), ${remainingCount} remaining`)\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }",
      "components/presentation-viewer.tsx:hunk-14"
    ],
    [
      "        description: error instanceof Error ? error.message : 'Failed to delete slides. Please try again.',\n        variant: 'destructive'\n      })\n    } finally {\n      notesV2DelOp?.failed({ refused: false, ambiguous: true })\n      if (!studioShell) {",
      "        description: error instanceof Error ? error.message : 'Failed to delete slides. Please try again.',\n        variant: 'destructive'\n      })\n    } finally {\n      if (!studioShell) {",
      "components/presentation-viewer.tsx:hunk-14b"
    ],
    [
      "    const mutation = beginStudioNativeSlideMutation('reorder')\n    if (!mutation) return\n    const invalidateThumbnails = captureThumbnailInvalidation()\n    const notesV2MoveOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('move') : null\n\n    try {\n      try {\n      const result = await sendCommand(mutation.iframe, 'reorderSlides', {\n        from_index: fromIndex,   // snake_case to match backend\n        to_index: toIndex\n      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {\n        notesV2MoveOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })\n        throw err\n      })\n      if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }\n\n      if (result.success) {\n        // Update current slide if it was moved",
      "    const mutation = beginStudioNativeSlideMutation('reorder')\n    if (!mutation) return\n    const invalidateThumbnails = captureThumbnailInvalidation()\n\n    try {\n      const result = await sendCommand(mutation.iframe, 'reorderSlides', {\n        from_index: fromIndex,   // snake_case to match backend\n        to_index: toIndex\n      }, studioShell ? { requireRequestId: true } : 5000)\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n\n      if (result.success) {\n        // Update current slide if it was moved",
      "components/presentation-viewer.tsx:hunk-15"
    ],
    [
      "        }\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }\n\n        toast({\n          title: 'Slide Moved',\n          description: `Slide moved from position ${fromIndex + 1} to ${toIndex + 1}`\n        })\n\n        notesV2MoveOp?.succeeded()\n        debugLog(`↕️ Moved slide ${fromIndex + 1} → ${toIndex + 1}`)\n      } else {\n        notesV2MoveOp?.failed({ refused: true })\n      }\n      } finally { notesV2MoveOp?.failed({ refused: false, ambiguous: true }) }\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }",
      "        }\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n\n        toast({\n          title: 'Slide Moved',\n          description: `Slide moved from position ${fromIndex + 1} to ${toIndex + 1}`\n        })\n\n        debugLog(`↕️ Moved slide ${fromIndex + 1} → ${toIndex + 1}`)\n      }\n    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }",
      "components/presentation-viewer.tsx:hunk-16"
    ],
    [
      "    try {\n    if (STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED && isSlideOpViewerAction(action)) { // SLIDE-OPS-VIA-VIEWER: the slide panel's duplicate / delete / layout change are the viewer's own commands\n      const loadRevisionAtSend = studioComposeLoadRevisionRef.current // SLIDE-OPS-VIA-VIEWER: the frame lifetime when the command goes out\n      const notesV2SlideOpKind = action === 'duplicateSlide' ? 'duplicate' : action === 'deleteSlides' ? 'delete' : null\n      const notesV2SlideOp = notesV2SlideOpKind && typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange(notesV2SlideOpKind) : null\n      let result: any\n      try {\n        result = await sendCommand(iframeRef.current, action, params, { timeoutMs: SLIDE_OP_VIEWER_TIMEOUT_MS }).catch((err) => {\n          notesV2SlideOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })\n          throw err\n        }) // SLIDE-OPS-VIA-VIEWER: it saves what is pending first, so it gets the mutating-command budget\n        if (result?.success) notesV2SlideOp?.succeeded()\n        else notesV2SlideOp?.failed({ refused: true })\n      } finally {\n        notesV2SlideOp?.failed({ refused: false, ambiguous: true })\n      }\n      if (action === 'deleteSlides' && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: loadRevisionAtSend, revisionNow: studioComposeLoadRevisionRef.current }) // SLIDE-OPS-VIA-VIEWER: the same veil path as the rail's delete\n      const newTotal = slideTotalAfterAck(action, result) // SLIDE-OPS-VIA-VIEWER: the rail's own count commits for a delete or a duplicate, so the footer and the rail agree before the reloaded frame reports\n      if (newTotal !== null) { // SLIDE-OPS-VIA-VIEWER",
      "    try {\n    if (STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED && isSlideOpViewerAction(action)) { // SLIDE-OPS-VIA-VIEWER: the slide panel's duplicate / delete / layout change are the viewer's own commands\n      const loadRevisionAtSend = studioComposeLoadRevisionRef.current // SLIDE-OPS-VIA-VIEWER: the frame lifetime when the command goes out\n      const result = await sendCommand(iframeRef.current, action, params, { timeoutMs: SLIDE_OP_VIEWER_TIMEOUT_MS }) // SLIDE-OPS-VIA-VIEWER: it saves what is pending first, so it gets the mutating-command budget\n      if (action === 'deleteSlides' && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: loadRevisionAtSend, revisionNow: studioComposeLoadRevisionRef.current }) // SLIDE-OPS-VIA-VIEWER: the same veil path as the rail's delete\n      const newTotal = slideTotalAfterAck(action, result) // SLIDE-OPS-VIA-VIEWER: the rail's own count commits for a delete or a duplicate, so the footer and the rail agree before the reloaded frame reports\n      if (newTotal !== null) { // SLIDE-OPS-VIA-VIEWER",
      "components/presentation-viewer.tsx:hunk-17"
    ],
    [
      "        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),\n      },\n      { timeoutMs: 8000, expectedJobId: jobId },\n    ).then((res) => {\n      if (res?.success && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onBuildOrChatChange()\n      return res\n    })\n  }, [])\n\n  const handleComposePlaceholderFail = useCallback((jobId: string) => {",
      "        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),\n      },\n      { timeoutMs: 8000, expectedJobId: jobId },\n    )\n  }, [])\n\n  const handleComposePlaceholderFail = useCallback((jobId: string) => {",
      "components/presentation-viewer.tsx:hunk-18"
    ],
    [
      "        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),\n      },\n      { timeoutMs: 8000, expectedJobId: jobId },\n    ).then((res) => {\n      if (res?.success && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onBuildOrChatChange()\n      return res\n    })\n  }, [])\n\n  const handleRefineOverlayClear = useCallback((jobId: string) => {",
      "        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),\n      },\n      { timeoutMs: 8000, expectedJobId: jobId },\n    )\n  }, [])\n\n  const handleRefineOverlayClear = useCallback((jobId: string) => {",
      "components/presentation-viewer.tsx:hunk-19"
    ],
    [
      "              The slide container's ResizeObserver fit-contain absorbs the\n              height change; hidden while presenting fullscreen. */}\n          {!isFullscreen && (\n            STUDIO_NOTES_SAVE_V2_ENABLED && notesV2 ? (\n              <SlideNotesPanelV2\n                controller={notesV2.controller}\n                snapshot={notesV2.snapshot}\n                presentationId={presentationId}\n                sessionId={sessionId ?? null}\n                onRequestDeckReload={onReplacePictureReloadDeck}\n              />\n            ) : (\n              <SlideNotesPanel\n                presentationId={presentationId}\n                currentSlideIndex={Math.max(0, currentSlide - 1)}\n                slideStructure={slideStructure}\n                sessionId={sessionId ?? null}\n              />\n            )\n          )}\n\n          {/* powered by deckster — inside slide column so it tracks the slide's right edge */}",
      "              The slide container's ResizeObserver fit-contain absorbs the\n              height change; hidden while presenting fullscreen. */}\n          {!isFullscreen && (\n            <SlideNotesPanel\n              presentationId={presentationId}\n              currentSlideIndex={Math.max(0, currentSlide - 1)}\n              slideStructure={slideStructure}\n              sessionId={sessionId ?? null}\n            />\n          )}\n\n          {/* powered by deckster — inside slide column so it tracks the slide's right edge */}",
      "components/presentation-viewer.tsx:hunk-20"
    ]
  ],
  "lib/layout-service-client.ts": [
    [
      "  }\n}\n\n// Piece 055 V2 (NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED, default off):\n// dedicated narration read/write helpers with 15 s timeout, strict response\n// verification (ok === true, matching slide_id, real updated_at), and < 60,000\n// UTF-8 byte keepalive ceiling. Existing getPresentation / updateSlideNarration\n// and all 020 server callers remain completely untouched.\n\n/** Browser keepalive ceiling: strictly under 60,000 UTF-8 bytes (59,999 ok, 60,000 stays pending). */\nexport const NARRATION_KEEPALIVE_MAX_BYTES = 60_000\n\n/** Hard read/write timeout for Piece 055 V2 narration requests (15 seconds). */\nexport const NOTES_V2_REQUEST_TIMEOUT_MS = 15_000\n\nexport function narrationPayloadByteLength(\n  fields: SlideNarrationFields,\n  expectedUpdatedAt: string,\n): number {\n  return new TextEncoder().encode(\n    JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt }),\n  ).length\n}\n\nexport type PresentationNotesReadV2Result =\n  | { kind: 'ok'; status: number; presentation: Record<string, any> }\n  | { kind: 'not_found'; status: 404 }\n  | { kind: 'error'; status?: number; timedOut?: boolean; message: string }\n\nexport type SlideNarrationUpdateV2Result =\n  | { kind: 'ok'; status: number; slideId: string; updatedAt: string }\n  | { kind: 'conflict'; status: 409; currentUpdatedAt?: string }\n  | { kind: 'not_found'; status: 404; message: string }\n  | { kind: 'refused'; status: number; message: string }\n  | { kind: 'too_large'; bodyBytes: number; message: string }\n  | { kind: 'uncertain'; status?: number; timedOut?: boolean; code: string; message: string }\n\nasync function raceWithTimeout<T>(\n  work: (signal?: AbortSignal) => Promise<T>,\n  timeoutMs: number,\n): Promise<{ timedOut: true } | { timedOut: false; value: T }> {\n  const controller = typeof AbortController === 'function' ? new AbortController() : null\n  let timer: ReturnType<typeof setTimeout> | null = null\n  const timeoutPromise = new Promise<{ timedOut: true }>((resolve) => {\n    timer = setTimeout(() => {\n      try {\n        controller?.abort()\n      } catch {\n        /* ignore abort errors */\n      }\n      resolve({ timedOut: true })\n    }, timeoutMs)\n  })\n  const workPromise = Promise.resolve().then(() => work(controller?.signal)).then(\n    (value) => ({ timedOut: false as const, value }),\n  )\n  // Prevent unhandled rejection if work rejects after timeout already won.\n  workPromise.catch(() => {})\n  try {\n    return await Promise.race([workPromise, timeoutPromise])\n  } finally {\n    if (timer !== null) clearTimeout(timer)\n  }\n}\n\nexport function validatePresentationPayloadForNotesV2(\n  data: unknown,\n  expectedPresentationId: string,\n): Record<string, any> | null {\n  if (!data || typeof data !== 'object' || Array.isArray(data)) return null\n  const obj = data as Record<string, unknown>\n  if (typeof obj.id !== 'string' || obj.id !== expectedPresentationId) return null\n  if (typeof obj.updated_at !== 'string' || obj.updated_at.trim().length === 0) return null\n  if (!Array.isArray(obj.slides)) return null\n  if (\n    Object.prototype.hasOwnProperty.call(obj, 'slide_count')\n    && obj.slide_count !== undefined\n  ) {\n    if (\n      typeof obj.slide_count !== 'number'\n      || !Number.isSafeInteger(obj.slide_count)\n      || obj.slide_count !== obj.slides.length\n    ) {\n      return null\n    }\n  }\n  const seenSlideIds = new Set<string>()\n  for (let i = 0; i < obj.slides.length; i += 1) {\n    const raw = obj.slides[i]\n    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null\n    const slideId = (raw as Record<string, unknown>).slide_id\n    if (typeof slideId !== 'string' || slideId.trim().length === 0) return null\n    if (seenSlideIds.has(slideId)) return null\n    seenSlideIds.add(slideId)\n  }\n  return obj as Record<string, any>\n}\n\nexport async function getPresentationForNotesV2(\n  presentationId: string,\n  options?: { baseUrl?: string; timeoutMs?: number },\n): Promise<PresentationNotesReadV2Result> {\n  const timeoutMs = options?.timeoutMs ?? NOTES_V2_REQUEST_TIMEOUT_MS\n  let targetUrl: string\n  try {\n    targetUrl = getLayoutServiceUrl(options?.baseUrl)\n  } catch (error) {\n    return {\n      kind: 'error',\n      message: error instanceof Error ? error.message : 'Layout service URL unavailable',\n    }\n  }\n\n  try {\n    const raced = await raceWithTimeout(async (signal) => {\n      const response = await fetch(\n        `${targetUrl}/api/presentations/${encodeURIComponent(presentationId)}`,\n        {\n          method: 'GET',\n          ...(signal ? { signal } : {}),\n        },\n      )\n      if (response.status === 404) {\n        return { kind: 'not_found' as const, status: 404 as const }\n      }\n      if (!response.ok) {\n        return {\n          kind: 'error' as const,\n          status: response.status,\n          message: `Request failed with status ${response.status}`,\n        }\n      }\n      if (response.status !== 200) {\n        return {\n          kind: 'error' as const,\n          status: response.status,\n          message: 'Incomplete presentation payload',\n        }\n      }\n      let data: unknown = null\n      try {\n        data = await response.json()\n      } catch {\n        return {\n          kind: 'error' as const,\n          status: response.status,\n          message: 'Incomplete presentation payload',\n        }\n      }\n      const validated = validatePresentationPayloadForNotesV2(data, presentationId)\n      if (!validated) {\n        return {\n          kind: 'error' as const,\n          status: response.status,\n          message: 'Incomplete presentation payload',\n        }\n      }\n      return {\n        kind: 'ok' as const,\n        status: 200 as const,\n        presentation: validated,\n      }\n    }, timeoutMs)\n\n    if (raced.timedOut) {\n      return { kind: 'error', timedOut: true, message: 'Timed out loading presentation notes' }\n    }\n    return raced.value\n  } catch (error) {\n    return {\n      kind: 'error',\n      message: error instanceof Error ? error.message : 'Network request failed',\n    }\n  }\n}\n\nexport async function updateSlideNarrationV2(\n  presentationId: string,\n  slideId: string,\n  fields: SlideNarrationFields,\n  expectedUpdatedAt: string,\n  options?: { baseUrl?: string; keepalive?: boolean; timeoutMs?: number },\n): Promise<SlideNarrationUpdateV2Result> {\n  const keepalive = options?.keepalive === true\n  const timeoutMs = options?.timeoutMs ?? NOTES_V2_REQUEST_TIMEOUT_MS\n  const body = JSON.stringify({ ...fields, expected_updated_at: expectedUpdatedAt })\n\n  if (keepalive) {\n    const bodyBytes = new TextEncoder().encode(body).length\n    if (bodyBytes >= NARRATION_KEEPALIVE_MAX_BYTES) {\n      return {\n        kind: 'too_large',\n        bodyBytes,\n        message: `Narration keepalive body (${bodyBytes} bytes) reaches ${NARRATION_KEEPALIVE_MAX_BYTES} byte limit`,\n      }\n    }\n  }\n\n  let targetUrl: string\n  try {\n    targetUrl = getLayoutServiceUrl(options?.baseUrl)\n  } catch (error) {\n    return {\n      kind: 'uncertain',\n      code: error instanceof ServiceUrlConfigError ? error.code : 'CONFIG_ERROR',\n      message: error instanceof Error ? error.message : 'Layout service URL unavailable',\n    }\n  }\n\n  try {\n    const raced = await raceWithTimeout(async (signal) => {\n      const requestInit: RequestInit = {\n        method: 'PATCH',\n        headers: { 'Content-Type': 'application/json' },\n        body,\n        ...(keepalive ? { keepalive: true } : {}),\n        ...(signal ? { signal } : {}),\n      }\n      const response = await fetch(\n        `${targetUrl}/api/presentations/${encodeURIComponent(presentationId)}/slides/${encodeURIComponent(\n          slideId,\n        )}/narration`,\n        requestInit,\n      )\n\n      if (response.status === 409) {\n        const data = await response.json().catch(() => ({}))\n        const currentUpdatedAt =\n          data && typeof data === 'object' && typeof (data as Record<string, unknown>).current_updated_at === 'string'\n            && ((data as Record<string, unknown>).current_updated_at as string).trim().length > 0\n            ? ((data as Record<string, unknown>).current_updated_at as string)\n            : undefined\n        return { kind: 'conflict' as const, status: 409 as const, currentUpdatedAt }\n      }\n\n      if (response.status === 404) {\n        const errorData = await response.json().catch(() => ({}))\n        const detail = errorData && typeof errorData === 'object' && typeof (errorData as Record<string, unknown>).detail === 'string'\n          ? ((errorData as Record<string, unknown>).detail as string)\n          : 'Slide not found'\n        return { kind: 'not_found' as const, status: 404 as const, message: detail }\n      }\n\n      if (!response.ok) {\n        const errorData = await response.json().catch(() => ({}))\n        const detail = errorData && typeof errorData === 'object' && typeof (errorData as Record<string, unknown>).detail === 'string'\n          ? ((errorData as Record<string, unknown>).detail as string)\n          : `Request failed with status ${response.status}`\n        if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 405 || response.status === 422) {\n          return { kind: 'refused' as const, status: response.status, message: detail }\n        }\n        return {\n          kind: 'uncertain' as const,\n          status: response.status,\n          code: `HTTP_${response.status}`,\n          message: detail,\n        }\n      }\n\n      let data: Record<string, unknown> | null = null\n      try {\n        const parsed = await response.json()\n        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {\n          data = parsed as Record<string, unknown>\n        }\n      } catch {\n        data = null\n      }\n\n      const returnedOk = data?.ok === true\n      const returnedSlideId = typeof data?.slide_id === 'string' ? data.slide_id : null\n      const returnedUpdatedAt =\n        typeof data?.updated_at === 'string' && data.updated_at.trim().length > 0\n          ? data.updated_at\n          : null\n\n      if (!returnedOk || returnedSlideId !== slideId || !returnedUpdatedAt) {\n        return {\n          kind: 'uncertain' as const,\n          status: response.status,\n          code: 'UNACKNOWLEDGED_RESPONSE',\n          message: 'Narration save was not acknowledged by the server',\n        }\n      }\n\n      return {\n        kind: 'ok' as const,\n        status: response.status,\n        slideId: returnedSlideId,\n        updatedAt: returnedUpdatedAt,\n      }\n    }, timeoutMs)\n\n    if (raced.timedOut) {\n      return {\n        kind: 'uncertain',\n        timedOut: true,\n        code: 'TIMEOUT',\n        message: 'Timed out saving presentation notes',\n      }\n    }\n    return raced.value\n  } catch (error) {\n    return {\n      kind: 'uncertain',\n      code: error instanceof ServiceUrlConfigError ? error.code : 'NETWORK_ERROR',\n      message: error instanceof Error ? error.message : 'Network request failed',\n    }\n  }\n}\n\n/**\n * Get the presentation viewer URL\n *",
      "  }\n}\n\n/**\n * Get the presentation viewer URL\n *",
      "lib/layout-service-client.ts:hunk-1"
    ]
  ]
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripNotesSaveV2055: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripNotesSaveV2055: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripNotesSaveV2055(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = NOTES_SAVE_V2_055_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, label)
  }
  return out
}

function matchTrimmedContext(text, after, before) {
  const aLines = after.split('\n')
  const bLines = before.split('\n')
  let p = 0
  while (p < aLines.length && p < bLines.length && aLines[p] === bLines[p]) p += 1
  let s = 0
  while (s < aLines.length - p && s < bLines.length - p && aLines[aLines.length - 1 - s] === bLines[bLines.length - 1 - s]) s += 1
  const aCore = aLines.slice(p, aLines.length - s)
  const bCore = bLines.slice(p, bLines.length - s)
  if (aCore.length === 0) return null
  const prefix = aLines.slice(0, p)
  const suffix = aLines.slice(aLines.length - s)
  // Only activate fallback when at least one unchanged context line was removed/altered by an earlier strip.
  const contextAltered = prefix.some(l => l && !text.includes(l)) || suffix.some(l => l && !text.includes(l))
  if (!contextAltered) return null
  for (let keepP = prefix.length; keepP >= 0; keepP -= 1) {
    for (let keepS = suffix.length; keepS >= 0; keepS -= 1) {
      const candAfter = [...prefix.slice(prefix.length - keepP), ...aCore, ...suffix.slice(0, keepS)].join('\n')
      const n = countOccurrences(text, candAfter)
      if (n === 1) {
        const candBefore = [...prefix.slice(prefix.length - keepP), ...bCore, ...suffix.slice(0, keepS)].join('\n')
        return [candAfter, candBefore]
      }
    }
  }
  return null
}

export function stripNotesSaveV2055Idempotent(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    return text.replace(/^.*import\('\.\/studio-055-notes-save-v2-strip\.mjs'\).*\n/gm, '')
  }
  const pairs = NOTES_SAVE_V2_055_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  const resolved = []
  for (const [after, before, label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripNotesSaveV2055Idempotent: duplicate hunk (${label})`)
    if (n === 1) {
      matched += 1
      resolved.push([after, before, label])
    } else {
      const trimmed = matchTrimmedContext(text, after, before)
      if (trimmed) {
        matched += 1
        resolved.push([trimmed[0], trimmed[1], label])
      }
    }
  }
  if (matched === 0) {
    for (const sig of SIGS[rel] ?? []) {
      assert.equal(text.includes(sig), false, `stripNotesSaveV2055Idempotent: drifted signature ${sig} in ${rel}`)
    }
    return text
  }
  assert.equal(matched, pairs.length, `stripNotesSaveV2055Idempotent: partial match (${matched}/${pairs.length}) in ${rel}`)
  let out = text
  for (const [after, before, label] of resolved) {
    out = replaceExactOnce(out, after, before, label)
  }
  for (const sig of SIGS[rel] ?? []) {
    assert.equal(out.includes(sig), false, `stripNotesSaveV2055Idempotent: signature ${sig} remained in ${rel}`)
  }
  return out
}
stripNotesSaveV2055Idempotent.stripFirst = true
