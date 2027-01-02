// Piece 053 (E12-1, Keep a finished deck finished) test-only comparison helper:
// reverses ONLY the exact Piece 053 hunks in lib/build-narration-heuristics.ts back to
// base e3b918cf5fc26acd66b5efd8baeff7a604bec53a (pre/join-studio-3) in memory, so historical
// base-commit / strip-chain proofs (054, build-failure-end) stay 100% green without altering
// saved fixtures.
import assert from 'node:assert/strict'

export const FINISHED_DECKS_053_BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
export const FINISHED_DECKS_053_HEURISTICS = 'lib/build-narration-heuristics.ts'
export const FINISHED_DECKS_053_FILES = [FINISHED_DECKS_053_HEURISTICS]

export const FINISHED_DECKS_053_PAIRS = {
  'lib/build-narration-heuristics.ts': [
    [
      "export const RETIRED_BUILD_ID_CAP = 16;\n\n// Piece 053 (NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD, exact \"true\", default off):\n// keep a restored complete phase through typed_sync until an explicit new build starts.\n// The try/catch guards bare vm sandboxes without `process` (Next inlines the literal env check).\nfunction isFinishedBuildGuardEnabled(): boolean {\n  try {\n    return process.env.NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD === 'true';\n  } catch {\n    return false;\n  }\n}\n",
      'export const RETIRED_BUILD_ID_CAP = 16;\n',
      'build-narration-heuristics:053-hunk-1-flag-helper',
    ],
    [
      "      if (!bs || typeof bs !== 'object' || !bs.phase) return state;\n      if (isFinishedBuildGuardEnabled() && state.phase === 'complete' && bs.phase !== 'complete') return state;\n      const terminal = bs.phase === 'complete' || bs.phase === 'error' || bs.phase === 'idle';\n",
      "      if (!bs || typeof bs !== 'object' || !bs.phase) return state;\n      const terminal = bs.phase === 'complete' || bs.phase === 'error' || bs.phase === 'idle';\n",
      'build-narration-heuristics:053-hunk-2-typed-sync-guard',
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
 * Reverse ONLY the exact Piece 053 hunks for the given relative file path.
 * Throws AssertionError if any hunk is missing (0 matches) or duplicated (>1 matches).
 */
export function stripFinishedDecks053(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = FINISHED_DECKS_053_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-053-finished-decks-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}

/**
 * Base-tolerant variant for scripts/studio-later-changes.mjs at join time:
 * 0/N hunks -> no-op; N/N hunks -> exact-once reverse; partial or >1 -> AssertionError.
 */
export function stripFinishedDecks053Later(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = FINISHED_DECKS_053_PAIRS[rel]
  if (!pairs) return text
  const counts = pairs.map(([after, _before, label]) => [countOccurrences(text, after), label])
  const total = counts.reduce((acc, [c]) => acc + c, 0)
  if (total === 0) return text
  for (const [c, label] of counts) {
    assert.equal(c, 1, `stripFinishedDecks053Later (${rel} :: ${label}): expected exact 1 match, found ${c}`)
  }
  return stripFinishedDecks053(rel, text)
}
