"use client"

import React, { useEffect, useRef, useState } from 'react'
import { createStockScene, loadScenePack } from './avatar-scene-stock'
import { faceCamera, type CheckedScene, type ScenePack } from '@/lib/avatar-scene'
import { paintClock } from '@/lib/avatar-paint-clock'
import type { UtteranceTimingSignal as MediaSignal } from '@/lib/studio-voice-timing'
import type { SpeechShape } from '@/lib/avatar-speech-shapes'
import { compatCatalog, type CompanionPackContext } from '@/lib/studio-voice-call-ui'
import type { BirdMotionManifest } from '@/lib/studio/voice/bird-motion'
import {
  BLINK_EVERY_MS, clipsForScene, framingPlan, framedBox, framingRect, initialsFor, loadCompanionPack, mouthShapeIndex, nextDelayMs, planPoseAt, portraitUrl, scenePlan, stepFrameIndex, stillFrameIndex, clipDurationSec,
  type DrawPlan, type ClipLike, type CompanionFraming, type CompanionScene, type FramingRect,
} from '@/lib/studio-voice-call-ui'
import { checkedPilotEntry, pilotAssetRoot, type PilotPackContext } from '@/lib/avatar-pilot'
import type { HumanBehaviorPlaybackSample } from '@/lib/avatar-human-behavior'
import type { MayaCallArt } from './maya-call-art'
import type { HumanStockCallArt, loadHumanStockCallCatalog } from './human-stock-call-art'
import { humanCallPortrait, isHumanCallId, type HumanCallId } from '@/lib/studio-human-call'
import type { MouthMaskMap } from '@/lib/avatar-pilot-pack'
import { createLayeredPainter, parsedLayeredFace } from './layered-face'
import { AVATAR_LIP_SYNC_ENABLED, NATURAL_LIP_REST, naturalTalkFrameIndex, stepNaturalLipSync, type NaturalLipMemory, type UtteranceTimingSignal } from '@/lib/avatar-lip-sync' // AVATAR-FN14
import { AVATAR_SMOOTH_GESTURES_ENABLED, INITIAL_POSE_BLEND_STATE, canStartGesture, nextGestureCooldownMs, stepPoseBlend, type PoseBlendState } from '@/lib/avatar-gesture-motion' // AVATAR-FN14
import { AVATAR_CLAY_SETTING_ENABLED, computeClaySettingLayout, paintClaySettingBackdrop, paintClaySettingDesk, resolveClaySettingTheme } from '@/lib/avatar-clay-setting' // AVATAR-FN14
import { collectPackFrameIds, computeSeatedBustPlan, paintCallPanelBackdrop, paintCallPanelDesk, selectDrawableFrameId } from '@/lib/avatar-call-panel-scene' // AVATAR-COMP1-SCENE
import { AVATAR_THINKING_GAZE_ENABLED, resolveThinkingGaze, resolveV1ThinkingClip } from '@/lib/avatar-thinking-gaze' // AVATAR-THINKING-GAZE
import { AVATAR_CALL_ROOMS_ENABLED, CallRoomBackdropCache, computeCallRoomBustPlan, normalizeCallRoom, paintCallRoomDesk, resolveCallRoomTheme, type CallRoomId } from '@/lib/avatar-call-rooms' // AVATAR-CALL-ROOMS

/** Read-only M4 motion log entry emitted only when a test observer is attached (AVATAR-GOLD.md M4). */ // AVATAR-FN14
export interface AvatarMotionLogEntry { // AVATAR-FN14
  tMs: number // AVATAR-FN14
  mouth: string // AVATAR-FN14
  pose: string // AVATAR-FN14
  secondPose: string | null // AVATAR-FN14
  fadeAlpha: number // AVATAR-FN14
  audioTimeMs: number | null // AVATAR-FN14
} // AVATAR-FN14

/**
 * The companion: one pack from public/companions/<name>/ in the bird layout (motion/manifest.json, and a Face pack beside it for the small disc), drawn on a canvas from the call's scene.
 * The pack is read once, its frames are fetched on demand (a clip when a scene first needs it) and decoded at the size they are drawn, so a disc costs a few megabytes, not a pack's worth.
 * The scene -> clip table is lib/studio-voice-call-ui.ts (Garud's); a clip a pack does not have falls back through the core's resolveCompanionClip (lean_in -> head_tilt ...).
 * A pack with a layered (v2) face (Maya) is parsed through its compatibility view (the catalog without its `face` section, lib: compatCatalog) for its body poses and clips, and its face is drawn over the held body by
 * the v2 painter `layeredPainterFor` returns (below); if the face section does not parse, she stays in the compatibility view (body frames only). A pack that is missing, or does not pass the core's manifest check, shows its portrait (a level ring around it speaks for the voice) and, with no portrait either,
 * a plain disc with initials. Reduced motion draws one still per scene and runs no animation loop.
 */
export interface CompanionPlayerProps {
  packContext?: PilotPackContext | CompanionPackContext
  scenePack?: ScenePack
  faceTier?: boolean
  assetBase?: string
  /** Show the protected stock portrait while call art loads or if it fails. Review pages must still fail closed. */
  pilotCallPortrait?: boolean
  mayaCallUpgrade?: true
  stockHumanCall?: HumanCallId
  getHumanCallBehavior?: () => HumanBehaviorPlaybackSample | null
  pilotSpeechMode?: 'current' | 'revised'
  pack: string
  scene: CompanionScene
  /** The scene is a celebration that dances. */
  dance: boolean
  framing: CompanionFraming
  /** CSS pixels: the disc's width and height, or the video framing's height (at most). */
  size: number
  /** CSS pixels: the widest the video framing may be (the stage's width); it is then shorter, keeping its aspect. */
  maxWidth?: number
  /** The phone close-up: the chest rows narrowed to the character's box, so it is drawn larger at the stage's width (lib: framingRect `tight`). */
  tight?: boolean
  reducedMotion: boolean
  /** What is coming out of the speaker now (0..1), read every animation frame. */
  getLevel: () => number
  /** Optional G-N2 per-utterance audio timing signal (CA2-228). */ // AVATAR-FN14
  getTimingSignal?: () => MediaSignal | null // AVATAR-FN14
  /** Optional read-only M4 motion log observer for independent tester checks (never shown to users). */ // AVATAR-FN14
  onMotionFrame?: (entry: AvatarMotionLogEntry) => void // AVATAR-FN14
  /** Optional full-panel scene width/height (CSS px) for CHIEF-UX full-bleed call panel layout. */ // AVATAR-COMP1-SCENE
  panelWidth?: number // AVATAR-COMP1-SCENE
  panelHeight?: number // AVATAR-COMP1-SCENE
  /** Optional horizontal center offset ratio (-0.2..0.2) when a side drawer/transcript opens. */ // AVATAR-COMP1-SCENE
  centerOffsetRatio?: number // AVATAR-COMP1-SCENE
  /** Optional CC-1 call room background ('studio' | 'library' | 'city' | 'plain'; defaults to 'studio' when flag ON). */ // AVATAR-CALL-ROOMS
  backgroundRoom?: CallRoomId // AVATAR-CALL-ROOMS
  /** Optional explicit dark-mode override from Studio call stage (falls back to DOM theme detection when omitted). */ // AVATAR-CALL-ROOMS
  darkTheme?: boolean // AVATAR-CALL-ROOMS
  /** Optional bottom-sheet open state: raises desk and scales bust so open menus/questions never cover the face. */ // AVATAR-CALL-ROOMS
  sheetOpen?: boolean // AVATAR-CALL-ROOMS
}

export interface LoadedPack {
  scene?: CheckedScene
  revision?: string
  mask?: MouthMaskMap
  pilotSelection?: string
  pilotMouth?: typeof import('./avatar-mouth-mask')
  stockBehavior?: Awaited<ReturnType<typeof loadHumanStockCallCatalog>>['stockBehavior']
  manifest: BirdMotionManifest; base: string; resolve: (name: string) => string
  /** The pack's layered (v2) face section, whole and unread (Garud's locked `face` contract), or null for a v1 pack. Drawn by the v2 painter (layeredPainterFor) when it parses. */
  layered: Record<string, unknown> | null
}
const packs = new Map<string, Promise<LoadedPack | null>>()

/** What a layered face's painter is given after the body frame is drawn: the canvas, the frame just drawn and where it sits, the scene, the speaker's level and the scene's clock. */
export interface LayerPaintInput {
  reviewMouth?: SpeechShape
  context: CanvasRenderingContext2D
  canvas: HTMLCanvasElement
  pack: LoadedPack
  /** The body frame's id and its decoded bitmap, drawn from `rect` (frame pixels) by one uniform scale, centred (lib: framingPlan). */
  frame: string
  bitmap: ImageBitmap
  rect: FramingRect
  /** The framing the body was drawn in: the disc covers, a video framing is contained (lib: framingPlan); the patches go through the same plan. */
  framing?: CompanionFraming
  scene: CompanionScene
  /** 0..1, what is coming out of the speaker now. */
  level: number
  /** Seconds since the scene began. */
  timeSec: number
  /** Reduced motion: the face holds (closed mouth, no blink, no breath). */
  reduced?: boolean
  timingSignal?: UtteranceTimingSignal | null // AVATAR-FN14
  skipBreathRedraw?: boolean // AVATAR-FN14
  headAlpha?: number // AVATAR-FN14
  offsetY?: number // AVATAR-FN14
  drawPlan?: { k: number; ox: number; oy: number; src: { sx: number; sy: number; sw: number; sh: number }; dst: { x: number; y: number; w: number; h: number } } // AVATAR-COMP1-SCENE
}
export type LayerPainter = (input: LayerPaintInput) => void
/**
 * THE SEAM FOR THE V2 PLAYER (Garud's layered face: the body holds while the mouth, eye and brow patches change). Given a pack, return the painter that draws its patches over the body frame, or null.
 * A pack with a layered face section that Garud's locked contract accepts (lib/studio/voice-v2 parseCompanionFace, against the catalog's own body frames) gets the painter in ./layered-face (Garud's compositor: the
 * mouth from the speaker's level, Garud's loudness fallback since the call has no viseme timeline; the player's own blink on the eye patch and breathing as a slow transform; the thinking, pleased, concerned and
 * sorry recipes from the scene). A v1 pack, or a section that does not parse, gets null: the compatibility view, which draws the body frames only. When a painter is returned the loop repaints on every animation
 * frame, calling it right after the body is drawn. One painter per loaded pack (its pieces are fetched once).
 */
const painters = new WeakMap<object, LayerPainter | null>()
export function layeredPainterFor(pack: Pick<LoadedPack, 'layered' | 'manifest' | 'base'>): LayerPainter | null {
  if (!pack.layered) return null
  if (painters.has(pack)) return painters.get(pack)!
  const face = parsedLayeredFace(pack)
  const painter: LayerPainter | null = face ? createLayeredPainter(pack, face) : null
  painters.set(pack, painter)
  return painter
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}

/** The pack's manifest (the Face pack for the disc when the pack has one and it loads), parsed by the core through the compatibility view (lib: loadCompanionPack). null when there is no pack here or it is refused. */
const reviewRoot = (value: string | undefined) => value &&
  /^\/api\/avatar\/spawn\/[A-Za-z0-9_-]{1,128}\/review$/.test(value) ? value : null
const reviewClips = ['idle_breathe', 'blink', 'talk_neutral', 'talk_left', 'talk_right', 'head_tilt', 'thank_you', 'present']
const reviewMouths: readonly SpeechShape[] = ['closed', 'slight', 'ah', 'ee', 'oh', 'oo', 'fv', 'mbp']

async function loadReviewPack(base: string, signal: AbortSignal): Promise<LoadedPack | null> {
  try {
    const core = await import('@/lib/studio/voice/bird-motion')
    const response = await fetch(base + '/motion/manifest.json', {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal,
    })
    if (!response.ok) return null
    const view = compatCatalog(await response.json())
    if (!view.layered || signal.aborted) return null
    const manifest = core.parseBirdMotionManifest(view.catalog)
    return {
      manifest, base: base + '/motion/', layered: view.layered,
      resolve: name => core.resolveCompanionClip(manifest, name),
    }
  } catch { return null }
}

async function loadOwnedPack(pack: string, framing: CompanionFraming, context: CompanionPackContext, signal: AbortSignal): Promise<LoadedPack | null> {
  if (!/^u-[a-z0-9]{26}$/.test(pack) || !context.mine?.some(row => row.id === pack && row.packBaseUrl === '/api/avatar/pack/' + pack)) return null
  const core = await import('@/lib/studio/voice/bird-motion')
  const catalog = await loadCompanionPack(pack, framing, async url => {
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'follow', cache: 'no-store', signal })
    if (!response.ok) throw new Error('Presenter unavailable.')
    return response.json()
  }, core.parseBirdMotionManifest, { ...context, signal })
  if (!catalog || signal.aborted) return null
  return { ...catalog, resolve: name => core.resolveCompanionClip(catalog.manifest, name) }
}

function loadPack(pack: string, framing: CompanionFraming): Promise<LoadedPack | null> {
  const key = `${pack}:${framing === 'disc' ? 'disc' : 'body'}`
  let found = packs.get(key)
  if (!found) {
    found = (async () => {
      try {
        const core = await import('@/lib/studio/voice/bird-motion')
        const catalog = await loadCompanionPack(pack, framing, fetchJson, core.parseBirdMotionManifest)
        if (!catalog) return null
        const { manifest } = catalog
        const cache = new Map<string, string>()
        return { manifest, base: catalog.base, layered: catalog.layered, resolve: (name: string) => { let hit = cache.get(name); if (!hit) { hit = core.resolveCompanionClip(manifest, name); cache.set(name, hit) } return hit } }
      } catch {
        return null
      }
    })()
    packs.set(key, found)
  }
  return found
}

/** Frames of one pack at the size they are drawn. Decoding is lazy and bounded: a clip's frames are fetched when a scene first asks for the clip. */
class FrameStore {
  private readonly bitmaps = new Map<string, ImageBitmap>()
  private readonly pending = new Set<string>()
  private readonly failed = new Set<string>()
  private readonly inflight = new Map<string, Promise<void>>() // AVATAR-COMP1-SCENE
  private disposed = false
  onLoad: (() => void) | null = null
  constructor(private readonly pack: LoadedPack, private readonly scale: number, private readonly signal?: AbortSignal) {}
  has(id: string): boolean { return this.bitmaps.has(id) }
  get(id: string): ImageBitmap | undefined { return this.bitmaps.get(id) }
  loadedCount(): number { return this.bitmaps.size } // AVATAR-COMP1-SCENE
  totalCount(): number { return Object.keys(this.pack.manifest.frames).length } // AVATAR-COMP1-SCENE
  preloadAll(): Promise<void> { // AVATAR-COMP1-SCENE
    const ids = collectPackFrameIds(this.pack.manifest) // AVATAR-COMP1-SCENE
    const tasks: Promise<void>[] = [] // AVATAR-COMP1-SCENE
    for (const id of ids) { const p = this.ensureAsync(id); if (p) tasks.push(p) } // AVATAR-COMP1-SCENE
    return Promise.all(tasks).then(() => undefined) // AVATAR-COMP1-SCENE
  } // AVATAR-COMP1-SCENE
  ensureClip(name: string): void {
    const clip = this.pack.manifest.clips[this.pack.resolve(name)]
    if (clip) for (const id of clip.frames) this.ensure(id)
  }
  ensure(id: string): void {
    void this.ensureAsync(id) // AVATAR-COMP1-SCENE
  }
  ensureAsync(id: string): Promise<void> | null { // AVATAR-COMP1-SCENE
    const frame = this.pack.manifest.frames[id]
    if (!frame || this.disposed || this.bitmaps.has(id) || this.failed.has(id)) return null // AVATAR-COMP1-SCENE
    const existing = this.inflight.get(id) // AVATAR-COMP1-SCENE
    if (existing) return existing // AVATAR-COMP1-SCENE
    this.pending.add(id)
    const { size } = this.pack.manifest
    const task = fetch(`${this.pack.base}${frame.src}`, this.signal ? { credentials: this.pack.revision ? 'omit' : 'same-origin',
      cache: !this.pack.revision && this.pack.base.startsWith('/api/avatar/') ? 'no-store' : 'default',
      redirect: this.pack.base.startsWith('/api/avatar/pack/') ? 'follow' : 'error', signal: this.signal } : { credentials: 'same-origin' }).then(response => { if (!response.ok) throw new Error(`${response.status}`); return response.blob() }).then(blob => { // AVATAR-COMP1-SCENE
      const width = Math.max(32, Math.round(size.width * this.scale)), height = Math.max(32, Math.round(size.height * this.scale))
      return createImageBitmap(blob, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium' }).catch(() => createImageBitmap(blob))
    }).then(bitmap => {
      this.pending.delete(id)
      this.inflight.delete(id) // AVATAR-COMP1-SCENE
      if (this.disposed) { bitmap.close(); return }
      this.bitmaps.set(id, bitmap)
      this.onLoad?.()
    }, () => { this.pending.delete(id); this.inflight.delete(id); this.failed.add(id) }) // AVATAR-COMP1-SCENE
    this.inflight.set(id, task) // AVATAR-COMP1-SCENE
    return task // AVATAR-COMP1-SCENE
  }
  dispose(): void {
    this.disposed = true
    for (const bitmap of this.bitmaps.values()) bitmap.close()
    this.bitmaps.clear()
    this.inflight.clear() // AVATAR-COMP1-SCENE
    this.onLoad = null
  }
}

export function CompanionPlayer({ pack, packContext, scenePack, faceTier, assetBase, pilotCallPortrait, mayaCallUpgrade, stockHumanCall, getHumanCallBehavior, pilotSpeechMode, scene, dance, framing, tight = false, size, maxWidth, reducedMotion, getLevel, getTimingSignal, onMotionFrame, panelWidth, panelHeight, centerOffsetRatio, backgroundRoom, darkTheme, sheetOpen }: CompanionPlayerProps) { // AVATAR-CALL-ROOMS
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const stockId = stockHumanCall === pack && isHumanCallId(stockHumanCall) ? stockHumanCall : undefined
  const reviewedCall = mayaCallUpgrade === true || stockHumanCall !== undefined
  const review = reviewRoot(assetBase)
  const isFace = Boolean(faceTier) || framing === 'disc'
  const pilotContext = packContext && 'pilot' in packContext ? packContext : undefined
  const catalogContext = packContext && !('pilot' in packContext) && packContext.entry ? packContext : undefined
  const owned = packContext && 'mine' in packContext ? packContext : undefined
  const ownerBase = owned?.mine?.find(row => row.id === pack)?.packBaseUrl
  const pilot = packContext !== undefined || reviewedCall || !!scenePack || assetBase !== undefined
  const entry = checkedPilotEntry(pack, pilotContext)
  const pilotRevision = pilotContext?.revision
  const pilotSelection = assetBase !== undefined ? review ?? 'invalid-review'
    : scenePack ? scenePack.root + '/' + scenePack.id + '/' + scenePack.tier
    : catalogContext ? 'cast/' + catalogContext.revision + '/' + pack + '/' + framing
    : owned ? 'owned/' + pack + '/' + framing + '/' + (ownerBase === '/api/avatar/pack/' + pack)
    : stockId ? 'stock-human/' + stockId + '/' + framing + (faceTier ? '/native-face' : '')
    : pilot ? (entry ? pilotRevision + '/' + entry.id + '/' + framing + (faceTier ? '/native-face' : '') + (mayaCallUpgrade ? '/maya-call' : '') : 'invalid') : undefined
  const useShapes = !!scenePack || !!review || !!owned || (!!entry && pilotSpeechMode === 'revised')
  const [catalog, setLoaded] = useState<LoadedPack | null | undefined>(undefined)
  const loaded = catalog && catalog.pilotSelection !== pilotSelection ? undefined : catalog
  const [drawn, setDrawn] = useState(false)
  const [noPortrait, setNoPortrait] = useState<string | null>(null) // the pack whose portrait could not be shown
  const avatarEnhancedFlag = AVATAR_LIP_SYNC_ENABLED || AVATAR_SMOOTH_GESTURES_ENABLED || AVATAR_CLAY_SETTING_ENABLED || AVATAR_CALL_ROOMS_ENABLED // AVATAR-CALL-ROOMS
  const fullBleedPanel = (!!scenePack || reviewedCall || AVATAR_CLAY_SETTING_ENABLED || AVATAR_CALL_ROOMS_ENABLED) && framing !== 'disc' && typeof panelWidth === 'number' && panelWidth > 0 && typeof panelHeight === 'number' && panelHeight > 0 // AVATAR-CALL-ROOMS
  const rect: FramingRect | null = loaded ? framingRect(loaded.manifest, framing, { tight }) : null
  const box = framedBox(framing, size, rect, maxWidth)
  const width = fullBleedPanel ? Math.round(panelWidth!) : box.width // AVATAR-COMP1-SCENE
  const height = fullBleedPanel ? Math.round(panelHeight!) : box.height // AVATAR-COMP1-SCENE
  const live = useRef({ useShapes, getHumanCallBehavior, scene, dance, reducedMotion, getLevel, getTimingSignal, onMotionFrame, rect, width, height, centerOffsetRatio, backgroundRoom, darkTheme, sheetOpen }) // AVATAR-CALL-ROOMS
  live.current = { useShapes, getHumanCallBehavior, scene, dance, reducedMotion, getLevel, getTimingSignal, onMotionFrame, rect, width, height, centerOffsetRatio, backgroundRoom, darkTheme, sheetOpen } // AVATAR-CALL-ROOMS
  const repaintRef = useRef<(() => void) | null>(null) // AVATAR-COMP1-SCENE

  useEffect(() => {
    let cancelled = false
    if (pilot) {
      const controller = new AbortController()
      setLoaded(undefined)
      setDrawn(false)
      if (assetBase !== undefined || scenePack || owned || catalogContext) {
        const selectedPack = async () => {
          if (assetBase !== undefined) return review && pack === 'preview' ? loadReviewPack(review, controller.signal) : null
          if (scenePack) return scenePack.id === pack ? loadScenePack(scenePack, controller.signal) : null
          if (catalogContext) {
            const { loadComparisonPack } = await import('./avatar-scene-stock')
            return loadComparisonPack(pack, framing, catalogContext, controller.signal)
          }
          return owned ? loadOwnedPack(pack, framing, owned, controller.signal) : null
        }
        void selectedPack().then(result => {
          if (!controller.signal.aborted) setLoaded(result && { ...result, pilotSelection })
        }).catch(() => { if (!controller.signal.aborted) setLoaded(null) })
      } else if (stockId) {
        void Promise.all([import('./human-stock-call-art'), import('./avatar-mouth-mask')])
          .then(async ([loader, pilotMouth]) => {
            const result = await loader.loadHumanStockCallCatalog(stockId, isFace ? 'face' : 'motion', controller.signal)
            if (!controller.signal.aborted) setLoaded({ ...result, pilotSelection, pilotMouth })
          })
          .catch(() => { if (!controller.signal.aborted) setLoaded(null) })
      } else if (!entry || !pilotRevision || (mayaCallUpgrade && entry.id !== 'maya')) setLoaded(null)
      else void Promise.all([import('@/lib/avatar-pilot-pack'), import('./avatar-mouth-mask')])
        .then(async ([loader, pilotMouth]) => {
          const result = await loader.loadPilotPack(pack, isFace ? 'disc' : framing, entry, controller.signal)
          if (!controller.signal.aborted) setLoaded({ ...result, pilotSelection, pilotMouth })
        })
        .catch(() => { if (!controller.signal.aborted) setLoaded(null) })
      return () => controller.abort()
    }
    if (!avatarEnhancedFlag) { // AVATAR-COMP1-SCENE
      setLoaded(undefined)
      setDrawn(false)
    } // AVATAR-COMP1-SCENE
    void loadPack(pack, framing).then(result => {
      if (cancelled) return
      setLoaded(result)
      if (result === null) setDrawn(false) // AVATAR-COMP1-SCENE
    })
    return () => { cancelled = true }
  }, [pack, framing, avatarEnhancedFlag, pilot, entry, pilotRevision, pilotSelection, mayaCallUpgrade, stockId, isFace, ownerBase, assetBase, review]) // AVATAR-COMP1-SCENE

  useEffect(() => { // AVATAR-COMP1-SCENE
    if (avatarEnhancedFlag || pilot) repaintRef.current?.() // AVATAR-COMP1-SCENE
  }, [avatarEnhancedFlag, pilot, width, height, tight, centerOffsetRatio]) // AVATAR-COMP1-SCENE

  // Share decoded art between the two modes. A stop must repaint even when both
  // scenes use the same body frame, otherwise the last mouth patch can persist.
  useEffect(() => {
    if (pilot) {
      repaintRef.current?.()
      if (scene === 'speaking') queueMicrotask(() => repaintRef.current?.())
    }
  }, [pilot, scene, useShapes])

  useEffect(() => { // AVATAR-CALL-ROOMS
    if (AVATAR_CALL_ROOMS_ENABLED) repaintRef.current?.() // AVATAR-CALL-ROOMS
  }, [backgroundRoom, darkTheme, sheetOpen]) // AVATAR-CALL-ROOMS

  useEffect(() => {
    const canvas = canvasRef.current
    if (!loaded || !canvas || !live.current.rect) return // AVATAR-COMP1-SCENE
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    const syncCanvasSize = (): boolean => { // AVATAR-COMP1-SCENE
      const targetW = Math.max(1, Math.round(live.current.width * dpr)) // AVATAR-COMP1-SCENE
      const targetH = Math.max(1, Math.round(live.current.height * dpr)) // AVATAR-COMP1-SCENE
      if (canvas.width !== targetW || canvas.height !== targetH) { canvas.width = targetW; canvas.height = targetH; return true } // AVATAR-COMP1-SCENE
      return false // AVATAR-COMP1-SCENE
    } // AVATAR-COMP1-SCENE
    syncCanvasSize() // AVATAR-COMP1-SCENE
    const context = canvas.getContext('2d')
    if (!context) { if (pilot) setLoaded(null); return }
    const avatarEnhanced = pilot || AVATAR_LIP_SYNC_ENABLED || AVATAR_SMOOTH_GESTURES_ENABLED || AVATAR_CLAY_SETTING_ENABLED || AVATAR_CALL_ROOMS_ENABLED // AVATAR-CALL-ROOMS
    const decodeScale = avatarEnhanced ? Math.min(1, Math.max(0.85, (canvas.width * 1.25) / Math.max(1, live.current.rect.sw))) : Math.min(1, (canvas.width * 1.25) / live.current.rect.sw) // AVATAR-COMP1-SCENE
    const requests = pilot ? new AbortController() : undefined
    const store = new FrameStore(loaded, loaded.scene ? 1 : decodeScale, requests?.signal)
    const face = pilot && parsedLayeredFace(loaded)
    const pilotMouth = loaded.pilotMouth
    const pilotPainter = face ? createLayeredPainter(loaded, face, {
      get pilotShapes() { return live.current.useShapes || live.current.reducedMotion },
      pilotMouth,
      loadImage: async url => {
        const response = await fetch(url, {
          credentials: loaded.revision ? 'omit' : 'same-origin',
          cache: review || owned ? 'no-store' : 'default',
          redirect: owned ? 'follow' : 'error',
          signal: requests!.signal,
        })
        if (!response.ok) throw new Error('Pilot patch unavailable.')
        return createImageBitmap(await response.blob())
      },
    }) : null
    const painter: LayerPainter | null = pilot ? pilotPainter : layeredPainterFor(loaded)
    let shapeMemory = pilotMouth?.FALLBACK_SLIGHT_REST
    const mouthPainter = loaded.mask ? pilotMouth?.createMouthMaskPainter() : null
    if (rootRef.current) rootRef.current.dataset.companionFace = painter ? 'layered' : loaded.layered ? 'compat' : 'v1'
    if (rootRef.current && (loaded.scene || reviewedCall || AVATAR_CLAY_SETTING_ENABLED || AVATAR_CALL_ROOMS_ENABLED) && framing !== 'disc') rootRef.current.dataset.avatarFullBleed = 'true' // AVATAR-CALL-ROOMS
    const clipOf = (name: string): ClipLike => loaded.manifest.clips[loaded.resolve(name)] ?? loaded.manifest.clips.idle_breathe!
    const clipName = (name: string) => loaded.resolve(name)
    let raf = 0
    let currentScene = live.current.scene
    let sceneStart = performance.now()
    let overlay: { clip: string; reverse: boolean; start: number } | null = null
    let nextAccent: number | null = null
    let nextBlink: number | null = null
    let shownId: string | null = null
    let lastPaintedId: string | null = null // AVATAR-COMP1-SCENE
    let shownClip = ''
    let stopped = false
    let naturalTalkMemory: NaturalLipMemory = NATURAL_LIP_REST // AVATAR-FN14
    let blendState: PoseBlendState = INITIAL_POSE_BLEND_STATE // AVATAR-FN14
    let lastGestureStartMs: number | null = null // AVATAR-FN14
    const useClaySetting = !loaded.scene && !reviewedCall && AVATAR_CLAY_SETTING_ENABLED && framing !== 'disc' // AVATAR-FN14
    const useCallRooms = (!!loaded.scene || reviewedCall || AVATAR_CALL_ROOMS_ENABLED) && framing !== 'disc' // AVATAR-CALL-ROOMS
    const roomBackdropCache = useCallRooms ? new CallRoomBackdropCache() : null // AVATAR-CALL-ROOMS
    let scratchCanvas: HTMLCanvasElement | null = null // AVATAR-COMP1-SCENE
    const readSignal = (): MediaSignal | null => { // AVATAR-FN14
      const direct = live.current.getTimingSignal?.() ?? null // AVATAR-FN14
      if (direct || pilot) return direct // AVATAR-FN14
      const g = globalThis as unknown as { __decksterGetUtteranceTimingSignal?: () => MediaSignal | null } // AVATAR-FN14
      return typeof g.__decksterGetUtteranceTimingSignal === 'function' ? g.__decksterGetUtteranceTimingSignal() : null // AVATAR-FN14
    } // AVATAR-FN14
    const ask = (name: CompanionScene) => { for (const clip of clipsForScene(name)) store.ensureClip(clip); store.ensureClip('idle_breathe'); if (AVATAR_THINKING_GAZE_ENABLED && (name === 'thinking' || name === 'working')) { store.ensureClip('expr_thinking_front'); store.ensureClip('look_up'); store.ensureClip('blink') } } // AVATAR-THINKING-GAZE
    const tier = isFace ? 'face' : 'motion'
    const mayaEnabled = mayaCallUpgrade === true && entry?.id === 'maya' && face
      && face.heads[loaded.manifest.neutral]?.angle === 'front' && loaded.base === pilotAssetRoot('maya') + '/' + tier + '/'
    let mayaArt: MayaCallArt | null = null
    let stockArt: HumanStockCallArt | null = null
    const foreground = mayaEnabled || stockId ? document.createElement('canvas').getContext('2d', { willReadFrequently: true }) : null
    const mayaLoad = mayaEnabled && foreground && face && requests
      ? import('./maya-call-art').then(module => module.loadMayaCallArt(tier, loaded.manifest.size, face, requests.signal))
        .then(art => {
          if (stopped) { art?.dispose(); return }
          mayaArt = art
          if (!art) return
          void art.ready.then(complete => {
            if (!stopped) canvas.dataset.mayaCallMotionReady = String(complete)
          })
        }).catch(() => undefined)
      : null
    const stockBehavior = loaded.stockBehavior
    const stockLoad = stockId && stockBehavior && foreground && face && requests
      ? import('./human-stock-call-art').then(module => module.loadHumanStockCallArt(loaded.base, loaded.manifest.size, stockBehavior, face, requests.signal))
        .then(art => {
          if (stopped) { art?.dispose(); return }
          stockArt = art
          void art?.ready.then(complete => {
            if (!stopped) canvas.dataset.humanCallMotionReady = String(complete)
          })
        }).catch(() => undefined)
      : null
    const renderScene = loaded.scene ? createStockScene(loaded.scene, loaded.manifest, key => store.get(key)!) : null
    const reviewStarted = review ? performance.now() : 0
    let mouthPreview: SpeechShape | undefined
    if (review) {
      for (const name of reviewClips) store.ensureClip(name)
    } else if (!reviewedCall && !renderScene) ask(currentScene)
    let pilotReady = !pilot
    if (pilot) {
      setDrawn(false)
      if (rootRef.current) rootRef.current.dataset.avatarPreloadReady = 'false'
      const showPilot = () => {
        pilotReady = true
        if (rootRef.current) rootRef.current.dataset.avatarPreloadReady = 'true'
        repaintRef.current?.()
      }
      if (loaded.scene) {
        const ids = loaded.scene.ids
        void Promise.all(ids.map(id => store.ensureAsync(id))).then(() => {
          if (stopped) return
          if (!ids.every(id => store.has(id))) { setLoaded(null); return }
          showPilot()
        })
      } else if (owned || review) {
        const rest = loaded.manifest.neutral
        void Promise.all([pilotPainter?.preload(), store.ensureAsync(rest)]).then(() => {
          if (stopped) return
          if (!pilotPainter?.isReady() || !store.has(rest)) { setLoaded(null); return }
          showPilot()
        })
      } else if (reviewedCall) {
        // A reviewed call never borrows the legacy body, even while optional layers load or fail.
        void Promise.resolve(stockId ? stockLoad : mayaLoad).then(() => {
          if (stopped) return
          if (!(mayaArt || stockArt) || !pilotPainter || !foreground) { setLoaded(null); return }
          showPilot()
        })
      } else {
        const ids = new Set([loaded.manifest.neutral, ...clipOf(loaded.manifest.talking.neutral).frames])
        for (const name of ['idle', 'reporting', 'speaking'] as const) {
          for (const clip of clipsForScene(name)) for (const id of clipOf(clip).frames) ids.add(id)
        }
        void Promise.all([pilotPainter?.preload(), ...Array.from(ids, id => store.ensureAsync(id))]).then(() => {
          if (stopped) return
          if ((loaded.layered && !pilotPainter?.isReady()) || !Array.from(ids).every(id => store.has(id))) {
            setLoaded(null)
            return
          }
          showPilot()
        })
      }
    } else if (avatarEnhanced) {
      if (rootRef.current) rootRef.current.dataset.avatarPreloadReady = 'false' // AVATAR-COMP1-SCENE
      const facePreload = (painter as (LayerPainter & { preload?: () => Promise<void> }) | null)?.preload?.() ?? Promise.resolve() // AVATAR-COMP1-SCENE
      void Promise.all([store.preloadAll(), facePreload]).then(() => { if (!stopped && rootRef.current) rootRef.current.dataset.avatarPreloadReady = 'true' }) // AVATAR-COMP1-SCENE
    } // AVATAR-COMP1-SCENE
    const draw = (id: string): boolean => {
      const rect = live.current.rect // AVATAR-COMP1-SCENE
      if (!rect) return false // AVATAR-COMP1-SCENE
      const bitmap = store.get(id) ?? store.get(loaded.manifest.neutral)
      if (!bitmap) return false
      // One scale for x and y, centred: the video framing is contained (letterboxed), the disc is covered (cut, never stretched) (lib: framingPlan).
      const b = bitmap.width / loaded.manifest.size.width
      const plan = framingPlan(framing, rect, loaded.manifest.size, canvas.width, canvas.height)
      context.clearRect(0, 0, canvas.width, canvas.height)
      if (plan.src.sw > 0 && plan.src.sh > 0) context.drawImage(bitmap, plan.src.sx * b, plan.src.sy * b, plan.src.sw * b, plan.src.sh * b, plan.dst.x, plan.dst.y, plan.dst.w, plan.dst.h)
      shownId = id
      painter?.({ context, canvas, pack: loaded, frame: store.has(id) ? id : loaded.manifest.neutral, bitmap, rect, framing, scene: currentScene, level: live.current.getLevel(), timeSec: (performance.now() - sceneStart) / 1000, reduced: live.current.reducedMotion })
      return true
    }
    const pickV1Thinking = (now: number, reduced: boolean): { id: string; clip: string } | null => { // AVATAR-THINKING-GAZE
      if (!AVATAR_THINKING_GAZE_ENABLED || painter || currentScene !== 'thinking') return null // AVATAR-THINKING-GAZE
      const elapsedSec = (now - sceneStart) / 1000 // AVATAR-THINKING-GAZE
      const gaze = resolveThinkingGaze({ scene: currentScene, timeSec: elapsedSec, reducedMotion: reduced }) // AVATAR-THINKING-GAZE
      if (!gaze) return null // AVATAR-THINKING-GAZE
      if (reduced) { // AVATAR-THINKING-GAZE
        const stillClipName = resolveV1ThinkingClip(loaded.manifest.clips, 0) // AVATAR-THINKING-GAZE
        const stillClip = clipOf(stillClipName) // AVATAR-THINKING-GAZE
        const holdIdx = stillClip.hold ?? stillClip.frames.length - 1 // AVATAR-THINKING-GAZE
        return { id: stillClip.frames[Math.max(0, Math.min(holdIdx, stillClip.frames.length - 1))] ?? loaded.manifest.neutral, clip: clipName(stillClipName) } // AVATAR-THINKING-GAZE
      } // AVATAR-THINKING-GAZE
      if (gaze.phase === 'glance_up') { // AVATAR-THINKING-GAZE
        overlay = null // AVATAR-THINKING-GAZE
        const glanceClipName = resolveV1ThinkingClip(loaded.manifest.clips, gaze.glanceIndex) // AVATAR-THINKING-GAZE
        const glanceClip = clipOf(glanceClipName) // AVATAR-THINKING-GAZE
        const holdIdx = glanceClip.hold ?? glanceClip.frames.length - 1 // AVATAR-THINKING-GAZE
        return { id: glanceClip.frames[Math.max(0, Math.min(holdIdx, glanceClip.frames.length - 1))] ?? loaded.manifest.neutral, clip: clipName(glanceClipName) } // AVATAR-THINKING-GAZE
      } // AVATAR-THINKING-GAZE
      if (overlay) { // AVATAR-THINKING-GAZE
        const clip = clipOf(overlay.clip), elapsed = (now - overlay.start) / 1000 // AVATAR-THINKING-GAZE
        if (elapsed < clipDurationSec(clip)) { // AVATAR-THINKING-GAZE
          const index = stepFrameIndex(clip, 'once', elapsed) // AVATAR-THINKING-GAZE
          return { id: clip.frames[overlay.reverse ? clip.frames.length - 1 - index : index]!, clip: clipName(overlay.clip) } // AVATAR-THINKING-GAZE
        } // AVATAR-THINKING-GAZE
        overlay = null // AVATAR-THINKING-GAZE
      } // AVATAR-THINKING-GAZE
      if (gaze.allowBlink) { // AVATAR-THINKING-GAZE
        if (nextBlink === null) nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) // AVATAR-THINKING-GAZE
        else if (now >= nextBlink && !overlay) { overlay = { clip: 'blink', reverse: false, start: now }; nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) } // AVATAR-THINKING-GAZE
      } // AVATAR-THINKING-GAZE
      const baseClip = clipOf('idle_breathe') // AVATAR-THINKING-GAZE
      const idx = stepFrameIndex(baseClip, 'loop', elapsedSec) // AVATAR-THINKING-GAZE
      return { id: baseClip.frames[idx] ?? loaded.manifest.neutral, clip: clipName('idle_breathe') } // AVATAR-THINKING-GAZE
    } // AVATAR-THINKING-GAZE
    const pick = (now: number): { id: string; clip: string } => {
      const { scene: wanted, dance: dancing, reducedMotion: reduced } = live.current
      if (wanted !== currentScene) {
        currentScene = wanted; sceneStart = now; overlay = null; nextAccent = null; nextBlink = null
        ask(wanted)
      }
      const v1Thinking = pickV1Thinking(now, reduced) // AVATAR-THINKING-GAZE
      if (v1Thinking) return v1Thinking // AVATAR-THINKING-GAZE
      const plan = scenePlan(currentScene, { dance: dancing })
      if (reduced) {
        const still = clipOf(plan.still.clip)
        return { id: still.frames[stillFrameIndex(plan, still)]!, clip: clipName(plan.still.clip) }
      }
      if (overlay) {
        const clip = clipOf(overlay.clip), elapsed = (now - overlay.start) / 1000
        if (elapsed < clipDurationSec(clip)) {
          const index = stepFrameIndex(clip, 'once', elapsed)
          return { id: clip.frames[overlay.reverse ? clip.frames.length - 1 - index : index]!, clip: clipName(overlay.clip) }
        }
        overlay = null
      }
      const pose = planPoseAt(plan, clipOf, (now - sceneStart) / 1000)
      const clip = clipOf(pose.clip)
      if (pose.mode === 'talk') {
        // an emphasis now and then while it speaks (the mouth is still for the moment it takes)
        if (plan.accent) {
          if (nextAccent === null) nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random())
          else if (now >= nextAccent) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) }
        }
        const index = mouthShapeIndex(live.current.getLevel(), (now - sceneStart) / 1000, clip.fps)
        return { id: clip.frames[Math.min(index, clip.frames.length - 1)]!, clip: clipName(pose.clip) }
      }
      if (pose.resting) {
        if (plan.accent) {
          if (nextAccent === null) nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random())
          else if (now >= nextAccent) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) }
        }
        if (plan.blink) {
          if (nextBlink === null) nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random())
          else if (now >= nextBlink && !overlay) { overlay = { clip: 'blink', reverse: false, start: now }; nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) }
        }
      }
      return { id: clip.frames[pose.index] ?? loaded.manifest.neutral, clip: clipName(pose.clip) }
    }
    const drawFrameMouth = (
      drawable: string, now: number, plan: DrawPlan, offsetY: number, signal: UtteranceTimingSignal | null,
    ) => {
      if (!pilotMouth || !shapeMemory || painter) return
      if (!live.current.useShapes) {
        delete canvas.dataset.faceMouth
        shapeMemory = pilotMouth.FALLBACK_SLIGHT_REST
        return
      }
      canvas.dataset.faceMouth = 'closed'
      if (currentScene !== 'speaking') {
        shapeMemory = pilotMouth.FALLBACK_SLIGHT_REST
        return
      }
      const mask = loaded.mask
      const target = mask?.[drawable]
      if (!mask || !target || !mouthPainter) return
      const shape = pilotMouth.readSpeechMouth(signal, live.current.getLevel(), now, true, live.current.reducedMotion, shapeMemory)
      shapeMemory = shape.memory
      const clip = loaded.manifest.clips[loaded.manifest.talking[target.angle]]
      if (!clip) return
      const reference = (index: number) => {
        const key = clip.frames[index]
        const bitmap = key ? store.get(key) : undefined
        const aperture = key ? mask[key] : undefined
        return bitmap && aperture ? { bitmap, aperture } : null
      }
      const prior = reference(pilotMouth.v1SpeechShapeIndex(shape.sample.previousMouth, clip.frames.length))
      const current = reference(pilotMouth.v1SpeechShapeIndex(shape.sample.mouth, clip.frames.length))
      const rest = reference(0)
      const ready = prior && current
      if ((ready || rest) && mouthPainter(context, loaded.manifest.size, plan, offsetY, {
        target, prior: prior && current ? prior : rest!,
        current: prior && current ? current : rest!, blend: ready ? shape.sample.mouthMix : 1,
      })) {
        canvas.dataset.faceMouth = ready ? shape.sample.mouth : 'closed'
      }
    }
    const drawEnhanced = (id: string, now: number, signal: MediaSignal | null): boolean => { // AVATAR-FN14
      const activeRect = live.current.rect // AVATAR-COMP1-SCENE
      if (!activeRect) return false // AVATAR-COMP1-SCENE
      const humanArt = mayaArt ?? stockArt
      const drawableId = humanArt ? loaded.manifest.neutral : selectDrawableFrameId(id, lastPaintedId, loaded.manifest.neutral, fid => store.has(fid)) // AVATAR-COMP1-SCENE
      if (!drawableId) return false // AVATAR-COMP1-SCENE
      const bitmap = humanArt?.rest ?? store.get(drawableId) // AVATAR-COMP1-SCENE
      if (!bitmap) return false // AVATAR-FN14
      const manifestSize = loaded.manifest.size // AVATAR-FN14
      const activeRoom = useCallRooms ? normalizeCallRoom(live.current.backgroundRoom) : null // AVATAR-CALL-ROOMS
      const roomTheme = useCallRooms ? resolveCallRoomTheme(live.current.darkTheme, typeof document !== 'undefined' ? document : null) : null // AVATAR-CALL-ROOMS
      const clayTheme = !useCallRooms && useClaySetting ? resolveClaySettingTheme(typeof document !== 'undefined' ? document : null) : null // AVATAR-CALL-ROOMS
      const roomBustPlan = useCallRooms ? computeCallRoomBustPlan(loaded.manifest, canvas.width, canvas.height, { hasLayeredFace: Boolean(painter), centerOffsetRatio: live.current.centerOffsetRatio, framing: framing === 'full' ? 'full' : 'chest', sheetOpen: Boolean(live.current.sheetOpen) }) : null // AVATAR-CALL-ROOMS
      const seatedPlan = roomBustPlan ?? (useClaySetting ? computeSeatedBustPlan(loaded.manifest, canvas.width, canvas.height, { hasLayeredFace: Boolean(painter), centerOffsetRatio: live.current.centerOffsetRatio, framing: framing === 'full' ? 'full' : 'chest' }) : null) // AVATAR-CALL-ROOMS
      const desk = humanArt && tier === 'motion' ? seatedPlan ?? {
        deskTopY: Math.round(canvas.height * .74), panelCenterX: canvas.width / 2,
      } : null
      const stockDeskPlan = desk && stockArt ? stockArt.deskPlan(canvas.width, desk, framing === 'full') : null
      const plan = humanArt && tier === 'face' && framing !== 'disc' ? faceCamera(manifestSize, canvas.width, canvas.height, live.current.centerOffsetRatio)
        : desk && mayaArt ? mayaArt.mayaDeskPlan(manifestSize, canvas.width, desk, framing === 'full')
        : stockDeskPlan ?? seatedPlan ?? framingPlan(framing, activeRect, manifestSize, canvas.width, canvas.height) // AVATAR-COMP1-SCENE
      const clayLayout = !seatedPlan && useClaySetting ? computeClaySettingLayout(canvas.width, canvas.height) : null // AVATAR-COMP1-SCENE
      const figureOffsetY = clayLayout ? Math.max(0, clayLayout.figureBottomY - (plan.dst.y + plan.dst.h)) : 0 // AVATAR-FN14
      if (useCallRooms && activeRoom && roomTheme) { // AVATAR-CALL-ROOMS
        roomBackdropCache?.draw(context, activeRoom, roomTheme, canvas.width, canvas.height) // AVATAR-CALL-ROOMS
        if (rootRef.current) { // AVATAR-CALL-ROOMS
          rootRef.current.dataset.avatarRoom = activeRoom // AVATAR-CALL-ROOMS
          rootRef.current.dataset.avatarRoomTheme = roomTheme // AVATAR-CALL-ROOMS
          rootRef.current.dataset.avatarClaySetting = roomTheme // AVATAR-CALL-ROOMS
          rootRef.current.dataset.avatarSheetOpen = live.current.sheetOpen ? 'true' : 'false' // AVATAR-CALL-ROOMS
        } // AVATAR-CALL-ROOMS
      } else if (useClaySetting && clayTheme) { // AVATAR-CALL-ROOMS
        if (seatedPlan) paintCallPanelBackdrop(context, canvas.width, canvas.height, clayTheme) // AVATAR-COMP1-SCENE
        else paintClaySettingBackdrop(context, canvas.width, canvas.height, clayTheme) // AVATAR-FN14
        if (rootRef.current) rootRef.current.dataset.avatarClaySetting = clayTheme // AVATAR-FN14
      } else { // AVATAR-FN14
        context.clearRect(0, 0, canvas.width, canvas.height) // AVATAR-FN14
      } // AVATAR-FN14
      let secondPose: string | null = null // AVATAR-FN14
      let fadeAlpha = 1 // AVATAR-FN14
      if (humanArt && foreground && pilotPainter) {
        if (desk) {
          if (activeRoom && roomTheme) paintCallRoomDesk(context, canvas.width, canvas.height, activeRoom, roomTheme, desk.deskTopY, desk.panelCenterX)
          else paintCallPanelDesk(context, canvas.width, canvas.height, clayTheme ?? (live.current.darkTheme ? 'dark' : 'light'), desk.panelCenterX)
        }
        const speaking = currentScene === 'speaking'
        const level = signal?.getAmplitudeAt(signal.getAudioTimeMs()) ?? 0
        const pose = humanArt.frame(lastPaintedId === null ? null : live.current.getHumanCallBehavior?.() ?? null, speaking, Boolean(signal?.active) || level > .025, live.current.reducedMotion)
        const layer = foreground.canvas
        if (layer.width !== canvas.width) layer.width = canvas.width
        if (layer.height !== canvas.height) layer.height = canvas.height
        foreground.clearRect(0, 0, layer.width, layer.height)
        foreground.drawImage(pose.bitmap, plan.src.sx, plan.src.sy, plan.src.sw, plan.src.sh, plan.dst.x, plan.dst.y, plan.dst.w, plan.dst.h)
        if (pose.baked || !pilotPainter.isReady()) {
          canvas.dataset.faceMouth = 'closed'
          canvas.dataset.faceEyes = ''
          canvas.dataset.faceExpression = 'neutral'
          if (stockArt) canvas.dataset.humanSpeechTiming = 'rest'
        } else {
          const mediaMs = signal?.active ? signal.getAudioTimeMs() : NaN
          pilotPainter({
            context: foreground, canvas, frame: loaded.manifest.neutral, bitmap: pose.bitmap, rect: activeRect,
            framing, scene: currentScene, level, timeSec: (Number.isFinite(mediaMs) ? mediaMs : now - sceneStart) / 1000,
            reduced: live.current.reducedMotion, timingSignal: signal, skipBreathRedraw: true, drawPlan: plan,
            ...(mayaArt ? { maya: { art: mayaArt, brow: pose.brow } } : {}),
            ...(stockArt ? { stockHuman: { warps: stockArt.warps, brow: pose.brow } } : {}),
          })
        }
        const clipY = desk ? Math.min(layer.height, Math.round(stockDeskPlan?.deskClipY ?? desk.deskTopY + plan.dst.h * 15 / 426)) : layer.height
        if (clipY > 0) context.drawImage(layer, 0, 0, layer.width, clipY, 0, 0, layer.width, clipY)
        if (mayaArt) canvas.dataset.mayaCallPose = pose.kind
        if (stockArt) canvas.dataset.humanCallPose = pose.kind
      } else if (!review && AVATAR_SMOOTH_GESTURES_ENABLED && !(live.current.useShapes && currentScene === 'speaking')) { // AVATAR-FN14
        const stepped = stepPoseBlend(blendState, drawableId, now, undefined, { instant: live.current.reducedMotion }) // AVATAR-COMP1-SCENE
        blendState = stepped.state // AVATAR-FN14
        const layers = stepped.frames // AVATAR-FN14
        if (layers.length > 1) { secondPose = layers[1]!.id; fadeAlpha = layers[1]!.opacity } // AVATAR-FN14
        if (layers.length > 1 && typeof document !== 'undefined') { // AVATAR-COMP1-SCENE
          // Alpha-preserving crossfade on transparent scratch keeps overlapping head/torso 100% opaque (zero background fade-through). // AVATAR-COMP1-SCENE
          scratchCanvas ??= document.createElement('canvas') // AVATAR-COMP1-SCENE
          if (scratchCanvas.width !== canvas.width) scratchCanvas.width = canvas.width // AVATAR-COMP1-SCENE
          if (scratchCanvas.height !== canvas.height) scratchCanvas.height = canvas.height // AVATAR-COMP1-SCENE
          const sc = scratchCanvas.getContext('2d') // AVATAR-COMP1-SCENE
          if (sc) { // AVATAR-COMP1-SCENE
            sc.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height) // AVATAR-COMP1-SCENE
            layers.forEach((layer, idx) => { // AVATAR-COMP1-SCENE
              const bmp = store.get(layer.id) ?? bitmap // AVATAR-COMP1-SCENE
              const lb = bmp.width / loaded.manifest.size.width // AVATAR-COMP1-SCENE
              sc.save() // AVATAR-COMP1-SCENE
              sc.globalCompositeOperation = idx === 0 ? 'source-over' : 'lighter' // AVATAR-COMP1-SCENE
              sc.globalAlpha = layer.opacity // AVATAR-COMP1-SCENE
              if (plan.src.sw > 0 && plan.src.sh > 0) sc.drawImage(bmp, plan.src.sx * lb, plan.src.sy * lb, plan.src.sw * lb, plan.src.sh * lb, plan.dst.x, plan.dst.y + figureOffsetY, plan.dst.w, plan.dst.h) // AVATAR-COMP1-SCENE
              sc.restore() // AVATAR-COMP1-SCENE
            }) // AVATAR-COMP1-SCENE
            context.drawImage(scratchCanvas, 0, 0) // AVATAR-COMP1-SCENE
            const dominant = layers[layers.length - 1]!.opacity >= 0.5 ? layers[layers.length - 1]! : layers[0]! // AVATAR-COMP1-SCENE
            const domBmp = store.get(dominant.id) ?? bitmap // AVATAR-COMP1-SCENE
            const domFrame = store.has(dominant.id) ? dominant.id : drawableId // AVATAR-COMP1-SCENE
            painter?.({ context, canvas, pack: loaded, frame: domFrame, bitmap: domBmp, rect: activeRect, framing, scene: currentScene, level: live.current.getLevel(), timeSec: (now - sceneStart) / 1000, reduced: live.current.reducedMotion, reviewMouth: mouthPreview, timingSignal: signal, skipBreathRedraw: true, offsetY: figureOffsetY, drawPlan: seatedPlan ?? undefined }) // AVATAR-COMP1-SCENE
          } else { // AVATAR-COMP1-SCENE
            const b = bitmap.width / loaded.manifest.size.width // AVATAR-COMP1-SCENE
            if (plan.src.sw > 0 && plan.src.sh > 0) context.drawImage(bitmap, plan.src.sx * b, plan.src.sy * b, plan.src.sw * b, plan.src.sh * b, plan.dst.x, plan.dst.y + figureOffsetY, plan.dst.w, plan.dst.h) // AVATAR-COMP1-SCENE
            painter?.({ context, canvas, pack: loaded, frame: drawableId, bitmap, rect: activeRect, framing, scene: currentScene, level: live.current.getLevel(), timeSec: (now - sceneStart) / 1000, reduced: live.current.reducedMotion, reviewMouth: mouthPreview, timingSignal: signal, skipBreathRedraw: true, offsetY: figureOffsetY, drawPlan: seatedPlan ?? undefined }) // AVATAR-COMP1-SCENE
          } // AVATAR-COMP1-SCENE
        } else { // AVATAR-COMP1-SCENE
          for (const layer of layers) { // AVATAR-FN14
            const bmp = store.get(layer.id) ?? bitmap // AVATAR-FN14
            const lb = bmp.width / loaded.manifest.size.width // AVATAR-FN14
            context.save() // AVATAR-FN14
            context.globalAlpha = layer.opacity // AVATAR-FN14
            if (plan.src.sw > 0 && plan.src.sh > 0) context.drawImage(bmp, plan.src.sx * lb, plan.src.sy * lb, plan.src.sw * lb, plan.src.sh * lb, plan.dst.x, plan.dst.y + figureOffsetY, plan.dst.w, plan.dst.h) // AVATAR-FN14
            context.restore() // AVATAR-FN14
            painter?.({ context, canvas, pack: loaded, frame: store.has(layer.id) ? layer.id : drawableId, bitmap: bmp, rect: activeRect, framing, scene: currentScene, level: live.current.getLevel(), timeSec: (now - sceneStart) / 1000, reduced: live.current.reducedMotion, reviewMouth: mouthPreview, timingSignal: signal, skipBreathRedraw: true, headAlpha: layer.opacity, offsetY: figureOffsetY, drawPlan: seatedPlan ?? undefined }) // AVATAR-COMP1-SCENE
          } // AVATAR-FN14
        } // AVATAR-COMP1-SCENE
      } else { // AVATAR-FN14
        const b = bitmap.width / loaded.manifest.size.width // AVATAR-FN14
        if (plan.src.sw > 0 && plan.src.sh > 0) context.drawImage(bitmap, plan.src.sx * b, plan.src.sy * b, plan.src.sw * b, plan.src.sh * b, plan.dst.x, plan.dst.y + figureOffsetY, plan.dst.w, plan.dst.h) // AVATAR-FN14
        painter?.({ context, canvas, pack: loaded, frame: drawableId, bitmap, rect: activeRect, framing, scene: currentScene, level: live.current.getLevel(), timeSec: (now - sceneStart) / 1000, reduced: live.current.reducedMotion, reviewMouth: mouthPreview, timingSignal: signal, skipBreathRedraw: useClaySetting || useCallRooms, offsetY: figureOffsetY, drawPlan: seatedPlan ?? undefined }) // AVATAR-CALL-ROOMS
      } // AVATAR-FN14
      drawFrameMouth(drawableId, now, plan, figureOffsetY, signal)
      if (!humanArt && useCallRooms && activeRoom && roomTheme && roomBustPlan) { // AVATAR-CALL-ROOMS
        paintCallRoomDesk(context, canvas.width, canvas.height, activeRoom, roomTheme, roomBustPlan.deskTopY, roomBustPlan.panelCenterX) // AVATAR-CALL-ROOMS
      } else if (!humanArt && useClaySetting && clayTheme) { // AVATAR-CALL-ROOMS
        if (seatedPlan) paintCallPanelDesk(context, canvas.width, canvas.height, clayTheme, seatedPlan.panelCenterX) // AVATAR-COMP1-SCENE
        else paintClaySettingDesk(context, canvas.width, canvas.height, clayTheme) // AVATAR-FN14
      } // AVATAR-COMP1-SCENE
      shownId = drawableId // AVATAR-COMP1-SCENE
      lastPaintedId = drawableId // AVATAR-COMP1-SCENE
      if (humanArt) {
        canvas.dataset.scenePose = canvas.dataset.humanCallPose ?? canvas.dataset.mayaCallPose ?? 'rest'
        canvas.dataset.sceneMouth = canvas.dataset.faceMouth ?? 'closed'
        canvas.dataset.sceneTiming = currentScene === 'speaking' && signal?.active ? signal.speechMode ?? 'rest' : 'rest'
        canvas.dataset.sceneId = loaded.manifest.bird
        canvas.dataset.sceneTier = tier
        canvas.dataset.sceneReady = 'true'
      }
      if (live.current.onMotionFrame) live.current.onMotionFrame({ tMs: now, mouth: canvas.dataset.faceMouth ?? 'closed', pose: drawableId, secondPose, fadeAlpha, audioTimeMs: signal?.active ? signal.getAudioTimeMs() : null }) // AVATAR-COMP1-SCENE
      return true // AVATAR-FN14
    } // AVATAR-FN14
    const pickEnhanced = (now: number): { id: string; clip: string } => { // AVATAR-FN14
      const { scene: wanted, dance: dancing, reducedMotion: reduced } = live.current // AVATAR-FN14
      if (wanted !== currentScene) { currentScene = wanted; sceneStart = now; overlay = null; nextAccent = null; nextBlink = null; if (!reviewedCall && !review) ask(wanted) } // AVATAR-FN14
      if (mayaArt || stockArt) return { id: loaded.manifest.neutral, clip: 'idle_breathe' }
      if (!review && pilot && wanted === 'speaking' && (live.current.useShapes || reduced)) {
        const talk = loaded.manifest.talking.neutral
        blendState = INITIAL_POSE_BLEND_STATE
        return { id: clipOf(talk).frames[0] ?? loaded.manifest.neutral, clip: talk }
      }
      const v1Thinking = pickV1Thinking(now, reduced) // AVATAR-THINKING-GAZE
      if (v1Thinking) return v1Thinking // AVATAR-THINKING-GAZE
      const plan = scenePlan(currentScene, { dance: dancing }) // AVATAR-FN14
      if (reduced) { const still = clipOf(plan.still.clip); return { id: still.frames[stillFrameIndex(plan, still)]!, clip: clipName(plan.still.clip) } } // AVATAR-FN14
      if (overlay) { const clip = clipOf(overlay.clip), elapsed = (now - overlay.start) / 1000; if (elapsed < clipDurationSec(clip)) { const index = stepFrameIndex(clip, 'once', elapsed); return { id: clip.frames[overlay.reverse ? clip.frames.length - 1 - index : index]!, clip: clipName(overlay.clip) } } overlay = null } // AVATAR-FN14
      const pose = planPoseAt(plan, clipOf, (now - sceneStart) / 1000), clip = clipOf(pose.clip) // AVATAR-FN14
      if (pose.mode === 'talk') { // AVATAR-FN14
        if (plan.accent) { // AVATAR-FN14
          if (AVATAR_SMOOTH_GESTURES_ENABLED) { // AVATAR-FN14
            if (nextAccent === null) nextAccent = now + nextGestureCooldownMs(plan.accent.everyMs[0], Math.random()) // AVATAR-FN14
            else if (now >= nextAccent && canStartGesture(lastGestureStartMs, now)) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; lastGestureStartMs = now; nextAccent = now + nextGestureCooldownMs(plan.accent.everyMs[0], Math.random()) } // AVATAR-FN14
          } else { // AVATAR-FN14
            if (nextAccent === null) nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) // AVATAR-FN14
            else if (now >= nextAccent) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) } // AVATAR-FN14
          } // AVATAR-FN14
        } // AVATAR-FN14
        if (AVATAR_LIP_SYNC_ENABLED) { // AVATAR-FN14
          const natural = stepNaturalLipSync({ speaking: true, reduced: false, nowMs: now, level: live.current.getLevel(), signal: readSignal() }, naturalTalkMemory) // AVATAR-FN14
          naturalTalkMemory = natural.memory // AVATAR-FN14
          const index = naturalTalkFrameIndex(natural.sample, clip.frames.length) // AVATAR-FN14
          return { id: clip.frames[Math.min(index, clip.frames.length - 1)]!, clip: clipName(pose.clip) } // AVATAR-FN14
        } // AVATAR-FN14
        const index = mouthShapeIndex(live.current.getLevel(), (now - sceneStart) / 1000, clip.fps) // AVATAR-FN14
        return { id: clip.frames[Math.min(index, clip.frames.length - 1)]!, clip: clipName(pose.clip) } // AVATAR-FN14
      } // AVATAR-FN14
      if (pose.resting) { // AVATAR-FN14
        if (plan.accent) { // AVATAR-FN14
          if (AVATAR_SMOOTH_GESTURES_ENABLED) { // AVATAR-FN14
            if (nextAccent === null) nextAccent = now + nextGestureCooldownMs(plan.accent.everyMs[0], Math.random()) // AVATAR-FN14
            else if (now >= nextAccent && canStartGesture(lastGestureStartMs, now)) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; lastGestureStartMs = now; nextAccent = now + nextGestureCooldownMs(plan.accent.everyMs[0], Math.random()) } // AVATAR-FN14
          } else { // AVATAR-FN14
            if (nextAccent === null) nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) // AVATAR-FN14
            else if (now >= nextAccent) { overlay = { clip: plan.accent.clip, reverse: plan.accent.reverse, start: now }; nextAccent = now + nextDelayMs(plan.accent.everyMs, Math.random()) } // AVATAR-FN14
          } // AVATAR-FN14
        } // AVATAR-FN14
        if (plan.blink) { // AVATAR-FN14
          if (nextBlink === null) nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) // AVATAR-FN14
          else if (now >= nextBlink && !overlay) { overlay = { clip: 'blink', reverse: false, start: now }; nextBlink = now + nextDelayMs(BLINK_EVERY_MS, Math.random()) } // AVATAR-FN14
        } // AVATAR-FN14
      } // AVATAR-FN14
      return { id: clip.frames[pose.index] ?? loaded.manifest.neutral, clip: clipName(pose.clip) } // AVATAR-FN14
    } // AVATAR-FN14
    const paintEnhanced = (now: number, forceRedraw = false) => { // AVATAR-COMP1-SCENE
      if (!pilotReady || (reviewedCall && (!(mayaArt || stockArt) || !foreground || !pilotPainter))) return
      const resized = syncCanvasSize() // AVATAR-COMP1-SCENE
      // One sample per animation frame for both the body compositor and the mouth.
      const signal = renderScene || mayaArt || stockArt
        ? paintClock(readSignal())
        : live.current.useShapes || AVATAR_LIP_SYNC_ENABLED ? readSignal() : null
      if (renderScene) {
        const room = normalizeCallRoom(live.current.backgroundRoom)
        const theme = resolveCallRoomTheme(live.current.darkTheme, document)
        roomBackdropCache?.draw(context, room, theme, canvas.width, canvas.height)
        renderScene(context, { ...live.current, getTimingSignal: () => signal, getLevel: () => signal?.getAmplitudeAt(signal.getAudioTimeMs()) ?? 0 }, now, theme === 'dark')
        if (rootRef.current) {
          rootRef.current.dataset.avatarRoom = room
          rootRef.current.dataset.avatarRoomTheme = theme
          rootRef.current.dataset.companionClip = canvas.dataset.scenePose ?? 'rest'
        }
        setDrawn(true)
        return
      }
      let next
      if (review) {
        const sequenceElapsed = Math.max(0, (now - reviewStarted) / 1000)
        const index = Math.floor(sequenceElapsed / 2.5) % reviewClips.length
        const name = reviewClips[index]
        const clip = clipOf(name)
        const frameIndex = stepFrameIndex(clip, 'loop', sequenceElapsed % 2.5)
        mouthPreview = name.startsWith('talk_') ? reviewMouths[frameIndex % reviewMouths.length] : undefined
        let id = clip.frames[frameIndex] ?? loaded.manifest.neutral
        if (mouthPreview && name !== 'talk_neutral') {
          const angle = name === 'talk_left' ? 'left' : 'right'
          const heads = (loaded.layered as { heads?: Record<string, { angle?: string }> } | null)?.heads
          id = Object.entries(heads ?? {}).find(([key, head]) => head.angle === angle && store.has(key))?.[0] ?? id
        }
        next = { id, clip: name }
      } else next = pickEnhanced(now) // AVATAR-FN14
      const drawableId = mayaArt || stockArt ? loaded.manifest.neutral : selectDrawableFrameId(next.id, lastPaintedId, loaded.manifest.neutral, fid => store.has(fid)) // AVATAR-COMP1-SCENE
      if (!drawableId) return // AVATAR-COMP1-SCENE
      const transitioning = AVATAR_SMOOTH_GESTURES_ENABLED && blendState.toId !== null && (blendState.toId !== drawableId || blendState.fromId !== null) // AVATAR-COMP1-SCENE
      if (forceRedraw || resized || (live.current.useShapes && currentScene === 'speaking') || drawableId !== shownId || painter || transitioning) { // AVATAR-COMP1-SCENE
        if (drawEnhanced(drawableId, now, signal)) setDrawn(true) // AVATAR-COMP1-SCENE
      } // AVATAR-FN14
      if (rootRef.current && next.clip !== shownClip) { shownClip = next.clip; rootRef.current.dataset.companionClip = next.clip } // AVATAR-FN14
    } // AVATAR-FN14
    repaintRef.current = () => { if (!stopped && avatarEnhanced) paintEnhanced(performance.now(), true) } // AVATAR-COMP1-SCENE
    const paint = (now: number) => {
      if (avatarEnhanced) { paintEnhanced(now); return } // AVATAR-FN14
      syncCanvasSize() // AVATAR-COMP1-SCENE
      const next = pick(now)
      if (next.id !== shownId || !store.has(next.id) || painter) {
        if (store.has(next.id) ? draw(next.id) : (shownId === null ? draw(loaded.manifest.neutral) : false)) {
          setDrawn(true)
        }
      }
      if (rootRef.current && next.clip !== shownClip) { shownClip = next.clip; rootRef.current.dataset.companionClip = next.clip }
    }
    const loop = (now: number) => {
      if (stopped) return
      if (!document.hidden) paint(now)
      raf = requestAnimationFrame(loop)
    }
    store.onLoad = () => { if (!stopped && (live.current.reducedMotion || lastPaintedId === null)) paint(performance.now()) } // AVATAR-COMP1-SCENE
    if (!reviewedCall && !loaded.scene) store.ensure(loaded.manifest.neutral)
    if (live.current.reducedMotion && (pilot || !AVATAR_LIP_SYNC_ENABLED)) paint(performance.now()) // AVATAR-FN14
    else raf = requestAnimationFrame(loop)
    // A scene change in reduced motion paints its still at once (there is no loop to notice it).
    const watch = live.current.reducedMotion && (pilot || !AVATAR_LIP_SYNC_ENABLED) ? window.setInterval(() => paint(performance.now()), 200) : 0 // AVATAR-FN14
    return () => {
      stopped = true
      repaintRef.current = null // AVATAR-COMP1-SCENE
      cancelAnimationFrame(raf)
      if (watch) window.clearInterval(watch)
      roomBackdropCache?.clear() // AVATAR-CALL-ROOMS
      requests?.abort()
      mayaArt?.dispose()
      stockArt?.dispose()
      delete canvas.dataset.mayaCallPose
      delete canvas.dataset.mayaCallMotionReady
      delete canvas.dataset.mayaSpeechTiming
      delete canvas.dataset.humanCallPose
      delete canvas.dataset.humanCallMotionReady
      delete canvas.dataset.humanSpeechTiming
      pilotPainter?.dispose()
      store.dispose()
    }
  }, [loaded, framing, reducedMotion, pilot, mayaCallUpgrade, entry, stockId, reviewedCall, review, isFace]) // eslint-disable-line react-hooks/exhaustive-deps // AVATAR-COMP1-SCENE

  const ready = !!loaded && drawn
  // No usable catalog (missing, or refused by the parser): the portrait, still; the level ring around it (the stage's own in the audio call, the portrait's own in the video call) is what shows the voice. Its own failure: the initials.
  const pilotStill = pilotCallPortrait && !ready && !scenePack && !faceTier
    ? stockId ? humanCallPortrait(stockId) : entry && pilotRevision ? pilotAssetRoot(pack) + '/' + entry.portrait : null
    : null
  const portrait = assetBase !== undefined || noPortrait === pack ? null : !pilot && loaded === null ? portraitUrl(pack) : pilotStill
  return (
    <div
      ref={rootRef}
      className="studio-voice-companion"
      data-studio-voice-companion={loaded === null ? 'fallback' : ready ? 'pack' : 'loading'}
      data-companion-art={loaded === null ? (pilot && !portrait ? 'unavailable' : portrait ? 'portrait' : 'initials') : undefined}
      data-companion-scene={scene}
      data-companion-pack={pack}
      data-companion-framing={framing}
      data-companion-reduced={reducedMotion ? 'true' : undefined}
      style={{ width, height }}
      role="img"
      aria-label={`${pack} the companion`}
    >
      {loaded ? <canvas key={pilotSelection} ref={canvasRef} style={{ width, height, opacity: ready ? 1 : 0 }} aria-hidden /> : null}
      {portrait ? <img className="studio-voice-portrait" src={portrait} alt="" draggable={false} onError={() => setNoPortrait(pack)} /> : null}
      {!ready && (scenePack || reviewedCall || assetBase !== undefined || owned)
        ? <span role="status">{loaded === null ? 'Presenter unavailable' : 'Loading presenter…'}</span>
        : pilot && loaded === null ? <span role="status">Presenter unavailable</span>
        : !ready && !portrait ? <span className="studio-voice-initials" aria-hidden>{initialsFor(pack)}</span> : null}
    </div>
  )
}
