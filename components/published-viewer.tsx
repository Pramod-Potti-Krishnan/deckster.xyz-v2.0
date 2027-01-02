"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Maximize2,
  MessageCircleQuestion,
  Minimize2,
  Presentation,
  PlayCircle,
  RefreshCw,
  X,
} from 'lucide-react'
import {
  PublishedPresenter,
  type NarrationManifest,
} from '@/components/published-presenter'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  PublishedQaPanel,
  useUnreadThreadCount,
  type FaqItemView,
} from '@/components/published-qa-panel'
import { STUDIO_COMP3_FLOATING_TILE_ENABLED } from '@/lib/studio-comp3-floating-tile'
import { FloatingPresenterTile } from '@/components/publish/floating-presenter-tile'

import './studio-published-viewer.css'
import { STUDIO_COMP4_HELPER_QA_ENABLED, shouldUseCompanionQaHelper } from '@/lib/studio-comp4-helper-qa'
import { CompanionQaHelper } from '@/components/publish/companion-qa-helper'

const STUDIO_PUBLISHED = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'
const STUDIO_CITATION_NAV_ENABLED = process.env.NEXT_PUBLIC_STUDIO_CITATION_NAV_ENABLED === 'true'
const STUDIO_DIALOG_FOCUS_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED === 'true'
  } catch {
    return false
  }
})()
const STUDIO_SILENT_PUBLISH_ENABLED = (() => {
  try {
    return process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true'
  } catch {
    return false
  }
})()

const CITATION_READY_RETRY_MS = 150
const MAX_CITATION_READY_ATTEMPTS = 40

function parseConfiguredLayoutOrigin(layoutBaseUrl: string | null): string | null {
  if (!layoutBaseUrl) return null
  try {
    const parsed = new URL(layoutBaseUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return parsed.origin
  } catch {
    return null
  }
}

function parseCitationSlideHash(hash: string | null | undefined, slideCount: number): number | null {
  if (typeof hash !== 'string' || !Number.isSafeInteger(slideCount) || slideCount <= 0) return null
  const match = /^#\/(\d+)$/.exec(hash)
  if (!match) return null
  const index = Number(match[1])
  if (!Number.isSafeInteger(index) || index < 0 || index >= slideCount) return null
  return index
}

function parseInlineCitationSlideNumber(slideNumber: number, slideCount: number): number | null {
  if (!Number.isSafeInteger(slideCount) || slideCount <= 0) return null
  if (typeof slideNumber !== 'number' || !Number.isSafeInteger(slideNumber)) return null
  if (slideNumber < 1 || slideNumber > slideCount) return null
  return slideNumber - 1
}

function isReadySlideInfoReply(record: Record<string, unknown>): boolean {
  if (record.success !== true) return false
  const info = record.data && typeof record.data === 'object' ? (record.data as Record<string, unknown>) : null
  if (!info) return false
  if (typeof info.index !== 'number' || !Number.isFinite(info.index) || info.index < 0) return false
  if (info.total !== undefined && (typeof info.total !== 'number' || !Number.isFinite(info.total) || info.total <= 0)) {
    return false
  }
  return true
}

function createCitationRequestId(seq: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `citation-${seq}-${crypto.randomUUID()}`
  }
  return `citation-${seq}-${Date.now()}`
}

interface CitationNavRequest {
  requestId: string
  targetWindow: Window
  origin: string
}

interface CitationNavState {
  owner: { key: string }
  readyWindow: Window | null
  pendingTarget: number | null
  readyProbe: (CitationNavRequest & { attempt: number }) | null
  readyRetryTimer: ReturnType<typeof setTimeout> | null
  inFlightNav: (CitationNavRequest & { index: number }) | null
  userTouched: boolean
}

function clearCitationReadyTimer(nav: CitationNavState) {
  if (nav.readyRetryTimer !== null) {
    clearTimeout(nav.readyRetryTimer)
    nav.readyRetryTimer = null
  }
}

function resetCitationNavState(nav: CitationNavState, nextOwner: { key: string }) {
  clearCitationReadyTimer(nav)
  nav.owner = nextOwner
  nav.readyWindow = null
  nav.pendingTarget = null
  nav.readyProbe = null
  nav.inFlightNav = null
}

type PublishedDownloadFormat = 'pdf' | 'pptx'

const DOWNLOAD_MIME: Record<PublishedDownloadFormat, string> = {
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

type PublishedDownloadState =
  | { status: 'idle' }
  | { status: 'preparing'; format: PublishedDownloadFormat }
  | { status: 'ready'; format: PublishedDownloadFormat; objectUrl: string; filename: string }
  | { status: 'error'; format: PublishedDownloadFormat; message: string }

const IDLE_DOWNLOAD_STATE: PublishedDownloadState = { status: 'idle' }

function normalizeMimeType(value: string | null | undefined): string {
  if (!value) return ''
  return value.split(';')[0]?.trim().toLowerCase() ?? ''
}

function fallbackDownloadFilename(title: string, format: PublishedDownloadFormat): string {
  const base = title
    .replace(/[^a-z0-9]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80)
  return `${base || 'presentation'}.${format}`
}

function parseDownloadFilename(
  disposition: string | null | undefined,
  title: string,
  format: PublishedDownloadFormat
): string {
  if (disposition) {
    const utf8Match = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(disposition)
    if (utf8Match?.[1]) {
      try {
        const decoded = decodeURIComponent(utf8Match[1].trim()).replace(/[/\\]/g, '_')
        if (decoded) return decoded
      } catch {
        /* ignore malformed RFC 5987 encoding */
      }
    }
    const quotedMatch = /filename\s*=\s*"([^"\r\n]+)"/i.exec(disposition)
    if (quotedMatch?.[1]) {
      const cleaned = quotedMatch[1].trim().replace(/[/\\]/g, '_')
      if (cleaned) return cleaned
    }
    const bareMatch = /filename\s*=\s*([^;\r\n]+)/i.exec(disposition)
    if (bareMatch?.[1]) {
      const cleaned = bareMatch[1].trim().replace(/^"+|"+$/g, '').replace(/[/\\]/g, '_')
      if (cleaned) return cleaned
    }
  }
  return fallbackDownloadFilename(title, format)
}

async function readDownloadErrorMessage(
  response: Response,
  format: PublishedDownloadFormat
): Promise<string> {
  const label = format.toUpperCase()
  const contentType = normalizeMimeType(response.headers?.get?.('content-type'))
  if (contentType === 'application/json') {
    try {
      const body = (await response.json()) as { error?: unknown } | null
      if (typeof body?.error === 'string' && body.error.trim().length > 0 && body.error.trim().length <= 200) {
        return body.error.trim()
      }
    } catch {
      /* ignore malformed JSON error body */
    }
  }
  if (response.status === 401) {
    return 'Access expired. Unlock this deck again to download.'
  }
  if (response.status === 403) {
    return `${label} download is disabled for this deck.`
  }
  if (response.status === 404) {
    return 'This published deck is no longer available.'
  }
  if (response.status === 504) {
    return `Preparing the ${label} took too long. Please try again.`
  }
  return `Could not prepare the ${label}. Please try again.`
}

interface PublishedViewerProps {
  title: string
  /** Published-deck slug — download links route through the server gate */
  slug: string
  /** Public Layout Service origin the browser can reach */
  layoutBaseUrl: string | null
  /** Sanitized service-configuration message from the authorized server page. */
  layoutConfigurationError?: string
  /** The frozen snapshot presentation viewers see */
  snapshotPresentationId: string
  slideCount: number
  allowPdf: boolean
  allowPptx: boolean
  /** Display name for the publisher — the only human name on this page. */
  ownerName: string
  /** Whether NEW questions are accepted. The FAQ stays readable either way:
   *  turning off the live endpoint does not retract published answers. */
  qaEnabled: boolean
  /** SSR'd so the FAQ is readable before any JavaScript runs. */
  initialFaq: FaqItemView[]
}

/**
 * Minimal-chrome viewer for published decks (/p/[slug]).
 *
 * The iframe loads the Layout Service's read-only viewer; navigation relies
 * on Reveal's built-in controls, keyboard, touch and #/N deep links — no
 * postMessage plumbing needed here.
 */
export function PublishedViewer({
  title,
  slug,
  layoutBaseUrl,
  layoutConfigurationError,
  snapshotPresentationId,
  slideCount,
  allowPdf,
  allowPptx,
  ownerName,
  qaEnabled,
  initialFaq,
}: PublishedViewerProps) {
  const narrationOwnerKey = JSON.stringify([slug, layoutBaseUrl, snapshotPresentationId])
  const narrationOwnerRef = useRef({ key: narrationOwnerKey })
  if (narrationOwnerRef.current.key !== narrationOwnerKey) {
    narrationOwnerRef.current = { key: narrationOwnerKey }
  }
  const narrationOwner = narrationOwnerRef.current
  const stageRef = useRef<HTMLDivElement>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [qaOpen, setQaOpen] = useState(false)
  // The narrated run. Null until we know there is anything to play — the deck
  // is perfectly usable without it, so nothing here may block the slides.
  const [manifestReceipt, setManifestReceipt] = useState<{
    owner: typeof narrationOwner; manifest: NarrationManifest
  } | null>(null)
  const manifest = !STUDIO_SILENT_PUBLISH_ENABLED && manifestReceipt?.owner === narrationOwner ? manifestReceipt.manifest : null
  const [presentingOwner, setPresentingOwner] = useState<typeof narrationOwner | null>(null)
  const presenting = !STUDIO_SILENT_PUBLISH_ENABLED && presentingOwner === narrationOwner
  // Reveal deep link for a cited slide, 0-based (`#/2` is slide 3).
  const [slideNavigation, setSlideNavigation] = useState<{
    owner: typeof narrationOwner; hash: string
  } | null>(null)
  const slideHash = !STUDIO_CITATION_NAV_ENABLED && slideNavigation?.owner === narrationOwner ? slideNavigation.hash : ''
  const layoutOrigin = STUDIO_CITATION_NAV_ENABLED ? parseConfiguredLayoutOrigin(layoutBaseUrl) : null
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const slideCountRef = useRef(slideCount)
  slideCountRef.current = slideCount
  const initialCitationOwnerRef = useRef(narrationOwner)
  const citationRequestSeqRef = useRef(0)
  const citationNavRef = useRef<CitationNavState>({
    owner: narrationOwner,
    readyWindow: null,
    pendingTarget: null,
    readyProbe: null,
    readyRetryTimer: null,
    inFlightNav: null,
    userTouched: false,
  })
  if (STUDIO_CITATION_NAV_ENABLED && citationNavRef.current.owner !== narrationOwner) {
    resetCitationNavState(citationNavRef.current, narrationOwner)
  }

  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false)
  const [downloadReceipt, setDownloadReceipt] = useState<{
    owner: typeof narrationOwner; state: PublishedDownloadState
  } | null>(null)
  const downloadState = downloadReceipt?.owner === narrationOwner ? downloadReceipt.state : IDLE_DOWNLOAD_STATE
  const isPreparingDownload = downloadState.status === 'preparing'
  const downloadInFlightRef = useRef(false)
  const downloadAbortRef = useRef<AbortController | null>(null)
  const downloadBlobUrlRef = useRef<string | null>(null)
  const mountedRef = useRef(true)

  const revokeActiveBlobUrl = useCallback(() => {
    const activeUrl = downloadBlobUrlRef.current
    if (activeUrl) {
      downloadBlobUrlRef.current = null
      URL.revokeObjectURL(activeUrl)
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      downloadAbortRef.current?.abort()
      downloadAbortRef.current = null
      downloadInFlightRef.current = false
      revokeActiveBlobUrl()
    }
  }, [narrationOwner, revokeActiveBlobUrl])

  // The Q&A affordance appears when the owner accepts questions OR has already
  // published answers — a deck with an FAQ and questions since switched off is
  // still worth opening.
  const qaAvailable = qaEnabled || initialFaq.length > 0
  const unreadCount = useUnreadThreadCount(slug, qaAvailable)

  const dispatchCitationGoToSlide = useCallback((
    nav: CitationNavState,
    targetWindow: Window,
    origin: string,
    index: number,
  ) => {
    const requestId = createCitationRequestId(++citationRequestSeqRef.current)
    nav.inFlightNav = { requestId, targetWindow, origin, index }
    try {
      targetWindow.postMessage({ action: 'goToSlide', params: { index }, requestId }, origin)
    } catch {
      if (nav.inFlightNav?.requestId === requestId) nav.inFlightNav = null
    }
  }, [])

  const probeCitationFrameReadiness = useCallback((
    owner: typeof narrationOwner,
    targetWindow: Window,
    origin: string,
    attempt: number,
  ) => {
    const nav = citationNavRef.current
    if (!mountedRef.current || narrationOwnerRef.current !== owner || nav.owner !== owner) return
    if (nav.readyWindow === targetWindow) return
    if (attempt > MAX_CITATION_READY_ATTEMPTS) {
      clearCitationReadyTimer(nav)
      nav.readyProbe = null
      return
    }
    clearCitationReadyTimer(nav)
    const requestId = createCitationRequestId(++citationRequestSeqRef.current)
    nav.readyProbe = { requestId, targetWindow, origin, attempt }
    try {
      targetWindow.postMessage({ action: 'getCurrentSlideInfo', requestId }, origin)
    } catch {
      if (nav.readyProbe?.requestId === requestId) nav.readyProbe = null
      return
    }
    if (
      !mountedRef.current ||
      narrationOwnerRef.current !== owner ||
      nav.owner !== owner ||
      nav.readyWindow === targetWindow
    ) {
      return
    }
    if (nav.readyProbe !== null && nav.readyProbe.requestId !== requestId) return
    nav.readyRetryTimer = setTimeout(() => {
      nav.readyRetryTimer = null
      if (!mountedRef.current || narrationOwnerRef.current !== owner || nav.owner !== owner) return
      if (nav.readyWindow === targetWindow) return
      const activeWindow = iframeRef.current?.contentWindow ?? null
      if (!activeWindow || activeWindow !== targetWindow) {
        if (nav.readyProbe?.requestId === requestId) nav.readyProbe = null
        return
      }
      if (attempt < MAX_CITATION_READY_ATTEMPTS) {
        probeCitationFrameReadiness(owner, targetWindow, origin, attempt + 1)
      } else if (nav.readyProbe?.requestId === requestId) {
        nav.readyProbe = null
      }
    }, attempt % 5 === 0 ? 500 : CITATION_READY_RETRY_MS)
  }, [])

  useEffect(() => {
    if (!STUDIO_CITATION_NAV_ENABLED) return
    const nav = citationNavRef.current
    if (nav.owner !== narrationOwner) {
      resetCitationNavState(nav, narrationOwner)
    }
    if (
      narrationOwner === initialCitationOwnerRef.current &&
      !nav.userTouched &&
      layoutOrigin &&
      typeof window !== 'undefined'
    ) {
      nav.pendingTarget = parseCitationSlideHash(window.location.hash, slideCountRef.current)
    }
    if (!layoutOrigin || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return () => {
        resetCitationNavState(citationNavRef.current, narrationOwnerRef.current)
      }
    }

    const handleMessage = (event: MessageEvent) => {
      if (!mountedRef.current || narrationOwnerRef.current !== narrationOwner) return
      const currentNav = citationNavRef.current
      if (currentNav.owner !== narrationOwner) return
      const activeWindow = iframeRef.current?.contentWindow ?? null
      if (!activeWindow || event.source !== activeWindow) return
      if (event.origin !== layoutOrigin) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      const record = data as Record<string, unknown>
      if (typeof record.requestId !== 'string' || record.requestId.length === 0) return

      if (
        currentNav.readyProbe &&
        record.action === 'getCurrentSlideInfo' &&
        record.requestId === currentNav.readyProbe.requestId &&
        event.source === currentNav.readyProbe.targetWindow &&
        event.origin === currentNav.readyProbe.origin
      ) {
        currentNav.readyProbe = null
        if (isReadySlideInfoReply(record)) {
          clearCitationReadyTimer(currentNav)
          currentNav.readyWindow = activeWindow
          if (currentNav.pendingTarget !== null) {
            const target = currentNav.pendingTarget
            currentNav.pendingTarget = null
            currentNav.userTouched = true
            dispatchCitationGoToSlide(currentNav, activeWindow, layoutOrigin, target)
          }
        }
        return
      }

      if (
        currentNav.inFlightNav &&
        record.action === 'goToSlide' &&
        record.requestId === currentNav.inFlightNav.requestId &&
        event.source === currentNav.inFlightNav.targetWindow &&
        event.origin === currentNav.inFlightNav.origin
      ) {
        currentNav.inFlightNav = null
      }
    }

    const handleHashChange = () => {
      if (!mountedRef.current || narrationOwnerRef.current !== narrationOwner) return
      const currentNav = citationNavRef.current
      if (currentNav.owner !== narrationOwner) return
      currentNav.userTouched = true
      const index = parseCitationSlideHash(window.location.hash, slideCountRef.current)
      if (index === null) {
        currentNav.pendingTarget = null
        return
      }
      const activeWindow = iframeRef.current?.contentWindow ?? null
      if (activeWindow && currentNav.readyWindow === activeWindow) {
        currentNav.pendingTarget = null
        dispatchCitationGoToSlide(currentNav, activeWindow, layoutOrigin, index)
      } else {
        currentNav.pendingTarget = index
        if (activeWindow && !currentNav.readyProbe && currentNav.readyRetryTimer === null) {
          probeCitationFrameReadiness(narrationOwner, activeWindow, layoutOrigin, 1)
        }
      }
    }

    window.addEventListener('message', handleMessage)
    window.addEventListener('hashchange', handleHashChange)
    const activeWindow = iframeRef.current?.contentWindow ?? null
    if (
      nav.pendingTarget !== null &&
      activeWindow &&
      nav.readyWindow !== activeWindow &&
      !nav.readyProbe &&
      nav.readyRetryTimer === null
    ) {
      probeCitationFrameReadiness(narrationOwner, activeWindow, layoutOrigin, 1)
    }
    return () => {
      window.removeEventListener('message', handleMessage)
      window.removeEventListener('hashchange', handleHashChange)
      resetCitationNavState(citationNavRef.current, narrationOwnerRef.current)
    }
  }, [narrationOwner, layoutOrigin, dispatchCitationGoToSlide, probeCitationFrameReadiness])

  const handleIframeLoad = useCallback(() => {
    if (!STUDIO_CITATION_NAV_ENABLED) return
    if (!mountedRef.current || narrationOwnerRef.current !== narrationOwner || !layoutOrigin) return
    const nav = citationNavRef.current
    if (nav.owner !== narrationOwner) return
    const activeWindow = iframeRef.current?.contentWindow ?? null
    if (!activeWindow) return
    clearCitationReadyTimer(nav)
    nav.readyWindow = null
    nav.readyProbe = null
    nav.inFlightNav = null
    probeCitationFrameReadiness(narrationOwner, activeWindow, layoutOrigin, 1)
  }, [narrationOwner, layoutOrigin, probeCitationFrameReadiness])

  const handleCiteSlide = useCallback((slideNumber: number) => {
    if (narrationOwnerRef.current !== narrationOwner) return
    if (!STUDIO_CITATION_NAV_ENABLED) {
      // Reveal counts from 0; citations carry human 1-based slide numbers.
      setSlideNavigation({ owner: narrationOwner, hash: `#/${Math.max(0, slideNumber - 1)}` })
      return
    }
    if (!mountedRef.current || !layoutOrigin) return
    const index = parseInlineCitationSlideNumber(slideNumber, slideCountRef.current)
    if (index === null) return
    const nav = citationNavRef.current
    if (nav.owner !== narrationOwner) return
    nav.userTouched = true

    const nextHash = `#/${index}`
    if (
      typeof window !== 'undefined' &&
      window.location.hash !== nextHash &&
      typeof window.history?.pushState === 'function'
    ) {
      const nextUrl =
        typeof window.location.pathname === 'string'
          ? `${window.location.pathname}${typeof window.location.search === 'string' ? window.location.search : ''}${nextHash}`
          : nextHash
      try {
        window.history.pushState(null, '', nextUrl)
      } catch {
        /* ignore restricted history environments */
      }
    }

    const activeWindow = iframeRef.current?.contentWindow ?? null
    if (activeWindow && nav.readyWindow === activeWindow) {
      nav.pendingTarget = null
      dispatchCitationGoToSlide(nav, activeWindow, layoutOrigin, index)
    } else {
      nav.pendingTarget = index
      if (activeWindow && !nav.readyProbe && nav.readyRetryTimer === null) {
        probeCitationFrameReadiness(narrationOwner, activeWindow, layoutOrigin, 1)
      }
    }
  }, [narrationOwner, layoutOrigin, dispatchCitationGoToSlide, probeCitationFrameReadiness])

  // The read-only viewer for the iframe. Downloads no longer go straight to the
  // public Downloads service from here — they route through the server gate at
  // /api/publish/{slug}/download/{format}, which enforces the passcode + the
  // per-format flags before proxying + streaming the file back.
  const viewerUrl = layoutBaseUrl
    ? `${layoutBaseUrl}/p/${snapshotPresentationId}?viewOnly=true${slideHash}`
    : null
  const downloadHref = (format: 'pdf' | 'pptx') => `/api/publish/${slug}/download/${format}`

  const canDownload = allowPdf || allowPptx

  const startDownload = useCallback(async (format: PublishedDownloadFormat) => {
    if (downloadInFlightRef.current) return
    if (format === 'pdf' && !allowPdf) return
    if (format === 'pptx' && !allowPptx) return

    const owner = narrationOwner
    const isCurrent = () => mountedRef.current && narrationOwnerRef.current === owner
    const expectedMime = DOWNLOAD_MIME[format]

    downloadInFlightRef.current = true
    revokeActiveBlobUrl()

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    downloadAbortRef.current = controller
    setDownloadReceipt({ owner, state: { status: 'preparing', format } })

    try {
      const response = await fetch(`/api/publish/${slug}/download/${format}`, {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: expectedMime },
        ...(controller ? { signal: controller.signal } : {}),
      })
      if (!isCurrent()) return

      if (!response.ok || response.status !== 200) {
        const message = await readDownloadErrorMessage(response, format)
        if (!isCurrent()) return
        setDownloadReceipt({ owner, state: { status: 'error', format, message } })
        return
      }

      const mime = normalizeMimeType(response.headers?.get?.('content-type'))
      if (mime !== expectedMime) {
        setDownloadReceipt({
          owner,
          state: {
            status: 'error',
            format,
            message: `Download did not return a valid ${format.toUpperCase()} file. Please try again.`,
          },
        })
        return
      }

      const blob = await response.blob()
      if (!isCurrent()) return

      const blobMime = normalizeMimeType(blob?.type)
      if (!blob || typeof blob.size !== 'number' || blob.size <= 0 || (blobMime && blobMime !== expectedMime)) {
        setDownloadReceipt({
          owner,
          state: {
            status: 'error',
            format,
            message: `Download did not return a valid ${format.toUpperCase()} file. Please try again.`,
          },
        })
        return
      }

      const filename = parseDownloadFilename(
        response.headers?.get?.('content-disposition'),
        title,
        format
      )
      revokeActiveBlobUrl()
      const objectUrl = URL.createObjectURL(blob)
      if (!isCurrent()) {
        URL.revokeObjectURL(objectUrl)
        return
      }
      downloadBlobUrlRef.current = objectUrl
      setDownloadReceipt({
        owner,
        state: { status: 'ready', format, objectUrl, filename },
      })
    } catch {
      if (!isCurrent() || controller?.signal.aborted) return
      setDownloadReceipt({
        owner,
        state: {
          status: 'error',
          format,
          message: `Could not reach the download service for ${format.toUpperCase()}. Please try again.`,
        },
      })
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null
        downloadInFlightRef.current = false
      }
    }
  }, [allowPdf, allowPptx, narrationOwner, revokeActiveBlobUrl, slug, title])

  const handleDownloadLinkClick = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>, format: PublishedDownloadFormat) => {
      event.preventDefault()
      setDownloadMenuOpen(false)
      if (downloadInFlightRef.current) return
      void startDownload(format)
    },
    [startDownload]
  )

  const handleDismissDownload = useCallback(() => {
    revokeActiveBlobUrl()
    setDownloadReceipt(null)
  }, [revokeActiveBlobUrl])

  // Ask once whether this deck can narrate. A 404 is the ordinary answer for a
  // deck with narration off, so it is not treated as an error.
  useEffect(() => {
    if (STUDIO_SILENT_PUBLISH_ENABLED || !layoutBaseUrl) return
    let cancelled = false
    const isCurrent = () => !cancelled && narrationOwnerRef.current === narrationOwner
    ;(async () => {
      try {
        const response = await fetch(`/api/narration/manifest?slug=${encodeURIComponent(slug)}`)
        if (!response.ok || !isCurrent()) return
        const data = (await response.json()) as NarrationManifest
        if (!isCurrent()) return
        // Offered only when something is genuinely playable. A "Play" button
        // that produces silence is worse than no button.
        if (data.slides?.some((slide) => slide.full)) setManifestReceipt({ owner: narrationOwner, manifest: data })
      } catch {
        /* narration is optional — the deck stands without it */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [slug, layoutBaseUrl, snapshotPresentationId])

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', handleChange)
    return () => document.removeEventListener('fullscreenchange', handleChange)
  }, [])

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {})
    } else {
      stageRef.current?.requestFullscreen().catch(() => {})
    }
  }, [])

  return (
    <div className="h-dvh flex flex-col bg-gray-100 dark:bg-slate-900" data-studio-v4-shell={STUDIO_PUBLISHED} data-studio-published-viewer={STUDIO_PUBLISHED}>
      {/* Top bar — title + actions */}
      <header className="studio-published-header flex-shrink-0 h-12 px-4 flex items-center justify-between gap-3 border-b border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800">
        <h1 title={STUDIO_PUBLISHED ? title : undefined} className="studio-published-title min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
          {title}
        </h1>
        <div className="studio-published-actions flex flex-shrink-0 items-center gap-1">
          {qaAvailable && (
            <button
              onClick={() => setQaOpen((value) => !value)}
              className="relative flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              title={qaEnabled ? 'Ask a question about this deck' : 'Read answered questions'}
              aria-label={STUDIO_PUBLISHED || STUDIO_DIALOG_FOCUS_ENABLED ? qaEnabled ? 'Ask a question about this deck' : 'Read answered questions' : undefined}
              aria-expanded={qaOpen}
            >
              <MessageCircleQuestion className="h-4 w-4" />
              <span className="hidden sm:inline">Ask</span>
              {unreadCount > 0 && (
                <span
                  className="studio-published-unread absolute right-1 top-1 h-2 w-2 rounded-full bg-indigo-500"
                  aria-label={`${unreadCount} answered`}
                />
              )}
            </button>
          )}
          {canDownload && (
            <DropdownMenu
              open={downloadMenuOpen && !isPreparingDownload}
              onOpenChange={(open) => setDownloadMenuOpen(isPreparingDownload ? false : open)}
            >
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  disabled={isPreparingDownload}
                  className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  title={isPreparingDownload ? 'Preparing download…' : 'Download this presentation'}
                  aria-label={STUDIO_PUBLISHED || STUDIO_DIALOG_FOCUS_ENABLED ? (isPreparingDownload ? 'Preparing download…' : 'Download this presentation') : undefined}
                  aria-busy={isPreparingDownload || undefined}
                >
                  {isPreparingDownload ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  <span>{isPreparingDownload ? 'Preparing download…' : 'Download'}</span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48" data-studio-v4-shell={STUDIO_PUBLISHED} data-studio-published-menu={STUDIO_PUBLISHED}>
                {allowPdf && (
                  <DropdownMenuItem asChild disabled={isPreparingDownload} className="cursor-pointer">
                    {/* Intercepted same-origin fetch so slow downloads show progress
                        and errors stay inline without navigating off the slide */}
                    <a
                      href={downloadHref('pdf')}
                      aria-disabled={isPreparingDownload || undefined}
                      onClick={(event) => handleDownloadLinkClick(event, 'pdf')}
                    >
                      <FileText className="mr-2 h-4 w-4" />
                      <span>Download as PDF</span>
                    </a>
                  </DropdownMenuItem>
                )}
                {allowPptx && (
                  <DropdownMenuItem asChild disabled={isPreparingDownload} className="cursor-pointer">
                    <a
                      href={downloadHref('pptx')}
                      aria-disabled={isPreparingDownload || undefined}
                      onClick={(event) => handleDownloadLinkClick(event, 'pptx')}
                    >
                      <Presentation className="mr-2 h-4 w-4" />
                      <span>Download as PPTX</span>
                    </a>
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {/* ONE control. "Present" and "Play" were the same act described two
              ways — this is an interactive presentation, not a video, and
              offering both invited the reading that one of them is a passive
              watch. A deck with narration presents; a deck without one still
              goes fullscreen, which is what presenting meant before. */}
          {!STUDIO_SILENT_PUBLISH_ENABLED && viewerUrl && manifest && !presenting ? (
            <button
              onClick={() => {
                setPresentingOwner(narrationOwner)
                if (!document.fullscreenElement) {
                  stageRef.current?.requestFullscreen().catch(() => {})
                }
              }}
              className="studio-published-present flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-700"
              title="Present this deck"
              aria-label={STUDIO_PUBLISHED || STUDIO_DIALOG_FOCUS_ENABLED ? 'Present this deck' : undefined}
            >
              <PlayCircle className="h-4 w-4" />
              <span className="hidden sm:inline">Present</span>
            </button>
          ) : (
            <button
              onClick={handleToggleFullscreen}
              disabled={!viewerUrl}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              title={isFullscreen ? 'Exit fullscreen' : 'Present fullscreen'}
              aria-label={STUDIO_PUBLISHED || STUDIO_DIALOG_FOCUS_ENABLED ? isFullscreen ? 'Exit fullscreen' : 'Present fullscreen' : undefined}
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Present'}</span>
            </button>
          )}
        </div>
      </header>

      {downloadState.status === 'preparing' && (
        <div
          role="status"
          aria-live="polite"
          data-published-download-state="preparing"
          className="flex-shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
        >
          <div className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 flex-shrink-0 animate-spin text-indigo-600 dark:text-indigo-400" />
            <span>
              Preparing download… ({downloadState.format.toUpperCase()})
            </span>
          </div>
        </div>
      )}

      {downloadState.status === 'ready' && (
        <div
          role="status"
          aria-live="polite"
          data-published-download-state="ready"
          className="flex-shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">
              {downloadState.format.toUpperCase()} ready: {downloadState.filename}
            </span>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <a
              href={downloadState.objectUrl}
              download={downloadState.filename}
              data-published-download-save={downloadState.format}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save {downloadState.format.toUpperCase()}</span>
            </a>
            <button
              type="button"
              onClick={handleDismissDownload}
              className="rounded-md p-1 text-emerald-800 transition-colors hover:bg-emerald-100 dark:text-emerald-200 dark:hover:bg-emerald-900"
              aria-label="Dismiss download notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {downloadState.status === 'error' && (
        <div
          role="alert"
          data-published-download-state="error"
          className="flex-shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-100"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 flex-shrink-0 text-red-600 dark:text-red-400" />
            <span className="min-w-0 break-words">{downloadState.message}</span>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void startDownload(downloadState.format)}
              data-published-download-retry={downloadState.format}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry {downloadState.format.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onClick={handleDismissDownload}
              className="rounded-md p-1 text-red-800 transition-colors hover:bg-red-100 dark:text-red-200 dark:hover:bg-red-900"
              aria-label="Dismiss download error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Stage + Q&A. The panel NARROWS the stage rather than covering it, so a
          cited slide stays visible when the reader clicks its citation. */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <div
        ref={stageRef}
        className={`studio-published-stage flex-1 min-h-0 flex items-center justify-center bg-gray-100 dark:bg-slate-900 ${isFullscreen ? 'bg-black p-0' : 'p-4'}`}
      >
        <div
          className={`studio-published-slide overflow-hidden ${isFullscreen ? '' : 'rounded-sm shadow-2xl'}`}
          style={{
            aspectRatio: '16 / 9',
            // Fit-contain without layout math: cap width by both the column
            // and the height the chrome leaves over (~120px bar/footer/padding).
            width: isFullscreen
              ? 'min(100%, calc(100dvh * (16 / 9)))'
              : 'min(100%, calc((100dvh - 120px) * (16 / 9)))',
          }}
        >
          {viewerUrl ? <iframe
            ref={STUDIO_CITATION_NAV_ENABLED ? iframeRef : undefined}
            src={viewerUrl}
            onLoad={STUDIO_CITATION_NAV_ENABLED ? handleIframeLoad : undefined}
            className="h-full w-full border-0"
            title={title}
            allow="fullscreen"
          /> : <div role="alert" className="flex h-full flex-col items-center justify-center gap-2 bg-amber-50 p-8 text-center text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
            <p className="font-semibold">Slides are unavailable in this environment</p>
            {layoutConfigurationError && <p className="text-sm opacity-80">{layoutConfigurationError}</p>}
          </div>}
          {!STUDIO_SILENT_PUBLISH_ENABLED && viewerUrl && presenting && manifest && (
            <PublishedPresenter
              slug={slug}
              manifest={manifest}
              onSlide={handleCiteSlide}
              onExit={() => {
                setPresentingOwner(null)
                if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
              }}
            />
          )}
          {!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP3_FLOATING_TILE_ENABLED && (
            <FloatingPresenterTile
              deckKey={slug}
              qaOpen={qaOpen}
              caption={title}
            />
          )}
        </div>
      </div>

        {/* Hidden in fullscreen: presenting is the one moment the deck should
            own the whole screen. */}
        {qaAvailable && !isFullscreen && (!STUDIO_STOCK_ONLY_ENABLED && STUDIO_COMP4_HELPER_QA_ENABLED && shouldUseCompanionQaHelper(STUDIO_COMP4_HELPER_QA_ENABLED, qaEnabled, slug) ? (
          <CompanionQaHelper
            slug={slug}
            groundedQaEnabled={qaEnabled}
            open={qaOpen}
            onClose={() => setQaOpen(false)}
            onCiteSlide={handleCiteSlide}
            presenterPlaying={presenting}
            onPausePresenter={() => setPresentingOwner(null)}
          />
        ) : (
          <PublishedQaPanel
            slug={slug}
            ownerName={ownerName}
            initialFaq={initialFaq}
            qaEnabled={qaEnabled}
            open={qaOpen}
            onClose={() => setQaOpen(false)}
            onCiteSlide={handleCiteSlide}
          />
        ))}
      </div>

      {/* Footer — the viral loop */}
      <footer className="studio-published-footer flex-shrink-0 flex items-center justify-center gap-1 py-2 text-xs text-slate-500 dark:text-slate-400">
        <span>Made with</span>
        <Link
          href="/"
          className="group inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
        >
          Deckster
        </Link>
        <span aria-hidden>·</span>
        <Link
          href="/"
          className="inline-flex items-center gap-0.5 text-slate-600 underline-offset-2 hover:underline dark:text-slate-300"
        >
          create yours
          <ArrowRight className="h-3 w-3" />
        </Link>
      </footer>
    </div>
  )
}
