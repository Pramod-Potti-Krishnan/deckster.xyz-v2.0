// PL-60b STUDIO-PL60B-PUBLISH-PREVIEW-TICKET (Platform card CARD-STUDIO-PL60B-PUBLISH-PREVIEW-TICKET, 2 Dec 2026): the Publish preview's view-only frame (AUDIT P-29, NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK) asks Layout for a
// VIEW ticket, so it keeps working when Layout's auth is on (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, the flag PL-60 already added: no new env var, so there is no .env.example block). Flag off, every file below behaves as it did.
// The change edits five existing files (the ticketed iframe gets an optional onRefused; the Publish preview frame and hook change; the Publish preview exports its fallback; the PL-60 census takes the frame off its exclusion list),
// and adds one proof and this module. Every line it adds or rewrites carries the marker PL-60b, except the lines of the rewritten frame component and the rewritten census lines, which the hunks name whole.
// Put each [has, was] pair back (has = the text the file has now, was = the text the file had at PL60B_BASE_COMMIT) and the file is its base, byte for byte. Plain node, nothing is read from disk or git here.

export const PL60B_BASE_COMMIT = '24edca0a77c6' // origin/uat when the change was cut (the pinned Studio UAT of the card)
export const PL60B_COMMIT_SUBJECT = /^PL-60b:/
export const PL60B_MARKER_RE = /(?<![\w-])PL-60b(?![\w-])/
export const PL60B_FLAG = 'NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED'

/** [text the file has now, text the file had at PL60B_BASE_COMMIT] per hunk of the committed diff, in the order they sit in each file. */
export const PL60B_REVERSE_HUNKS = {
  "components/layout-viewer-ticketed-iframe.tsx": [
    [
      "import { forwardRef, useEffect, useRef, type ComponentPropsWithoutRef } from 'react' // PL-60b: useRef\n",
      "import { forwardRef, useEffect, type ComponentPropsWithoutRef } from 'react'\n"
    ],
    [
      "type ViewTicketedIframeProps = Omit<ComponentPropsWithoutRef<'iframe'>, 'src'> & { src: string; onRefused?: (status: number | null) => void } // PL-60b: optional, called when the frame will draw nothing (see below)\n",
      "type ViewTicketedIframeProps = Omit<ComponentPropsWithoutRef<'iframe'>, 'src'> & { src: string }\n"
    ],
    [
      "export const ViewTicketedIframe = forwardRef<HTMLIFrameElement, ViewTicketedIframeProps>(function ViewTicketedIframe({ src, onRefused, ...rest }, ref) { // PL-60b: onRefused is taken out of `rest`: it never reaches the DOM iframe\n",
      "export const ViewTicketedIframe = forwardRef<HTMLIFrameElement, ViewTicketedIframeProps>(function ViewTicketedIframe({ src, ...rest }, ref) {\n"
    ],
    [
      "  // PL-60b (STUDIO-PL60B-PUBLISH-PREVIEW-TICKET): a host that has its own fallback (the Publish preview) is told, once, when this frame will draw nothing for good: a refused ticket (the status) or an unapproved origin (null),\n  // PL-60b: so it can show that fallback instead of an empty box. Flag off, or a good ticket: never called. The latest callback is read through a ref, so an inline arrow does not re-run the effects; nothing else changes.\n  const onRefusedRef = useRef(onRefused) // PL-60b\n  onRefusedRef.current = onRefused // PL-60b\n  useEffect(() => { if (unapproved) onRefusedRef.current?.(null) }, [unapproved, src]) // PL-60b: per viewer URL, from the URL alone (no hook state that lags a src change)\n  useEffect(() => { if (refusedStatus !== null) onRefusedRef.current?.(refusedStatus) }, [refusedStatus]) // PL-60b: per refusal\n",
      ""
    ],
  ],
  "components/studio-publish-preview-frame.tsx": [
    [
      "\nimport { useState } from 'react' // PL-60b\nimport { ViewTicketedIframe } from '@/components/layout-viewer-ticketed-iframe' // PL-60b\nimport { PreviewFallback } from '@/components/studio-publish-preview' // PL-60b\nimport { isStudioLayoutTicketEnabled } from '@/lib/studio-layout-viewer-ticket' // PL-60b\n",
      ""
    ],
    [
      " *\n * PL-60b (STUDIO-PL60B-PUBLISH-PREVIEW-TICKET, NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off): the frame is a ViewTicketedIframe (a VIEW ticket, never edit), so it keeps working when Layout's auth is on.\n * Flag off: the component is exactly the bare iframe it replaced (same markup and attribute order, nothing extra). Flag on: the loading placeholder (the preview's own PreviewFallback) fills the box until the frame has\n * loaded THIS src (the ticket round trip draws nothing, so no empty box), and a REFUSED ticket or an unapproved origin shows PreviewFallback \"unavailable\" instead of the frame (no empty box, no toast, no retry).\n * Both are tracked per src, so a changed src starts again from loading. Flag on, the iframe is display:block: an inline iframe adds a 4px baseline gap under it, so the box would grow 4px when the frame replaces the\n * placeholder (270px to 274px at 480px wide); block keeps the box at the 16:9 size the placeholder already has, so nothing jumps. Flag off the style is the bare iframe's, gap included.\n",
      ""
    ],
    [
      "  const ticketed = isStudioLayoutTicketEnabled() // PL-60b\n  const [loadedSrc, setLoadedSrc] = useState<string | null>(null) // PL-60b\n  const [refusedSrc, setRefusedSrc] = useState<string | null>(null) // PL-60b\n  if (ticketed && refusedSrc === src) return <PreviewFallback loading={false} /> // PL-60b\n",
      ""
    ],
    [
      "      <ViewTicketedIframe src={src} title=\"First slide of the current Final deck (view only)\" aria-hidden=\"true\" tabIndex={-1} loading=\"lazy\" style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none', ...(ticketed ? { display: 'block' } : {}) }} {...(ticketed ? { onLoad: () => setLoadedSrc(src), onRefused: () => setRefusedSrc(src) } : {})} />\n      {ticketed && loadedSrc !== src && <PreviewFallback loading />}\n",
      "      <iframe src={src} title=\"First slide of the current Final deck (view only)\" aria-hidden=\"true\" tabIndex={-1} loading=\"lazy\" style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none' }} />\n"
    ],
  ],
  "components/studio-publish-preview.tsx": [
    [
      "export function PreviewFallback({ loading, failed = false }: { loading: boolean; failed?: boolean }) { // PL-60b: exported for the ticketed Publish preview frame (components/studio-publish-preview-frame.tsx)\n",
      "function PreviewFallback({ loading, failed = false }: { loading: boolean; failed?: boolean }) {\n"
    ],
  ],
  "hooks/use-studio-publish-preview-frame.ts": [
    [
      "import { isStudioLayoutTicketEnabled } from '@/lib/studio-layout-viewer-ticket' // PL-60b (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off)\n",
      ""
    ],
    [
      "): { src: string; key?: string } | null { // PL-60b: `key` is set only with view tickets on\n",
      "): { src: string } | null {\n"
    ],
    [
      "  const ticketed = isStudioLayoutTicketEnabled() // PL-60b: with Layout viewer tickets on, Layout refuses the browser's unauthenticated presentation GET (401), so it is not made: the owner check is the view-ticket route's\n",
      ""
    ],
    [
      "    if (ticketed) return // PL-60b: no direct read (see above); the ticketed frame asks the Studio's own route\n",
      ""
    ],
    [
      "  if (!request || !origin || (!ticketed && answers[request.key] !== 'here')) return null // PL-60b: with view tickets on there is no read to wait for: whether the deck is here and the person's is the view ticket's answer (a refusal shows the fallback)\n",
      "  if (!request || !origin || answers[request.key] !== 'here') return null\n"
    ],
    [
      "  return src ? (ticketed ? { src, key: request.key } : { src }) : null // PL-60b: flag off: exactly { src }\n",
      "  return src ? { src } : null\n"
    ],
  ],
  "scripts/test-studio-pl60-view-tickets.mjs": [
    [
      "      'the Publish preview frame': { src: 'https://layout.test/p/deck-1?viewOnly=true#/0', title: 'First slide of the current Final deck (view only)', 'aria-hidden': 'true', tabIndex: -1, loading: 'lazy', style: { width: '100%', height: '100%', border: 0, pointerEvents: 'none' } }, // PL-60b\n",
      ""
    ],
    [
      "  'components/published-viewer.tsx': 'the published snapshot viewer (viewOnly; ARCH-RENDER: snapshots stay open without a ticket)', 'app/(app)/dashboard/page.tsx': 'the dashboard deck cards (one iframe per card: awaiting ARCH-PLATFORM\\'s ruling on how many tickets that mints)' } // PL-60b: the Publish preview frame is ticketed now (it was on this list as \"AUDIT P-29 Publish preview fallback, flagged for ARCH-PLATFORM follow-up\")\nconst TICKETED = ['components/rail-live-preview.tsx', 'components/present-view-only-frame.tsx', 'components/studio-template-workspace/shared.tsx', 'components/studio-publish-preview-frame.tsx'] // PL-60b: the Publish preview frame\n",
      "  'components/published-viewer.tsx': 'the published snapshot viewer (viewOnly; ARCH-RENDER: snapshots stay open without a ticket)', 'app/(app)/dashboard/page.tsx': 'the dashboard deck cards (one iframe per card: awaiting ARCH-PLATFORM\\'s ruling on how many tickets that mints)',\n  'components/studio-publish-preview-frame.tsx': 'AUDIT P-29 Publish preview fallback (NEXT_PUBLIC_STUDIO_INVENTORY_FALLBACK, default off; landed on uat after PL-60, flagged for ARCH-PLATFORM follow-up)' }\nconst TICKETED = ['components/rail-live-preview.tsx', 'components/present-view-only-frame.tsx', 'components/studio-template-workspace/shared.tsx']\n"
    ],
    [
      "  ['the Publish preview frame goes back to a raw iframe', { 'components/studio-publish-preview-frame.tsx': real('components/studio-publish-preview-frame.tsx').replace('<ViewTicketedIframe', '<iframe') }, 'C2'], // PL-60b\n  ['the Present frame loses its import of the wrapper',{ 'components/present-view-only-frame.tsx': real('components/present-view-only-frame.tsx').replace(\"from '@/components/layout-viewer-ticketed-iframe'\", \"from '@/components/other'\") }, 'C2'],\n",
      "  ['the Present frame loses its import of the wrapper', { 'components/present-view-only-frame.tsx': real('components/present-view-only-frame.tsx').replace(\"from '@/components/layout-viewer-ticketed-iframe'\", \"from '@/components/other'\") }, 'C2'],\n"
    ],
  ],
  "scripts/test-studio-audit-previews.mjs": [
    [
      "  assert.ok(texts[FRAME].includes('aria-hidden=\"true\"') && texts[FRAME].includes('tabIndex={-1}') && texts[FRAME].includes(\"pointerEvents: 'none'\") && /<(?:iframe|ViewTicketedIframe) src=\\{src\\}/.test(texts[FRAME]), 'the frame is not clickable, focusable or read aloud') // PL-60b: the frame is a ViewTicketedIframe now (a bare <iframe> in a ticketed file fails the PL-60 census)\n",
      "  assert.ok(texts[FRAME].includes('aria-hidden=\"true\"') && texts[FRAME].includes('tabIndex={-1}') && texts[FRAME].includes(\"pointerEvents: 'none'\") && texts[FRAME].includes('<iframe src={src}'), 'the frame is not clickable, focusable or read aloud')\n"
    ],
  ],
  "scripts/studio-later-changes.mjs": [
    [
      "  ...(await import('./studio-pl60b-publish-preview-ticket-strip.mjs')).PL60B_SCOPE_FILES, // LATER-CHANGE: PLATFORM (LEAD-STUDIO-SONNET2), PL-60b the Publish preview frame asks for a view ticket (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED; no .env.example block)\n",
      ""
    ],
    [
      "  (await import('./studio-pl60b-publish-preview-ticket-strip.mjs')).stripPl60bPublishPreviewTicket, // LATER-CHANGE: PLATFORM (LEAD-STUDIO-SONNET2), PL-60b the Publish preview frame asks for a view ticket (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED; no .env.example block)\n",
      ""
    ],
  ],
}

/** Each file this change edits, with its lines put back; every other file comes back untouched. */
export function stripPl60bPublishPreviewTicket(rel, text) {
  if (typeof text !== 'string') return text
  const hunks = PL60B_REVERSE_HUNKS[rel]
  if (!hunks) return text
  let out = text
  for (const [now, before] of hunks) { const at = out.indexOf(now); if (at >= 0) out = out.slice(0, at) + before + out.slice(at + now.length) }
  return out
}

/** Every file this change's commits touch: what the older scope checks skip once the registry names it. */
export const PL60B_SCOPE_FILES = new Set([
  "components/layout-viewer-ticketed-iframe.tsx",
  "components/studio-publish-preview-frame.tsx",
  "components/studio-publish-preview.tsx",
  "hooks/use-studio-publish-preview-frame.ts",
  "scripts/test-studio-pl60-view-tickets.mjs",
  "scripts/test-studio-pl60b-publish-preview-ticket.mjs",
  "scripts/test-studio-audit-previews.mjs",
  "scripts/studio-pl60b-publish-preview-ticket-strip.mjs",
  "scripts/studio-later-changes.mjs"
])
