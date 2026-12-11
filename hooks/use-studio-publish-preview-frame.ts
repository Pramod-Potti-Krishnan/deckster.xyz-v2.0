import { useEffect, useRef, useState } from 'react'
import { LAYOUT_VIEWER_URL_POLICY, getLayoutServiceUrl } from '@/lib/layout-service-client'
import { fetchLayoutWithTicket } from '@/lib/studio-layout-api-ticket' // ROW5-BROWSER-TICKET
import { railLivePreviewSrc } from '@/lib/rail-live-preview'
import type { StudioPublishPreview, StudioPublishPreviewSource } from '@/lib/studio-publish-preview'
import { readPresentationHere, rehomedViewerUrl, type DeckCardRehomeAnswer } from '@/lib/studio-deck-card-rehome'
import { STUDIO_INVENTORY_FALLBACK_ENABLED, publishFrameRequest } from '@/lib/studio-inventory-fallback'
import { isStudioLayoutTicketEnabled } from '@/lib/studio-layout-viewer-ticket' // PL-60b (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off)

/**
 * NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK (default off; lib/studio-inventory-fallback.ts): when the Publish preview has NO image from any source (`preview` is the answer of the live, restored and inventory sources),
 * and this Layout has the session's Final deck, the preview shows slide 1 itself in a view-only frame: `{ src }`. One read per session + Final deck (the presentation GET, aborted at the status). Off, with an image,
 * while the preview is loading, for a source that is not this session's Final deck, or when the deck is not on this Layout: null, and the preview is what it was.
 */
export function useStudioPublishPreviewFrame(
  publishSessionId: string | null,
  source: StudioPublishPreviewSource | null | undefined,
  preview: StudioPublishPreview,
): { src: string; key?: string } | null { // PL-60b: `key` is set only with view tickets on
  const request = STUDIO_INVENTORY_FALLBACK_ENABLED ? publishFrameRequest(preview.status, publishSessionId, source) : null
  const ticketed = isStudioLayoutTicketEnabled() // PL-60b: with Layout viewer tickets on, Layout refuses the browser's unauthenticated presentation GET (401), so it is not made: the owner check is the view-ticket route's
  const [answers, setAnswers] = useState<Record<string, DeckCardRehomeAnswer>>({})
  const askedRef = useRef<string | null>(null)
  const key = request?.key ?? null
  useEffect(() => {
    if (ticketed) return // PL-60b: no direct read (see above); the ticketed frame asks the Studio's own route
    if (!request || askedRef.current === request.key) return
    askedRef.current = request.key
    const { key: askedKey, presentationId } = request
    void readPresentationHere({ getBaseUrl: getLayoutServiceUrl, presentationId, fetchImpl: (input, init) => fetchLayoutWithTicket(input, init, presentationId, 'view') }).then( // ROW5-BROWSER-TICKET
      answer => setAnswers(previous => ({ ...previous, [askedKey]: answer })),
      () => setAnswers(previous => ({ ...previous, [askedKey]: 'unknown' })),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const origin = LAYOUT_VIEWER_URL_POLICY.configuredOrigin
  if (!request || !origin || (!ticketed && answers[request.key] !== 'here')) return null // PL-60b: with view tickets on there is no read to wait for: whether the deck is here and the person's is the view ticket's answer (a refusal shows the fallback)
  const src = railLivePreviewSrc(rehomedViewerUrl(origin, request.presentationId), 0, LAYOUT_VIEWER_URL_POLICY)
  return src ? (ticketed ? { src, key: request.key } : { src }) : null // PL-60b: flag off: exactly { src }
}
