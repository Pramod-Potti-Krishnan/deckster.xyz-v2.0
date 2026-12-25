/** Draw an authored layered face over the host's current frame. */
import { callMouth, CALL_MOUTH_REST, sceneExpression, type CallMouthMemory } from './call-face'
import { composeCompanionFace, type CompanionFaceLayer } from './companion-compositor'
import { parseCompanionFace, type CompanionFace } from './companion-face'
import type { BirdMotionManifest } from './manifest'
import { framingPlan, type CompanionFraming } from './framing'
import { NATURAL_LIP_REST, stepNaturalLipSync, type NaturalLipMemory } from './lip-sync'
import { resolveThinkingGaze } from './gaze'
import { sampleMayaTongueLift } from '../avatar-speech-shapes'
import type { UtteranceTimingSignal } from '../timing'

export interface LayeredPack { manifest: BirdMotionManifest; base: string; layered: Record<string, unknown> | null }
type MayaArt = {
  overrides: ReadonlyMap<string, ImageBitmap>
  warpMayaFace: typeof import('./maya-call-face-warp').warpMayaFace
}
export interface LayeredPaintInput {
  reviewMouth?: import('../avatar-speech-shapes').SpeechShape
  maya?: { art: MayaArt; brow: number }
  stockHuman?: { warps: ReturnType<typeof import('./human-stock-call-face-warp').createHumanStockFaceWarp>; brow: number }
  context: CanvasRenderingContext2D; canvas: HTMLCanvasElement
  frame: string; bitmap: CanvasImageSource & { width: number; height: number }
  rect: { sx: number; sy: number; sw: number; sh: number }
  framing?: CompanionFraming
  scene: string; level: number; timeSec: number; reduced?: boolean
  timingSignal?: UtteranceTimingSignal | null
  skipBreathRedraw?: boolean
  headAlpha?: number
  offsetY?: number
  drawPlan?: { k: number; ox: number; oy: number; src: { sx: number; sy: number; sw: number; sh: number }; dst: { x: number; y: number; w: number; h: number } }
}
export interface LayeredPainterDeps {
  lipSync?: boolean
  steadyHead?: boolean
  thinkingGaze?: boolean
  pilotShapes?: boolean
  pilotMouth?: Pick<typeof import('../avatar-mouth-mask'), 'FALLBACK_SLIGHT_REST' | 'readSpeechMouth'>
  /** Fetches and decodes one piece (pack-relative path). */
  loadImage: (url: string) => Promise<CanvasImageSource>
  createCanvas?: () => HTMLCanvasElement
  now?: () => number
}

/** The face section, parsed by Garud's locked contract against the catalog's body frames; null (the compatibility view) when it is missing or refused. */
export function parsedLayeredFace(pack: Pick<LayeredPack, 'manifest' | 'layered'>): CompanionFace | null {
  if (!pack.layered || !pack.manifest) return null
  try { return parseCompanionFace(pack.layered, Object.keys(pack.manifest.frames)) } catch { return null }
}

export function createLayeredPainter(pack: LayeredPack, face: CompanionFace, deps: LayeredPainterDeps) {
  const load = deps.loadImage
  const make = deps.createCanvas ?? (() => document.createElement('canvas'))
  const now = deps.now ?? (() => performance.now())
  // The call player chooses the body (its scene clips, accents and blink slots), so the compositor is given no clips: it holds the frame the player drew, with that frame's own head and angle.
  // (Garud's compositor refuses any body that a talk_/blink/expr_ clip also uses; Maya's turned bodies are in her expr_*_left/right clips, and her talk and blink slots are her neutral picture.)
  const manifest = { ...pack.manifest, clips: {}, face }
  const images = new Map<string, CanvasImageSource>()
  const asked = new Set<string>()
  let disposed = false
  const closeImage = (image: CanvasImageSource) => {
    if ('close' in image && typeof image.close === 'function') image.close()
  }
  const pendingLoads: Promise<void>[] = []
  const ask = (src: string) => {
    if (asked.has(src)) return
    asked.add(src)
    pendingLoads.push((async () => {
      try {
        const image = await load(pack.base + src)
        if (disposed) closeImage(image)
        else images.set(src, image)
      } catch { /* Missing layers leave their base image in place. isReady stays false. */ }
    })())
  }
  // Every piece for every angle, up front: they are small patches, and a missing one only leaves the body showing.
  for (const kind of ['mouth', 'eyes', 'brows'] as const) for (const angle of face.angles) for (const src of Object.values(face.pieces[kind][angle] ?? {})) if (src) ask(src)
  const readyPromise = Promise.all(pendingLoads).then(() => undefined)
  const born = now()
  let memory: CallMouthMemory = CALL_MOUTH_REST
  const pilotMouth = deps.pilotMouth
  let fallbackMemory = pilotMouth?.FALLBACK_SLIGHT_REST
  let naturalMemory: NaturalLipMemory = NATURAL_LIP_REST
  let patch: HTMLCanvasElement | null = null, mask: HTMLCanvasElement | null = null
  const painter = (input: LayeredPaintInput) => {
    if (disposed) return
    const reviewedHuman = Boolean(input.maya || input.stockHuman)
    const enhancedFace = input.reviewMouth !== undefined || deps.pilotShapes || deps.lipSync || deps.steadyHead || input.skipBreathRedraw === true
    if (!enhancedFace) {
      const life = (now() - born) / 1000
      const speaking = input.scene === 'speaking'
      const mouth = callMouth({ speaking, level: input.level, audioTime: input.timeSec, reduced: input.reduced }, memory)
      memory = mouth.memory
      const thinkingGaze = deps.thinkingGaze ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null
      const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression: sceneExpression(input.scene), mouth: mouth.sample, reduced: input.reduced, ...(thinkingGaze ? { eyeOverride: thinkingGaze.eyes, browOverride: thinkingGaze.brows } : {}) })
      if (!plan) return
      const body = plan.bodies[0]!
      const { context: ctx, canvas, rect, bitmap } = input
      // The body's own plan (one scale k for x and y; the disc covers, a video framing is contained): the head anchor and every patch go through the same k, so the face stays on the head at any box.
      const { k, ox, oy, src, dst } = framingPlan(input.framing ?? 'chest', rect, pack.manifest.size, canvas.width, canvas.height)
      const b = bitmap.width / pack.manifest.size.width
      ctx.save()
      try {
        // Breathing moves the body and its face together (a slow transform, never a frame): redraw the body under the breath.
        if (plan.breathY) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          if (src.sw > 0 && src.sh > 0) ctx.drawImage(bitmap, src.sx * b, src.sy * b, src.sw * b, src.sh * b, dst.x, dst.y + plan.breathY * k, dst.w, dst.h)
        }
        ctx.setTransform(k, 0, 0, k, ox, oy + plan.breathY * k)
        ctx.translate(body.head.x, body.head.y); ctx.rotate(body.head.rot); ctx.scale(body.head.scale, body.head.scale)
        for (const kind of ['mouth', 'eyes', 'brows'] as const) {
          const layers = body.layers.filter(l => l.kind === kind && l.opacity > 0)
          if (!layers.length || layers.some(l => !images.has(l.src))) continue
          drawPatch(ctx, layers)
        }
      } finally { ctx.restore() }
      input.canvas.dataset.faceMouth = mouth.sample.mouth
      input.canvas.dataset.faceEyes = body.layers.find(l => l.kind === 'eyes')?.src ?? ''
      input.canvas.dataset.faceExpression = sceneExpression(input.scene)
      return
    }
    const life = (now() - born) / 1000
    const speaking = input.scene === 'speaking'
    let mouthSample: { mouth: import('./companion-face').FaceMouth; previousMouth?: import('./companion-face').FaceMouth; mouthMix?: number }
    if (input.reviewMouth) {
      mouthSample = { mouth: input.reviewMouth, previousMouth: input.reviewMouth, mouthMix: 1 }
    } else if ((reviewedHuman || deps.pilotShapes) && pilotMouth && fallbackMemory) {
      const speech = pilotMouth.readSpeechMouth(input.timingSignal ?? null, input.level, now(), speaking, Boolean(input.reduced), fallbackMemory, reviewedHuman)
      fallbackMemory = speech.memory
      mouthSample = speech.sample
    } else if (deps.lipSync) {
      const natural = stepNaturalLipSync({ speaking, reduced: false, nowMs: now(), level: input.level, signal: input.timingSignal ?? null }, naturalMemory)
      naturalMemory = natural.memory
      mouthSample = natural.sample
    } else {
      const mouth = callMouth({ speaking, level: input.level, audioTime: input.timeSec, reduced: input.reduced }, memory)
      memory = mouth.memory
      mouthSample = mouth.sample
    }
    if (reviewedHuman && (!speaking || input.reduced)) {
      memory = CALL_MOUTH_REST
      naturalMemory = NATURAL_LIP_REST
      mouthSample = { mouth: 'closed' }
    }
    const calmLock = deps.pilotShapes || deps.steadyHead || input.skipBreathRedraw === true
    const thinkingGaze = !reviewedHuman && deps.thinkingGaze ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null
    const expression = reviewedHuman || (deps.pilotShapes && speaking) ? 'neutral' : sceneExpression(input.scene)
    const plan = composeCompanionFace({ manifest, bodyFrame: input.frame, time: input.timeSec, motionTime: life, expression, mouth: mouthSample, reduced: (input.reduced && (reviewedHuman || deps.pilotShapes || !deps.lipSync)) || (thinkingGaze !== null && !thinkingGaze.allowBlink), ...(thinkingGaze ? { eyeOverride: thinkingGaze.eyes, browOverride: thinkingGaze.brows } : {}) })
    if (!plan) return
    const body = plan.bodies[0]!
    const { context: ctx, canvas, rect, bitmap } = input
    const { k, ox, oy, src, dst } = input.drawPlan ?? framingPlan(input.framing ?? 'chest', rect, pack.manifest.size, canvas.width, canvas.height)
    const b = bitmap.width / pack.manifest.size.width
    const effectiveBreathY = calmLock ? 0 : plan.breathY
    const headX = calmLock ? body.head.x - plan.headDrift.x : body.head.x
    const headY = calmLock ? body.head.y - plan.headDrift.y : body.head.y
    const extraOffsetY = typeof input.offsetY === 'number' && Number.isFinite(input.offsetY) ? input.offsetY : 0
    const stockWarp = speaking && !input.reduced ? input.stockHuman : undefined
    const stockWarpPlan = { k, ox, oy: oy + effectiveBreathY * k + extraOffsetY }
    stockWarp?.warps.jaw(ctx, stockWarpPlan, mouthSample)
    ctx.save()
    try {
      if (effectiveBreathY) {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
        if (src.sw > 0 && src.sh > 0) ctx.drawImage(bitmap, src.sx * b, src.sy * b, src.sw * b, src.sh * b, dst.x, dst.y + effectiveBreathY * k, dst.w, dst.h)
      }
      if (typeof input.headAlpha === 'number' && input.headAlpha >= 0 && input.headAlpha < 1) ctx.globalAlpha = input.headAlpha
      ctx.setTransform(k, 0, 0, k, ox, oy + effectiveBreathY * k + extraOffsetY)
      ctx.translate(headX, headY); ctx.rotate(body.head.rot); ctx.scale(body.head.scale, body.head.scale)
      for (const kind of (reviewedHuman || deps.pilotShapes ? ['eyes', 'brows', 'mouth'] as const : ['mouth', 'eyes', 'brows'] as const)) {
        const layers = body.layers.filter(l => l.kind === kind && l.opacity > 0)
        if (!layers.length || layers.some(l => !images.has(l.src))) continue
        drawPatch(ctx, layers, input.maya?.art.overrides)
      }
    } finally { ctx.restore() }
    stockWarp?.warps.brow(ctx, stockWarpPlan, stockWarp.brow)
    if (input.maya && speaking && !input.reduced) {
      const signal = input.timingSignal
      const tongue = signal?.active && signal.speechMode === 'aligned'
        ? sampleMayaTongueLift(signal.articulationPlan, signal.mediaTimeSec?.(), mouthSample) : 0
      input.maya.art.warpMayaFace(ctx, { k, ox, oy }, face.heads[input.frame]!, mouthSample, input.maya.brow, tongue)
    }
    if (reviewedHuman) {
      const signal = input.timingSignal
      const timing = speaking && signal?.active && !input.reduced ? signal.speechMode ?? 'rest' : 'rest'
      if (input.maya) input.canvas.dataset.mayaSpeechTiming = timing
      else input.canvas.dataset.humanSpeechTiming = timing
    }
    input.canvas.dataset.faceMouth = mouthSample.mouth
    input.canvas.dataset.faceEyes = body.layers.find(l => l.kind === 'eyes')?.src ?? ''
    input.canvas.dataset.faceExpression = expression
  }
  function drawPatch(ctx: CanvasRenderingContext2D, layers: CompanionFaceLayer[], overrides?: ReadonlyMap<string, ImageBitmap>) {
    const r = layers[0]!.patch, width = Math.max(1, Math.ceil(r.w)), height = Math.max(1, Math.ceil(r.h))
    patch ??= make(); mask ??= make()
    if (patch.width !== width) patch.width = width; if (patch.height !== height) patch.height = height
    if (mask.width !== width) mask.width = width; if (mask.height !== height) mask.height = height
    const pc = patch.getContext('2d'), mc = mask.getContext('2d')
    if (!pc || !mc) return
    pc.clearRect(0, 0, width, height)
    // Weighted sum on transparent scratch keeps opaque skin through the 70 ms mouth crossfade (Garud).
    layers.forEach((layer, index) => { pc.globalCompositeOperation = index ? 'lighter' : 'source-over'; pc.globalAlpha = layer.opacity; pc.drawImage(overrides?.get(layer.src) ?? images.get(layer.src)!, 0, 0, width, height) })
    pc.globalAlpha = 1
    mc.globalCompositeOperation = 'source-over'; mc.clearRect(0, 0, width, height); mc.fillStyle = '#fff'; mc.fillRect(0, 0, width, height)
    const feather = Math.max(0, Math.min(layers[0]!.feather, Math.min(width, height) / 2))
    if (feather > 0) {
      mc.globalCompositeOperation = 'destination-in'
      for (const [x0, y0, x1, y1] of [[0, 0, feather, 0], [width, 0, width - feather, 0], [0, 0, 0, feather], [0, height, 0, height - feather]] as const) {
        const g = mc.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, '#fff'); mc.fillStyle = g; mc.fillRect(0, 0, width, height)
      }
      mc.globalCompositeOperation = 'source-over'
    }
    pc.globalCompositeOperation = 'destination-in'; pc.drawImage(mask, 0, 0); pc.globalCompositeOperation = 'source-over'
    ctx.drawImage(patch, r.x, r.y, r.w, r.h)
  }
  const dispose = () => {
    disposed = true
    for (const image of images.values()) closeImage(image)
    images.clear()
  }
  return Object.assign(painter, { dispose, preload: () => readyPromise, isReady: () => images.size >= asked.size })
}
