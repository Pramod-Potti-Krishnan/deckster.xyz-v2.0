/**
 * Live slide count sync for `@[Slide N]` mentions and chat element directives (OWNER-G).
 *
 * Flag `NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED` (exact string `"true"`, default OFF).
 * - OFF: `resolveLiveSlideCount` returns `outlineSlidesLength` and `buildLiveMentionSlides` returns `outlineSlides` unchanged.
 * - ON:  when `effectiveSlideCount > 0`, both chat element directives (`elementAdd` / `elementRefine`) and
 *        `@` mention slide pickers (`chatCommandsSlides` / `mentionSlides`) reflect the live `1..effectiveSlideCount`
 *        deck length — fixing 0-slide `@` menus on duplicated/blank decks, `"target slide out of range"` on newly
 *        added slides, and stale deleted slide indices after deletes.
 *
 * Pure and import-free by design so Node VM tests can transpile and execute it standalone.
 */

export const STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED =
  process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED === 'true'

export function isStudioLiveSlideCountSyncEnabled(value: string | undefined = process.env.NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED): boolean {
  return value === 'true'
}

export interface LiveMentionSlide {
  index: number
  title: string
  slide_id: string | null
}

function normalizePositiveCount(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/**
 * Resolves the authoritative slide count for directive bounds checks.
 * - When disabled: returns `outlineSlidesLength` (exact baseline).
 * - When enabled: uses live `effectiveSlideCount` when `> 0` (so added slides are reachable and deleted slides
 *   are honestly out of range), falling back to `outlineSlidesLength` when `effectiveSlideCount` is null/0.
 */
export function resolveLiveSlideCount(
  effectiveSlideCount: number | null | undefined,
  outlineSlidesLength: number,
  enabled: boolean = STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED,
): number {
  const safeOutline = normalizePositiveCount(outlineSlidesLength)
  if (!enabled) return safeOutline
  const safeLive = normalizePositiveCount(effectiveSlideCount)
  return safeLive > 0 ? safeLive : safeOutline
}

/**
 * Builds the `1..effectiveSlideCount` mention slide list for `@` menus (`chatCommandsSlides` & `mentionSlides`).
 * - When disabled (or when `effectiveSlideCount` is not positive): returns `outlineSlides` unchanged.
 * - When enabled and `effectiveSlideCount > 0`: preserves titles and `slide_id` from `outlineSlides[i]` where
 *   available, synthesizes `Slide ${i + 1}` for newly added / duplicated slides, and truncates deleted slides.
 */
export function buildLiveMentionSlides(
  outlineSlides: LiveMentionSlide[],
  effectiveSlideCount: number | null | undefined,
  enabled: boolean = STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED,
): LiveMentionSlide[] {
  if (!enabled) return outlineSlides
  const safeLive = normalizePositiveCount(effectiveSlideCount)
  if (safeLive <= 0) return outlineSlides
  const result: LiveMentionSlide[] = []
  for (let i = 0; i < safeLive; i++) {
    const existing = outlineSlides[i]
    const rawTitle = typeof existing?.title === 'string' ? existing.title : ''
    const title = rawTitle.trim().length > 0 ? rawTitle : `Slide ${i + 1}`
    result.push({
      index: i,
      title,
      slide_id: existing?.slide_id ?? null,
    })
  }
  return result
}
