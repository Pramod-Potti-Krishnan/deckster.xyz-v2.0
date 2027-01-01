// Piece 056 (E01-3) test-only comparison helper: reverses ONLY the exact synchronous submit-lock
// hunks added on pre/b-056-submit-once from b2f4f798 in components/studio-add-slide-v2.tsx and
// components/slide-generation-panel/index.tsx, in memory, for historical base-commit source pins.
//
// Rules:
//   - Pairs are stored directly here so CI needs no new Git refs.
//   - Each hunk must match EXACTLY once; any drift (0 or >1 matches) throws AssertionError.
//   - Every other edit (including launch-wording conditionals and unrelated changes) is preserved.
//   - Non-056 files pass through untouched.
import assert from 'node:assert/strict'

const ADD_SLIDE_V2 = 'components/studio-add-slide-v2.tsx'
const SLIDE_PANEL = 'components/slide-generation-panel/index.tsx'

export const SUBMIT_ONCE_056_FILES = [ADD_SLIDE_V2, SLIDE_PANEL]

/** [after (pre/b-056-submit-once), before (b2f4f798), label] per file, applied in order. */
export const SUBMIT_ONCE_056_PAIRS = {
  [ADD_SLIDE_V2]: [
    [
      [
        '  const textRef = useRef<HTMLTextAreaElement>(null)',
        '  const submitLockRef = useRef<symbol | null>(null)',
        '  const textId = `${ids}-text`',
        '',
      ].join('\n'),
      [
        '  const textRef = useRef<HTMLTextAreaElement>(null)',
        '  const textId = `${ids}-text`',
        '',
      ].join('\n'),
      'v2:submitLockRef-decl',
    ],
    [
      [
        '  useEffect(() => { if (regenerating) textRef.current?.focus() }, [regenerating])',
        '  useEffect(() => () => { submitLockRef.current = null }, [])',
        '',
      ].join('\n'),
      [
        '  useEffect(() => { if (regenerating) textRef.current?.focus() }, [regenerating])',
        '',
      ].join('\n'),
      'v2:unmount-cleanup',
    ],
    [
      [
        '    if (!submit || !request) return',
        '    if (submitLockRef.current !== null) return',
        "    const lock = Symbol('add-slide-v2-submit')",
        '    submitLockRef.current = lock',
        '    setPending(true)',
        '',
      ].join('\n'),
      [
        '    if (!submit || !request) return',
        '    setPending(true)',
        '',
      ].join('\n'),
      'v2:generate-lock-acquire',
    ],
    [
      [
        '      const result = await submit(request)',
        '      if (submitLockRef.current !== lock) {',
        '        if (result.ok) {',
        '          const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '          if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '            clearAddSlideV2Draft(storage, draftKey)',
        '          }',
        '        }',
        '        return',
        '      }',
        '      if (result.ok) {',
        '',
      ].join('\n'),
      [
        '      const result = await submit(request)',
        '      if (result.ok) {',
        '',
      ].join('\n'),
      'v2:generate-post-await-guard',
    ],
    [
      [
        '    } catch (err) {',
        '      if (submitLockRef.current !== lock) return',
        "      setError(err instanceof Error ? err.message : 'Slide generation failed.')",
        '    } finally {',
        '      if (submitLockRef.current === lock) {',
        '        submitLockRef.current = null',
        '        setPending(false)',
        '      }',
        '    }',
        '',
      ].join('\n'),
      [
        '    } catch (err) {',
        "      setError(err instanceof Error ? err.message : 'Slide generation failed.')",
        '    } finally {',
        '      setPending(false)',
        '    }',
        '',
      ].join('\n'),
      'v2:generate-catch-and-finally',
    ],
    [
      [
        '    const request = buildAddSlideV2RegenerateRequest(regenDraft, target, context, options)',
        '    if (!request) return',
        '    if (submitLockRef.current !== null) return',
        "    const lock = Symbol('add-slide-v2-submit')",
        '    submitLockRef.current = lock',
        '    setPending(true)',
        '',
      ].join('\n'),
      [
        '    const request = buildAddSlideV2RegenerateRequest(regenDraft, target, context, options)',
        '    if (!request) return',
        '    setPending(true)',
        '',
      ].join('\n'),
      'v2:regenerate-lock-acquire',
    ],
    [
      [
        '      const result = await regen.submit(request)',
        '      if (submitLockRef.current !== lock) return',
        '      if (result.ok) {',
        '',
      ].join('\n'),
      [
        '      const result = await regen.submit(request)',
        '      if (result.ok) {',
        '',
      ].join('\n'),
      'v2:regenerate-post-await-guard',
    ],
    [
      [
        '    } catch (err) {',
        "      setError(err instanceof Error ? err.message : 'Slide regeneration failed.')",
        '    } finally {',
        '      if (submitLockRef.current === lock) {',
        '        submitLockRef.current = null',
        '        setPending(false)',
        '      }',
        '    }',
        '',
      ].join('\n'),
      [
        '    } catch (err) {',
        "      setError(err instanceof Error ? err.message : 'Slide regeneration failed.')",
        '    } finally {',
        '      setPending(false)',
        '    }',
        '',
      ].join('\n'),
      'v2:regenerate-finally',
    ],
  ],
  [SLIDE_PANEL]: [
    [
      [
        '  }, [studioPanel])',
        '',
        '  const submitLockRef = useRef<symbol | null>(null)',
        '',
        '  useEffect(() => {',
        '    if (!isOpen) {',
        '      submitLockRef.current = null',
        '      setIsGenerating(false)',
        '    }',
        '  }, [isOpen])',
        '',
        '  useEffect(() => () => {',
        '    submitLockRef.current = null',
        '  }, [])',
        '',
        '  useEffect(() => {',
        '    if (!studioPanel) return',
        '    submitLockRef.current = null',
        '    studioRequestRef.current = null',
        '    setIsGenerating(false)',
        '  }, [studioPanel, studioContext, studioLifetime])',
        '',
      ].join('\n'),
      [
        '  }, [studioPanel])',
        '',
        '  useEffect(() => {',
        '    if (!studioPanel) return',
        '    studioRequestRef.current = null',
        '    setIsGenerating(false)',
        '  }, [studioPanel, studioContext, studioLifetime])',
        '',
      ].join('\n'),
      'slide-panel:submitLockRef-and-effects',
    ],
    [
      [
        '  const handleGenerate = useCallback(async () => {',
        '    if (studioPanel && (!isOpen || !studioLifetime.active || studioLifetime.retired || studioLifetimeRef.current !== studioLifetime || studioDraftRef.current !== studioDraft)) return',
        '    if (submitLockRef.current !== null) return',
        '    const instruction = buildInstruction(prompt, keyMessage, questions, answers)',
        '',
      ].join('\n'),
      [
        '  const handleGenerate = useCallback(async () => {',
        '    if (studioPanel && (!isOpen || !studioLifetime.active || studioLifetime.retired || studioLifetimeRef.current !== studioLifetime || studioDraftRef.current !== studioDraft)) return',
        "    const request = Symbol('slide-panel-request')",
        '    if (studioPanel) studioRequestRef.current = request',
        '    const ownsControls = () => !studioPanel || (studioLifetime.active && !studioLifetime.retired && studioLifetimeRef.current === studioLifetime && studioContextRef.current === studioContext && studioRequestRef.current === request)',
        '    const ownsDraft = () => ownsControls() && (!studioPanel || studioDraftRef.current === studioDraft)',
        '    const instruction = buildInstruction(prompt, keyMessage, questions, answers)',
        '',
      ].join('\n'),
      'slide-panel:handleGenerate-top',
    ],
    [
      [
        '    if (submitLockRef.current !== null) return',
        "    const request = Symbol('slide-panel-request')",
        '    submitLockRef.current = request',
        '    if (studioPanel) studioRequestRef.current = request',
        '    const ownsControls = () =>',
        '      submitLockRef.current === request',
        '      && (!studioPanel || (studioLifetime.active && !studioLifetime.retired && studioLifetimeRef.current === studioLifetime && studioContextRef.current === studioContext && studioRequestRef.current === request))',
        '    const ownsDraft = () => ownsControls() && (!studioPanel || studioDraftRef.current === studioDraft)',
        '',
        '    setIsGenerating(true)',
        '    try {',
        '      if (features.slideComposerAsyncEnabled) {',
        '        const jobId = crypto.randomUUID()',
        '        const asyncRequest = withAsyncSlideComposeFields(requestBody, jobId)',
        "        scTrace('panel.submit.async', {",
        '          job_id: jobId,',
        '          session_id: sessionId,',
        '          presentation_id: presentationId,',
        "          mode: isRefineMode ? 'refine' : 'compose',",
        '          current_slide_prop: currentSlide,',
        '          insert_after_index: insertAfterIndex,',
        '          refine_target: isRefineMode ? refineTarget : null,',
        '          instruction_preview: instruction.slice(0, 160),',
        '          selections,',
        '          research: requestBody.research,',
        '        })',
        '',
        '        try {',
        '          const response = await fetch(endpoint, {',
        "            method: 'POST',",
        "            headers: { 'Content-Type': 'application/json' },",
        '            body: JSON.stringify(asyncRequest),',
        '          })',
        '',
        '          const data: unknown = await response.json().catch(() => null)',
        '',
        '          if (!response.ok) {',
        '            throw new Error(responseErrorMessage(data))',
        '          }',
        '',
        '          if (!isAcceptedResponse(data)) {',
        '            throw new Error(responseErrorMessage(data))',
        '          }',
        '',
        "          scTrace('panel.accepted.async', {",
        '            job_id: data.job_id,',
        '            target_index: data.target_index,',
        '            presentation_id: data.presentation_id,',
        '            session_id: data.session_id,',
        '            status: data.status,',
        '          })',
        '          if (ownsDraft()) {',
        '            setNeedsInput(null)',
        '            setAnswers({})',
        "            setPrompt('')",
        "            setKeyMessage('')",
        '            setSuccessMessage(isRefineMode',
        '              ? `Refining slide ${refineSlideNumber} in the background.`',
        '              : `Building slide ${data.target_index + 1} in the background.`',
        '            )',
        '            setAcceptedJobId(data.job_id)',
        '          }',
        '          onAccepted?.({',
        '            ...data,',
        "            kind: isRefineMode ? 'refine' : (data.kind ?? 'compose'),",
        '            target_slide_id: isRefineMode ? (data.target_slide_id ?? refineTarget?.slide_id ?? null) : data.target_slide_id,',
        "            title: instruction.slice(0, 72) || (isRefineMode ? 'Refining slide' : 'Composing slide'),",
        '            request: asyncRequest,',
        '          })',
        '          return',
        '        } catch (err) {',
        "          scTrace('panel.error.async', {",
        '            job_id: jobId,',
        '            message: err instanceof Error ? err.message : String(err),',
        '          })',
        "          if (ownsDraft()) setError(err instanceof Error ? err.message : 'Slide Composer failed')",
        '          return',
        '        }',
        '      }',
        '',
        '',
      ].join('\n'),
      [
        '    if (features.slideComposerAsyncEnabled) {',
        '      const jobId = crypto.randomUUID()',
        '      const asyncRequest = withAsyncSlideComposeFields(requestBody, jobId)',
        "      scTrace('panel.submit.async', {",
        '        job_id: jobId,',
        '        session_id: sessionId,',
        '        presentation_id: presentationId,',
        "        mode: isRefineMode ? 'refine' : 'compose',",
        '        current_slide_prop: currentSlide,',
        '        insert_after_index: insertAfterIndex,',
        '        refine_target: isRefineMode ? refineTarget : null,',
        '        instruction_preview: instruction.slice(0, 160),',
        '        selections,',
        '        research: requestBody.research,',
        '      })',
        '',
        '      try {',
        '        const response = await fetch(endpoint, {',
        "          method: 'POST',",
        "          headers: { 'Content-Type': 'application/json' },",
        '          body: JSON.stringify(asyncRequest),',
        '        })',
        '',
        '        const data: unknown = await response.json().catch(() => null)',
        '',
        '        if (!response.ok) {',
        '          throw new Error(responseErrorMessage(data))',
        '        }',
        '',
        '        if (!isAcceptedResponse(data)) {',
        '          throw new Error(responseErrorMessage(data))',
        '        }',
        '',
        "        scTrace('panel.accepted.async', {",
        '          job_id: data.job_id,',
        '          target_index: data.target_index,',
        '          presentation_id: data.presentation_id,',
        '          session_id: data.session_id,',
        '          status: data.status,',
        '        })',
        '        if (ownsDraft()) {',
        '          setNeedsInput(null)',
        '          setAnswers({})',
        "          setPrompt('')",
        "          setKeyMessage('')",
        '          setSuccessMessage(isRefineMode',
        '            ? `Refining slide ${refineSlideNumber} in the background.`',
        '            : `Building slide ${data.target_index + 1} in the background.`',
        '          )',
        '          setAcceptedJobId(data.job_id)',
        '        }',
        '        onAccepted?.({',
        '          ...data,',
        "          kind: isRefineMode ? 'refine' : (data.kind ?? 'compose'),",
        '          target_slide_id: isRefineMode ? (data.target_slide_id ?? refineTarget?.slide_id ?? null) : data.target_slide_id,',
        "          title: instruction.slice(0, 72) || (isRefineMode ? 'Refining slide' : 'Composing slide'),",
        '          request: asyncRequest,',
        '        })',
        '        return',
        '      } catch (err) {',
        "        scTrace('panel.error.async', {",
        '          job_id: jobId,',
        '          message: err instanceof Error ? err.message : String(err),',
        '        })',
        "        if (ownsDraft()) setError(err instanceof Error ? err.message : 'Slide Composer failed')",
        '        return',
        '      }',
        '    }',
        '',
        '    setIsGenerating(true)',
        '    try {',
        '',
      ].join('\n'),
      'slide-panel:handleGenerate-lock-and-async-try',
    ],
    [
      [
        '    } finally {',
        '      if (submitLockRef.current === request) {',
        '        const shouldClearBusy = ownsControls()',
        '        submitLockRef.current = null',
        '        if (shouldClearBusy) setIsGenerating(false)',
        '      }',
        '    }',
        '',
      ].join('\n'),
      [
        '    } finally {',
        '      if (ownsControls()) setIsGenerating(false)',
        '    }',
        '',
      ].join('\n'),
      'slide-panel:handleGenerate-finally',
    ],
    [
      [
        "      if (e.key === 'Escape' && !isGenerating && !submitLockRef.current) {",
        '        e.preventDefault()',
        '        onClose()',
        '      }',
        "      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {",
        '        e.preventDefault()',
        '        void handleGenerate()',
        '      }',
        '',
      ].join('\n'),
      [
        "      if (e.key === 'Escape' && !isGenerating) {",
        '        e.preventDefault()',
        '        onClose()',
        '      }',
        "      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !isGenerating) {",
        '        e.preventDefault()',
        '        void handleGenerate()',
        '      }',
        '',
      ].join('\n'),
      'slide-panel:shortcuts',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let from = 0
  while (true) {
    const idx = haystack.indexOf(needle, from)
    if (idx === -1) return count
    count++
    from = idx + 1
  }
}

/**
 * Reverse ONLY the exact Piece 056 submit-once hunks for `rel` in memory.
 * Throws AssertionError on any drift (0 or >1 matches per hunk).
 * Returns `text` unchanged for any file not touched by Piece 056.
 */
export function stripSubmitOnce056(rel, text) {
  const pairs = SUBMIT_ONCE_056_PAIRS[rel]
  if (!pairs) return text
  assert.equal(typeof text, 'string', `056 submit-once inverse expects string text for ${rel}`)
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `056 submit-once inverse drift in ${rel} [${label}]: expected 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}
