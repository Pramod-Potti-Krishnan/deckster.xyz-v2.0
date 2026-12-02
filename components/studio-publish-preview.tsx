"use client"

import { useRef, useState, type SyntheticEvent } from 'react'
import { ImageIcon } from 'lucide-react'
import { resolveStudioPublishPreview, type StudioPublishPreviewSource } from '@/lib/studio-publish-preview'
import { useStudioPublishPreviewInventory } from '@/hooks/use-studio-publish-preview-inventory'
import { useStudioPublishPreviewFrame } from '@/hooks/use-studio-publish-preview-frame' // AUDIT-PREVIEWS (NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK, default off)
import { PublishPreviewFrame } from '@/components/studio-publish-preview-frame' // AUDIT-PREVIEWS

interface Props {
  sessionId: string
  source?: StudioPublishPreviewSource | null
}

/** A supplied current Final thumbnail, never proof of the published snapshot. */
export function StudioPublishPreview({ sessionId, source }: Props) {
  const resolved = resolveStudioPublishPreview(sessionId, source)
  // NEXT_PUBLIC_STUDIO_PUBLISH_PREVIEW_INVENTORY_ENABLED (default off): with no live or restored image, Layout's inventory slide 0 when fresh. Off: `resolved`, as before.
  const preview = useStudioPublishPreviewInventory(sessionId, source, resolved)
  const frame = useStudioPublishPreviewFrame(sessionId, source, preview) // AUDIT-PREVIEWS: no image from any source and this Layout has the deck: slide 1 in a view-only frame; flag off = null
  return (
    <figure className="studio-publish-deck-preview" aria-label="Current deck preview">
      <div className="studio-publish-preview-bar">Current deck preview</div>
      {preview.status === 'ready' ? (
        <OwnedPreviewImage key={preview.ownerKey} ownerKey={preview.ownerKey} thumbnailUrl={preview.thumbnailUrl} />
      ) : frame ? ( // AUDIT-PREVIEWS
        <PublishPreviewFrame src={frame.src} /> // AUDIT-PREVIEWS
      ) : (
        <PreviewFallback loading={preview.status === 'loading'} />
      )}
      <figcaption>First slide · Final deck.{preview.status === 'ready' && ' Preview image can lag recent edits.'}</figcaption>
    </figure>
  )
}

export function PreviewFallback({ loading, failed = false }: { loading: boolean; failed?: boolean }) { // PL-60b: exported for the ticketed Publish preview frame (components/studio-publish-preview-frame.tsx)
  return (
    <div className="studio-publish-preview-fallback" role="status" aria-busy={loading}>
      <ImageIcon size={22} aria-hidden="true" />
      <strong>{loading ? 'Loading deck preview…' : 'Deck preview unavailable'}</strong>
      <span>{loading ? 'Waiting for the existing slide image.' : failed ? 'The slide image could not be loaded.' : 'No image is available for this deck.'}</span>
    </div>
  )
}

function OwnedPreviewImage({ ownerKey, thumbnailUrl }: { ownerKey: string; thumbnailUrl: string }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const imageRef = useRef<HTMLImageElement>(null)
  const ownsEvent = (event: SyntheticEvent<HTMLImageElement>) =>
    imageRef.current === event.currentTarget &&
    event.currentTarget.getAttribute('data-studio-preview-owner') === ownerKey &&
    event.currentTarget.getAttribute('src') === thumbnailUrl
  return (
    <div className="studio-publish-preview-image" data-preview-status={status} aria-busy={status === 'loading'}>
      {status !== 'error' && (
        // Use only the already-returned image URL. No iframe, optimizer,
        // thumbnail request or generation is introduced by this preview.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imageRef}
          src={thumbnailUrl}
          alt="First slide of the current Final deck"
          data-studio-preview-owner={ownerKey}
          onLoad={(event) => { if (ownsEvent(event)) setStatus('ready') }}
          onError={(event) => { if (ownsEvent(event)) setStatus('error') }}
        />
      )}
      {status !== 'ready' && <PreviewFallback loading={status === 'loading'} failed={status === 'error'} />}
    </div>
  )
}
