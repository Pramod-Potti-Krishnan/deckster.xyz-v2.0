'use client'
/**
 * PL-60: a Layout viewer iframe that asks for a VIEW ticket (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off). Every other frame of the Studio that shows a deck from Layout
 * (the rail's live preview, the Present view-only frame, the template workspace) uses this in place of a bare <iframe>; the Builder's editing frame is the one frame with the edit ticket
 * (useLayoutViewerTicketSrc). Flag off: exactly the iframe it replaces (same props, same attribute order). On: no frame until the ticket is minted, then the viewer URL with ?t=<ticket>,
 * renewed in place; a REFUSED ticket draws nothing (never a blank page over what the place shows otherwise) and is logged to the console, not toasted. A URL that is not a deck viewer
 * URL (no presentation id) loads as it is.
 */
import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef } from 'react' // PL-60b: useRef
import { LAYOUT_VIEWER_URL_POLICY } from '@/lib/layout-service-client'
import { useLayoutViewerTicket } from '@/lib/studio-layout-viewer-ticket-client'
import { evaluateLayoutViewerUrl } from '@/lib/layout-viewer-url-policy'
import { approvedPresentationIdFromViewerUrl, isStudioLayoutTicketEnabled } from '@/lib/studio-layout-viewer-ticket'

/** The origin of a URL for the log line (never the URL itself: a query may carry a ticket). */
function safeOrigin(url: string): string {
  try { return new URL(url).origin } catch { return 'unparseable' }
}

type ViewTicketedIframeProps = Omit<ComponentPropsWithoutRef<'iframe'>, 'src'> & { src: string; onRefused?: (status: number | null) => void } // PL-60b: optional, called when the frame will draw nothing (see below)

export const ViewTicketedIframe = forwardRef<HTMLIFrameElement, ViewTicketedIframeProps>(function ViewTicketedIframe({ src, onRefused, ...rest }, ref) { // PL-60b: onRefused is taken out of `rest`: it never reaches the DOM iframe
  // A ticket is attached, minted and renewed ONLY for a viewer URL on the Studio's approved Layout origins (REVIEW-CX P2). With view tickets ON the frame is a Layout viewer by contract, so a URL outside the approved
  // origins (a misconfiguration, or an event-supplied address such as the template workspace's) FAILS CLOSED (ARCH-PLATFORM 16:00Z): no ticket, no request, no frame, one console line. Flag off: as before.
  const presentationId = approvedPresentationIdFromViewerUrl(src, LAYOUT_VIEWER_URL_POLICY)
  const unapproved = isStudioLayoutTicketEnabled() && evaluateLayoutViewerUrl(src, LAYOUT_VIEWER_URL_POLICY).status === 'blocked'
  useEffect(() => {
    if (unapproved) console.warn(`[viewer-ticket] no view ticket: the viewer URL's origin (${safeOrigin(src)}) is not an approved Layout origin; the frame draws nothing`)
  }, [unapproved, src])
  const { src: ticketed, refusedStatus } = useLayoutViewerTicket(src, presentationId, 'view')
  // PL-60b (STUDIO-PL60B-PUBLISH-PREVIEW-TICKET): a host that has its own fallback (the Publish preview) is told, once, when this frame will draw nothing for good: a refused ticket (the status) or an unapproved origin (null),
  // PL-60b: so it can show that fallback instead of an empty box. Flag off, or a good ticket: never called. The latest callback is read through a ref, so an inline arrow does not re-run the effects; nothing else changes.
  const onRefusedRef = useRef(onRefused) // PL-60b
  onRefusedRef.current = onRefused // PL-60b
  useEffect(() => { if (unapproved) onRefusedRef.current?.(null) }, [unapproved, src]) // PL-60b: per viewer URL, from the URL alone (no hook state that lags a src change)
  useEffect(() => { if (refusedStatus !== null) onRefusedRef.current?.(refusedStatus) }, [refusedStatus]) // PL-60b: per refusal
  if (unapproved) return null
  if (refusedStatus !== null) return null
  // PL-60 (REVIEW-CX P3): a frame still waiting for its FIRST ticket is not mounted at all. An iframe with no src fires `load` on its empty about:blank document, which the rail takes for "the viewer
  // has loaded" (it raises the frame's opacity), so the rail shows an empty frame; with no element there is no such load, and the frame mounts, with its ticketed src, when the ticket arrives.
  if (presentationId && ticketed === null) return null
  return <iframe ref={ref} src={presentationId ? ticketed ?? undefined : src} {...rest} />
})
