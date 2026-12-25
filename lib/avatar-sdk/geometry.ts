import type { HumanBehaviorPlaybackSample } from './avatar-human-behavior'
import type { UtteranceTimingSignal } from './timing'

/** A source crop and its scaled destination, in backing-store pixels. */
export interface FramingRect { sx: number; sy: number; sw: number; sh: number }
export interface DrawPlan {
  k: number
  ox: number
  oy: number
  src: FramingRect
  dst: { x: number; y: number; w: number; h: number }
}

/** Ellipse in native source pixels with clockwise rotation in radians. */
export interface MouthMaskTarget {
  angle: 'neutral' | 'left' | 'right'
  cx: number
  cy: number
  rx: number
  ry: number
  rotation: number
}
export type MouthMaskMap = Record<string, MouthMaskTarget>

/** Renderable subset of the host's verified, merged stock tier manifest. */
export interface StockManifest {
  bird: string
  size: { width: number; height: number }
  variant?: 'face'
  neutral: string
  talking: { neutral: string }
  frames: Record<string, { sourceHash: string }>
  clips: Record<string, { frames: readonly string[] }>
}

/** One visual sample, measured on the host's animation and audible media clocks. */
export interface StockMotionFrame {
  tMs: number
  audioTimeMs: number | null
  mouth: string
  pose: string
  secondPose: null
  fadeAlpha: number
}

export interface LiveScene {
  reducedMotion: boolean
  getLevel: () => number
  getTimingSignal?: () => UtteranceTimingSignal | null
  getHumanCallBehavior?: () => HumanBehaviorPlaybackSample | null
  centerOffsetRatio?: number
  sheetOpen?: boolean
  onMotionFrame?: (frame: StockMotionFrame) => void
}
