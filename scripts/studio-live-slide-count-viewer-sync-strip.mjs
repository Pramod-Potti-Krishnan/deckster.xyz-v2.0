// Pure zero-I/O strip for OWNER-G #678 follow-up: PresentationViewer manual CRUD & inventory -> live slide count sync.
// Reuses existing default-OFF flag NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED (no new .env.example block).
// Restores every modified file byte-for-byte to origin/uat base e7ceb00e1285000356c3e488c740e3697de2d9fb.

export const STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_BASE_COMMIT = 'e7ceb00e1285000356c3e488c740e3697de2d9fb'

export const STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_FLAGS = [
  'NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED',
]

export const STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_REGISTRY_LINES = [
  "  ...(await import('./studio-live-slide-count-viewer-sync-strip.mjs')).STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_SCOPE_FILES, // LATER-CHANGE: OWNER-G, sync PresentationViewer manual slide CRUD and settled inventory counts to live slide count (NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED)",
  "  (await import('./studio-live-slide-count-viewer-sync-strip.mjs')).stripStudioLiveSlideCountViewerSync, // LATER-CHANGE: OWNER-G, sync PresentationViewer manual slide CRUD and settled inventory counts to live slide count (NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED)",
]

export const STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_SCOPE_FILES = [
  'app/builder/page.tsx',
  'components/builder/presentation-area.tsx',
  'components/presentation-viewer.tsx',
  'lib/studio-live-slide-list.ts',
  'scripts/studio-later-changes.mjs',
  'scripts/studio-live-slide-count-viewer-sync-strip.mjs',
  'scripts/test-studio-live-slide-count-viewer-sync.mjs',
]

const MARKED_LINE_RE = /^.*(?:\/\/ LIVE-SLIDE-VIEWER-SYNC|\/\* LIVE-SLIDE-VIEWER-SYNC \*\/\}?)[ \t]*\r?\n?/gm

function takeOut(text, snippet) {
  const at = text.indexOf(snippet)
  return at === -1 ? text : text.slice(0, at) + text.slice(at + snippet.length)
}

export function stripStudioLiveSlideCountViewerSync(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === 'scripts/studio-later-changes.mjs') {
    let out = text
    for (const line of STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_REGISTRY_LINES) {
      out = takeOut(out, line + '\n')
      out = takeOut(out, line)
    }
    return out
  }
  if (
    rel === 'app/builder/page.tsx' ||
    rel === 'components/builder/presentation-area.tsx' ||
    rel === 'components/presentation-viewer.tsx'
  ) {
    return text.replace(MARKED_LINE_RE, '')
  }
  if (rel === 'lib/studio-live-slide-list.ts') {
    const stripped = text.replace(MARKED_LINE_RE, '')
    // Collapse any extra blank separator lines left after removing the appended viewer-sync helpers back to single trailing newline.
    return stripped.replace(/\}\n{2,}$/, '}\n')
  }
  return text
}
