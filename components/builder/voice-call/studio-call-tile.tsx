'use client'

import {
  createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
  type ReactNode, type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { Maximize2 } from 'lucide-react'
import {
  STUDIO_COMP3_CALL_TILE_ENABLED, chooseStudioCallCorner, containsStudioCallRect,
  overlapsStudioCallRect, projectStudioCallSlide, settleStudioCallPaintedBoxes, studioCallChipRect,
  type StudioCallSlideIdentity,
} from '@/lib/studio-call-painted-boxes'
import type { TileRect } from '@/lib/studio-comp3-floating-tile'
import './studio-call-tile.css'

export interface StudioCallFrame {
  iframe: HTMLIFrameElement
  isCurrent: () => boolean
  readIdentity: () => Promise<StudioCallSlideIdentity | null>
  readBoxes: () => Promise<unknown>
}

function createCanvas(chatRoot: RefObject<HTMLDivElement | null>) {
  let mounted: StudioCallFrame | null = null
  let frame: StudioCallFrame | null = null
  const listeners = new Set<() => void>()

  function publish(next: StudioCallFrame | null) {
    if (frame === next) return
    frame = next
    listeners.forEach(listener => listener())
  }

  return {
    chatRoot,
    getFrame: () => frame,
    getMountedIframe: () => mounted?.iframe ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    register(next: StudioCallFrame) {
      mounted = next
      publish(next)
      return () => {
        if (mounted === next) {
          mounted = null
          publish(null)
        }
      }
    },
    retire(iframe: HTMLIFrameElement | null) {
      if (frame?.iframe === iframe) publish(null)
    },
  }
}

type StudioCallCanvas = ReturnType<typeof createCanvas>
const StudioCallCanvasContext = createContext<StudioCallCanvas | null>(null)
const noFrame = () => null

export function StudioCallTileProvider({ studioShell, chatRoot, children }: {
  studioShell: boolean
  chatRoot: RefObject<HTMLDivElement | null>
  children: ReactNode
}) {
  const [canvas] = useState(() => studioShell && STUDIO_COMP3_CALL_TILE_ENABLED ? createCanvas(chatRoot) : null)
  return canvas ? <StudioCallCanvasContext.Provider value={canvas}>{children}</StudioCallCanvasContext.Provider> : children
}

export function useStudioCallCanvas(): StudioCallCanvas | null {
  return useContext(StudioCallCanvasContext)
}

function elementRect(element: Element | null | undefined): TileRect | null {
  if (!element?.isConnected) return null
  const { x, y, width, height } = element.getBoundingClientRect()
  return width > 0 && height > 0 ? { x, y, width, height } : null
}

function sameBounds(a: TileRect | null, b: TileRect | null): boolean {
  return a === b || !!(a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}

function frameAcceptsTile(frame: HTMLIFrameElement, rect: TileRect): boolean {
  const viewport = { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight }
  if (!containsStudioCallRect(viewport, rect)) return false

  // Test the center, corners and edge midpoints against Studio's live layers.
  return [0.5, rect.width / 2, rect.width - 0.5].every(x =>
    [0.5, rect.height / 2, rect.height - 0.5].every(y =>
      document.elementFromPoint(rect.x + x, rect.y + y) === frame))
}

function useIdleFrame(frame: StudioCallFrame | null) {
  const [idle, setIdle] = useState<StudioCallFrame | null>(null)
  useLayoutEffect(() => {
    if (!frame) {
      setIdle(null)
      return
    }
    const iframe = frame.iframe
    let inside = iframe.matches(':hover')
    const update = () => {
      setIdle(!inside && document.activeElement !== iframe && document.hasFocus()
        && document.visibilityState === 'visible' ? frame : null)
    }
    const enter = () => { inside = true; setIdle(null) }
    const leave = () => { inside = false; update() }
    const blur = () => setIdle(null)
    iframe.addEventListener('pointerenter', enter)
    iframe.addEventListener('pointerleave', leave)
    window.addEventListener('blur', blur)
    window.addEventListener('focus', update)
    document.addEventListener('focusin', update)
    document.addEventListener('visibilitychange', update)
    update()
    return () => {
      iframe.removeEventListener('pointerenter', enter)
      iframe.removeEventListener('pointerleave', leave)
      window.removeEventListener('blur', blur)
      window.removeEventListener('focus', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [frame])
  return idle === frame ? idle : null
}

function useCallPaintedBoxes(frame: StudioCallFrame | null, canvas: StudioCallCanvas) {
  const [result, setResult] = useState<{ frame: StudioCallFrame; boxes: TileRect[] } | null>(null)
  useEffect(() => {
    setResult(null)
    if (!frame) return
    let abort = false
    let cancelDelay = () => {}
    const isCurrent = () => !abort && canvas.getFrame() === frame && frame.isCurrent()
    const wait = (ms: number) => new Promise<void>(resolve => {
      const timer = setTimeout(resolve, ms)
      cancelDelay = () => { clearTimeout(timer); resolve() }
    })
    async function read(currentFrame: StudioCallFrame) {
      const before = await currentFrame.readIdentity()
      if (!before || !isCurrent()) return
      const boxes = await settleStudioCallPaintedBoxes(before, currentFrame.readBoxes, wait, isCurrent)
      if (!boxes || !isCurrent()) return
      const after = await currentFrame.readIdentity()
      if (after?.id === before.id && after.index === before.index && isCurrent()) {
        setResult({ frame: currentFrame, boxes })
      }
    }
    void read(frame).catch(() => { /* An unsupported or retired frame keeps the compact fallback. */ })
    return () => {
      abort = true
      cancelDelay()
    }
  }, [frame, canvas])
  return frame && result?.frame === frame ? result.boxes : null
}

type Placement =
  | { kind: 'tile'; rect: TileRect }
  | { kind: 'chip'; rect: TileRect; canExpand: boolean }
  | { kind: 'dock' | 'hidden' }

const DOCK: Placement = { kind: 'dock' }

function samePlacement(a: Placement, b: Placement): boolean {
  if (!('rect' in a) || !('rect' in b)) return a.kind === b.kind
  return a.kind === b.kind && (a.kind !== 'chip' || (b.kind === 'chip' && a.canExpand === b.canExpand))
    && sameBounds(a.rect, b.rect)
}

interface StudioCallTileProps {
  name: string
  art: string | null
  preferDock: boolean
  children: (size: Pick<TileRect, 'width' | 'height'> | null) => ReactNode
}

export function StudioCallTile(props: StudioCallTileProps) {
  const canvas = useStudioCallCanvas()
  return canvas ? <StudioCallTilePortal {...props} canvas={canvas} /> : props.children(null)
}

function StudioCallTilePortal({ canvas, name, art, preferDock, children }: StudioCallTileProps & { canvas: StudioCallCanvas }) {
  const frame = useSyncExternalStore(canvas.subscribe, canvas.getFrame, noFrame)
  const idleFrame = useIdleFrame(frame)
  const boxes = useCallPaintedBoxes(preferDock ? null : idleFrame, canvas)
  const [dock, setDock] = useState<HTMLDivElement | null>(null)
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [placement, setPlacement] = useState<Placement>(DOCK)
  const [expandedAt, setExpandedAt] = useState<StudioCallFrame | null | undefined>(undefined)
  const layoutTransitionsRef = useRef(new Map<Element, Set<string>>())

  useLayoutEffect(() => {
    const target = document.createElement('div')
    target.setAttribute('data-studio-call-tile-host', '')
    setHost(target)
    return () => target.remove()
  }, [])

  useLayoutEffect(() => {
    const figure = dock?.parentElement
    if (!figure) return
    // Retiring permission to use a frame does not remove the visible canvas.
    const iframe = canvas.getMountedIframe()
    const chat = canvas.chatRoot.current
    const layoutElements = new Set<Element>()
    for (const start of [iframe, chat, figure]) {
      for (let node: Element | null = start; node && node !== document.body; node = node.parentElement) {
        layoutElements.add(node)
      }
    }
    const layoutTransitions = layoutTransitionsRef.current
    for (const element of layoutTransitions.keys()) {
      if (!layoutElements.has(element)) layoutTransitions.delete(element)
    }
    let previousBounds: (TileRect | null)[] = []
    function measure(force: boolean) {
      const figureRect = elementRect(figure)
      const frameRect = elementRect(iframe)
      const chatRect = elementRect(chat)
      const bounds = [figureRect, frameRect, chatRect]
      if (!force && bounds.every((rect, index) => sameBounds(rect, previousBounds[index] ?? null))) return
      previousBounds = bounds
      const slide = iframe && frameRect ? projectStudioCallSlide(frameRect, iframe.clientWidth, iframe.clientHeight) : null
      const occupiedCanvas = slide ?? frameRect
      const tile = !preferDock && layoutTransitions.size === 0 && boxes && slide && frame?.isCurrent() && iframe
        ? chooseStudioCallCorner(slide, boxes, chatRect ? [chatRect] : [], rect => frameAcceptsTile(iframe, rect))
        : null
      const safeDock = !!figureRect && (!occupiedCanvas || !overlapsStudioCallRect(occupiedCanvas, figureRect))
      const chip = (!preferDock || !safeDock) && figureRect ? studioCallChipRect(figureRect, occupiedCanvas) : null
      let next: Placement = safeDock || !figureRect ? DOCK : { kind: 'hidden' }
      if (tile) next = { kind: 'tile', rect: tile }
      else if (chip && (!safeDock || expandedAt !== frame)) next = { kind: 'chip', rect: chip, canExpand: safeDock }
      setPlacement(current => samePlacement(current, next) ? current : next)
    }

    const read = () => measure(true)
    function transition(event: TransitionEvent) {
      if (!(event.target instanceof Element) || !layoutElements.has(event.target)
        || !/^(transform|translate|scale|width|height|inset|top|left|right|bottom|margin|padding|flex|grid)/.test(event.propertyName)) return
      const existing = layoutTransitions.get(event.target) ?? new Set<string>()
      if (event.type === 'transitionrun') existing.add(event.propertyName)
      else existing.delete(event.propertyName)
      if (existing.size) layoutTransitions.set(event.target, existing)
      else layoutTransitions.delete(event.target)
      read()
    }

    read()
    // Siblings can move the canvas without changing its own size or styles.
    // Measure local positions while the call actor is mounted, with no Layout reads.
    let animationFrame = requestAnimationFrame(function trackPosition() {
      measure(false)
      animationFrame = requestAnimationFrame(trackPosition)
    })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read)
    const mutation = typeof MutationObserver === 'undefined' ? null : new MutationObserver(read)
    if (iframe) resize?.observe(iframe)
    if (chat) resize?.observe(chat)
    resize?.observe(figure)
    for (const element of layoutElements) {
      mutation?.observe(element, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] })
    }
    window.addEventListener('resize', read)
    window.addEventListener('scroll', read, true)
    document.addEventListener('transitionrun', transition)
    document.addEventListener('transitionend', transition)
    document.addEventListener('transitioncancel', transition)
    return () => {
      cancelAnimationFrame(animationFrame)
      resize?.disconnect()
      mutation?.disconnect()
      window.removeEventListener('resize', read)
      window.removeEventListener('scroll', read, true)
      document.removeEventListener('transitionrun', transition)
      document.removeEventListener('transitionend', transition)
      document.removeEventListener('transitioncancel', transition)
    }
  }, [boxes, canvas, dock, expandedAt, frame, preferDock])

  useLayoutEffect(() => {
    if (!host || !dock) return
    const destination = 'rect' in placement ? document.body : dock
    if (host.parentElement !== destination) destination.appendChild(host)
    host.dataset.placement = placement.kind
    if (!('rect' in placement)) {
      host.removeAttribute('style')
      return
    }
    const { x, y, width, height } = placement.rect
    Object.assign(host.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` })
    if (art) host.style.setProperty('--studio-call-tile-art', `url("${art}")`)
    else host.style.removeProperty('--studio-call-tile-art')
  }, [art, dock, host, placement])

  return <>
    <div ref={setDock} data-studio-call-tile-slot="" />
    {host && createPortal(<>
      {children(placement.kind === 'tile' ? placement.rect : null)}
      {placement.kind === 'chip' && (
        <button type="button" className="studio-call-tile-chip" disabled={!placement.canExpand}
          aria-label={`Show ${name} in the video call`} onClick={() => setExpandedAt(frame)}>
          <span><strong>{name}</strong><small>AI presenter</small></span>
          <Maximize2 size={16} aria-hidden="true" />
        </button>
      )}
    </>, host)}
  </>
}
