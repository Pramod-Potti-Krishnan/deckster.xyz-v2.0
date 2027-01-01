// Piece 060 (E03-4, Reject a stale reorder, theme or Master edit) test-only comparison helper:
// reverses ONLY the exact Piece 060 hunks back to base
// cffc58bccd5393b6f07c52a8ba980f34cf0e0afa (pre/b-055-notes-save) in memory, for historical
// base-commit / saved-baseline comparisons without modifying saved fixtures.
//
// Rules:
//   - Pairs are stored directly here so CI needs no new Git refs.
//   - Each hunk must match EXACTLY once; any drift (0 or >1 matches) throws AssertionError.
//   - Every other edit (including Piece 055, 054, 028, 009, and unrelated lines) is preserved verbatim.
//   - Non-060 files pass through untouched.
//   - Kept standalone on pre/b-060-version-check; register in studio-later-changes.mjs at pre/join-studio-3.
import assert from 'node:assert/strict'

export const VERSION_CHECK_060_BASE_COMMIT = 'cffc58bccd5393b6f07c52a8ba980f34cf0e0afa'
export const VERSION_CHECK_060_VIEWER = 'components/presentation-viewer.tsx'
export const VERSION_CHECK_060_FILES = [
  VERSION_CHECK_060_VIEWER,
]

/** [after (Piece 060), before (pre/b-055-notes-save cffc58bc), label] per file. */
export const VERSION_CHECK_060_PAIRS = {
  'components/presentation-viewer.tsx': [
    [
      "        } else {\n          settle(() => {\n            const rawError = event.data.error\n            const isConflict = event.data.deckChanged === true\n              || event.data.code === 'DECK_CHANGED'\n              || (typeof rawError === 'string' && rawError.includes('DECK_CHANGED'))\n              || Boolean(rawError && typeof rawError === 'object' && (rawError as Record<string, unknown>).code === 'DECK_CHANGED')\n            const errorMessage = typeof rawError === 'string' && rawError\n              ? rawError\n              : rawError && typeof rawError === 'object' && typeof (rawError as Record<string, unknown>).message === 'string'\n                ? (isConflict ? `${String((rawError as Record<string, unknown>).message)} (DECK_CHANGED)` : String((rawError as Record<string, unknown>).message))\n                : 'Command failed'\n            const commandError = new Error(errorMessage) as Error & { code?: string; deckChanged?: boolean }\n            if (isConflict) {\n              commandError.code = 'DECK_CHANGED'\n              commandError.deckChanged = true\n            }\n            reject(commandError)\n          })\n        }",
      "        } else {\n          settle(() => {\n            reject(new Error(event.data.error || 'Command failed'))\n          })\n        }",
      'presentation-viewer:hunk-1-sendCommand-error',
    ],
    [
      "  )\n}\n\nconst STRUCTURAL_DECK_CONFLICT_ACTIONS = new Set([\n  'addSlide',\n  'deleteSlide',\n  'deleteSlides',\n  'reorderSlides',\n  'duplicateSlide',\n  'changeSlideLayout',\n  'restoreVersion',\n  'updateDerivativeElements',\n  'clearDerivativeElements',\n  'setTheme',\n])\n\nfunction isDeckChangedCommandReply(data: unknown): boolean {\n  if (!data || typeof data !== 'object' || Array.isArray(data)) return false\n  const record = data as Record<string, unknown>\n  if (record.success !== false) return false\n  const action = typeof record.action === 'string'\n    ? record.action\n    : typeof record.command === 'string'\n      ? record.command\n      : ''\n  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true\n  if (!STRUCTURAL_DECK_CONFLICT_ACTIONS.has(action)) return false\n  const error = record.error\n  if (typeof error === 'string' && error.includes('DECK_CHANGED')) return true\n  if (error && typeof error === 'object' && (error as Record<string, unknown>).code === 'DECK_CHANGED') return true\n  return false\n}\n\nfunction isDeckChangedError(error: unknown): boolean {\n  if (!error || typeof error !== 'object') return false\n  const record = error as { code?: unknown; deckChanged?: unknown; message?: unknown }\n  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true\n  return typeof record.message === 'string' && record.message.includes('DECK_CHANGED')\n}\n\nconst DECK_CONFLICT_TOAST = {\n  title: 'This deck was updated',\n  description: 'Another change updated this deck. Your drafts were kept — reload the deck before trying again.',\n  variant: 'destructive' as const,\n}\n\nconst DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS = 5_000",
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
      "        mutation.reportUnconfirmed('reorder')\n        return\n      }\n      if (isDeckChangedError(error)) {\n        if (isOrderScopeCurrent()) {\n          // Rejected move: keep the original mapping (never dropping unconfirmed/mismatched state to idle).\n          setNotesOrderState(restoreNotesOrderAfterRejectedMove(\n            prevOrderState,\n            prevOrder,\n            deckIdAtStart,\n            frameScopeAtStart,\n            selectedSlideIdBeforeMove,\n            orderRevision,\n          ))\n        }\n        surfaceDeckCommandConflict(true)\n        return\n      }\n      if (error instanceof Error && /command timeout/i.test(error.message)) {",
      "        mutation.reportUnconfirmed('reorder')\n        return\n      }\n      if (error instanceof Error && /command timeout/i.test(error.message)) {",
      'presentation-viewer:hunk-12-handleReorderSlides-catch',
    ],
    [
      "    } finally { mutation.release() }\n  }, [currentSlide, toast, ensureEditMode, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, resolveLastVerifiedNotesOrder, restoreNotesOrderAfterRejectedMove, surfaceDeckCommandConflict])",
      "    } finally { mutation.release() }\n  }, [currentSlide, toast, ensureEditMode, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, resolveLastVerifiedNotesOrder, restoreNotesOrderAfterRejectedMove])",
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
      "      }\n    }\n  }, [])\n\n  // Piece 060: surface stale deck conflicts from failed structural commands (including\n  // Master / Theme / Restore / Slide CRUD replies) without reloading or retrying.\n  useEffect(() => {\n    const handleStructuralCommandConflict = (event: MessageEvent) => {\n      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return\n      if (!isDeckChangedCommandReply(event.data)) return\n      surfaceDeckCommandConflict(false)\n    }\n    window.addEventListener('message', handleStructuralCommandConflict)\n    return () => window.removeEventListener('message', handleStructuralCommandConflict)\n  }, [surfaceDeckCommandConflict])\n\n  // Listen for text box selection events from iframe",
      "      }\n    }\n  }, [])\n\n  // Listen for text box selection events from iframe",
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

export function stripVersionCheck060(relPath, text) {
  const pairs = VERSION_CHECK_060_PAIRS[relPath]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${relPath} :: ${label}`)
  }
  return out
}
