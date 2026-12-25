/**
 * Resolve one already-authorized, tier-relative path. Transfer a fresh decoded
 * bitmap on each successful call. The renderer closes its bitmaps on disposal.
 */
export type HumanImageLoader = (path: string, signal: AbortSignal) => Promise<ImageBitmap>
