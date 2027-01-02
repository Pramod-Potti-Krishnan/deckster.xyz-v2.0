// Piece 060 (E03-4, Reject a stale reorder, theme or Master edit) test-only comparison helper:
// reverses ONLY the exact Piece 060 hunks back to base
// 2315f0985648c11afe7dbbabaa06e1fee29fb884 (pre/b-054-build-guard) in memory, for historical
// base-commit / saved-baseline comparisons without modifying saved fixtures.
//
// Rules:
//   - Pairs are stored directly here so CI needs no new Git refs.
//   - Each hunk must match EXACTLY once; any drift (0 or >1 matches) throws AssertionError.
//   - Every other edit (including Piece 054, 028, 009, and unrelated lines) is preserved verbatim.
//   - Non-060 files pass through untouched.
//   - Kept standalone on pre/b-060-version-check; register in studio-later-changes.mjs at pre/join-studio-3.
import assert from 'node:assert/strict'
import { stripNotesSaveV2055Idempotent } from './studio-055-notes-save-v2-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripTemplateSurfaces091Later } from './studio-091-template-surfaces-strip.mjs'
import { stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'

export const VERSION_CHECK_060_BASE_COMMIT = '2315f0985648c11afe7dbbabaa06e1fee29fb884'
export const VERSION_CHECK_060_VIEWER = 'components/presentation-viewer.tsx'
export const VERSION_CHECK_060_FILES = [
  VERSION_CHECK_060_VIEWER,
]
export const VERSION_CHECK_060_SIGS = {
  [VERSION_CHECK_060_VIEWER]: ['STRUCTURAL_DECK_CONFLICT_ACTIONS'],
}

/** [after (Piece 060), before (pre/b-054-build-guard 2315f098), label] per file. */
export const VERSION_CHECK_060_PAIRS = {
  'components/presentation-viewer.tsx': [
    [
      "        } else {\n          settle(() => {\n            const rawError = event.data.error\n            const isConflict = event.data.deckChanged === true\n              || event.data.code === 'DECK_CHANGED'\n              || (typeof rawError === 'string' && rawError.includes('DECK_CHANGED'))\n              || Boolean(rawError && typeof rawError === 'object' && (rawError as Record<string, unknown>).code === 'DECK_CHANGED')\n            const errorMessage = typeof rawError === 'string' && rawError\n              ? rawError\n              : rawError && typeof rawError === 'object' && typeof (rawError as Record<string, unknown>).message === 'string'\n                ? (isConflict ? `${String((rawError as Record<string, unknown>).message)} (DECK_CHANGED)` : String((rawError as Record<string, unknown>).message))\n                : 'Command failed'\n            const commandError = new Error(errorMessage) as Error & { code?: string; deckChanged?: boolean }\n            if (isConflict) {\n              commandError.code = 'DECK_CHANGED'\n              commandError.deckChanged = true\n            }\n            reject(commandError)\n          })\n        }",
      "        } else {\n          settle(() => {\n            reject(new Error(event.data.error || 'Command failed'))\n          })\n        }",
      'presentation-viewer:hunk-1-sendCommand-error',
    ],
    [
      "  )\n}\n\nconst STRUCTURAL_DECK_CONFLICT_ACTIONS = new Set([\n  'addSlide',\n  'deleteSlide',\n  'deleteSlides',\n  'reorderSlides',\n  'duplicateSlide',\n  'changeSlideLayout',\n  'restoreVersion',\n  'updateDerivativeElements',\n  'clearDerivativeElements',\n  'setTheme',\n])\n\nfunction isDeckChangedCommandReply(data: unknown): boolean {\n  if (!data || typeof data !== 'object' || Array.isArray(data)) return false\n  const record = data as Record<string, unknown>\n  if (record.success !== false) return false\n  const action = typeof record.action === 'string'\n    ? record.action\n    : typeof record.command === 'string'\n      ? record.command\n      : ''\n  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true\n  if (!STRUCTURAL_DECK_CONFLICT_ACTIONS.has(action)) return false\n  const error = record.error\n  if (typeof error === 'string' && error.includes('DECK_CHANGED')) return true\n  if (error && typeof error === 'object' && (error as Record<string, unknown>).code === 'DECK_CHANGED') return true\n  return false\n}\n\nfunction isDeckChangedError(error: unknown): boolean {\n  if (!error || typeof error !== 'object') return false\n  const record = error as { code?: unknown; deckChanged?: unknown; message?: unknown }\n  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true\n  return typeof record.message === 'string' && record.message.includes('DECK_CHANGED')\n}\n\nconst DECK_CONFLICT_TOAST = {\n  title: 'This deck was updated',\n  description: \"Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck.\",\n  variant: 'destructive' as const,\n}\n\nconst DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS = 5_000",
      "  )\n}\n\nconst DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS = 5_000",
      'presentation-viewer:hunk-2-conflict-helpers',
    ],
    [
      "    }\n  }, [onEditModeChange, studioShell, beginStudioViewerInteraction])\n\n  // Piece 060: surface stale deck conflicts from failed structural commands without reloading or retrying.\n  const surfaceDeckCommandConflict = useCallback((showToast = false) => {\n    nativeSnapshotDirtyRef.current = true\n    setNativeSnapshotSafetyRevision(value => value + 1)\n    setSaveStatus('error')\n    reportDeckSaveRefused()\n    if (showToast) {\n      toast(DECK_CONFLICT_TOAST)\n    }\n  }, [toast])\n\n  // Add slide handler",
      "    }\n  }, [onEditModeChange, studioShell, beginStudioViewerInteraction])\n\n  // Add slide handler",
      'presentation-viewer:hunk-3-surfaceDeckCommandConflict',
    ],
    [
      "    } catch (error) {\n      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      console.error('Error adding slide:', error)",
      "    } catch (error) {\n      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }\n      console.error('Error adding slide:', error)",
      'presentation-viewer:hunk-4-handleAddSlide-catch',
    ],
    [
      "    onThumbnailMutationCapture, studioCanonicalThumbnails, slideStructure, slidesModifiedByCrud, presentationId, captureStudioNativeSlideFrame, surfaceDeckCommandConflict])",
      "    onThumbnailMutationCapture, studioCanonicalThumbnails, slideStructure, slidesModifiedByCrud, presentationId, captureStudioNativeSlideFrame])",
      'presentation-viewer:hunk-5-handleAddSlide-deps',
    ],
    [
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('duplicate'); return",
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('duplicate'); return",
      'presentation-viewer:hunk-6-handleDuplicateSlide-catch',
    ],
    [
      "    } finally { mutation.release() }\n  }, [totalSlides, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])",
      "    } finally { mutation.release() }\n  }, [totalSlides, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation])",
      'presentation-viewer:hunk-7-handleDuplicateSlide-deps',
    ],
    [
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('delete'); return",
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('delete'); return",
      'presentation-viewer:hunk-8-handleConfirmDelete-catch',
    ],
    [
      "      mutation.release()\n    }\n  }, [slidesToDelete, totalSlides, currentSlide, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])",
      "      mutation.release()\n    }\n  }, [slidesToDelete, totalSlides, currentSlide, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation])",
      'presentation-viewer:hunk-9-handleConfirmDelete-deps',
    ],
    [
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('layout change'); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('layout change'); return",
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('layout change'); return }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {\n        mutation.reportUnconfirmed('layout change'); return",
      'presentation-viewer:hunk-10-handleChangeLayout-catch',
    ],
    [
      "    } finally { mutation.release() }\n  }, [toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])",
      "    } finally { mutation.release() }\n  }, [toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation])",
      'presentation-viewer:hunk-11-handleChangeLayout-deps',
    ],
    [
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {",
      "    } catch (error) {\n      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {",
      'presentation-viewer:hunk-12-handleReorderSlides-catch',
    ],
    [
      "    } finally { mutation.release() }\n  }, [currentSlide, toast, ensureEditMode, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])",
      "    } finally { mutation.release() }\n  }, [currentSlide, toast, ensureEditMode, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation])",
      'presentation-viewer:hunk-13-handleReorderSlides-deps',
    ],
    [
      "    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1\n\n    try {\n    if (STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED && isSlideOpViewerAction(action)) {",
      "    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1\n\n    if (STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED && isSlideOpViewerAction(action)) {",
      'presentation-viewer:hunk-14-handleSendElementCommand-try',
    ],
    [
      "      const timeoutMs = LAYOUT_ELEMENT_COMMAND_TIMEOUTS[action] ?? DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS\n      return await sendCommand(iframeRef.current, action, params, { timeoutMs })\n    }",
      "      const timeoutMs = LAYOUT_ELEMENT_COMMAND_TIMEOUTS[action] ?? DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS\n      return sendCommand(iframeRef.current, action, params, { timeoutMs })\n    }",
      'presentation-viewer:hunk-15-handleSendElementCommand-await',
    ],
    [
      "    // Unknown command - try sending to iframe anyway (backwards compatibility)\n    console.warn(`[ElementCommand] Unknown command type: ${action}, sending to iframe`)\n    return await sendCommand(iframeRef.current, action, params)\n    } catch (error) {\n      if (isDeckChangedError(error)) surfaceDeckCommandConflict(false)\n      throw error\n    }\n  }, [presentationId, currentSlide, triggerIframeRefresh, studioShell, surfaceDeckCommandConflict])",
      "    // Unknown command - try sending to iframe anyway (backwards compatibility)\n    console.warn(`[ElementCommand] Unknown command type: ${action}, sending to iframe`)\n    return sendCommand(iframeRef.current, action, params)\n  }, [presentationId, currentSlide, triggerIframeRefresh, studioShell])",
      'presentation-viewer:hunk-16-handleSendElementCommand-catch',
    ],
    [
      "    return () => window.removeEventListener('message', handleSaveAck) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY\n  }, []) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY\n\n  // Piece 060: surface stale deck conflicts from failed structural commands (including\n  // Master / Theme / Restore / Slide CRUD replies) without reloading or retrying.\n  useEffect(() => {\n    const handleStructuralCommandConflict = (event: MessageEvent) => {\n      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return\n      if (!isDeckChangedCommandReply(event.data)) return\n      surfaceDeckCommandConflict(false)\n    }\n    window.addEventListener('message', handleStructuralCommandConflict)\n    return () => window.removeEventListener('message', handleStructuralCommandConflict)\n  }, [surfaceDeckCommandConflict])\n\n  // Listen for text box selection events from iframe",
      "    return () => window.removeEventListener('message', handleSaveAck) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY\n  }, []) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY\n\n  // Listen for text box selection events from iframe",
      'presentation-viewer:hunk-17-useEffect-conflict',
    ],
  ],
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripVersionCheck060: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripVersionCheck060: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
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

/** CA2-2564 §D.2 (pendingDraftRetained: true) reverse pairs back to 060 r2 (0f2f84e4). */
export const VERSION_CHECK_060_D2_PAIRS = {
  'components/presentation-viewer.tsx': [
    [
      "import { STUDIO_VERSION_HISTORY_V2_ENABLED, versionHistoryBridge } from '@/lib/studio-version-history-v2' // VERSION-HISTORY-V2\nimport { onRestoreDraftRetained } from '@/lib/studio-version-history-v2'",
      "import { STUDIO_VERSION_HISTORY_V2_ENABLED, versionHistoryBridge } from '@/lib/studio-version-history-v2' // VERSION-HISTORY-V2",
      'presentation-viewer:d2-import',
    ],
    [
      "        const newSlideIndex = result.new_slide_index ?? result.data?.newSlideIndex ?? slideIndex + 1\n        const newTotal = result.slide_count ?? result.data?.slideCount ?? totalSlides + 1\n        const retainedDraft = (result?.pendingDraftRetained === true)\n\n        mutation.commit(setTotalSlides, newTotal)\n        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {\n          mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({\n            totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal,\n          }))\n        }\n        if (!retainedDraft) {\n          mutation.commitSelection(setCurrentSlide, newSlideIndex + 1)\n        }\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }\n\n        if (retainedDraft) {\n          notesV2DupOp?.succeeded()\n          surfaceDeckCommandConflict(true)\n          return\n        }\n\n        toast({",
      "        const newSlideIndex = result.new_slide_index ?? result.data?.newSlideIndex ?? slideIndex + 1\n        const newTotal = result.slide_count ?? result.data?.slideCount ?? totalSlides + 1\n\n        mutation.commit(setTotalSlides, newTotal)\n        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {\n          mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({\n            totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal,\n          }))\n        }\n        mutation.commitSelection(setCurrentSlide, newSlideIndex + 1)\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }\n\n        toast({",
      'presentation-viewer:d2-duplicate',
    ],
    [
      "      const retainedDraft = (result?.pendingDraftRetained === true)\n      if (!retainedDraft && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: deleteLoadRevision, revisionNow: studioComposeLoadRevisionRef.current }) // PASS2D B4: cover the stale canvas until the reloaded frame loads\n\n      // Update local state based on response\n      const deletedCount = result.deleted_count || slidesToDelete.length\n      const remainingCount = result.remaining_slide_count || (totalSlides - deletedCount)\n\n      mutation.commit(setTotalSlides, remainingCount)\n      if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {\n        mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({\n          totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: remainingCount,\n        }))\n      }\n      mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n      invalidateThumbnails()\n      mutation.commitSelection<number[]>(setSelectedSlideIndices, []) // Clear the mutation's selection after delete\n\n      if (retainedDraft) {\n        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }\n        notesV2DelOp?.succeeded()\n        surfaceDeckCommandConflict(true)\n        return\n      }\n\n      // Adjust current slide if needed",
      "      if (STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: deleteLoadRevision, revisionNow: studioComposeLoadRevisionRef.current }) // PASS2D B4: cover the stale canvas until the reloaded frame loads\n\n      // Update local state based on response\n      const deletedCount = result.deleted_count || slidesToDelete.length\n      const remainingCount = result.remaining_slide_count || (totalSlides - deletedCount)\n\n      mutation.commit(setTotalSlides, remainingCount)\n      if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {\n        mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({\n          totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: remainingCount,\n        }))\n      }\n      mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n      invalidateThumbnails()\n      mutation.commitSelection<number[]>(setSelectedSlideIndices, []) // Clear the mutation's selection after delete\n\n      // Adjust current slide if needed",
      'presentation-viewer:d2-delete',
    ],
    [
      "        chatParityLayoutDone.current = true // CHAT-PARITY-VIEWER\n        if ((result?.pendingDraftRetained === true)) {\n          surfaceDeckCommandConflict(true)\n          return\n        }\n        toast({",
      "        chatParityLayoutDone.current = true // CHAT-PARITY-VIEWER\n        toast({",
      'presentation-viewer:d2-layout',
    ],
    [
      "      if (result.success) {\n        const retainedDraft = (result?.pendingDraftRetained === true)\n        // Update current slide if it was moved\n        if (!retainedDraft && currentSlide === fromIndex + 1) {\n          mutation.commitSelection(setCurrentSlide, toIndex + 1)\n        }\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }\n\n        if (retainedDraft) {\n          notesV2MoveOp?.succeeded()\n          surfaceDeckCommandConflict(true)\n          return\n        }\n\n        toast({",
      "      if (result.success) {\n        // Update current slide if it was moved\n        if (currentSlide === fromIndex + 1) {\n          mutation.commitSelection(setCurrentSlide, toIndex + 1)\n        }\n        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure\n        invalidateThumbnails()\n        if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }\n\n        toast({",
      'presentation-viewer:d2-reorder',
    ],
    [
      "      const retainedDraft = Boolean(result?.success && (result?.pendingDraftRetained === true))\n      if (!retainedDraft && action === 'deleteSlides' && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: loadRevisionAtSend, revisionNow: studioComposeLoadRevisionRef.current }) // SLIDE-OPS-VIA-VIEWER: the same veil path as the rail's delete\n      const newTotal = slideTotalAfterAck(action, result) // SLIDE-OPS-VIA-VIEWER: the rail's own count commits for a delete or a duplicate, so the footer and the rail agree before the reloaded frame reports\n      if (newTotal !== null) { // SLIDE-OPS-VIA-VIEWER\n        setTotalSlides(newTotal) // SLIDE-OPS-VIA-VIEWER\n        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) setVisualTotalSlides(visualTotalAfterCommit({ totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal })) // SLIDE-OPS-VIA-VIEWER\n        setSlidesModifiedByCrud(true) // SLIDE-OPS-VIA-VIEWER\n      } // SLIDE-OPS-VIA-VIEWER\n      if (retainedDraft) surfaceDeckCommandConflict(true)\n      return result // SLIDE-OPS-VIA-VIEWER",
      "      if (action === 'deleteSlides' && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: loadRevisionAtSend, revisionNow: studioComposeLoadRevisionRef.current }) // SLIDE-OPS-VIA-VIEWER: the same veil path as the rail's delete\n      const newTotal = slideTotalAfterAck(action, result) // SLIDE-OPS-VIA-VIEWER: the rail's own count commits for a delete or a duplicate, so the footer and the rail agree before the reloaded frame reports\n      if (newTotal !== null) { // SLIDE-OPS-VIA-VIEWER\n        setTotalSlides(newTotal) // SLIDE-OPS-VIA-VIEWER\n        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) setVisualTotalSlides(visualTotalAfterCommit({ totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal })) // SLIDE-OPS-VIA-VIEWER\n        setSlidesModifiedByCrud(true) // SLIDE-OPS-VIA-VIEWER\n      } // SLIDE-OPS-VIA-VIEWER\n      return result // SLIDE-OPS-VIA-VIEWER",
      'presentation-viewer:d2-slide-op',
    ],
    [
      "    window.addEventListener('message', handleStructuralCommandConflict)\n    const unsubscribeRestoreDraftRetained =\n      typeof onRestoreDraftRetained === 'function'\n        ? onRestoreDraftRetained(() => surfaceDeckCommandConflict(false))\n        : () => {}\n    return () => {\n      window.removeEventListener('message', handleStructuralCommandConflict)\n      unsubscribeRestoreDraftRetained()\n    }\n  }, [surfaceDeckCommandConflict])",
      "    window.addEventListener('message', handleStructuralCommandConflict)\n    return () => window.removeEventListener('message', handleStructuralCommandConflict)\n  }, [surfaceDeckCommandConflict])",
      'presentation-viewer:d2-restore-sub',
    ],
  ],
  'lib/studio-version-history-v2.ts': [
    [
      "export const RESTORED_RELOADING_NOTICE = 'Version restored. Your deck is reloading onto it: wait for it before editing.'\n/** Piece 060 (CA2-2564 §D.2): restore committed while a late canvas draft was retained — warn without reloading. */\nexport const RESTORED_DRAFT_RETAINED_NOTICE = \"Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck.\"\n\nconst restoreDraftRetainedListeners = new Set<() => void>()\nexport function onRestoreDraftRetained(listener: () => void): () => void {\n  restoreDraftRetainedListeners.add(listener)\n  return () => { restoreDraftRetainedListeners.delete(listener) }\n}\nexport function notifyRestoreDraftRetained(): void {\n  for (const listener of Array.from(restoreDraftRetainedListeners)) {\n    try { listener() } catch { /* a listener never breaks the restore path */ }\n  }\n}",
      "export const RESTORED_RELOADING_NOTICE = 'Version restored. Your deck is reloading onto it: wait for it before editing.'",
      'studio-version-history-v2:d2-notice-pubsub',
    ],
    [
      "export type RestoreSendResult = { ok: true; pendingDraftRetained?: boolean } | { ok: false; message: string; unconfirmed?: boolean }\nexport type RestoreOutcome =\n  | { ok: true; pendingDraftRetained?: boolean }\n  | { ok: false; stage: 'save' | 'restore' | 'unconfirmed'; message: string }",
      "export type RestoreSendResult = { ok: true } | { ok: false; message: string; unconfirmed?: boolean }\nexport type RestoreOutcome =\n  | { ok: true }\n  | { ok: false; stage: 'save' | 'restore' | 'unconfirmed'; message: string }",
      'studio-version-history-v2:d2-types',
    ],
    [
      "  return ack.then(\n    (reply: unknown): RestoreSendResult => {\n      const retained = Boolean(\n        reply && typeof reply === 'object' && (reply as { pendingDraftRetained?: unknown }).pendingDraftRetained === true,\n      )\n      return retained ? { ok: true, pendingDraftRetained: true } : { ok: true }\n    },\n    (error: unknown): RestoreSendResult => {",
      "  return ack.then(\n    (): RestoreSendResult => ({ ok: true }),\n    (error: unknown): RestoreSendResult => {",
      'studio-version-history-v2:d2-ack',
    ],
    [
      "  if (sent && sent.ok === true) return sent.pendingDraftRetained ? { ok: true, pendingDraftRetained: true } : { ok: true }",
      "  if (sent && sent.ok === true) return { ok: true }",
      'studio-version-history-v2:d2-safely',
    ],
  ],
  'components/version-history-panel-v2.tsx': [
    [
      "  RESTORE_UNCONFIRMED_MESSAGE,\n  RESTORED_DRAFT_RETAINED_NOTICE,\n  RESTORED_NOTICE,\n  RESTORED_RELOADING_NOTICE,\n  VERSION_HISTORY_FAILED_MESSAGE,\n  VERSION_HISTORY_FETCH_TIMEOUT_MS,\n  VERSION_PAGE_SIZE,\n  VERSION_RESTORE_TIMEOUT_MS,\n  findPreRestoreBackup,\n  formatVersionTime,\n  getVersionHistoryRequest,\n  notifyRestoreDraftRetained,\n  parseVersionHistoryReply,",
      "  RESTORE_UNCONFIRMED_MESSAGE,\n  RESTORED_NOTICE,\n  RESTORED_RELOADING_NOTICE,\n  VERSION_HISTORY_FAILED_MESSAGE,\n  VERSION_HISTORY_FETCH_TIMEOUT_MS,\n  VERSION_PAGE_SIZE,\n  VERSION_RESTORE_TIMEOUT_MS,\n  findPreRestoreBackup,\n  formatVersionTime,\n  getVersionHistoryRequest,\n  parseVersionHistoryReply,",
      'version-history-panel-v2:d2-import',
    ],
    [
      "    reportDeckChange('slide') // other tabs on this deck hear about it (no-op unless NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE)\n    if (outcome.pendingDraftRetained) {\n      notifyRestoreDraftRetained()\n      setNotice(RESTORED_DRAFT_RETAINED_NOTICE)\n      return\n    }\n    restoreCheckRef.current = { before, versionId }",
      "    reportDeckChange('slide') // other tabs on this deck hear about it (no-op unless NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE)\n    restoreCheckRef.current = { before, versionId }",
      'version-history-panel-v2:d2-runRestore',
    ],
  ],
}

export function stripVersionCheck060D2Idempotent(relPath, text) {
  if (typeof text !== 'string') return text
  const pairs = VERSION_CHECK_060_D2_PAIRS[relPath]
  if (!pairs) return text
  const counts = pairs.map(([after]) => countOccurrences(text, after))
  if (counts.every((c) => c === 0)) return text
  let out = text
  for (let i = 0; i < pairs.length; i += 1) {
    const [after, before, label] = pairs[i]
    assert.equal(counts[i], 1, `stripVersionCheck060D2Idempotent (${relPath} :: ${label}): expected exact 1 match, found ${counts[i]}`)
    out = replaceExactOnce(out, after, before, `${relPath} :: ${label}`)
  }
  return out
}

export function stripVersionCheck060(relPath, text) {
  const pairs = VERSION_CHECK_060_PAIRS[relPath]
  if (!pairs) return text
  let out = stripVersionCheck060D2Idempotent(relPath, text)
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${relPath} :: ${label}`)
  }
  return out
}

/**
 * Exact-once inverse of Piece 060 r2's single CHIEF notice wording line + CA2-2564 §D.2 hunks in components/presentation-viewer.tsx
 * back to Piece 060 r1 (e3b918cf), for historical 055-vs-e3b918cf byte-pin comparison only.
 */
export function stripVersionCheck060R2Notice(relPath, text) {
  if (typeof text !== 'string' || relPath !== VERSION_CHECK_060_VIEWER) return text
  const preD2 = stripVersionCheck060D2Idempotent(relPath, text)
  return replaceExactOnce(
    preD2,
    "const DECK_CONFLICT_TOAST = {\n  title: 'This deck was updated',\n  description: \"Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck.\",\n  variant: 'destructive' as const,\n}",
    "const DECK_CONFLICT_TOAST = {\n  title: 'This deck was updated',\n  description: 'Another change updated this deck. Your drafts were kept — reload the deck before trying again.',\n  variant: 'destructive' as const,\n}",
    `${relPath} :: 060-r2-chief-notice`,
  )
}

/**
 * Order-independent, base-tolerant helper for historical comparisons only (REPAIR-GEMINI-C L11-18).
 * Peels CA2-2564 §D.2 and 055 on components/presentation-viewer.tsx first, calls strict stripVersionCheck060 when 060 is present,
 * no-ops ONLY when 0 after-hunks AND 0 VERSION_CHECK_060_SIGS remain, and throws on partial/duplicate/drifted input.
 */
export function stripVersionCheck060Later(relPath, text) {
  if (typeof text !== 'string') return text
  const preD2 = stripVersionCheck060D2Idempotent(relPath, text)
  const pairs = VERSION_CHECK_060_PAIRS[relPath]
  if (!pairs) return preD2
  const out = relPath === VERSION_CHECK_060_VIEWER
    ? stripNotesSaveV2055Idempotent(relPath, stripSafeRefine062Later(relPath, stripSafeSlideMenu063Later(relPath, stripTemplateGuard090Later(relPath, stripTemplateSurfaces091Later(relPath, preD2)))))
    : preD2
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(out, after)
    assert.ok(
      n <= 1,
      `stripVersionCheck060Later (${relPath} :: ${label}): expected <=1 match, found ${n}`,
    )
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripVersionCheck060(relPath, out)
  }
  if (matched === 0) {
    for (const sig of VERSION_CHECK_060_SIGS[relPath] ?? []) {
      assert.equal(
        out.includes(sig),
        false,
        `stripVersionCheck060Later (${relPath}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return out
  }
  assert.equal(
    matched,
    pairs.length,
    `stripVersionCheck060Later (${relPath}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return out
}

stripVersionCheck060D2Idempotent.stripFirst = true
