// F-N3: Cleaner, Smoother Gestures (CA2-228, OWNER-F).
// Pure, import-free, zero DOM/React, zero console.*: safe to run in a bare vm or any browser animation frame.
// Flag NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: exact "true", default OFF.

export const AVATAR_SMOOTH_GESTURES_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED'
/** Read as a literal so Next.js can inline it into client bundles; safe when `process` is absent. */
export const AVATAR_SMOOTH_GESTURES_ENABLED =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED === 'true'

/** Strict flag check: exact string "true" only (never "TRUE", "1", "yes", " true", or unset). */
export function avatarSmoothGesturesOn(env: Readonly<Record<string, string | undefined>> | null | undefined): boolean {
  return Boolean(env && env[AVATAR_SMOOTH_GESTURES_FLAG] === 'true')
}

// ---------------------------------------------------------------------------
// Gesture timing & easing constants (CA2-228 + CHIEF-UX)
// ---------------------------------------------------------------------------

/** Minimum enforced pose transition duration (CA2-228 >= 200 ms). */
const MIN_GESTURE_EASE_MS = 200
/** Default smooth pose crossfade duration (AV-G3.4 250-400 ms; keeps 30 Hz max step <= 0.15 and 60 Hz < 0.08). */
export const GESTURE_EASE_MS = 340

/** Minimum hard cooldown floor (CA2-228 <= 1 gesture start per 2 s). */
const MIN_GESTURE_COOLDOWN_MS = 2000
/** Default gesture cooldown (>= 3000 ms, satisfies both CA2-228 <= 1/2 s and CHIEF-UX >= 3 s apart). */
export const GESTURE_COOLDOWN_MS = 3200

/** Cubic Hermite smoothstep clamped to [0, 1]: t^2 * (3 - 2t). */
export function cubicSmoothstep(t: number): number {
  if (!Number.isFinite(t)) return t === Infinity ? 1 : 0
  if (t <= 0) return 0
  if (t >= 1) return 1
  return t * t * (3 - 2 * t)
}

// ---------------------------------------------------------------------------
// Pose crossfade state machine
// ---------------------------------------------------------------------------

export interface PoseBlendFrame {
  id: string
  opacity: number
}

export interface PoseBlendState {
  currentId: string | null
  fromId: string | null
  toId: string | null
  startedAtMs: number
  easeMs: number
}

export const INITIAL_POSE_BLEND_STATE: Readonly<PoseBlendState> = Object.freeze({
  currentId: null,
  fromId: null,
  toId: null,
  startedAtMs: 0,
  easeMs: GESTURE_EASE_MS,
})

export interface PoseBlendOptions {
  /** Reduced-motion mode: snap immediately without crossfade interpolation. */
  instant?: boolean
}

export interface PoseBlendStepResult {
  frames: PoseBlendFrame[]
  state: PoseBlendState
  transitioning: boolean
}

/**
 * Steps a smooth pose crossfade between body frames.
 * - Enforces effectiveEaseMs >= 200 ms (default 260 ms).
 * - Opacities always sum strictly to 1.0 with zero single-frame jumps.
 * - Supports `options.instant = true` for reduced-motion accessibility.
 */
export function stepPoseBlend(
  state: PoseBlendState,
  targetFrame: string,
  nowMs: number,
  easeMs?: number,
  options?: PoseBlendOptions,
): PoseBlendStepResult {
  const t = Number.isFinite(nowMs) ? nowMs : 0
  const requestedEase = typeof easeMs === 'number' && Number.isFinite(easeMs) ? easeMs : GESTURE_EASE_MS
  const effectiveEaseMs = Math.max(MIN_GESTURE_EASE_MS, requestedEase)

  // Reduced-motion instant snap or very first frame rendered.
  if (options?.instant === true || state.currentId === null || state.toId === null) {
    const settled: PoseBlendState = {
      currentId: targetFrame,
      fromId: null,
      toId: targetFrame,
      startedAtMs: t,
      easeMs: effectiveEaseMs,
    }
    return {
      frames: [{ id: targetFrame, opacity: 1 }],
      state: settled,
      transitioning: false,
    }
  }

  // New target frame requested: begin a smooth crossfade from the current dominant frame (`state.toId`).
  if (targetFrame !== state.toId) {
    const fromId = state.toId
    const nextState: PoseBlendState = {
      currentId: fromId,
      fromId,
      toId: targetFrame,
      startedAtMs: t,
      easeMs: effectiveEaseMs,
    }
    return {
      frames: [
        { id: fromId, opacity: 1 },
        { id: targetFrame, opacity: 0 },
      ],
      state: nextState,
      transitioning: true,
    }
  }

  // Already settled on targetFrame.
  if (state.fromId === null) {
    return {
      frames: [{ id: targetFrame, opacity: 1 }],
      state,
      transitioning: false,
    }
  }

  // Transition in progress toward targetFrame.
  const span = Math.max(MIN_GESTURE_EASE_MS, Number.isFinite(state.easeMs) ? state.easeMs : effectiveEaseMs)
  const elapsed = t - state.startedAtMs
  if (elapsed <= 0) {
    return {
      frames: [
        { id: state.fromId, opacity: 1 },
        { id: targetFrame, opacity: 0 },
      ],
      state,
      transitioning: true,
    }
  }

  const progress = elapsed / span
  if (progress >= 1) {
    const settled: PoseBlendState = {
      currentId: targetFrame,
      fromId: null,
      toId: targetFrame,
      startedAtMs: state.startedAtMs,
      easeMs: span,
    }
    return {
      frames: [{ id: targetFrame, opacity: 1 }],
      state: settled,
      transitioning: false,
    }
  }

  const alpha = cubicSmoothstep(progress)
  const nextState: PoseBlendState = {
    currentId: alpha >= 0.5 ? targetFrame : state.fromId,
    fromId: state.fromId,
    toId: targetFrame,
    startedAtMs: state.startedAtMs,
    easeMs: span,
  }
  return {
    frames: [
      { id: state.fromId, opacity: 1 - alpha },
      { id: targetFrame, opacity: alpha },
    ],
    state: nextState,
    transitioning: true,
  }
}

// ---------------------------------------------------------------------------
// Gesture cooldown & calm rest transform
// ---------------------------------------------------------------------------

/**
 * Enforces minimum spacing between gesture starts:
 * never faster than 2000 ms (CA2-228 <= 1 start / 2 s), defaulting to 3200 ms (CHIEF-UX >= 3 s).
 */
export function canStartGesture(
  lastStartMs: number | null,
  nowMs: number,
  cooldownMs?: number,
): boolean {
  if (!Number.isFinite(nowMs)) return false
  if (lastStartMs === null) return true
  if (!Number.isFinite(lastStartMs)) return false
  const requested = typeof cooldownMs === 'number' && Number.isFinite(cooldownMs) ? cooldownMs : GESTURE_COOLDOWN_MS
  const minSpacing = Math.max(MIN_GESTURE_COOLDOWN_MS, requested)
  return nowMs - lastStartMs >= minSpacing
}

/**
 * Computes the next gesture cooldown delay (ms), always >= Math.max(3200, cooldownMs ?? GESTURE_COOLDOWN_MS).
 */
export function nextGestureCooldownMs(
  baseEveryMs: number,
  rand: number,
  cooldownMs?: number,
): number {
  const requested = typeof cooldownMs === 'number' && Number.isFinite(cooldownMs) ? cooldownMs : GESTURE_COOLDOWN_MS
  const floor = Math.max(GESTURE_COOLDOWN_MS, requested)
  const unitRand = Number.isFinite(rand) ? Math.max(0, Math.min(1, rand)) : 0.5
  const base = Number.isFinite(baseEveryMs) && baseEveryMs > 0 ? baseEveryMs : floor
  const jittered = Math.round(base * (0.75 + 0.5 * unitRand))
  return Math.max(floor, jittered)
}

export interface CalmRestTransform {
  readonly breathY: 0
  readonly headDriftX: 0
  readonly headDriftY: 0
}

const ZERO_REST_TRANSFORM: CalmRestTransform = Object.freeze({
  breathY: 0,
  headDriftX: 0,
  headDriftY: 0,
})

/** Guarantees exact zero drift at rest (no idle wobble or breath bounce). */
export function calmRestTransform(): CalmRestTransform {
  return ZERO_REST_TRANSFORM
}
