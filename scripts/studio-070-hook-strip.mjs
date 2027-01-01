// Test-only comparison helper for Piece 070 (E17-3, NEXT_PUBLIC_STUDIO_ELEMENT_WAIT_90):
// reverses the exact 070 hook hunks in memory for historical source-identity checks
// (scripts/test-studio-element-placeholder-fix.mjs handleGenerate AST check and
// scripts/test-studio-image-pending-write.mjs BASE_HOOK_SHA256 check).
//
// Each pair is [current070Text, baseB2f4f798Text], matched strictly ONCE per hunk:
// - Drift inside any 070 hunk throws immediately.
// - Every unrelated edit outside the 070 hunks is preserved so the downstream
//   historical comparisons still fail red on unexpected edits.
// Plain Node, zero I/O, zero Git calls.

export const ELEMENT_WAIT_070_HOOK_HUNKS = [
  [
    'imports',
    `import {
  ELEMENT_GENERATION_TIMEOUT_MESSAGE,
  ELEMENT_STILL_WAITING_DELAY_MS,
  ELEMENT_STILL_WAITING_DESCRIPTION,
  ELEMENT_STILL_WAITING_MESSAGE,
  isDiagramGenerationType,
  isElementWait90Enabled,
  resolveElementGenerationTimeoutMs,
} from '@/lib/element-generation-timeout'`,
    `import {
  isDiagramGenerationType,
  resolveElementGenerationTimeoutMs,
} from '@/lib/element-generation-timeout'`,
  ],
  [
    'activeElementWaitEntriesRef',
    `  const freshDiagramAttemptHandoffsRef = useRef<
    DiagramFreshAttemptHandoffRegistry<TextLabsResponse>
  >(new Map())
  const activeElementWaitEntriesRef = useRef<Set<{
    epoch: number
    abortForOwnerChange: () => void
  }>>(new Set())
  const generationHookMountedRef = useRef(true)`,
    `  const freshDiagramAttemptHandoffsRef = useRef<
    DiagramFreshAttemptHandoffRegistry<TextLabsResponse>
  >(new Map())
  const generationHookMountedRef = useRef(true)`,
  ],
  [
    'unmountCleanup',
    `      freshDiagramAttemptHandoffsRef.current.clear()
      for (const entry of activeElementWaitEntriesRef.current) {
        entry.abortForOwnerChange()
      }
      activeElementWaitEntriesRef.current.clear()
    }
  }, [studio])`,
    `      freshDiagramAttemptHandoffsRef.current.clear()
    }
  }, [studio])`,
  ],
  [
    'presentationEpochEffect',
    `  const renderPresentationTarget = activePresentationTargetRef.current
  useEffect(() => {
    const currentEpoch = renderPresentationTarget.epoch
    for (const entry of activeElementWaitEntriesRef.current) {
      if (entry.epoch !== currentEpoch) {
        entry.abortForOwnerChange()
        activeElementWaitEntriesRef.current.delete(entry)
      }
    }
  }, [renderPresentationTarget.epoch])`,
    `  const renderPresentationTarget = activePresentationTargetRef.current`,
  ],
  [
    'timeoutAndStillWaitingSetup',
    `    const elementWait90Enabled = isElementWait90Enabled()
    const generationTimeoutMs = resolveElementGenerationTimeoutMs(
      formData.componentType,
      effectiveResearchMode,
    )
    const controller = new AbortController()
    const browserDeadlineAtMs = Date.now() + generationTimeoutMs
    let waitSettled = false
    let abortReason: 'timeout' | 'manual' | 'owner_change' | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let stillWaitingTimerId: ReturnType<typeof setTimeout> | null = null
    let waitEntry: { epoch: number; abortForOwnerChange: () => void } | null = null
    const clearWaitTimers = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
        timeoutId = null
      }
      if (stillWaitingTimerId !== null) {
        clearTimeout(stillWaitingTimerId)
        stillWaitingTimerId = null
      }
      if (waitEntry) {
        activeElementWaitEntriesRef.current.delete(waitEntry)
        waitEntry = null
      }
    }
    timeoutId = setTimeout(
      () => {
        timeoutId = null
        if (waitSettled || controller.signal.aborted) return
        if (elementWait90Enabled && !presentationIsStillAuthoritative()) {
          abortReason = 'owner_change'
          clearWaitTimers()
          controller.abort()
          return
        }
        abortReason = 'timeout'
        clearWaitTimers()
        controller.abort()
      },
      generationTimeoutMs,
    )
    if (elementWait90Enabled) {
      if (generationTimeoutMs > ELEMENT_STILL_WAITING_DELAY_MS) {
        stillWaitingTimerId = setTimeout(() => {
          stillWaitingTimerId = null
          if (waitSettled || controller.signal.aborted) {
            clearWaitTimers()
            return
          }
          if (!presentationIsStillAuthoritative()) {
            if (abortReason === null) abortReason = 'owner_change'
            clearWaitTimers()
            controller.abort()
            return
          }
          if (generationTargetError()) return
          const overlayTargetId = (
            currentBlankId && blankOverlayActive && !blankTrackingWasRemoved
          )
            ? currentBlankId
            : (refineContext && refineOverlayActive)
              ? refineContext.elementId
              : null
          if (overlayTargetId && generationLayoutServiceApis?.sendElementCommand) {
            void generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
              elementId: overlayTargetId,
              generating: true,
              label: ELEMENT_STILL_WAITING_MESSAGE,
            }).catch(error => {
              console.warn('[TextLabs] Failed to update still-waiting overlay:', error)
            })
          }
          toast({
            title: ELEMENT_STILL_WAITING_MESSAGE,
            description: ELEMENT_STILL_WAITING_DESCRIPTION,
          })
        }, ELEMENT_STILL_WAITING_DELAY_MS)
      }
      waitEntry = {
        epoch: expectedPresentationTarget.epoch,
        abortForOwnerChange: () => {
          if (waitSettled) {
            clearWaitTimers()
            return
          }
          if (abortReason === null && !controller.signal.aborted) {
            abortReason = 'owner_change'
          }
          clearWaitTimers()
          if (!controller.signal.aborted) controller.abort()
        },
      }
      activeElementWaitEntriesRef.current.add(waitEntry)
    }`,
    `    const generationTimeoutMs = resolveElementGenerationTimeoutMs(
      formData.componentType,
      effectiveResearchMode,
    )
    const controller = new AbortController()
    const browserDeadlineAtMs = Date.now() + generationTimeoutMs
    const timeoutId = setTimeout(
      () => controller.abort(),
      generationTimeoutMs,
    )`,
  ],
  [
    'diagramBackendDeadlineNull',
    `          if (backendDeadlineMs === null) {
            if (elementWait90Enabled) abortReason = 'timeout'
            controller.abort()`,
    `          if (backendDeadlineMs === null) {
            controller.abort()`,
  ],
  [
    'diagramFreshBackendDeadlineUndefined',
    `                if (freshBackendDeadlineMs === undefined) {
                  if (elementWait90Enabled) abortReason = 'timeout'
                  throw new DOMException(`,
    `                if (freshBackendDeadlineMs === undefined) {
                  throw new DOMException(`,
  ],
  [
    'clearTimersAfterResponse',
    `      if (elementWait90Enabled) {
        waitSettled = true
        clearWaitTimers()
      }

      if (response.error) {`,
    `      if (response.error) {`,
  ],
  [
    'catchAbortClassification',
    `    } catch (err) {
      if (elementWait90Enabled) {
        waitSettled = true
        clearWaitTimers()
      }
      if (chatAddScope) await chatAddScope.cancel() // CHAT-ADD-TARGETED: an insert that failed leaves no scope open (Layout would hold this slide's change marks for up to 30 s)
      staleGuardWatch?.close() // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: a failed insert leaves no save watch subscribed
      const isAbortFailure = controller.signal.aborted
        || (err instanceof Error && err.name === 'AbortError')
      const isTimeoutAbort = isAbortFailure && (
        !elementWait90Enabled || abortReason === 'timeout'
      )
      const isManualAbort = elementWait90Enabled
        && isAbortFailure
        && abortReason !== 'timeout'
        && abortReason !== 'owner_change'
      if (immediateFailureFeedbackEnabled && !isManualAbort) failureRecoveryStarted = true
      let errorRetryStrategy = diagramRequestWasDispatched && !isManualAbort
        ? diagramRetryStrategyForFailure(err)
        : null
      if (!studio || presentationIsStillAuthoritative()) {
        if (
          !isManualAbort
          && diagramRequestWasDispatched`,
    `    } catch (err) {
      if (chatAddScope) await chatAddScope.cancel() // CHAT-ADD-TARGETED: an insert that failed leaves no scope open (Layout would hold this slide's change marks for up to 30 s)
      staleGuardWatch?.close() // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: a failed insert leaves no save watch subscribed
      if (immediateFailureFeedbackEnabled) failureRecoveryStarted = true
      let errorRetryStrategy = diagramRequestWasDispatched
        ? diagramRetryStrategyForFailure(err)
        : null
      if (!studio || presentationIsStillAuthoritative()) {
        if (
          diagramRequestWasDispatched`,
  ],
  [
    'abortErrorMessage',
    `      let errorMessage = 'Generation failed'
      if (isManualAbort) {
        errorMessage = 'Generation cancelled.'
      } else if (isTimeoutAbort) {
        const timeoutSeconds = generationTimeoutMs / 1000
        errorMessage = elementWait90Enabled
          ? ELEMENT_GENERATION_TIMEOUT_MESSAGE
          : \`Generation timed out after \${timeoutSeconds} seconds. Try again or simplify your prompt.\`
      } else if (err instanceof TextLabsRequestError) {`,
    `      let errorMessage = 'Generation failed'
      if (
        controller.signal.aborted
        || (err instanceof Error && err.name === 'AbortError')
      ) {
        const timeoutSeconds = generationTimeoutMs / 1000
        errorMessage = \`Generation timed out after \${timeoutSeconds} seconds. Try again or simplify your prompt.\`
      } else if (err instanceof TextLabsRequestError) {`,
  ],
  [
    'immediateFailurePublishGuard',
    `        insertedElementIds.length = 0
      }
      if (!isManualAbort) publishImmediateFailure(errorMessage, errorRetryStrategy)`,
    `        insertedElementIds.length = 0
      }
      publishImmediateFailure(errorMessage, errorRetryStrategy)`,
  ],
  [
    'rollbackPublishGuard',
    `        const rollbackFailed = rollbackResults.some(result => (
          result.status === 'rejected' || !layoutCommandSucceeded(result.value)
        ))
        if (rollbackFailed) {
          errorMessage += ' Some generated elements could not be removed; reload the slide before retrying.'
        }
        if (!isManualAbort || rollbackFailed) {
          publishImmediateFailure(errorMessage, errorRetryStrategy)
        }`,
    `        if (rollbackResults.some(result => (
          result.status === 'rejected' || !layoutCommandSucceeded(result.value)
        ))) {
          errorMessage += ' Some generated elements could not be removed; reload the slide before retrying.'
        }
        publishImmediateFailure(errorMessage, errorRetryStrategy)`,
  ],
  [
    'postRecoveryFailureGuard',
    `      if (!isManualAbort) {
        if (immediateFailureFeedbackEnabled) {
          // An awaited rollback/restore can outlive the original viewer lease.
          // Keep the final recovery advice accurate without writing its new panel.
          if (!presentationIsStillAuthoritative()) {
            errorMessage = PRESENTATION_CHANGED_DURING_GENERATION
            errorRetryStrategy = 'do_not_retry'
          }
          publishImmediateFailure(errorMessage, errorRetryStrategy)
        } else if (!studio || presentationIsStillAuthoritative()) {
          const latestPanel = generationPanel.getSnapshot()
          const ownsCurrentPanel = currentBlankId
            ? latestPanel.blankElementId === currentBlankId || latestPanel.blankElementId === restoredBlankElementId
            : refineContext
              ? latestPanel.editElementId === refineContext.elementId
              : !latestPanel.isOpen
          if (currentBlankId && currentBlankInfo && (!latestPanel.isOpen || ownsCurrentPanel)) {
            setGenerationError(errorMessage)
            generationPanel.setRetryStrategy(errorRetryStrategy)
          } else if (ownsCurrentPanel || !latestPanel.isOpen) {
            setGenerationError(errorMessage)
            generationPanel.setRetryStrategy(errorRetryStrategy)
          } else {
            toast({
              title: 'Element generation failed',
              description: errorMessage,
            })
          }
        }
      }`,
    `      if (immediateFailureFeedbackEnabled) {
        // An awaited rollback/restore can outlive the original viewer lease.
        // Keep the final recovery advice accurate without writing its new panel.
        if (!presentationIsStillAuthoritative()) {
          errorMessage = PRESENTATION_CHANGED_DURING_GENERATION
          errorRetryStrategy = 'do_not_retry'
        }
        publishImmediateFailure(errorMessage, errorRetryStrategy)
      } else if (!studio || presentationIsStillAuthoritative()) {
        const latestPanel = generationPanel.getSnapshot()
        const ownsCurrentPanel = currentBlankId
          ? latestPanel.blankElementId === currentBlankId || latestPanel.blankElementId === restoredBlankElementId
          : refineContext
            ? latestPanel.editElementId === refineContext.elementId
            : !latestPanel.isOpen
        if (currentBlankId && currentBlankInfo && (!latestPanel.isOpen || ownsCurrentPanel)) {
          setGenerationError(errorMessage)
          generationPanel.setRetryStrategy(errorRetryStrategy)
        } else if (ownsCurrentPanel || !latestPanel.isOpen) {
          setGenerationError(errorMessage)
          generationPanel.setRetryStrategy(errorRetryStrategy)
        } else {
          toast({
            title: 'Element generation failed',
            description: errorMessage,
          })
        }
      }`,
  ],
  [
    'finallyClearWaitTimers',
    `      } finally {
        waitSettled = true
        clearWaitTimers()
      }`,
    `      } finally {
        clearTimeout(timeoutId)
      }`,
  ],
]

export function undo070ElementWaitHook(source) {
  if (typeof source !== 'string') {
    throw new TypeError('undo070ElementWaitHook expected a string source')
  }
  let out = source
  for (let i = 0; i < ELEMENT_WAIT_070_HOOK_HUNKS.length; i += 1) {
    const [label, currentText, baseText] = ELEMENT_WAIT_070_HOOK_HUNKS[i]
    const parts = out.split(currentText)
    if (parts.length !== 2) {
      throw new Error(
        `undo070ElementWaitHook drift on hunk #${i + 1} (${label}): expected 1 match, found ${parts.length - 1}`,
      )
    }
    out = `${parts[0]}${baseText}${parts[1]}`
  }
  return out
}
