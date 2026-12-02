"use client"

import { useState } from 'react' // PL-60b
import { ViewTicketedIframe } from '@/components/layout-viewer-ticketed-iframe' // PL-60b
import { PreviewFallback } from '@/components/studio-publish-preview' // PL-60b
import { isStudioLayoutTicketEnabled } from '@/lib/studio-layout-viewer-ticket' // PL-60b

/**
 * AUDIT P-29 (NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK, default off): slide 1 itself, view-only, for a Publish preview that has no image from any source and whose deck this Layout has
 * (hooks/use-studio-publish-preview-frame.ts). `src` already went through the Layout viewer allow-list (lib/rail-live-preview.ts railLivePreviewSrc: the view-only builder, `#/0`, the policy).
 * Not clickable, not focusable, hidden from assistive technology: the figure's own caption says what it is.
 *
 * PL-60b (STUDIO-PL60B-PUBLISH-PREVIEW-TICKET, NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off): the frame is a ViewTicketedIframe (a VIEW ticket, never edit), so it keeps working when Layout's auth is on.
 * Flag off: the component is exactly the bare iframe it replaced (same markup and attribute order, nothing extra). Flag on: the loading placeholder (the preview's own PreviewFallback) fills the box until the frame has
 * loaded THIS src (the ticket round trip draws nothing, so no empty box), and a REFUSED ticket or an unapproved origin shows PreviewFallback "unavailable" instead of the frame (no empty box, no toast, no retry).
 * Both are tracked per src, so a changed src starts again from loading. Flag on, the iframe is display:block: an inline iframe adds a 4px baseline gap under it, so the box would grow 4px when the frame replaces the
 * placeholder (270px to 274px at 480px wide); block keeps the box at the 16:9 size the placeholder already has, so nothing jumps. Flag off the style is the bare iframe's, gap included.
 */
export function PublishPreviewFrame({ src }: { src: string }) {
  const ticketed = isStudioLayoutTicketEnabled() // PL-60b
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null) // PL-60b
  const [refusedSrc, setRefusedSrc] = useState<string | null>(null) // PL-60b
  if (ticketed && refusedSrc === src) return <PreviewFallback loading={false} /> // PL-60b
  return (
    <div className="studio-publish-preview-image" data-preview-status="frame">
      <ViewTicketedIframe src={src} title="First slide of the current Final deck (view only)" aria-hidden="true" tabIndex={-1} loading="lazy" style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none', ...(ticketed ? { display: 'block' } : {}) }} {...(ticketed ? { onLoad: () => setLoadedSrc(src), onRefused: () => setRefusedSrc(src) } : {})} />
      {ticketed && loadedSrc !== src && <PreviewFallback loading />}
    </div>
  )
}
