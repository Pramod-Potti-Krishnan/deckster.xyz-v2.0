// Piece 028 (E12-10, Stop stays / Pause goes) test-only comparison helper:
// reverses ONLY the exact Pause-removal hunks from pre/join-studio-2 (bd57f184)
// in components/build-narration/pause-stop-control.tsx and app/builder/page.tsx,
// in memory, for historical base-commit / saved-baseline comparisons without
// modifying any old saved fixture.
//
// Rules:
//   - Pairs are stored directly here so CI needs no new Git refs.
//   - Each hunk must match EXACTLY once; any drift (0 or >1 matches) throws AssertionError.
//   - Every other edit (including CHAT-CLEAN and unrelated lines) is preserved verbatim.
//   - Non-028 files pass through untouched.
import assert from 'node:assert/strict'

export const STOP_ONLY_028_CONTROL = 'components/build-narration/pause-stop-control.tsx'
export const STOP_ONLY_028_PAGE = 'app/builder/page.tsx'
export const STOP_ONLY_028_FILES = [STOP_ONLY_028_CONTROL, STOP_ONLY_028_PAGE]

/** [after (Piece 028), before (pre/join-studio-2 bd57f184), label] per file. */
export const STOP_ONLY_028_PAIRS = {
  [STOP_ONLY_028_CONTROL]: [
    [
      "import { Play, Square } from 'lucide-react'\n",
      "import { Pause, Play, Square } from 'lucide-react'\n",
      'control:lucide-import',
    ],
    [
      [
        '  slideCount: number',
        '  onResume: () => void',
        '  onStop: () => void',
        '}',
        '',
        '/**',
        ' * Resume / Stop for a running build. Optimistic labels until the',
        '',
      ].join('\n'),
      [
        '  slideCount: number',
        '  onPause: () => void',
        '  onResume: () => void',
        '  onStop: () => void',
        '}',
        '',
        '/**',
        ' * Pause / Resume / Stop for a running build. Optimistic labels until the',
        '',
      ].join('\n'),
      'control:props-and-doc',
    ],
    [
      [
        '  slidesDone,',
        '  slideCount,',
        '  onResume,',
        '  onStop,',
        '}: PauseStopControlProps) {',
        '',
      ].join('\n'),
      [
        '  slidesDone,',
        '  slideCount,',
        '  onPause,',
        '  onResume,',
        '  onStop,',
        '}: PauseStopControlProps) {',
        '',
      ].join('\n'),
      'control:destructured-params',
    ],
    [
      [
        "  const paused = control === 'paused'",
        "  const resuming = control === 'resume_requested'",
        "  const stopping = control === 'stop_requested'",
        "  const stopped = control === 'stopped'",
        '  const pending = isBuildControlRequestPending(control)',
        '',
        '  return (',
        '    <div className="flex items-center gap-1.5" data-testid="bn-controls">',
        '      {(paused || stopped || resuming) && (',
        '',
      ].join('\n'),
      [
        "  const pausing = control === 'pause_requested'",
        "  const paused = control === 'paused'",
        "  const resuming = control === 'resume_requested'",
        "  const stopping = control === 'stop_requested'",
        "  const stopped = control === 'stopped'",
        '  const pending = isBuildControlRequestPending(control)',
        '',
        '  return (',
        '    <div className="flex items-center gap-1.5" data-testid="bn-controls">',
        '      {!paused && !stopped && !resuming && (',
        '        <button',
        '          type="button"',
        '          onClick={onPause}',
        '          disabled={pending}',
        '          className="flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-foreground hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"',
        '        >',
        '          <Pause className="h-3 w-3" />',
        "          {pausing ? 'Pausing…' : 'Pause'}",
        '        </button>',
        '      )}',
        '      {(paused || stopped || resuming) && (',
        '',
      ].join('\n'),
      'control:pausing-var-and-button',
    ],
  ],
  [STOP_ONLY_028_PAGE]: [
    [
      [
        '                    // Stop/Resume (Phase 5, Piece 028) — needs BOTH flags; the',
        '                    // component renders nothing when enabled is false.',
        '                    control: {',
        '                      enabled: features.buildControlEnabled,',
        '                      onResume: () => {',
        '',
      ].join('\n'),
      [
        '                    // Pause/Stop/Resume (Phase 5) — needs BOTH flags; the',
        '                    // component renders nothing when enabled is false.',
        '                    control: {',
        '                      enabled: features.buildControlEnabled,',
        '                      onPause: () => {',
        "                        const requestId = sendBuildControl('pause', buildNarration.buildId ?? undefined)",
        '                        if (requestId) {',
        "                          markNarrationControl('pause_requested', buildNarration.buildId, requestId)",
        '                        }',
        '                      },',
        '                      onResume: () => {',
        '',
      ].join('\n'),
      'page:buildNarrationApi-control',
    ],
  ],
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

/**
 * Reverse ONLY the exact Piece 028 hunks for the given relative file path.
 * Throws AssertionError if any hunk is missing (0 matches) or duplicated (>1 matches).
 */
export function stripStopOnly028(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = STOP_ONLY_028_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-028-stop-only-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}
