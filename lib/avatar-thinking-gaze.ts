// OWNER-F (COMP-1 third look): Thinking & working upward gaze rhythm (pure, import-free, zero React/DOM, zero console.*).
// Strictly default-OFF behind NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED === 'true'.
// When ON:
//   - Every companion (Maya, Bob, Felix, and all private v2 layered packs) looks up or up-and-aside in short glances
//     with a warm return to the user and normal blinking — NEVER one long hold and NEVER sideways look_left.
//   - Non-thinking/working scenes return null so all other expressions remain untouched.

export const AVATAR_THINKING_GAZE_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED'

/** Build-time client flag: exact string "true" only; defaults OFF. */
export const AVATAR_THINKING_GAZE_ENABLED =
  typeof process !== 'undefined' &&
  process.env.NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED === 'true'

/** Strict runtime evaluator on any environment record: exact "true" only. */
export function avatarThinkingGazeOn(
  env: Readonly<Record<string, string | undefined>> | null | undefined,
): boolean {
  if (!env) return false
  return env[AVATAR_THINKING_GAZE_FLAG] === 'true'
}

/** Brief initial user-facing beat so ultra-short thinking flashes never jerk. */
export const THINKING_ONSET_SEC = 0.25
/** Short upward glance window (~1.4 s). */
export const THINKING_GLANCE_SEC = 1.4
/** Warm return-to-user window (~2.5 s) with normal blinking. */
export const THINKING_RETURN_SEC = 2.5
/** Full repeating thinking gaze cycle (3.9 s: ~36% glancing up, ~64% attentive with user). */
export const THINKING_CYCLE_SEC = THINKING_GLANCE_SEC + THINKING_RETURN_SEC

/** Working scene (v2 layered packs): warm user contact with occasional short upward glance, never look_left. */
export const WORKING_ONSET_SEC = 0.6
export const WORKING_GLANCE_SEC = 1.2
export const WORKING_RETURN_SEC = 3.8
export const WORKING_CYCLE_SEC = WORKING_GLANCE_SEC + WORKING_RETURN_SEC

export type ThinkingGazePhase = 'onset' | 'glance_up' | 'return_to_user'
export type ThinkingGazeEyes = 'open' | 'look_up'
export type ThinkingGazeBrows = 'neutral'

export interface ThinkingGazeFrame {
  readonly phase: ThinkingGazePhase
  readonly eyes: ThinkingGazeEyes
  readonly brows: ThinkingGazeBrows
  readonly allowBlink: boolean
  readonly v1Clip: string | null
  readonly glanceIndex: number
}

export interface ThinkingGazeInput {
  readonly scene: string
  readonly timeSec: number
  readonly reducedMotion?: boolean
}

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key)

/**
 * Resolves the gaze override for `thinking` and `working` scenes.
 * Returns null for all other scenes so existing expressions remain completely unchanged.
 */
export function resolveThinkingGaze(input: ThinkingGazeInput): ThinkingGazeFrame | null {
  const { scene, reducedMotion = false } = input
  if (scene !== 'thinking' && scene !== 'working') return null

  if (reducedMotion) {
    if (scene === 'thinking') {
      return {
        phase: 'glance_up',
        eyes: 'look_up',
        brows: 'neutral',
        allowBlink: false,
        v1Clip: 'expr_thinking_front',
        glanceIndex: 0,
      }
    }
    return {
      phase: 'return_to_user',
      eyes: 'open',
      brows: 'neutral',
      allowBlink: false,
      v1Clip: null,
      glanceIndex: 0,
    }
  }

  const t = typeof input.timeSec === 'number' && Number.isFinite(input.timeSec) ? Math.max(0, input.timeSec) : 0
  const onset = scene === 'thinking' ? THINKING_ONSET_SEC : WORKING_ONSET_SEC
  const glance = scene === 'thinking' ? THINKING_GLANCE_SEC : WORKING_GLANCE_SEC
  const cycle = scene === 'thinking' ? THINKING_CYCLE_SEC : WORKING_CYCLE_SEC

  if (t < onset) {
    return {
      phase: 'onset',
      eyes: 'open',
      brows: 'neutral',
      allowBlink: true,
      v1Clip: null,
      glanceIndex: 0,
    }
  }

  const elapsed = t - onset
  const glanceIndex = Math.floor(elapsed / cycle)
  const inCycle = elapsed - glanceIndex * cycle

  if (inCycle < glance) {
    return {
      phase: 'glance_up',
      eyes: 'look_up',
      brows: 'neutral',
      allowBlink: true,
      v1Clip: 'expr_thinking_front',
      glanceIndex,
    }
  }

  return {
    phase: 'return_to_user',
    eyes: 'open',
    brows: 'neutral',
    allowBlink: true,
    v1Clip: null,
    glanceIndex,
  }
}

/**
 * Chooses the upward glance clip for v1 full-frame packs (Bob, Felix, etc.).
 * When both `expr_thinking_front` and `look_up` exist, alternates starting with `expr_thinking_front`
 * on even glances and `look_up` on odd glances for natural upward variety.
 * Falls back cleanly to `look_up` -> `expr_thinking_front` -> `idle_breathe`.
 */
export function resolveV1ThinkingClip(
  availableClips: Readonly<Record<string, unknown>> | null | undefined,
  glanceIndex: number,
): string {
  if (!availableClips || typeof availableClips !== 'object') return 'idle_breathe'
  const hasThinkingFront = hasOwn(availableClips, 'expr_thinking_front') && Boolean(availableClips.expr_thinking_front)
  const hasLookUp = hasOwn(availableClips, 'look_up') && Boolean(availableClips.look_up)
  const idx = typeof glanceIndex === 'number' && Number.isFinite(glanceIndex) ? Math.max(0, Math.floor(glanceIndex)) : 0
  if (hasThinkingFront && hasLookUp) {
    return idx % 2 === 0 ? 'expr_thinking_front' : 'look_up'
  }
  if (hasThinkingFront) return 'expr_thinking_front'
  if (hasLookUp) return 'look_up'
  return 'idle_breathe'
}
