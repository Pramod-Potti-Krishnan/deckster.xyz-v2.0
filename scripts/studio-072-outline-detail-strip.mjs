// Piece 072 (E06-7, Show what the person is approving)
// test-only comparison helper: reverses ONLY the exact Piece 072 hunks back to base
// 29309eda319ae029a9416af3ef44bc1de09d568f in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const OUTLINE_DETAIL_072_BASE_COMMIT = "29309eda319ae029a9416af3ef44bc1de09d568f"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const OUTLINE_DETAIL_072_FILES = [
  "components/builder/studio-outline-canvas.tsx",
  "components/builder/studio-outline-canvas.css",
  "app/builder/page.tsx"
]

export const OUTLINE_DETAIL_072_SCOPE_FILES = [
  ...OUTLINE_DETAIL_072_FILES,
  'scripts/test-order-outline-detail-072.mjs',
  'scripts/studio-072-outline-detail-strip.mjs',
]

export const OUTLINE_DETAIL_072_SIGS = {
  'components/builder/studio-outline-canvas.tsx': ['NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED', 'data-studio-outline-detail', 'request-changes'],
  'components/builder/studio-outline-canvas.css': ['NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED', 'data-studio-outline-detail="true"'],
  'app/builder/page.tsx': ['NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED', 'handleOutlineRequestChanges'],
}

export const OUTLINE_DETAIL_072_PAIRS = {
  "components/builder/studio-outline-canvas.tsx": [
    [
      "  contextByIndex?: Record<number, SlideContextItem> | null\n  /** Resolves once the approval was handed over (or refused); the button is busy until then. */\n  onApprove: () => unknown\n  /** Optional callback to open chat and focus the composer without sending or approving. */\n  onRequestChanges?: () => void\n}\n\nconst two = (value: number) => String(value).padStart(2, \"0\")\n\nexport function StudioOutlineCanvas({ outline, contextByIndex, onApprove, onRequestChanges }: StudioOutlineCanvasProps) {\n  const outlineDetailEnabled = process.env.NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED === \"true\"\n  const slides = outline.slides\n  const [selected, setSelected] = useState(0)\n  const [approving, setApproving] = useState(false)\n  const index = Math.min(selected, slides.length - 1)\n  const slide = slides[index]\n  const purpose = contextByIndex?.[index]?.key_message || slide.narrative\n  const displayedPurpose = outlineDetailEnabled\n    ? (contextByIndex?.[index]?.key_message?.trim() || slide.narrative?.trim() || \"\")\n    : purpose\n  const slideTitle = outlineDetailEnabled\n    ? (typeof slide.title === \"string\" ? slide.title.trim() : \"\")\n    : slide.title\n  const slideType = outlineDetailEnabled && typeof slide.slide_type === \"string\"\n    ? slide.slide_type.trim()\n    : \"\"\n  const keyPoints = outlineDetailEnabled && Array.isArray(slide.key_points)\n    ? slide.key_points.map(point => (typeof point === \"string\" ? point.trim() : \"\")).filter(Boolean)\n    : []\n  const audience = outline.metadata?.target_audience\n  // The viewer it covers stays mounted; while covered it is inert, and exactly what this made inert is restored on unmount.\n  const sectionRef = useRef<HTMLElement>(null)",
      "  contextByIndex?: Record<number, SlideContextItem> | null\n  /** Resolves once the approval was handed over (or refused); the button is busy until then. */\n  onApprove: () => unknown\n}\n\nconst two = (value: number) => String(value).padStart(2, \"0\")\n\nexport function StudioOutlineCanvas({ outline, contextByIndex, onApprove }: StudioOutlineCanvasProps) {\n  const slides = outline.slides\n  const [selected, setSelected] = useState(0)\n  const [approving, setApproving] = useState(false)\n  const index = Math.min(selected, slides.length - 1)\n  const slide = slides[index]\n  const purpose = contextByIndex?.[index]?.key_message || slide.narrative\n  const audience = outline.metadata?.target_audience\n  // The viewer it covers stays mounted; while covered it is inert, and exactly what this made inert is restored on unmount.\n  const sectionRef = useRef<HTMLElement>(null)",
      "studio-outline-canvas.tsx:072-hunk-1"
    ],
    [
      "    try { await onApprove() } finally { setApproving(false) }\n  }\n  return (\n    <section ref={sectionRef} data-studio-outline-canvas=\"true\" aria-label=\"Outline review\" data-studio-outline-detail={outlineDetailEnabled ? \"true\" : undefined}>\n      <div data-studio-outline-canvas-part=\"body\">\n        <div data-studio-outline-canvas-part=\"heading\">\n          <div>",
      "    try { await onApprove() } finally { setApproving(false) }\n  }\n  return (\n    <section ref={sectionRef} data-studio-outline-canvas=\"true\" aria-label=\"Outline review\">\n      <div data-studio-outline-canvas-part=\"body\">\n        <div data-studio-outline-canvas-part=\"heading\">\n          <div>",
      "studio-outline-canvas.tsx:072-hunk-2"
    ],
    [
      "        <div data-studio-outline-canvas-part=\"main\">\n          <div data-studio-outline-canvas-part=\"slide\" aria-live=\"polite\">\n            <span data-studio-outline-canvas-part=\"slide-number\">Slide {two(index + 1)} / {two(slides.length)}</span>\n            {(!outlineDetailEnabled || slideTitle) && <h3>{slide.title}</h3>}\n            {outlineDetailEnabled ? (\n              <>\n                {slideType && <span data-studio-outline-canvas-part=\"slide-type\">{slideType}</span>}\n                {keyPoints.length > 0 && (\n                  <ul data-studio-outline-canvas-part=\"key-points\">\n                    {keyPoints.map((point, pointIndex) => <li key={pointIndex}>{point}</li>)}\n                  </ul>\n                )}\n              </>\n            ) : (\n              <>\n                <div data-studio-outline-canvas-part=\"wire-lines\" aria-hidden=\"true\"><i /><i /><i /></div>\n                <div data-studio-outline-canvas-part=\"wire-blocks\" aria-hidden=\"true\"><i /><i /><i /></div>\n              </>\n            )}\n            {displayedPurpose && <p data-studio-outline-canvas-part=\"purpose\"><Sparkles size={14} aria-hidden=\"true\" /><span>{displayedPurpose}</span></p>}\n          </div>\n          <ol data-studio-outline-canvas-part=\"list\" aria-label=\"Outline slides\">\n            {slides.map((item, i) => (",
      "        <div data-studio-outline-canvas-part=\"main\">\n          <div data-studio-outline-canvas-part=\"slide\" aria-live=\"polite\">\n            <span data-studio-outline-canvas-part=\"slide-number\">Slide {two(index + 1)} / {two(slides.length)}</span>\n            <h3>{slide.title}</h3>\n            <div data-studio-outline-canvas-part=\"wire-lines\" aria-hidden=\"true\"><i /><i /><i /></div>\n            <div data-studio-outline-canvas-part=\"wire-blocks\" aria-hidden=\"true\"><i /><i /><i /></div>\n            {purpose && <p data-studio-outline-canvas-part=\"purpose\"><Sparkles size={14} aria-hidden=\"true\" /><span>{purpose}</span></p>}\n          </div>\n          <ol data-studio-outline-canvas-part=\"list\" aria-label=\"Outline slides\">\n            {slides.map((item, i) => (",
      "studio-outline-canvas.tsx:072-hunk-3"
    ],
    [
      "        </div>\n        <div data-studio-outline-canvas-part=\"footer\">\n          <span><FileText size={13} aria-hidden=\"true\" />Approved structure → your selected theme.</span>\n          {outlineDetailEnabled ? (\n            <div data-studio-outline-canvas-part=\"actions\">\n              <button\n                type=\"button\"\n                data-studio-outline-canvas-part=\"request-changes\"\n                disabled={approving}\n                onClick={() => { if (!approving) onRequestChanges?.() }}\n              >\n                Request changes\n              </button>\n              <button type=\"button\" data-studio-outline-canvas-part=\"approve\" disabled={approving} aria-busy={approving || undefined} onClick={approve}>\n                Approve &amp; build<ArrowRight size={14} aria-hidden=\"true\" />\n              </button>\n            </div>\n          ) : (\n            <button type=\"button\" data-studio-outline-canvas-part=\"approve\" disabled={approving} aria-busy={approving || undefined} onClick={approve}>\n              Approve &amp; build<ArrowRight size={14} aria-hidden=\"true\" />\n            </button>\n          )}\n        </div>\n      </div>\n    </section>",
      "        </div>\n        <div data-studio-outline-canvas-part=\"footer\">\n          <span><FileText size={13} aria-hidden=\"true\" />Approved structure → your selected theme.</span>\n          <button type=\"button\" data-studio-outline-canvas-part=\"approve\" disabled={approving} aria-busy={approving || undefined} onClick={approve}>\n            Approve &amp; build<ArrowRight size={14} aria-hidden=\"true\" />\n          </button>\n        </div>\n      </div>\n    </section>",
      "studio-outline-canvas.tsx:072-hunk-4"
    ]
  ],
  "components/builder/studio-outline-canvas.css": [
    [
      "[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-details\"] > summary { color: var(--ss-muted); font-size: 10.5px; cursor: pointer; }\n[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-details\"] > summary:focus-visible { outline: 2px solid var(--ss-accent); outline-offset: 3px; border-radius: 4px; }\n[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-deck-count\"] { margin: 2px 0 0; color: var(--ss-muted); font-size: 10.5px; line-height: 1.6; }\n\n/* Piece 072 (flag NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED): slide_type, scrollable key_points list, and Request changes beside Approve. */\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"slide-type\"] { display: inline-flex; align-items: center; margin: 0 0 14px; padding: 3px 8px; border: 1px solid var(--ss-line); border-radius: 999px; background: var(--ss-soft); color: var(--ss-muted); font-size: 10px; line-height: 1.4; }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"key-points\"] { display: flex; flex-direction: column; gap: 8px; max-height: 240px; margin: 0; padding: 0 6px 0 18px; overflow-y: auto; list-style: disc; font-size: 13px; line-height: 1.55; color: var(--ss-text); overflow-wrap: anywhere; scrollbar-width: thin; }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"actions\"] { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"request-changes\"] { display: inline-flex; align-items: center; justify-content: center; min-height: 36px; padding: 8px 14px; border: 1px solid var(--ss-line); border-radius: 7px; background: var(--ss-panel); color: var(--ss-text); font-size: 12px; font-weight: 500; cursor: pointer; }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"request-changes\"]:hover { background: var(--ss-soft); }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"request-changes\"]:focus-visible { outline: 2px solid var(--ss-accent); outline-offset: 2px; }\n[data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"request-changes\"]:disabled { opacity: .6; cursor: not-allowed; }\n@container (max-width: 620px) {\n  [data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"key-points\"] { max-height: 180px; overflow-y: auto; }\n  [data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"footer\"] { position: sticky; bottom: 0; z-index: 2; background: var(--ss-surface); padding-bottom: 12px; }\n  [data-studio-outline-canvas=\"true\"][data-studio-outline-detail=\"true\"] [data-studio-outline-canvas-part=\"actions\"] { width: 100%; justify-content: flex-end; }\n}",
      "[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-details\"] > summary { color: var(--ss-muted); font-size: 10.5px; cursor: pointer; }\n[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-details\"] > summary:focus-visible { outline: 2px solid var(--ss-accent); outline-offset: 3px; border-radius: 4px; }\n[data-studio-v4-shell=\"true\"] [data-studio-director-part=\"outline-review-deck-count\"] { margin: 2px 0 0; color: var(--ss-muted); font-size: 10.5px; line-height: 1.6; }",
      "studio-outline-canvas.css:072-hunk-1"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "    messages, answeredIds: session.answeredActionsRef.current, userTurns: session.userMessages,\n    sessionId: currentSessionId, locked: approvalGatesLocked,\n  })\n  const studioOutlineDetailEnabled = process.env.NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED === 'true'\n  const handleOutlineRequestChanges = useCallback(() => {\n    if (!studioOutlineDetailEnabled) return\n    if (studioPanelFocusChatHidden) setStudioPanelFocusReveal(reveal => ({ ...reveal, chat: true }))\n    setShowChat(true)\n    selectWorkspacePane('chat')\n    bringToFront('deck')\n    requestAnimationFrame(() => textareaRef.current?.focus())\n  }, [bringToFront, selectWorkspacePane, studioOutlineDetailEnabled, studioPanelFocusChatHidden])\n  // PASS2B (E2E-2), two values derived at render from state already held here; both stay false unless their flag is exactly \"true\" (Studio shell only).\n  // J1-10 (NEXT_PUBLIC_STUDIO_CHAT_EDIT_PROMPT): the last user turn is the click on \"I'd like to make changes\" / \"Make some changes\" and nothing has\n  // been typed since: the composer is focused once, when that starts, and its placeholder says what to type. Nothing is sent or stored.",
      "    messages, answeredIds: session.answeredActionsRef.current, userTurns: session.userMessages,\n    sessionId: currentSessionId, locked: approvalGatesLocked,\n  })\n  // PASS2B (E2E-2), two values derived at render from state already held here; both stay false unless their flag is exactly \"true\" (Studio shell only).\n  // J1-10 (NEXT_PUBLIC_STUDIO_CHAT_EDIT_PROMPT): the last user turn is the click on \"I'd like to make changes\" / \"Make some changes\" and nothing has\n  // been typed since: the composer is focused once, when that starts, and its placeholder says what to type. Nothing is sent or stored.",
      "page.tsx:072-hunk-1"
    ],
    [
      "          {studioStrawmanPhase === 'strawman' && <StudioStrawmanNote />}{/* STRAWMAN-STAGE (F-06, F-11): the one plain line under the strawman deck, nothing else; off, never drawn */}\n          {studioOutlineCanvas && <StudioOutlineCanvas key={studioOutlineCanvas.outline.message_id}\n            outline={studioOutlineCanvas.outline.payload} contextByIndex={slideContextByIndex}\n            onApprove={() => handleActionClick(studioOutlineCanvas.approve, studioOutlineCanvas.gate.message_id, studioOutlineCanvas.answerKey)}\n            {...(studioOutlineDetailEnabled ? { onRequestChanges: handleOutlineRequestChanges } : {})} />}\n          </div>\n        </div>\n      </div>",
      "          {studioStrawmanPhase === 'strawman' && <StudioStrawmanNote />}{/* STRAWMAN-STAGE (F-06, F-11): the one plain line under the strawman deck, nothing else; off, never drawn */}\n          {studioOutlineCanvas && <StudioOutlineCanvas key={studioOutlineCanvas.outline.message_id}\n            outline={studioOutlineCanvas.outline.payload} contextByIndex={slideContextByIndex}\n            onApprove={() => handleActionClick(studioOutlineCanvas.approve, studioOutlineCanvas.gate.message_id, studioOutlineCanvas.answerKey)} />}\n          </div>\n        </div>\n      </div>",
      "page.tsx:072-hunk-2"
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
  assert.notEqual(first, -1, `stripOutlineDetail072: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripOutlineDetail072: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripOutlineDetail072(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = OUTLINE_DETAIL_072_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripOutlineDetail072Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-072-outline-detail-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = OUTLINE_DETAIL_072_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripOutlineDetail072Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripOutlineDetail072(rel, text)
  }
  if (matched === 0) {
    for (const sig of OUTLINE_DETAIL_072_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripOutlineDetail072Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripOutlineDetail072Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}
