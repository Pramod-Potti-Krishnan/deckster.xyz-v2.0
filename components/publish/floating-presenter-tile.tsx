"use client"

// OWNER-G (CA2-231 / COMP-3 / AV-G8 & AV-G10):
// Floating Presenter Tile for published decks + per-deck opt-in switches.
// Built dark behind NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED (default OFF).
// Uses ONLY @/ imports + react + lucide-react so published-viewer proofs load cleanly.

import type { CompanionPlayerProps } from '@/components/builder/voice-call/companion-player'
import { computeTileBoundsForSlide } from '@/lib/avatar-tile-playback'
import type { DeckMediaTrack } from '@/lib/avatar-deck-playback'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2, Pause, Play, X } from 'lucide-react'
import {
  STUDIO_COMP3_FLOATING_TILE_ENABLED,
  TILE_CHIP_MAX_SIZE,
  TILE_CORNER_MARGIN_PX,
  clampTileChipSize,
  computeDefaultTileSizeForSlide,
  computeTileSettingGeometry,
  cornerRectForSlide,
  pickEmptiestCorner,
  readComp3Room,
  readDeckCompanionOptIn,
  resizeTileAspectLocked,
  resolveActiveTileCorner,
  shouldShowFloatingPresenterTile,
  snapTileToNearestCorner,
  writeDeckCompanionOptIn,
  type Comp3Room,
  type DeckCompanionOptIn,
  type TileCorner,
  type TileRect,
  type TileSize,
} from '@/lib/studio-comp3-floating-tile'
import '@/components/publish/floating-presenter-tile.css'

type CompanionPlayerComponent = React.ComponentType<CompanionPlayerProps>

interface DeckTilePlayback extends DeckMediaTrack {
  ready?: boolean
  presenter: Pick<CompanionPlayerProps, 'scenePack' | 'packContext' | 'stockHumanCall' | 'mayaCallUpgrade'>
  onHide: () => void
}

export interface FloatingPresenterTileProps {
  playback?: DeckTilePlayback
  /** Deck slug or session identifier used for per-deck AV-G8 opt-in lookup */
  deckKey: string
  /** Optional companion display name (defaults to "Felix") */
  companionName?: string
  /** Optional companion identifier (defaults to "felix") */
  companionId?: string
  /** Optional live caption line shown over the lower edge of the tile */
  caption?: string
  /** Whether the published deck Q&A / helper panel is currently open */
  qaOpen?: boolean
  /** Optional slide bounding rect override (used in deterministic tests) */
  slideRectOverride?: TileRect
  /** Optional painted slide content rects for collision-free placement */
  contentRects?: readonly TileRect[]
  /** Optional excluded overlay rects (e.g. open helper chat panel) */
  excludedRects?: readonly TileRect[]
  /** Optional per-deck opt-in override (otherwise reads AV-G8 deck opt-in store) */
  optInOverride?: DeckCompanionOptIn
  /** Optional dark theme override */
  darkThemeOverride?: boolean
  /** Optional flag override for isolated tests */
  flagEnabledOverride?: boolean
}

const DEFAULT_SLIDE_RECT: TileRect = { x: 0, y: 0, width: 1280, height: 720 }

function detectDocumentDarkTheme(): boolean {
  if (typeof document === 'undefined') return false
  try {
    return document.documentElement?.classList?.contains('dark') === true
  } catch {
    return false
  }
}

export function FloatingPresenterTile({
  deckKey,
  playback,
  companionName = 'Felix',
  companionId = 'felix',
  caption,
  qaOpen = false,
  slideRectOverride,
  contentRects = [],
  excludedRects,
  optInOverride,
  darkThemeOverride,
  flagEnabledOverride,
}: FloatingPresenterTileProps) {
  const flagEnabled =
    typeof flagEnabledOverride === 'boolean'
      ? flagEnabledOverride
      : STUDIO_COMP3_FLOATING_TILE_ENABLED

  const [optIn, setOptIn] = useState<DeckCompanionOptIn>(() =>
    optInOverride ?? readDeckCompanionOptIn(undefined, deckKey),
  )

  useEffect(() => {
    if (optInOverride) {
      setOptIn(optInOverride)
      return
    }
    setOptIn(readDeckCompanionOptIn(undefined, deckKey))
  }, [deckKey, optInOverride])

  const shouldRender = shouldShowFloatingPresenterTile(flagEnabled, optIn)

  const rootRef = useRef<HTMLDivElement | null>(null)
  const [measuredSlideRect, setMeasuredSlideRect] = useState<TileRect>(
    slideRectOverride ?? DEFAULT_SLIDE_RECT,
  )
  const slideRect = slideRectOverride ?? measuredSlideRect

  const [room, setRoom] = useState<Comp3Room>(() => readComp3Room())
  const [darkTheme, setDarkTheme] = useState<boolean>(() =>
    typeof darkThemeOverride === 'boolean' ? darkThemeOverride : detectDocumentDarkTheme(),
  )
  const [localPlaying, setPlaying] = useState<boolean>(false)
  const playing = playback ? playback.playing : localPlaying
  const [hidden, setHidden] = useState<boolean>(false)
  const [tileSize, setTileSize] = useState<TileSize>(() =>
    playback ? computeTileBoundsForSlide(slideRect.width).defaultSize : computeDefaultTileSizeForSlide(slideRect.width),
  )
  const mediaTile = Boolean(playback)
  useEffect(() => {
    if (mediaTile) setTileSize(computeTileBoundsForSlide(slideRect.width).defaultSize)
  }, [slideRect.width, mediaTile])
  const [userCorner, setUserCorner] = useState<TileCorner | null>(null)
  const [userMinimized, setUserMinimized] = useState<boolean | null>(null)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null)
  const [PlayerComp, setPlayerComp] = useState<CompanionPlayerComponent | null>(null)

  const dragOriginRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    baseX: number
    baseY: number
  } | null>(null)

  const resizeOriginRef = useRef<{
    pointerId: number
    startX: number
    startSize: TileSize
  } | null>(null)

  useEffect(() => {
    if (!shouldRender) return
    setRoom(readComp3Room())
    if (typeof darkThemeOverride === 'boolean') {
      setDarkTheme(darkThemeOverride)
    } else {
      setDarkTheme(detectDocumentDarkTheme())
    }
  }, [shouldRender, darkThemeOverride])

  // Observe parent .studio-published-slide size without modifying PublishedViewer DOM
  useEffect(() => {
    if (!shouldRender || slideRectOverride) return
    const parent = rootRef.current?.parentElement
    if (!parent) return
    const update = () => {
      const rect = parent.getBoundingClientRect?.()
      if (!rect || rect.width <= 0 || rect.height <= 0) return
      setMeasuredSlideRect({
        x: 0,
        y: 0,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [shouldRender, slideRectOverride])

  // Build excluded rects: if Q&A / helper panel is open beside the slide, keep
  // the right-edge corners clear when caller didn't pass explicit excluded rects.
  const effectiveExcludedRects = useMemo<readonly TileRect[]>(() => {
    if (excludedRects && excludedRects.length > 0) return excludedRects
    if (!qaOpen) return []
    const guardWidth = Math.min(360, Math.round(slideRect.width * 0.32))
    return [
      {
        x: Math.max(0, slideRect.width - guardWidth),
        y: 0,
        width: guardWidth,
        height: slideRect.height,
      },
    ]
  }, [excludedRects, qaOpen, slideRect.width, slideRect.height])

  const placement = useMemo(
    () => pickEmptiestCorner(slideRect, contentRects, tileSize, TILE_CORNER_MARGIN_PX, effectiveExcludedRects),
    [slideRect, contentRects, tileSize, effectiveExcludedRects],
  )
  const activeCorner = resolveActiveTileCorner({
    userCorner,
    placementCorner: placement.corner,
    slideRect,
    tileSize,
    marginPx: TILE_CORNER_MARGIN_PX,
    excludedRects: effectiveExcludedRects,
  })
  const minimized = playback ? userMinimized === true || placement.startMinimized
    : userMinimized !== null ? userMinimized : placement.startMinimized
  const chipSize = mediaTile
    ? { width: Math.max(1, Math.min(TILE_CHIP_MAX_SIZE.width, slideRect.width - 48)), height: 56 }
    : clampTileChipSize(TILE_CHIP_MAX_SIZE)
  const size = minimized ? chipSize : tileSize
  // A dragged corner may be free on one slide and occupied on the next.
  // A chip can also fit where the full tile did not, so check its real footprint.
  const clear = (box: TileRect) => ![...contentRects, ...effectiveExcludedRects].some(obstacle =>
    box.x < obstacle.x + obstacle.width && box.x + box.width > obstacle.x &&
    box.y < obstacle.y + obstacle.height && box.y + box.height > obstacle.y)
  const usableCorner = mediaTile ? [activeCorner, placement.corner, 'bottom-right', 'bottom-left', 'top-left', 'top-right']
    .find(key => clear(cornerRectForSlide(slideRect, key as TileCorner, size, TILE_CORNER_MARGIN_PX))) as TileCorner | undefined
    : activeCorner
  const safeCorner = usableCorner ?? placement.corner
  const activeRect = cornerRectForSlide(slideRect, safeCorner, size, TILE_CORNER_MARGIN_PX)

  const settingGeometry = useMemo(
    () => computeTileSettingGeometry(tileSize),
    [tileSize],
  )

  // Lazily load OWNER-F's CompanionPlayer only when flag is ON, deck opted in, and tile is expanded
  useEffect(() => {
    if (!shouldRender || hidden || minimized || PlayerComp) return
    let cancelled = false
    import('@/components/builder/voice-call/companion-player')
      .then((mod) => {
        if (cancelled) return
        const candidate = (mod as unknown as { CompanionPlayer?: CompanionPlayerComponent })
          .CompanionPlayer
        if (candidate) setPlayerComp(() => candidate)
      })
      .catch(() => {
        // Fallback portrait stays rendered cleanly.
      })
    return () => {
      cancelled = true
    }
  }, [shouldRender, hidden, minimized, PlayerComp])

  const getPresenterLevel = useCallback(() => {
    const signal = playback?.getTimingSignal()
    if (playback) return signal?.active ? signal.getAmplitudeAt(signal.getAudioTimeMs()) : 0
    return playing ? .35 : 0
  }, [playing, playback])

  const handleDragPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement | null)?.closest?.('button')) return
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      dragOriginRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        baseX: activeRect.x,
        baseY: activeRect.y,
      }
      setDragOffset({ x: activeRect.x, y: activeRect.y })
    },
    [activeRect.x, activeRect.y],
  )

  const handleDragPointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    const nextX = origin.baseX + (event.clientX - origin.startX)
    const nextY = origin.baseY + (event.clientY - origin.startY)
    setDragOffset({ x: nextX, y: nextY })
  }, [])

  const handleDragPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const origin = dragOriginRef.current
      if (!origin || origin.pointerId !== event.pointerId) return
      dragOriginRef.current = null
      const finalX = origin.baseX + (event.clientX - origin.startX)
      const finalY = origin.baseY + (event.clientY - origin.startY)
      const currentSize = minimized ? chipSize : tileSize
      const snapped = snapTileToNearestCorner(
        slideRect,
        { x: finalX + currentSize.width / 2, y: finalY + currentSize.height / 2 },
        currentSize,
        TILE_CORNER_MARGIN_PX,
        effectiveExcludedRects,
      )
      setUserCorner(snapped.corner)
      setDragOffset(null)
    },
    [minimized, chipSize, tileSize, slideRect, effectiveExcludedRects],
  )

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      resizeOriginRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startSize: tileSize,
      }
    },
    [tileSize],
  )

  const handleResizePointerMove = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      const origin = resizeOriginRef.current
      if (!origin || origin.pointerId !== event.pointerId) return
      const deltaX = (event.clientX - origin.startX) * (mediaTile && safeCorner?.endsWith('right') ? -1 : 1)
      const requested = resizeTileAspectLocked(origin.startSize, deltaX, slideRect.width)
      const { minSize, maxSize } = computeTileBoundsForSlide(slideRect.width)
      const width = Math.max(minSize.width, Math.min(maxSize.width, origin.startSize.width + deltaX))
      setTileSize(mediaTile ? { width, height: Math.round(width*9/16) } : requested)
    },
    [slideRect.width, mediaTile, safeCorner],
  )

  const handleResizePointerUp = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    const origin = resizeOriginRef.current
    if (!origin || origin.pointerId !== event.pointerId) return
    resizeOriginRef.current = null
  }, [])

  if (!shouldRender || hidden) return null
  if (playback && !usableCorner) {
    return <button type="button" className="comp3-tile-chip" disabled={playback.ready === false} onClick={playback.toggle}>
      {companionName} · AI presenter · {playing ? 'Pause' : 'Play'}
    </button>
  }

  const displayX = dragOffset ? dragOffset.x : activeRect.x
  const displayY = dragOffset ? dragOffset.y : activeRect.y
  const displayWidth = minimized ? chipSize.width : tileSize.width
  const displayHeight = minimized ? chipSize.height : tileSize.height
  const initialLetter = companionName.trim().charAt(0).toUpperCase() || 'F'

  return (
    <div
      ref={rootRef}
      data-studio-comp3-tile="root"
      data-comp3-corner={safeCorner}
      data-comp3-minimized={minimized ? 'true' : 'false'}
      data-comp3-room={room}
      data-comp3-media={playback ? 'recording' : undefined}
      data-comp3-theme={darkTheme ? 'dark' : 'light'}
      data-comp3-playing={playing ? 'true' : 'false'}
      style={{
        left: `${Math.round(displayX)}px`,
        top: `${Math.round(displayY)}px`,
        width: `${Math.round(displayWidth)}px`,
        height: `${Math.round(displayHeight)}px`,
      }}
      role="region"
      aria-label={`${companionName}, AI presenter`}
    >
      {minimized ? (
        <div
          className="comp3-tile-chip"
          onPointerDown={handleDragPointerDown}
          onPointerMove={handleDragPointerMove}
          onPointerUp={handleDragPointerUp}
          onPointerCancel={handleDragPointerUp}
        >
          <div className="comp3-chip-meta">
            <span className="comp3-chip-name">{companionName}</span>
            <span className="comp3-chip-role">AI presenter</span>
          </div>
          <button
            type="button"
            className="comp3-chip-expand"
            onClick={() => setUserMinimized(false)}
            disabled={mediaTile && placement.startMinimized}
            aria-label="Expand presenter"
          >
            <Maximize2 size={12} aria-hidden />
            <span>Expand</span>
          </button>
        </div>
      ) : (
        <div className="comp3-tile-card">
          <div
            className="comp3-tile-stage"
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragPointerUp}
            onPointerCancel={handleDragPointerUp}
          >
            <div className="comp3-tile-topbar">
              <span className="comp3-tile-badge" title={`${companionName} — AI presenter`}>
                {companionName} · AI presenter
              </span>
              <div className="comp3-tile-actions">
                <button
                  type="button"
                  className="comp3-tile-btn"
                  onClick={() => playback ? playback.toggle() : setPlaying((prev) => !prev)}
                  disabled={playback?.ready === false}
                  aria-label={playing ? 'Pause narration' : 'Play narration'}
                  title={playing ? 'Pause narration' : 'Play narration'}
                >
                  {playing ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}
                </button>
                <button
                  type="button"
                  className="comp3-tile-btn"
                  onClick={() => setUserMinimized(true)}
                  aria-label="Minimize presenter"
                  title="Minimize presenter"
                >
                  <Minimize2 size={12} aria-hidden />
                </button>
                <button
                  type="button"
                  className="comp3-tile-btn"
                  onClick={() => { playback?.onHide(); setHidden(true) }}
                  aria-label="Hide presenter"
                  title="Hide presenter"
                >
                  <X size={12} aria-hidden />
                </button>
              </div>
            </div>

            <div
              className="comp3-tile-player-slot"
              data-comp3-desk-top={settingGeometry.deskTopY}
            >
              {PlayerComp ? (
                <PlayerComp
                  {...(playback?.presenter ?? {})}
                  getTimingSignal={playback?.getTimingSignal}
                  getHumanCallBehavior={playback?.getHumanCallBehavior}
                  pack={companionId}
                  scene={playing ? 'speaking' : 'idle'}
                  dance={false}
                  framing={playback ? 'full' : 'chest'}
                  size={tileSize.height}
                  maxWidth={tileSize.width}
                  reducedMotion={false}
                  getLevel={getPresenterLevel}
                  panelWidth={tileSize.width}
                  panelHeight={tileSize.height}
                  backgroundRoom={room}
                  darkTheme={darkTheme}
                />
              ) : (
                playback ? <span role="status">Loading presenter…</span> :
                <div className="comp3-tile-fallback-portrait" aria-hidden="true">
                  <span className="comp3-tile-avatar-disc">{initialLetter}</span>
                </div>
              )}
            </div>

            {caption && (
              <div className="comp3-tile-caption" role="status" aria-live="polite">
                {caption}
              </div>
            )}

            <button
              type="button"
              className="comp3-resize-handle"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              aria-label="Resize presenter tile"
              title="Drag to resize"
            >
              <Maximize2 size={10} aria-hidden />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export interface PublishCompanionOptInSwitchesProps {
  /** Deck slug or session identifier */
  deckKey: string
  /** Optional disabled state while publish dialog is busy */
  disabled?: boolean
  /** Optional callback whenever either opt-in switch changes */
  onChange?: (next: DeckCompanionOptIn) => void
  /** Optional flag override for isolated tests */
  flagEnabledOverride?: boolean
}

/**
 * AV-G8 per-deck companion opt-in switches rendered inside PublishDialog
 * ONLY when NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED is ON.
 * Both switches default to OFF for every deck and are immediately reversible.
 */
export function PublishCompanionOptInSwitches({
  deckKey,
  disabled = false,
  onChange,
  flagEnabledOverride,
}: PublishCompanionOptInSwitchesProps) {
  const flagEnabled =
    typeof flagEnabledOverride === 'boolean'
      ? flagEnabledOverride
      : STUDIO_COMP3_FLOATING_TILE_ENABLED

  const [optIn, setOptIn] = useState<DeckCompanionOptIn>(() =>
    readDeckCompanionOptIn(undefined, deckKey),
  )

  useEffect(() => {
    setOptIn(readDeckCompanionOptIn(undefined, deckKey))
  }, [deckKey])

  if (!flagEnabled) return null

  const toggle = (field: keyof DeckCompanionOptIn) => {
    if (disabled) return
    const next = writeDeckCompanionOptIn(undefined, deckKey, {
      [field]: !optIn[field],
    })
    setOptIn(next)
    onChange?.(next)
  }

  return (
    <section
      data-studio-comp3-opt-in="section"
      aria-label="Companion options for this deck"
    >
      <h3 className="comp3-opt-in-heading">Companion for this deck</h3>

      <div className="comp3-opt-in-row">
        <div className="comp3-opt-in-copy">
          <span className="comp3-opt-in-label">Present with my companion</span>
          <span className="comp3-opt-in-help">
            Show your AI presenter in a corner of the slides when viewers open this deck. Off by default.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={optIn.presenterEnabled}
          aria-label="Present with my companion"
          disabled={disabled}
          className="comp3-opt-in-switch"
          data-comp3-opt-in="presenter"
          onClick={() => toggle('presenterEnabled')}
        >
          <span className="comp3-opt-in-thumb" />
        </button>
      </div>

      <div className="comp3-opt-in-row">
        <div className="comp3-opt-in-copy">
          <span className="comp3-opt-in-label">Answer questions as my companion</span>
          <span className="comp3-opt-in-help">
            Let your companion reply to viewer questions grounded in this deck. Off by default.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={optIn.helperEnabled}
          aria-label="Answer questions as my companion"
          disabled={disabled}
          className="comp3-opt-in-switch"
          data-comp3-opt-in="helper"
          onClick={() => toggle('helperEnabled')}
        >
          <span className="comp3-opt-in-thumb" />
        </button>
      </div>
    </section>
  )
}
